"""Tests of the cross brick (pipeline.cross), on synthetic signals built here (docs/data/pipeline/contrat.md, section 4)."""

from __future__ import annotations

import logging
import random
from dataclasses import replace

import pytest

from pipeline import cross as C
from pipeline.contract import (
    MIN_COVERAGE,
    PEAK_FACTOR,
    RECENT_PEAK_MONTHS,
    SOURCE_FAMILY,
    SOURCE_LABEL,
    SOURCES,
    THRESHOLD,
    TRENDS,
    WEIGHTS,
    Curve,
    Evidence,
    Forecast,
    Signal,
    Trend,
    to_dict,
)

ATTENTION = [s for s in SOURCES if SOURCE_FAMILY[s] == "attention"]
CONTENT = [s for s in SOURCES if SOURCE_FAMILY[s] == "content"]
TREND = Trend("t1", "Tendance test", "t1.csv", "t1", "t1", r"t1", "t1", "durable")
DISPLAY = {"google_trends": "Google Trends", "gdelt_curve": "GDELT", "youtube_curve": "YouTube",
           "gdelt_content": "GDELT", "youtube_vocabulary": "YouTube", "youtube_negative": "YouTube"}  # fmt: skip


def ev(source: str, i: int, reliability: int = 80) -> Evidence:
    return Evidence(f"Preuve {source} {i}", DISPLAY[source], f"2026-0{1 + i % 9}-01", reliability,
                    url=f"https://example.org/{source}/{i}")  # fmt: skip


def sig(source: str, value: int, confidence: float = 1.0, trend: str = "t1", peak: int | None = None,
        n_evidence: int = 2, cutoff: str | None = None) -> Signal:  # fmt: skip
    return Signal(trend, source, SOURCE_FAMILY[source], value, confidence, "regle_test",
                  [f"raison {source} : valeur {value}, 42 %"], {"x": 1},
                  [ev(source, i, 90 - i) for i in range(n_evidence)], peak, cutoff)  # fmt: skip


def all_six(value: int, confidence: float = 1.0, **kw) -> list[Signal]:
    return [sig(s, value, confidence, **kw) for s in SOURCES]


def one(signals: list[Signal], forecasts: dict | None = None, trend: Trend = TREND):
    return C.cross(signals, forecasts or {}, [trend])[0]


def forecast(trend: str = "t1", phase: str = "croissance") -> Forecast:
    curve = Curve([f"2026-{m:02d}" for m in range(1, 13)], [10.0] * 12, [11.0] * 6, [9.0] * 6, [13.0] * 6)
    return Forecast(trend, phase, "Tendance montante", curve, 0.4, 1.8, {"mae": 3.0, "coverage80": 0.8})


# ---------------------------------------------------------------- Settings


def test_weights_sum_to_one_and_cover_the_six_sources():
    assert sum(WEIGHTS.values()) == pytest.approx(1.0)
    assert set(WEIGHTS) == set(SOURCES) and len(SOURCES) == 6
    assert set(ATTENTION) == {"google_trends", "gdelt_curve", "youtube_curve"}


# ---------------------------------------------------------------- Verdict rule


def test_all_plus_one_is_durable_with_confidence_one():
    v = one(all_six(1))
    assert v.verdict == "durable"
    assert v.score == pytest.approx(1.0)
    assert v.coverage == pytest.approx(1.0)
    assert v.confidence == pytest.approx(1.0)


def test_all_minus_one_is_buzz():
    v = one(all_six(-1))
    assert v.verdict == "buzz"
    assert v.score == pytest.approx(-1.0)
    assert v.confidence == pytest.approx(1.0)


def test_only_attention_at_plus_one_is_not_durable():
    v = one([sig(s, 1) for s in ATTENTION])  # score 0.55, coverage 0.55: only the two-families rule blocks it
    assert v.score >= THRESHOLD and v.coverage >= MIN_COVERAGE
    assert v.verdict != "durable"
    assert v.verdict == "a-confirmer"


def test_only_content_at_plus_one_is_not_durable():
    v = one([sig(s, 1) for s in CONTENT])
    assert v.score >= THRESHOLD and v.coverage >= MIN_COVERAGE
    assert v.verdict == "a-confirmer"


