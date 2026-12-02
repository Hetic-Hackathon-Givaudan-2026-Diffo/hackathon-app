"""Tests of the "gdelt_curve" signal, written from docs/data/pipeline/contrat.md (sections 1, 3 and 9).

Run: cd ia && ../.venv/bin/python -m pytest tests/test_gdelt_curve.py
"""

from __future__ import annotations

import dataclasses
import re
import shutil

import pandas as pd
import pytest

from pipeline import common
from pipeline.contract import SOURCE_FAMILY, TREND_BY_ID, TRENDS, to_dict
from pipeline.signals import gdelt_curve

CUTOFFS = [None, "2024-06", "2024-12", "2025-06", "2025-12"]
# Jae-heun's published results (docs/data/pipeline/sources-equipe/jaeheun/gdelt_articles_analysis.code.txt), mapped to the
# contract values: his 1 -> +1, 0 -> -1, -1 -> 0. Yuzu has no GDELT data.
JAEHEUN_RESULTS = {"matcha": 1, "hot_honey": 1, "smash_burger": 1, "hojicha": 1, "prime_drink": -1,
                   "grimace_shake": -1, "crookie": -1, "lunchly": -1, "chamoy_pickle": 0}  # fmt: skip
DASHES = ("—", "–")


@pytest.fixture(scope="module")
def signals_by_cutoff():
    return {c: gdelt_curve.compute_signals(TRENDS, c) for c in CUTOFFS}


# ---------------------------------------------------------------- Contract shape (section 3)


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_one_signal_per_trend(signals_by_cutoff, cutoff):
    signals = signals_by_cutoff[cutoff]
    assert [s.trend for s in signals] == [t.id for t in TRENDS]
    assert all(s.source == "gdelt_curve" for s in signals)


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_signal_fields(signals_by_cutoff, cutoff):
    for s in signals_by_cutoff[cutoff]:
        assert s.family == "attention" == SOURCE_FAMILY["gdelt_curve"]
        assert s.value in (-1, 0, 1)
        assert 0.0 <= s.confidence <= 1.0
        assert isinstance(s.rule, str) and s.rule
        assert s.cutoff == cutoff
        assert s.reasons and all(isinstance(r, str) and r.strip() for r in s.reasons)
        assert not any(d in r for r in s.reasons for d in DASHES)
        assert s.months_since_peak is None or (isinstance(s.months_since_peak, int) and s.months_since_peak >= 0)
        to_dict(s)  # JSON-ready dataclass


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_reasons_are_french_with_a_figure(signals_by_cutoff, cutoff):
    for s in signals_by_cutoff[cutoff]:
        if s.rule == "pas_de_donnees":
            continue
        assert re.search(r"\d", s.reasons[0]), s.reasons[0]
        assert re.search(r"\b(articles?|presse|mois)\b", s.reasons[0]), s.reasons[0]


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_evidence(signals_by_cutoff, cutoff):
    last = common.visible_until(cutoff)
    for s in signals_by_cutoff[cutoff]:
        if s.rule == "pas_de_donnees":
            continue
        assert len(s.evidence) == 1
        e = s.evidence[0]
        assert e.source == "GDELT"
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", e.date) and e.date[:7] == last
        assert e.reliability == round(s.confidence * 100)
        assert e.url and e.url.startswith("https://api.gdeltproject.org/api/v2/doc/doc?query=")
        assert "mode=timelinevolraw" in e.url
        assert re.search(r"\d", e.title)


def test_months_since_peak_counts_to_last_visible_month(signals_by_cutoff):
    for cutoff, signals in signals_by_cutoff.items():
        for s in signals:
            if s.measures.get("peak_month"):
                assert s.months_since_peak == gdelt_curve.months_between(s.measures["peak_month"],
                                                                         common.visible_until(cutoff))


def test_value_zero_for_too_little_data_has_zero_confidence(signals_by_cutoff):
    for signals in signals_by_cutoff.values():
        for s in signals:
            if s.rule in ("trop_peu", "historique_court", "pas_de_donnees"):
                assert s.value == 0 and s.confidence == 0


# ---------------------------------------------------------------- No data (section 3)


def test_yuzu_has_no_gdelt_data(signals_by_cutoff):
    for signals in signals_by_cutoff.values():
        yuzu = next(s for s in signals if s.trend == "yuzu")
        assert yuzu.value == 0 and yuzu.confidence == 0
        assert "pas de données gdelt pour ce produit" in yuzu.reasons[0].lower()


