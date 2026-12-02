"""Tests of the "youtube_curve" signal, written from docs/data/pipeline/contrat.md (sections 1, 3 and 9).

Run: cd ia && ../.venv/bin/python -m pytest tests/test_youtube_curve.py
"""

from __future__ import annotations

import dataclasses
import re
import shutil

import pandas as pd
import pytest

from pipeline import common
from pipeline.contract import SOURCE_FAMILY, TREND_BY_ID, TRENDS, to_dict
from pipeline.signals import youtube_curve

CUTOFFS = [None, "2024-06", "2024-12", "2025-06", "2025-12"]
DASHES = ("—", "–")


@pytest.fixture(scope="module")
def signals_by_cutoff():
    return {c: youtube_curve.compute_signals(TRENDS, c) for c in CUTOFFS}


# ---------------------------------------------------------------- Contract shape (section 3)


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_one_signal_per_trend(signals_by_cutoff, cutoff):
    signals = signals_by_cutoff[cutoff]
    assert [s.trend for s in signals] == [t.id for t in TRENDS]
    assert all(s.source == "youtube_curve" for s in signals)


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_signal_fields(signals_by_cutoff, cutoff):
    for s in signals_by_cutoff[cutoff]:
        assert s.family == "attention" == SOURCE_FAMILY["youtube_curve"]
        assert s.value in (-1, 0, 1)
        assert 0.0 <= s.confidence <= youtube_curve.MAX_CONFIDENCE <= 1.0
        assert isinstance(s.rule, str) and s.rule
        assert s.cutoff == cutoff
        assert s.reasons and all(isinstance(r, str) and r.strip() for r in s.reasons)
        assert not any(d in r for r in s.reasons for d in DASHES)
        assert s.months_since_peak is None or (isinstance(s.months_since_peak, int) and s.months_since_peak >= 0)
        to_dict(s)


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_reasons_are_french_with_a_figure(signals_by_cutoff, cutoff):
    for s in signals_by_cutoff[cutoff]:
        if s.rule == "pas_de_donnees":
            continue
        own = [r for r in s.reasons if r != youtube_curve.CAVEAT]  # the hand-picked videos warning comes on top
        assert own and re.search(r"\d", own[0]), s.reasons
        assert re.search(r"\b(commentaires?|mois)\b", own[0]), own[0]
        assert youtube_curve.CAVEAT in s.reasons


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_evidence(signals_by_cutoff, cutoff):
    last = common.visible_until(cutoff)
    for s in signals_by_cutoff[cutoff]:
        if s.rule == "pas_de_donnees":
            continue
        assert len(s.evidence) == 1
        e = s.evidence[0]
        assert e.source == "YouTube" and e.url is None
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", e.date) and e.date[:7] == last
        assert e.reliability == round(s.confidence * 100)
        assert re.search(r"\d", e.title)


def test_months_since_peak_counts_to_last_visible_month(signals_by_cutoff):
    for cutoff, signals in signals_by_cutoff.items():
        for s in signals:
            if s.measures.get("peak_month"):
                assert s.months_since_peak == youtube_curve.months_between(s.measures["peak_month"],
                                                                           common.visible_until(cutoff))


def test_value_zero_for_too_little_data_has_zero_confidence(signals_by_cutoff):
    for signals in signals_by_cutoff.values():
        for s in signals:
            if s.rule in ("trop_peu", "historique_court", "pas_de_donnees"):
                assert s.value == 0 and s.confidence == 0


def test_expected_field_is_never_read():
    flipped = [dataclasses.replace(t, expected="buzz" if t.expected == "durable" else "durable") for t in TRENDS]
    a = [to_dict(s) for s in youtube_curve.compute_signals(TRENDS)]
    b = [to_dict(s) for s in youtube_curve.compute_signals(flipped)]
    assert a == b


# ---------------------------------------------------------------- Port of Jae-heun's rules


def _jaeheun_get_verdict(s):
    """Verbatim copy of Jae-heun's get_verdict (yt_comment_curve_analysis.code.txt, cell 10), settings inlined."""
    RECENT_MONTHS, PAST_MONTHS, TREND_GROWTH, SPIKE_RATIO, MIN_VOLUME = 6, 12, 1.5, 5, 50
    if len(s) < RECENT_MONTHS + PAST_MONTHS:
        return -1
    now = s.iloc[-RECENT_MONTHS:].median()
    before = s.iloc[-(RECENT_MONTHS + PAST_MONTHS):-RECENT_MONTHS].median()
    typical = s.median()
    peak = s.max()
    if peak < 2 * MIN_VOLUME:
        return -1
    growth = (now + 1) / (before + 1)
    if growth >= TREND_GROWTH and now >= MIN_VOLUME:
        return 1
    spike = (peak + 1) / (typical + 1)
    if spike >= SPIKE_RATIO:
        return 0
    return -1