def test_durable_needs_a_plus_one_with_confidence_in_each_family():
    signals = [sig(s, 1) for s in ATTENTION] + [sig("gdelt_content", 1, confidence=0.0)]
    assert one(signals).verdict == "a-confirmer"  # a +1 at confidence 0 "does not know"
    signals[-1] = sig("youtube_negative", 1, confidence=0.5)
    assert one(signals).verdict == "durable"


def test_coverage_below_minimum_is_a_confirmer():
    v = one([sig("google_trends", -1)])  # score -0.30 passes the threshold, coverage 0.30 does not
    assert v.score <= -THRESHOLD
    assert v.coverage < MIN_COVERAGE
    assert v.verdict == "a-confirmer"
    v = one([sig("google_trends", -1), sig("gdelt_content", -1)])  # coverage 0.55
    assert v.verdict == "buzz"


def test_small_score_is_a_confirmer():
    v = one([sig("google_trends", 1), sig("gdelt_curve", -1), sig("gdelt_content", 1), sig("youtube_vocabulary", -1)])
    assert abs(v.score) < THRESHOLD
    assert v.verdict == "a-confirmer"


def test_threshold_is_inclusive():
    # 0.30 + 0.20 - 0.25 = 0.25 exactly (float noise must not move it below)
    signals = [sig("google_trends", -1), sig("gdelt_curve", -1), sig("gdelt_content", 1)]
    assert C.score_signals({s.source: s for s in signals}).score == pytest.approx(-0.25)
    assert one(signals).verdict == "buzz"


def test_durable_threshold_is_inclusive():
    # 0.30 + 0.12 + 0.08 - 0.25 = 0.25 exactly, with a +1 in each family
    signals = [sig("google_trends", 1), sig("youtube_vocabulary", 1), sig("youtube_negative", 1), sig("gdelt_content", -1)]
    assert C.score_signals({s.source: s for s in signals}).score == pytest.approx(THRESHOLD)
    assert one(signals).verdict == "durable"


def test_min_coverage_is_inclusive():
    # 0.20 + 0.12 + 0.08 = 0.40 = MIN_COVERAGE exactly
    v = one([sig("gdelt_curve", -1), sig("youtube_vocabulary", -1), sig("youtube_negative", -1)])
    assert v.coverage == pytest.approx(MIN_COVERAGE)
    assert v.verdict == "buzz"


def test_no_signal_at_all():
    v = one([])
    assert v.verdict == "a-confirmer"
    assert v.score == 0 and v.coverage == 0 and v.confidence == 0
    assert len(v.why) == 6 and all(w.reason == C.MISSING_REASON for w in v.why)
    assert v.what_would_change == [C.HOLDS_SENTENCE]
    assert v.evidence == []


# ---------------------------------------------------------------- Formulas


def test_hand_computed_example():
    signals = [
        sig("google_trends", 1, 0.8, peak=30),
        sig("gdelt_curve", 1, 1.0, peak=6),  # recent peak: halved
        sig("youtube_curve", -1, 0.5, peak=2),  # recent peak: halved
        sig("gdelt_content", 0, 0.0),
        sig("youtube_vocabulary", 1, 0.6),
    ]  # youtube_negative missing
    v = one(signals)
    eff = {"google_trends": 0.30 * 0.8, "gdelt_curve": 0.20 * 1.0 * 0.5, "youtube_curve": 0.05 * 0.5 * 0.5,
           "gdelt_content": 0.0, "youtube_vocabulary": 0.12 * 0.6}  # fmt: skip
    score = eff["google_trends"] + eff["gdelt_curve"] - eff["youtube_curve"] + eff["youtube_vocabulary"]
    coverage = 0.30 + 0.20 + 0.05 + 0.12
    agreement = (eff["google_trends"] + eff["gdelt_curve"] + eff["youtube_vocabulary"]) / (
        eff["google_trends"] + eff["gdelt_curve"] + eff["youtube_curve"] + eff["youtube_vocabulary"])
    assert v.score == pytest.approx(score, abs=1e-4)
    assert v.coverage == pytest.approx(coverage, abs=1e-4)
    assert v.confidence == pytest.approx(agreement * coverage, abs=1e-4)
    assert v.verdict == "durable"
    by = {w.source: w for w in v.why}
    for s, e in eff.items():
        assert by[s].effective_weight == pytest.approx(e, abs=1e-4)
        assert by[s].weight == WEIGHTS[s]
    assert by["youtube_negative"].effective_weight == 0 and by["youtube_negative"].reason == C.MISSING_REASON


