"""Tests of the YouTube comments brick (sources youtube_vocabulary and youtube_negative), from docs/data/pipeline/contrat.md.

Run from ia/:  ../.venv/bin/python -m pytest tests/test_youtube_comments.py
"""

from __future__ import annotations

import csv
import dataclasses
import re
import shutil
from pathlib import Path

import pytest

from pipeline import common
from pipeline.contract import SOURCE_FAMILY, TREND_BY_ID, TRENDS, Trend, to_dict
from pipeline.signals import youtube_comments as yc

SOURCES = ("youtube_vocabulary", "youtube_negative")
REAL_JUDGMENTS = common.DATA / "youtube_jugements"  # captured at import: tests below may point common.DATA elsewhere
CUTOFFS = [None, "2024-06", "2024-12", "2025-06", "2025-12"]
HEADER = ["product", "text", "date", "verdict", "sentiment"]
FAKE = Trend("test_product", "Produit test", "test_product.csv", None, "test_product", r"test", "test", "durable")


@pytest.fixture(scope="module")
def real_signals():
    return {cutoff: yc.compute_signals(TRENDS, cutoff) for cutoff in CUTOFFS}


def _real_rows(trend: Trend) -> list[dict]:
    with open(REAL_JUDGMENTS / f"{trend.youtube_key}_yt_comments_verdicts.csv", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def _write(folder: Path, name: str, rows: list[list]) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(HEADER)
        writer.writerows(rows)
    return path


def _synthetic(n: int, n_trend: int, n_negative: int, product: str = "test_product", day: str = "2024-03-10") -> list:
    rows = []
    for i in range(n):
        verdict = 1 if i < n_trend else 0
        sentiment = "negative" if i < n_negative else "positive"
        text = f"I make this recipe every week at home, batch {i}" if verdict else f"Looks so good, I want to try it {i}"
        rows.append([product, text, f"{day}T12:00:00Z", verdict, sentiment])
    return rows


def _by_source(signals):
    return {s.source: s for s in signals}


# ---------------------------------------------------------------- Shape (contract section 3)


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_two_signals_per_trend(real_signals, cutoff):
    signals = real_signals[cutoff]
    assert len(signals) == 2 * len(TRENDS) == 20
    assert [(s.trend, s.source) for s in signals] == [(t.id, src) for t in TRENDS for src in SOURCES]


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_sources_family_value_confidence(real_signals, cutoff):
    for s in real_signals[cutoff]:
        assert s.source in SOURCES
        assert s.family == SOURCE_FAMILY[s.source] == "content"
        assert s.value in (-1, 0, 1)
        assert isinstance(s.confidence, float) and 0.0 <= s.confidence <= 1.0
        assert s.confidence <= (yc.VOCAB_CAP if s.source == "youtube_vocabulary" else yc.NEG_CAP)
        assert s.cutoff == cutoff
        assert s.months_since_peak is None
        assert s.rule and s.reasons, "a rule and at least one French reason"
        assert re.search(r"\d", s.reasons[0]), "the first reason carries a figure"
        for reason in s.reasons:
            assert "\u2014" not in reason, "no em dash on screen"


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_measures(real_signals, cutoff):
    for s in real_signals[cutoff]:
        assert "n" in s.measures and s.measures["visible_until"] == common.visible_until(cutoff)
        if s.measures["n"] >= yc.MIN_COMMENTS:
            share = "share_trend" if s.source == "youtube_vocabulary" else "share_negative"
            assert 0.0 <= s.measures[share] <= 1.0
            assert {"threshold_durable", "threshold_buzz", "margin_comments"} <= set(s.measures)
            assert s.confidence > 0
        else:
            assert s.value == 0 and s.confidence == 0.0 and s.evidence == []


# ---------------------------------------------------------------- Evidence


@pytest.mark.parametrize("cutoff", CUTOFFS)
def test_evidence_excerpts_are_real_and_short(real_signals, cutoff):
    visible = common.visible_until(cutoff)
    for s in real_signals[cutoff]:
        texts = [r["text"] for r in _real_rows(TREND_BY_ID[s.trend])]
        if s.measures["n"] >= yc.MIN_COMMENTS:
            assert 1 <= len(s.evidence) <= 3
        for e in s.evidence:
            assert e.excerpt and len(e.excerpt) <= 280
            assert any(e.excerpt in t for t in texts), f"{s.trend}: excerpt not verbatim: {e.excerpt!r}"
            assert not re.search(r"https?://|www\.|@\w", e.excerpt), "no links nor @mentions"
            assert e.source == "YouTube" and e.url is None
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", e.date) and e.date[:7] <= visible
            assert e.reliability == round(s.confidence * 100)
            assert e.status in ("Retenu", "À confirmer")
            assert e.title


def test_evidence_illustrates_the_value(real_signals):
    for s in real_signals[None]:
        rows = _real_rows(TREND_BY_ID[s.trend])

        def rows_of(e):
            return [r for r in rows if e.excerpt in r["text"]]

        for e in s.evidence:
            assert e.status == ("À confirmer" if s.value == 0 else "Retenu")
            if s.source == "youtube_vocabulary" and s.value == 1:
                assert any(r["verdict"] == "1" for r in rows_of(e)), "a +1 is shown with lasting-adoption comments"
            if s.source == "youtube_vocabulary" and s.value == -1:
                assert any(r["verdict"] == "0" for r in rows_of(e))
            if s.source == "youtube_negative" and s.value == -1:
                assert any(r["sentiment"] == "negative" for r in rows_of(e))
            if s.source == "youtube_negative" and s.value == 1:
                assert any(r["sentiment"] == "positive" for r in rows_of(e))


# ---------------------------------------------------------------- Figures after the fact (Juan-Salvador, 2026-12-02)

MEASURED_TREND = {"smash_burger": 9, "yuzu": 7, "hojicha": 5, "matcha": 4, "prime_drink": 4, "hot_honey": 3,
                  "lunchly": 1, "grimace_shake": 1, "crookie": 1, "chamoy_pickle": 0}  # fmt: skip
MEASURED_NEGATIVE = {"yuzu": 4, "hojicha": 7, "hot_honey": 19, "smash_burger": 23, "chamoy_pickle": 24, "matcha": 26,
                     "prime_drink": 31, "crookie": 38, "lunchly": 47, "grimace_shake": 50}  # fmt: skip


def test_shares_match_the_measured_figures(real_signals):
    for s in real_signals[None]:
        if s.source == "youtube_vocabulary":
            assert round(s.measures["share_trend"] * 100) == MEASURED_TREND[s.trend], s.trend
        else:
            assert round(s.measures["share_negative"] * 100) == MEASURED_NEGATIVE[s.trend], s.trend


# ---------------------------------------------------------------- Decision date (cutoff)


def test_cutoff_isolation(tmp_path, monkeypatch):
    """Comments dated after the cutoff (or after the reference month, without cutoff) change nothing."""
    clean = tmp_path / "clean" / "youtube_jugements"
    dirty = tmp_path / "dirty" / "youtube_jugements"
    shutil.copytree(REAL_JUDGMENTS, clean)
    shutil.copytree(REAL_JUDGMENTS, dirty)
    for trend in TRENDS:
        path = dirty / f"{trend.youtube_key}_yt_comments_verdicts.csv"
        with open(path, "a", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            for i in range(60):  # lasting and positive, so they would push both signals towards +1
                writer.writerow([trend.youtube_key, f"Later comment {i}, I make it every day", "2026-10-15T08:00:00Z", 1,
                                 "positive"])  # fmt: skip
            for i in range(60):  # after the reference month (2026-11): invisible even without a cutoff
                writer.writerow([trend.youtube_key, f"Future comment {i}, so gross", "2026-12-01T08:00:00Z", 0,
                                 "negative"])  # fmt: skip

    def run(folder, cutoff):
        monkeypatch.setattr(common, "DATA", folder.parent)
        return [to_dict(s) for s in yc.compute_signals(TRENDS, cutoff)]

    for cutoff in ["2024-06", "2024-12", "2025-06", "2025-12"]:
        assert run(clean, cutoff) == run(dirty, cutoff), cutoff
    # Sanity: the added rows are read when they are visible, so the comparison above means something.
    plain, added = run(clean, None), run(dirty, None)
    assert plain != added
    assert all("Future comment" not in (e["excerpt"] or "") for s in added for e in s["evidence"])
    assert all(s["measures"]["last_date"] <= "2026-11-30" for s in added if "last_date" in s["measures"])


def test_fewer_than_30_comments_gives_zero(tmp_path, monkeypatch):
    folder = tmp_path / "youtube_jugements"
    _write(folder, "test_product_yt_comments_verdicts.csv", _synthetic(29, n_trend=29, n_negative=29))
    monkeypatch.setattr(common, "DATA", tmp_path)
    for s in yc.compute_signals([FAKE]):
        assert s.value == 0 and s.confidence == 0.0 and s.rule == "trop_peu"
        assert "29" in s.reasons[0]
    # One more comment and the source speaks.
    _write(folder, "test_product_yt_comments_verdicts.csv", _synthetic(30, n_trend=30, n_negative=30))
    signals = _by_source(yc.compute_signals([FAKE]))
    assert signals["youtube_vocabulary"].value == 1
    assert signals["youtube_negative"].value == -1


def test_fewer_than_30_comments_on_real_data(real_signals):
    by = {(s.trend, s.source): s for s in real_signals["2025-06"]}
    for source in SOURCES:
        assert by[("hot_honey", source)].measures["n"] < 30
        assert by[("hot_honey", source)].value == 0
        assert by[("hot_honey", source)].confidence == 0.0


def test_missing_file(tmp_path, monkeypatch):
    (tmp_path / "youtube_jugements").mkdir()
    monkeypatch.setattr(common, "DATA", tmp_path)
    signals = yc.compute_signals([FAKE], "2025-06")
    assert [s.source for s in signals] == list(SOURCES)
    for s in signals:
        assert (s.value, s.confidence, s.rule, s.cutoff) == (0, 0.0, "pas_de_donnees", "2025-06")
        assert s.reasons


# ---------------------------------------------------------------- Rules


@pytest.mark.parametrize("n_trend, expected", [(5, 1), (3, 1), (2, 0), (1, -1), (0, -1)])
def test_vocabulary_thresholds(tmp_path, monkeypatch, n_trend, expected):
    _write(tmp_path / "youtube_jugements", "test_product_yt_comments_verdicts.csv", _synthetic(100, n_trend, 25))
    monkeypatch.setattr(common, "DATA", tmp_path)
    assert _by_source(yc.compute_signals([FAKE]))["youtube_vocabulary"].value == expected


@pytest.mark.parametrize("n_negative, expected", [(50, -1), (35, -1), (34, 0), (16, 0), (15, 1), (3, 1)])
def test_negative_thresholds(tmp_path, monkeypatch, n_negative, expected):
    _write(tmp_path / "youtube_jugements", "test_product_yt_comments_verdicts.csv", _synthetic(100, 2, n_negative))
    monkeypatch.setattr(common, "DATA", tmp_path)
    assert _by_source(yc.compute_signals([FAKE]))["youtube_negative"].value == expected


def test_confidence_grows_with_margin_and_sample(tmp_path, monkeypatch):
    def vocabulary(n, n_trend):
        _write(tmp_path / "youtube_jugements", "test_product_yt_comments_verdicts.csv", _synthetic(n, n_trend, 0))
        monkeypatch.setattr(common, "DATA", tmp_path)
        return _by_source(yc.compute_signals([FAKE]))["youtube_vocabulary"]

    assert vocabulary(100, 3).confidence < vocabulary(100, 4).confidence < vocabulary(100, 8).confidence
    assert vocabulary(50, 4).confidence < vocabulary(100, 8).confidence
    assert vocabulary(100, 3).measures["margin_comments"] == 1


def test_product_spelling_and_unusable_rows(tmp_path, monkeypatch):
    rows = _synthetic(40, 4, 4, product="Test Product")
    rows += [["Test Product", "Off topic but left in the file, sadly", "2024-03-10T12:00:00Z", -1, "neutral"],
             ["Test Product", "The model did not answer for this one", "2024-03-10T12:00:00Z", "", ""],
             ["Test Product", "A comment without a readable date here", "not a date", 1, "positive"]]  # fmt: skip
    _write(tmp_path / "youtube_jugements", "Test-Product_yt_comments_verdicts.csv", rows)
    monkeypatch.setattr(common, "DATA", tmp_path)
    for s in yc.compute_signals([FAKE]):
        assert s.measures["n"] == 40 and s.measures["n_unusable"] == 3


def test_quotes_skip_links_mentions_and_crude_words(tmp_path, monkeypatch):
    # The unshowable comments name the product, are recent and full of habit cues: they would rank first.
    bad = ["test product every day, my recipe: https://example.com/recipe", "@chef test product every day, my recipe",
           "test product every day, my damn recipe", "test product every day, my recipe www.example.com"]  # fmt: skip
    rows = [["test_product", text, "2026-11-20T10:00:00Z", 1, "positive"] for text in bad]
    rows += [["test_product", f"I always make it at home, number {i}", "2022-01-05T10:00:00Z", 1, "positive"]
             for i in range(3)]  # fmt: skip
    rows += _synthetic(40, 0, 0)[:33]
    _write(tmp_path / "youtube_jugements", "test_product_yt_comments_verdicts.csv", rows)
    monkeypatch.setattr(common, "DATA", tmp_path)
    vocabulary = _by_source(yc.compute_signals([FAKE]))["youtube_vocabulary"]
    assert vocabulary.value == 1 and len(vocabulary.evidence) == 3
    for e in vocabulary.evidence:
        assert e.excerpt.startswith("I always make it at home")


def test_long_comment_is_cut_verbatim(tmp_path, monkeypatch):
    long_text = "I make this recipe every week, with honey and lime. " * 12  # 624 characters, 52 per sentence
    rows = [["test_product", long_text, "2024-03-10T12:00:00Z", 1, "positive"]] + _synthetic(40, 0, 0)
    _write(tmp_path / "youtube_jugements", "test_product_yt_comments_verdicts.csv", rows)
    monkeypatch.setattr(common, "DATA", tmp_path)
    vocabulary = _by_source(yc.compute_signals([FAKE]))["youtube_vocabulary"]
    assert vocabulary.value == 0  # 1 out of 41 = 2.4 %: in between, the lasting comment is still shown
    cut = [e.excerpt for e in vocabulary.evidence if e.excerpt.startswith("I make this recipe every week,")]
    assert len(cut) == 1
    assert len(cut[0]) <= 280 and cut[0] in long_text and cut[0].endswith("."), "cut at a sentence end, verbatim"


def test_real_unusable_rows_are_left_out(real_signals):
    by = {(s.trend, s.source): s for s in real_signals[None]}
    assert by[("hojicha", "youtube_vocabulary")].measures["n"] == 116  # 118 rows, 2 judged -1 (off-topic)
    assert by[("crookie", "youtube_vocabulary")].measures["n"] == 94  # 95 rows, 1 without an answer


# ---------------------------------------------------------------- Hygiene


def test_expected_is_never_read():
    flipped = [dataclasses.replace(t, expected="buzz" if t.expected == "durable" else "durable") for t in TRENDS]
    assert [to_dict(s) for s in yc.compute_signals(flipped)] == [to_dict(s) for s in yc.compute_signals(TRENDS)]


def test_deterministic():
    assert [to_dict(s) for s in yc.compute_signals(TRENDS, "2025-12")] == [
        to_dict(s) for s in yc.compute_signals(TRENDS, "2025-12")
    ]


@pytest.mark.parametrize("bad", ["2024", "24-06", "2024-13", "juin 2024"])
def test_invalid_cutoff(bad):
    with pytest.raises(ValueError):
        yc.compute_signals(TRENDS, bad)
