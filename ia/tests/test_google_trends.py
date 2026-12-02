"""Tests of the Google Trends signal, written from docs/data/pipeline/contrat.md (sections 0, 1 and 3).

Run from ia/: ../.venv/bin/python -m pytest tests/test_google_trends.py
"""

from __future__ import annotations

import json
import re
import shutil
from dataclasses import replace

import pytest

from pipeline.common import DATA
from pipeline.contract import DISPLAY_SOURCE, REFERENCE_MONTH, SOURCE_FAMILY, TRENDS, Signal, to_dict
from pipeline.signals.google_trends import compute_signals

CUTOFFS = ["2023-12", "2024-06", "2024-12", "2025-06", "2025-12"]
EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-➿]")


@pytest.fixture(scope="module")
def signals() -> list[Signal]:
    return compute_signals(TRENDS)


@pytest.fixture(scope="module")
def replays() -> dict[str, list[Signal]]:
    return {c: compute_signals(TRENDS, c) for c in CUTOFFS}


def check_signal(s: Signal, cutoff: str | None) -> None:
    assert s.source == "google_trends"
    assert s.family == SOURCE_FAMILY["google_trends"] == "attention"
    assert s.value in (-1, 0, 1)
    assert 0.0 <= s.confidence <= 1.0
    assert isinstance(s.rule, str) and s.rule
    assert s.reasons and all(isinstance(r, str) and r.strip() for r in s.reasons)
    assert any(ch.isdigit() for ch in s.reasons[0]), "the first reason carries a figure"
    for text in s.reasons + [e.title for e in s.evidence]:
        assert "\u2014" not in text, "no em dash on screen"
        assert not EMOJI.search(text), "no emoji on screen"
    assert s.months_since_peak is None or (isinstance(s.months_since_peak, int) and s.months_since_peak >= 0)
    assert s.cutoff == cutoff
    for e in s.evidence:
        assert e.title and e.source in DISPLAY_SOURCE.values()
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", e.date)
        assert e.date[:7] <= (cutoff or REFERENCE_MONTH), "evidence is not dated after the decision month"
        assert isinstance(e.reliability, int) and 0 <= e.reliability <= 100
        assert e.status in ("Retenu", "À confirmer")
        assert e.url is None or e.url.startswith("https://")
    json.dumps(to_dict(s), allow_nan=False)  # JSON-ready for the export


def test_one_signal_per_trend(signals):
    assert len(signals) == len(TRENDS)
    assert [s.trend for s in signals] == [t.id for t in TRENDS]


def test_signal_fields_follow_the_contract(signals, replays):
    for s in signals:
        check_signal(s, None)
    for cutoff, sigs in replays.items():
        assert [s.trend for s in sigs] == [t.id for t in TRENDS]
        for s in sigs:
            check_signal(s, cutoff)


def test_a_source_without_data_still_answers():
    missing = replace(TRENDS[0], id="introuvable", gtrends_file="introuvable.csv")
    (s,) = compute_signals([missing])
    check_signal(s, None)
    assert s.value == 0 and s.confidence == 0 and s.reasons
    (early,) = compute_signals([TRENDS[0]], cutoff="2015-01")  # before the export starts
    check_signal(early, "2015-01")
    assert early.value == 0 and early.confidence == 0


def test_eclair_rule_means_to_confirm(replays):
    """Team decision of 2026-12-02: Valentin's "eclair" rule gives 0 (to confirm), never -1."""
    eclairs = [s for sigs in replays.values() for s in sigs if s.rule == "eclair"]
    assert eclairs, "the replay dates contain at least one flash rise"
    assert all(s.value == 0 for s in eclairs)


def test_no_confidence_means_no_value(signals, replays):
    for s in signals + [s for sigs in replays.values() for s in sigs]:
        if s.confidence == 0:
            assert s.value == 0


def test_cutoff_reads_nothing_after_the_decision_month(tmp_path):
    """Change every week after the cutoff in a copy of the exports: the signals must not move."""
    cutoff = "2024-06"
    for f in (DATA / "google_trends").glob("*.csv"):
        lines = f.read_text(encoding="utf-8-sig").splitlines()
        out = [lines[0]]
        for line in lines[1:]:
            week, value, partial = line.split(";")
            if week[:7] > cutoff:
                value = str(100 - int(value))  # a very different future
            out.append(";".join([week, value, partial]))
        (tmp_path / f.name).write_text("\n".join(out) + "\n", encoding="utf-8")
    original = compute_signals(TRENDS, cutoff)
    changed = compute_signals(TRENDS, cutoff, data_dir=tmp_path)
    assert [to_dict(s) for s in changed] == [to_dict(s) for s in original]
    # and the future change does show without a cutoff (the copy really differs)
    now_changed = [to_dict(s) for s in compute_signals(TRENDS, data_dir=tmp_path)]
    assert now_changed != [to_dict(s) for s in compute_signals(TRENDS)]


def test_same_input_same_signals(signals):
    assert [to_dict(s) for s in compute_signals(TRENDS)] == [to_dict(s) for s in signals]


def test_copy_of_the_data_gives_the_same_signals(tmp_path, signals):
    shutil.copytree(DATA / "google_trends", tmp_path / "gt")
    assert [to_dict(s) for s in compute_signals(TRENDS, data_dir=tmp_path / "gt")] == [to_dict(s) for s in signals]


def test_after_the_fact_matches_the_hypothesis(signals):
    """Regression check of Valentin's known result (10 out of 10 after the fact, tuned on these same cases)."""
    expected = {t.id: (1 if t.expected == "durable" else -1) for t in TRENDS}
    assert {s.trend: s.value for s in signals} == expected