def test_score_and_confidence_stay_in_bounds():
    rng = random.Random(7)
    for _ in range(500):
        signals = [sig(s, rng.choice([-1, 0, 1]), rng.choice([0.0, rng.random(), 1.0]),
                       peak=rng.choice([None, 0, 5, 11, 12, 40])) for s in SOURCES if rng.random() < 0.8]  # fmt: skip
        v = one(signals)
        assert -1 <= v.score <= 1
        assert 0 <= v.coverage <= 1
        assert 0 <= v.confidence <= 1
        assert v.verdict in ("durable", "a-confirmer", "buzz")


def test_peak_factor_only_on_attention_signals_with_recent_peak():
    for s in ATTENTION:
        assert C.peak_factor(sig(s, 1, peak=RECENT_PEAK_MONTHS - 1)) == PEAK_FACTOR
        assert C.peak_factor(sig(s, 1, peak=0)) == PEAK_FACTOR
        assert C.peak_factor(sig(s, 1, peak=RECENT_PEAK_MONTHS)) == 1.0
        assert C.peak_factor(sig(s, 1, peak=None)) == 1.0
    for s in CONTENT:
        assert C.peak_factor(sig(s, 1, peak=3)) == 1.0
    recent = one([sig("google_trends", 1, peak=3)])
    old = one([sig("google_trends", 1, peak=24)])
    assert recent.score == pytest.approx(0.30 * PEAK_FACTOR)
    assert old.score == pytest.approx(0.30)
    content = one([sig("gdelt_content", 1, peak=3)])
    assert content.score == pytest.approx(0.25)


def test_missing_sources_keep_their_weight_in_the_denominator():
    v = one([sig("google_trends", 1)])
    assert v.score == pytest.approx(0.30)  # not 1.0: the five others "do not know"
    v = one([sig("google_trends", 1), sig("gdelt_content", 0, 0.0)])
    assert v.score == pytest.approx(0.30)  # a source at confidence 0 counts like a missing one
    assert v.coverage == pytest.approx(0.30)


def test_agreement_when_nothing_is_decided_is_one():
    v = one([sig("google_trends", 0, 1.0), sig("gdelt_content", 0, 1.0)])
    assert v.score == 0
    assert v.coverage == pytest.approx(0.55)
    assert v.confidence == pytest.approx(0.55)  # agreement 1 x coverage


def test_agreement_lowers_confidence_when_sources_disagree():
    agree = one(all_six(1))
    split = one([sig(s, 1) for s in SOURCES[:-1]] + [sig("youtube_negative", -1)])
    assert split.confidence < agree.confidence
    assert split.confidence == pytest.approx((1 - 0.08) / 1.0 * 1.0, abs=1e-4)


# ---------------------------------------------------------------- Why, what would change, evidence


def test_why_has_six_lines_in_contract_order_even_with_absent_sources():
    v = one([sig("gdelt_content", 1)])
    assert [w.source for w in v.why] == SOURCES
    assert [w.label for w in v.why] == [SOURCE_LABEL[s] for s in SOURCES]
    assert [w.family for w in v.why] == [SOURCE_FAMILY[s] for s in SOURCES]
    assert v.why[3].reason.startswith("raison gdelt_content")
    assert sum(w.reason == "pas de signal" for w in v.why) == 5


def test_what_would_change_is_never_empty():
    for signals in (all_six(1), all_six(-1), [], [sig("google_trends", 1)], all_six(0)):
        assert one(signals).what_would_change


def test_what_would_change_names_the_source_that_flips_the_verdict():
    # buzz only thanks to google_trends: without it, coverage and score fall
    v = one([sig("google_trends", -1), sig("gdelt_content", -1)])
    assert v.verdict == "buzz"
    assert "Sans Recherches Google (courbe), le verdict passerait à à confirmer." in v.what_would_change
    assert "Sans Presse mondiale (ce que disent les articles), le verdict passerait à à confirmer." in v.what_would_change
    # all six agree: no single source flips it
    assert one(all_six(1)).what_would_change == [C.HOLDS_SENTENCE]