# ---------------------------------------------------------------- Results after the fact


def test_matches_jaeheun_published_results(signals_by_cutoff):
    got = {s.trend: s.value for s in signals_by_cutoff[None] if s.trend != "yuzu"}
    assert got == JAEHEUN_RESULTS


def test_expected_field_is_never_read():
    flipped = [dataclasses.replace(t, expected="buzz" if t.expected == "durable" else "durable") for t in TRENDS]
    a = [to_dict(s) for s in gdelt_curve.compute_signals(TRENDS)]
    b = [to_dict(s) for s in gdelt_curve.compute_signals(flipped)]
    assert a == b


# ---------------------------------------------------------------- Port of Jae-heun's rules


def _jaeheun_get_verdict(s):
    """Verbatim copy of Jae-heun's get_verdict (gdelt_articles_analysis.code.txt, cell 7), settings inlined."""
    RECENT_MONTHS, PAST_MONTHS, TREND_GROWTH, SPIKE_RATIO, MIN_VOLUME = 6, 12, 1.5, 5, 5
    LONG_TERM_MONTHS, ACTIVE_WINDOW, MIN_MONTHLY, ACTIVE_SHARE, MAX_DROP, MAX_PEAK_VS_NOW = 12, 12, 1, 0.75, 0.5, 10
    if len(s) < RECENT_MONTHS + PAST_MONTHS:
        return -1
    now = s.iloc[-RECENT_MONTHS:].median()
    before = s.iloc[-(RECENT_MONTHS + PAST_MONTHS):-RECENT_MONTHS].median()
    typical = s.median()
    peak = s.max()
    last_year = s.iloc[-ACTIVE_WINDOW:]
    active_share = (last_year >= MIN_MONTHLY).mean()
    if peak < 2 * MIN_VOLUME and active_share < ACTIVE_SHARE:
        return -1
    growth = (now + 1) / (before + 1)
    if growth >= TREND_GROWTH and now >= MIN_VOLUME:
        return 1
    if len(s) >= 2 * LONG_TERM_MONTHS:
        first_year = s.iloc[:LONG_TERM_MONTHS].median()
        last_12 = s.iloc[-LONG_TERM_MONTHS:].median()
        long_growth = (last_12 + 1) / (first_year + 1)
        if long_growth >= TREND_GROWTH and last_12 >= MIN_VOLUME:
            return 1
    is_regular = active_share >= ACTIVE_SHARE
    is_not_dying = now >= MAX_DROP * before
    is_not_buzz_tail = (peak + 1) / (now + 1) < MAX_PEAK_VS_NOW
    if is_regular and is_not_dying and is_not_buzz_tail:
        return 1
    spike = (peak + 1) / (typical + 1)
    if spike >= SPIKE_RATIO:
        return 0
    return -1


@pytest.mark.parametrize("cutoff", ["2023-06", "2023-12", "2024-06", "2024-12", "2025-06", "2025-12", None])
def test_raw_variant_is_jaeheun_code(cutoff):
    raw = gdelt_curve.read_raw()
    for t in TRENDS:
        m = gdelt_curve.load_monthly(t, cutoff, raw)
        if m is None:
            continue
        counts = m["articles"]
        assert gdelt_curve.judge(counts.astype(float), counts)["code"] == _jaeheun_get_verdict(counts)


@pytest.mark.parametrize("series, code", [
    ([10] * 12 + [10] * 6 + [30] * 6, 1),  # rising now
    ([0] * 20 + [2], -1),  # tiny and irregular
    ([0] * 20 + [8] + [0] * 3, -1),  # one month under 10 articles, irregular: too little data, not a buzz
    ([1] * 10 + [200] + [1] * 13, 0),  # one big month, then back to normal: buzz
    ([8] * 24, 1),  # steady, present every month
    ([10, 0] * 12, -1),  # irregular, flat, no big month: nothing clear
    ([10] * 17, -1),  # fewer than 18 months: cannot compare
    ([40] * 18 + [10] * 6, -1),  # regular, but fell under half its level: not a steady trend
])  # fmt: skip
def test_rules_on_synthetic_series(series, code):
    s = pd.Series(series, dtype=float)
    assert gdelt_curve.judge(s, s)["code"] == code == _jaeheun_get_verdict(s)