def _jaeheun_monthly_series(trend, last_month):
    """Jae-heun's to_monthly_series on the full file, stopped at `last_month` instead of today's last full month."""
    df = pd.read_csv(youtube_curve.comments_file(trend), encoding="utf-8-sig")
    months = pd.to_datetime(df["date"].astype(str).str[:7], format="%Y-%m")
    s = pd.Series(1, index=months).groupby(level=0).sum().sort_index()
    all_months = pd.date_range(s.index.min(), pd.Timestamp(last_month + "-01"), freq="MS")
    return s.reindex(all_months, fill_value=0)


@pytest.mark.parametrize("cutoff", ["2024-12", "2025-12", None])
def test_port_matches_jaeheun_code(cutoff):
    for t in TRENDS:
        s = youtube_curve.monthly_series(t, cutoff)
        ref = _jaeheun_monthly_series(t, common.visible_until(cutoff))
        if s is None:
            assert ref.loc[:common.visible_until(cutoff)].sum() == 0
            continue
        ref = ref[ref.index >= pd.Timestamp(s.index[0] + "-01")]
        assert list(s.values) == list(ref.values)
        assert youtube_curve.judge(s)["code"] == _jaeheun_get_verdict(ref)


@pytest.mark.parametrize("series, code", [
    ([60] * 12 + [60] * 6 + [200] * 6, 1),  # rising and big enough
    ([10] * 30, -1),  # too few comments
    ([20] * 10 + [5000] + [20] * 13, 0),  # one viral month: buzz
    ([120, 80] * 12, -1),  # flat: nothing clear
    ([500] * 17, -1),  # fewer than 18 months
    ([10] * 12 + [600] * 6 + [10] * 6, 0),  # a long peak: the median (not the mean) is the normal level
])  # fmt: skip
def test_rules_on_synthetic_series(series, code):
    s = pd.Series(series)
    assert youtube_curve.judge(s)["code"] == code == _jaeheun_get_verdict(s)


# ---------------------------------------------------------------- Cutoff isolation (section 3)


def _copy_data(tmp_path):
    (tmp_path / "youtube_raw").mkdir()
    for t in TRENDS:
        src = youtube_curve.comments_file(t)
        shutil.copy(src, tmp_path / "youtube_raw" / src.name)


def _add_comments_after(tmp_path, month):
    """Append many comments dated after `month` to every file (a fake viral video)."""
    year, mon = int(month[:4]), int(month[5:7])
    nxt = f"{year + mon // 12}-{mon % 12 + 1:02d}"
    for t in TRENDS:
        path = tmp_path / "youtube_raw" / youtube_curve.comments_file(t).name
        ends_with_newline = path.read_bytes().endswith(b"\n")
        with open(path, "a", encoding="utf-8") as f:
            if not ends_with_newline:
                f.write("\n")
            for i in range(3000):
                f.write(f'{t.youtube_key},"fake comment {i}",{nxt}-15T12:00:00Z\n')


@pytest.mark.parametrize("cutoff", ["2024-06", "2024-12", "2025-06", "2025-12"])
def test_cutoff_isolation(tmp_path, monkeypatch, cutoff):
    before = [to_dict(s) for s in youtube_curve.compute_signals(TRENDS, cutoff)]
    before_no_cutoff = [to_dict(s) for s in youtube_curve.compute_signals(TRENDS)]
    _copy_data(tmp_path)
    _add_comments_after(tmp_path, cutoff)
    monkeypatch.setattr(common, "DATA", tmp_path)
    assert [to_dict(s) for s in youtube_curve.compute_signals(TRENDS, cutoff)] == before
    # the mutation is real: without the cutoff, the results move
    assert [to_dict(s) for s in youtube_curve.compute_signals(TRENDS)] != before_no_cutoff


def test_partial_month_is_never_read(tmp_path, monkeypatch):
    before = [to_dict(s) for s in youtube_curve.compute_signals(TRENDS)]
    _copy_data(tmp_path)
    _add_comments_after(tmp_path, common.visible_until(None))
    monkeypatch.setattr(common, "DATA", tmp_path)
    assert [to_dict(s) for s in youtube_curve.compute_signals(TRENDS)] == before


def test_missing_file_gives_an_empty_signal(tmp_path, monkeypatch):
    (tmp_path / "youtube_raw").mkdir()
    monkeypatch.setattr(common, "DATA", tmp_path)
    s = youtube_curve.signal_for(TREND_BY_ID["matcha"])
    assert s.value == 0 and s.confidence == 0 and s.reasons and s.family == "attention"


def test_no_comment_before_cutoff_gives_an_empty_signal():
    s = youtube_curve.signal_for(TREND_BY_ID["lunchly"], "2024-06")  # Lunchly's videos start in 2024-09
    assert s.value == 0 and s.confidence == 0 and s.cutoff == "2024-06" and s.reasons