def test_what_would_change_can_point_to_a_stronger_verdict():
    # score -0.13 (a-confirmer); without the contrary article signal, -0.38 with coverage 0.58: buzz
    v = one([sig("google_trends", -1), sig("gdelt_curve", 0), sig("gdelt_content", 1), sig("youtube_negative", -1)])
    assert v.verdict == "a-confirmer"
    assert v.what_would_change == ["Sans Presse mondiale (ce que disent les articles), le verdict passerait à buzz."]


def test_evidence_at_most_six_one_per_present_source_agreeing_first():
    signals = [sig(s, 1, n_evidence=4) for s in SOURCES[:-1]] + [sig("youtube_negative", -1, n_evidence=4)]
    v = one(signals)
    assert v.verdict == "durable"
    assert len(v.evidence) <= 6
    assert len(v.evidence) == 6
    titles = [e.title for e in v.evidence]
    for s in SOURCES:  # six present sources, six evidence: one each
        assert sum(t.startswith(f"Preuve {s} ") for t in titles) == 1
    assert titles[-1].startswith("Preuve youtube_negative")  # the contrary source comes last


def test_evidence_fills_from_agreeing_sources_first():
    signals = [sig("google_trends", 1, n_evidence=5), sig("gdelt_content", 1, n_evidence=5),
               sig("youtube_negative", -1, 0.5, n_evidence=5)]  # fmt: skip
    v = one(signals)
    assert v.verdict == "durable"
    titles = [e.title for e in v.evidence]
    assert len(titles) == 6
    assert sum(t.startswith("Preuve youtube_negative") for t in titles) == 1  # only its guaranteed one
    assert sum(t.startswith("Preuve google_trends") for t in titles) == 4  # highest effective weight fills first
    assert titles[0] == "Preuve google_trends 0"  # best reliability first


def test_evidence_skips_sources_that_do_not_know_and_duplicates():
    dup = sig("gdelt_curve", -1, n_evidence=1)
    dup.evidence = dup.evidence * 3
    v = one([sig("google_trends", -1, n_evidence=0), dup, sig("gdelt_content", 0, 0.0, n_evidence=3)])
    assert [e.title for e in v.evidence] == ["Preuve gdelt_curve 0"]


# ---------------------------------------------------------------- Forecast fields


def test_phase_curve_momentum_from_the_forecast():
    f = forecast(phase="declin")
    v = one(all_six(1), {"t1": f})
    assert v.phase == "declin" and v.curve == f.curve and v.momentum == 0.4 and v.growth_yoy == 1.8


def test_missing_forecast_defaults():
    v = one(all_six(1))
    assert (v.phase, v.curve, v.momentum, v.growth_yoy) == ("maturite", None, 0.0, 1.0)
    v = one([])
    assert v.verdict == "a-confirmer" and v.phase == "emergence"
    v = one(all_six(-1))
    assert v.phase == "maturite"


# ---------------------------------------------------------------- Robustness of the input


def test_duplicate_signals_keep_the_highest_confidence_and_warn(caplog):
    signals = all_six(1) + [sig("google_trends", -1, 0.4)]
    with caplog.at_level(logging.WARNING, logger="pipeline.cross"):
        v = one(signals)
    assert v.verdict == "durable"
    assert {w.source: w.value for w in v.why}["google_trends"] == 1
    assert any("Several google_trends signals" in r.message for r in caplog.records)
    signals = [sig("google_trends", -1, 0.4), sig("google_trends", 1, 0.9)]
    with caplog.at_level(logging.WARNING, logger="pipeline.cross"):
        v = one(signals)
    assert {w.source: w.value for w in v.why}["google_trends"] == 1
    assert len(v.signals) == 1


def test_signals_of_other_trends_and_unknown_sources_are_ignored():
    other = sig("google_trends", -1, trend="autre")
    unknown = replace(sig("google_trends", -1), source="tiktok")
    v = one(all_six(1) + [other, unknown])
    assert v.verdict == "durable" and len(v.signals) == 6