def test_share_uses_volume_followed_by_gdelt():
    """Same article counts, but GDELT followed half as many articles lately: the share rises, the count does not."""
    months = gdelt_curve.month_range("2024-01", "2025-12")
    counts = pd.Series([10] * 24, index=months)
    share = pd.Series([10 / 10e6] * 18 + [10 / 5e6] * 6, index=months) * gdelt_curve.SHARE_SCALE
    assert gdelt_curve.judge(counts.astype(float), counts)["rule"] == "installee"
    assert gdelt_curve.judge(share, counts)["rule"] == "croissance"


def test_signal_decides_on_the_share(tmp_path, monkeypatch):
    """Team decision: fewer articles, but GDELT followed 4 times fewer articles too: the press share is flat.

    The share says "steady trend" (+1); the raw count alone would see a drop and say nothing clear (0).
    """
    months = gdelt_curve.month_range("2022-01", "2026-12")
    rows = []
    for i, month in enumerate(months):
        late = i >= len(months) - 1 - 6  # the last 6 visible months (2026-06 to 2026-11) and the partial one
        rows.append({"date": f"{month}-01", "product": "matcha", "articles": 10 if late else 40,
                     "total_articles": 2_500_000 if late else 10_000_000})  # fmt: skip
    (tmp_path / "gdelt").mkdir()
    pd.DataFrame(rows).to_csv(tmp_path / "gdelt" / "gdelt_raw.csv", index=False)
    monkeypatch.setattr(common, "DATA", tmp_path)
    s = gdelt_curve.signal_for(TREND_BY_ID["matcha"])
    assert (s.value, s.rule) == (1, "installee")
    assert s.measures["raw_variant"]["value"] == 0
    assert any("nombre brut" in r for r in s.reasons)


# ---------------------------------------------------------------- Cutoff isolation (section 3)


def _copy_data(tmp_path):
    (tmp_path / "gdelt").mkdir()
    shutil.copy(common.DATA / "gdelt" / "gdelt_raw.csv", tmp_path / "gdelt" / "gdelt_raw.csv")
    return tmp_path / "gdelt" / "gdelt_raw.csv"


def _mutate_after(path, month):
    """Change every row after `month`: many more articles, half the GDELT volume."""
    df = pd.read_csv(path)
    after = df["date"].str[:7] > month
    df.loc[after, "articles"] = df.loc[after, "articles"] * 40 + 500
    df.loc[after, "total_articles"] = df.loc[after, "total_articles"] // 2
    df.to_csv(path, index=False)


@pytest.mark.parametrize("cutoff", ["2024-06", "2024-12", "2025-06", "2025-12"])
def test_cutoff_isolation(tmp_path, monkeypatch, cutoff):
    before = [to_dict(s) for s in gdelt_curve.compute_signals(TRENDS, cutoff)]
    before_no_cutoff = [to_dict(s) for s in gdelt_curve.compute_signals(TRENDS)]
    path = _copy_data(tmp_path)
    _mutate_after(path, cutoff)
    monkeypatch.setattr(common, "DATA", tmp_path)
    assert [to_dict(s) for s in gdelt_curve.compute_signals(TRENDS, cutoff)] == before
    # the mutation is real: without the cutoff, the results move
    assert [to_dict(s) for s in gdelt_curve.compute_signals(TRENDS)] != before_no_cutoff


def test_partial_month_is_never_read(tmp_path, monkeypatch):
    """December 2026 is partial: with no cutoff, only months up to REFERENCE_MONTH are read."""
    before = [to_dict(s) for s in gdelt_curve.compute_signals(TRENDS)]
    path = _copy_data(tmp_path)
    _mutate_after(path, common.visible_until(None))
    monkeypatch.setattr(common, "DATA", tmp_path)
    assert [to_dict(s) for s in gdelt_curve.compute_signals(TRENDS)] == before


def test_trend_without_rows_before_cutoff(tmp_path, monkeypatch):
    path = _copy_data(tmp_path)
    df = pd.read_csv(path)
    df = df[~((df["product"] == "lunchly") & (df["date"].str[:7] <= "2024-12"))]
    df.to_csv(path, index=False)
    monkeypatch.setattr(common, "DATA", tmp_path)
    s = gdelt_curve.signal_for(TREND_BY_ID["lunchly"], "2024-12")
    assert s.value == 0 and s.confidence == 0 and s.reasons and s.cutoff == "2024-12"