def test_one_verdict_per_trend_in_input_order():
    trends = TRENDS[:4]
    signals = [sig(s, 1 if i % 2 else -1, trend=t.id) for i, t in enumerate(trends) for s in SOURCES]
    out = C.cross(signals, {}, trends)
    assert [v.trend for v in out] == [t.id for t in trends]
    assert [v.name for v in out] == [t.name for t in trends]
    assert [v.verdict for v in out] == ["buzz", "durable", "buzz", "durable"]


def test_cutoff_is_carried():
    v = one(all_six(1, cutoff="2024-06"))
    assert v.cutoff == "2024-06"


# ---------------------------------------------------------------- Determinism and independence from `expected`


def _bundle(rng: random.Random) -> list[Signal]:
    out = []
    for t in TRENDS:
        for s in SOURCES:
            if rng.random() < 0.85:
                out.append(sig(s, rng.choice([-1, 0, 1]), round(rng.random(), 3), trend=t.id,
                               peak=rng.choice([None, 3, 30]), n_evidence=rng.randint(0, 3)))  # fmt: skip
    return out


def test_deterministic_output():
    signals = _bundle(random.Random(11))
    a = [to_dict(v) for v in C.cross(signals, {}, TRENDS)]
    b = [to_dict(v) for v in C.cross(signals, {}, TRENDS)]
    assert a == b
    shuffled = list(signals)
    random.Random(3).shuffle(shuffled)
    c = [to_dict(v) for v in C.cross(shuffled, {}, TRENDS)]
    assert a == c  # no duplicates: the input order does not matter


def test_expected_never_influences_the_verdict():
    signals = _bundle(random.Random(5))
    flipped = [replace(t, expected="buzz" if t.expected == "durable" else "durable") for t in TRENDS]
    a = [to_dict(v) for v in C.cross(signals, {}, TRENDS)]
    b = [to_dict(v) for v in C.cross(signals, {}, flipped)]
    assert a == b


def test_write_and_load_verdicts(tmp_path):
    verdicts = C.cross(_bundle(random.Random(9)), {"matcha": forecast("matcha")}, TRENDS)
    path = C.write_verdicts(verdicts, tmp_path / "verdicts.json")
    back = C.load_verdicts(path)
    assert [to_dict(v) for v in back] == [to_dict(v) for v in verdicts]


# ---------------------------------------------------------------- Evaluation measures (pipeline.evaluate)


def test_evaluation_tally_and_ablation_on_synthetic_signals():
    from pipeline import evaluate as E

    trends = TRENDS[:2]  # matcha (expected durable), hojicha (expected durable)
    signals = all_six(1, trend="matcha") + [sig("google_trends", -1, trend="hojicha")]
    r = E.evaluate_cutoff(signals, {}, trends)
    assert r["cross"] == {"n": 2, "correct": 1, "wrong": 0, "abstained": 1, "accuracy_decided": 1.0,
                          "share_correct": 0.5, "abstention_rate": 0.5}  # fmt: skip
    gt = r["sources"]["google_trends"]
    assert (gt["correct"], gt["wrong"], gt["abstained"]) == (1, 1, 0)
    assert r["sources"]["gdelt_content"]["abstained"] == 1  # hojicha has no signal: abstention
    assert r["ablation"]["youtube_curve"]["changed"] == {}
    assert r["sensitivity"]["0.25"]["verdicts"] == {"matcha": "durable", "hojicha": "a-confirmer"}
    assert [row["outcome"] for row in r["trends"]] == ["correct", "abstention"]


def test_evaluation_marks_a_crashing_module_and_goes_on():
    from types import SimpleNamespace

    from pipeline import evaluate as E

    def boom(trends, cutoff=None):
        raise RuntimeError("broken brick")

    ok = SimpleNamespace(compute_signals=lambda trends, cutoff=None: [sig("google_trends", 1, trend=t.id, cutoff=cutoff)
                                                                     for t in trends])  # fmt: skip
    signals, runs = E.run_signals({"bad": SimpleNamespace(compute_signals=boom), "good": ok}, "2024-06", TRENDS)
    assert runs["bad"]["status"] == "crashed" and "broken brick" in runs["bad"]["error"]
    assert runs["good"]["status"] == "ok" and runs["good"]["cutoff_mismatch"] == 0
    assert len(signals) == len(TRENDS)
