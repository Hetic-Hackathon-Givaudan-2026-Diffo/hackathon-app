"""Cross (pipeline 1): the six source signals of a trend become one verdict (durable, a-confirmer, buzz).

Implements docs/data/pipeline/contrat.md, section 4. Every setting comes from contract.py (WEIGHTS, THRESHOLD, MIN_COVERAGE,
RECENT_PEAK_MONTHS, PEAK_FACTOR); the team doc is docs/data/pipeline/croisement.md.

Origin: Valentin's weighted scoring over four sources (docs/data/pipeline/sources-equipe/valentin/scoring.py), adapted by the team.
Kept from Valentin:
- a missing source keeps its nominal weight in the denominator: it "does not know", so the less we know, the closer
  the score gets to 0 (his VALEUR_ABSENTE idea, written here with values -1/0/+1 instead of 0..1);
- confidence = agreement x coverage (his combiner());
- his "remove one source" robustness test (robustesse()), reused as "what would change the verdict".
Changed by the team (contract section 4): three verdicts instead of two, six signals in two families (attention,
content), weights v1.1 validated by Valentin on 2026-12-02, a peak-recency factor on attention curves, and a
"durable" verdict that needs a +1 signal in both families.

Reading choices where the contract is silent (all documented in docs/data/pipeline/croisement.md):
- "a +1 signal" (two-families rule) means value +1 with confidence > 0: a confidence of 0 means the source could say
  nothing (contract section 3);
- "without a source" (what would change) means its signal is removed and the source becomes absent, so it keeps its
  weight in the denominator, exactly like a missing source (rule 3). Valentin removed the weight too;
- when the score is exactly 0, no signal has its sign: agreement is 0 if some signal is non-zero;
- when the forecast of a trend is missing: phase "emergence" if the verdict is "a-confirmer", else "maturite";
  curve None, momentum 0, growth_yoy 1.0;
- comparisons with THRESHOLD and MIN_COVERAGE tolerate float noise (1e-9); outputs are rounded to 4 decimals.

The verdict never reads Trend.expected (an evaluation-only hypothesis). The output is deterministic.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path

from .common import OUTPUTS, read_json, write_json
from .contract import (
    MIN_COVERAGE,
    PEAK_FACTOR,
    RECENT_PEAK_MONTHS,
    SOURCE_FAMILY,
    SOURCE_LABEL,
    SOURCES,
    THRESHOLD,
    WEIGHTS,
    Curve,
    Evidence,
    Forecast,
    Signal,
    Trend,
    TrendVerdict,
    WhyLine,
)

log = logging.getLogger(__name__)

VERDICT_FR = {"durable": "durable", "a-confirmer": "à confirmer", "buzz": "buzz"}  # screen words
MISSING_REASON = "pas de signal"  # why line of a source that sent nothing for this trend
EMPTY_REASON = "la source n'a pas donné de raison"  # should not happen: the contract asks for one reason at least
HOLDS_SENTENCE = "Le verdict tient sans chacune des sources : en retirer une seule, quelle qu'elle soit, ne le change pas."
MAX_EVIDENCE = 6
EPS = 1e-9  # float noise tolerance for the threshold comparisons
DECIMALS = 4
VERDICTS_PATH = OUTPUTS / "cross" / "verdicts.json"

# Defaults when a trend has no forecast (documented in docs/data/pipeline/croisement.md)
NO_FORECAST_PHASE = {"a-confirmer": "emergence", "durable": "maturite", "buzz": "maturite"}
NO_FORECAST_MOMENTUM = 0.0
NO_FORECAST_GROWTH = 1.0


@dataclass
class Scoring:
    """Rules 2 to 5 of contract section 4, for one trend."""

    score: float  # -1..1, not rounded
    coverage: float  # 0..1
    agreement: float  # 0..1
    confidence: float  # agreement x coverage
    effective: dict[str, float]  # effective weight of each present source


def _sign(x: float) -> int:
    if x > EPS:
        return 1
    if x < -EPS:
        return -1
    return 0


def peak_factor(signal: Signal) -> float:
    """PEAK_FACTOR for an attention signal whose peak is less than RECENT_PEAK_MONTHS old, else 1 (rule 2)."""
    recent = signal.months_since_peak is not None and signal.months_since_peak < RECENT_PEAK_MONTHS
    return PEAK_FACTOR if SOURCE_FAMILY[signal.source] == "attention" and recent else 1.0


def effective_weight(signal: Signal) -> float:
    """Nominal weight x confidence x peak factor (rule 2)."""
    return WEIGHTS[signal.source] * signal.confidence * peak_factor(signal)


def score_signals(by_source: dict[str, Signal]) -> Scoring:
    """Score, coverage, agreement and confidence of one trend (rules 3 to 5). `by_source`: at most one signal per source."""
    total = sum(WEIGHTS.values())
    effective = {s: effective_weight(sig) for s, sig in by_source.items()}
    score = sum(effective[s] * sig.value for s, sig in by_source.items()) / total  # absent sources stay in `total`
    coverage = sum(WEIGHTS[s] for s, sig in by_source.items() if sig.confidence > 0) / total
    direction = _sign(score)
    nonzero = sum(effective[s] for s, sig in by_source.items() if sig.value != 0)
    agreeing = sum(effective[s] for s, sig in by_source.items() if sig.value != 0 and _sign(sig.value) == direction)
    agreement = agreeing / nonzero if nonzero > EPS else 1.0
    return Scoring(score, coverage, agreement, agreement * coverage, effective)


def has_plus_one(by_source: dict[str, Signal], family: str) -> bool:
    """At least one +1 signal (with confidence > 0) in this family."""
    return any(sig.value == 1 and sig.confidence > 0 and SOURCE_FAMILY[s] == family for s, sig in by_source.items())


def decide(scoring: Scoring, by_source: dict[str, Signal], threshold: float = THRESHOLD,
           min_coverage: float = MIN_COVERAGE) -> str:  # fmt: skip
    """The three-verdict rule (rule 6). Only the evaluation passes another threshold (sensitivity report)."""
    covered = scoring.coverage >= min_coverage - EPS
    if (scoring.score >= threshold - EPS and covered
            and has_plus_one(by_source, "attention") and has_plus_one(by_source, "content")):  # fmt: skip
        return "durable"
    if scoring.score <= -threshold + EPS and covered:
        return "buzz"
    return "a-confirmer"


def verdict_of(by_source: dict[str, Signal], threshold: float = THRESHOLD) -> str:
    return decide(score_signals(by_source), by_source, threshold)


# ---------------------------------------------------------------- Input cleaning


def _clean(signal: Signal) -> Signal:
    """Family always from SOURCE_FAMILY, value in -1/0/+1, confidence in 0..1 (warn when a source strays)."""
    family = SOURCE_FAMILY[signal.source]
    value = _sign(signal.value)
    confidence = min(1.0, max(0.0, float(signal.confidence or 0.0)))
    if signal.family != family or value != signal.value or confidence != signal.confidence:
        log.warning("Signal %s/%s out of contract (family=%r value=%r confidence=%r): normalised",
                    signal.trend, signal.source, signal.family, signal.value, signal.confidence)  # fmt: skip
        return Signal(signal.trend, signal.source, family, value, confidence, signal.rule, list(signal.reasons),
                      dict(signal.measures), list(signal.evidence), signal.months_since_peak, signal.cutoff)  # fmt: skip
    return signal


def group_signals(signals: list[Signal], trend_ids: list[str]) -> dict[str, dict[str, Signal]]:
    """{trend: {source: signal}}. Unknown sources are dropped; a duplicate keeps the highest confidence (first on a tie)."""
    known = set(trend_ids)
    out: dict[str, dict[str, Signal]] = {t: {} for t in trend_ids}
    for sig in signals:
        if sig.source not in WEIGHTS:
            log.warning("Signal with unknown source %r for trend %r: ignored", sig.source, sig.trend)
            continue
        if sig.trend not in known:
            log.info("Signal for trend %r not in the list of trends: ignored", sig.trend)
            continue
        sig = _clean(sig)
        kept = out[sig.trend].get(sig.source)
        if kept is not None:
            winner, loser = (sig, kept) if sig.confidence > kept.confidence else (kept, sig)
            log.warning("Several %s signals for trend %s: keeping the one with confidence %.3f, dropping %.3f",
                        sig.source, sig.trend, winner.confidence, loser.confidence)  # fmt: skip
            sig = winner
        out[sig.trend][sig.source] = sig
    return {t: {s: by[s] for s in SOURCES if s in by} for t, by in out.items()}  # SOURCES order


# ---------------------------------------------------------------- Explanations (rules 7 to 9)


def why_lines(by_source: dict[str, Signal], scoring: Scoring) -> list[WhyLine]:
    """One line per source of the contract, present or not (rule 7)."""
    lines = []
    for s in SOURCES:
        sig = by_source.get(s)
        if sig is None:
            lines.append(WhyLine(s, SOURCE_LABEL[s], SOURCE_FAMILY[s], 0, WEIGHTS[s], 0.0, 0.0, MISSING_REASON))
            continue
        reason = next((r for r in sig.reasons if r and r.strip()), EMPTY_REASON)
        lines.append(WhyLine(s, SOURCE_LABEL[s], SOURCE_FAMILY[s], sig.value, WEIGHTS[s],
                             round(scoring.effective[s], DECIMALS), round(sig.confidence, DECIMALS), reason))  # fmt: skip
    return lines


def what_would_change(by_source: dict[str, Signal], verdict: str) -> list[str]:
    """Each source removed in turn (it becomes absent): one sentence per source that flips the verdict (rule 8)."""
    out = []
    for s in SOURCES:
        if s not in by_source:
            continue  # already absent: removing it changes nothing
        without = {k: v for k, v in by_source.items() if k != s}
        other = verdict_of(without)
        if other != verdict:
            out.append(f"Sans {SOURCE_LABEL[s]}, le verdict passerait à {VERDICT_FR[other]}.")
    return out or [HOLDS_SENTENCE]


def _evidence_key(e: Evidence) -> tuple:
    return (e.title, e.source, e.date, e.url)


def select_evidence(by_source: dict[str, Signal], scoring: Scoring, verdict: str) -> list[Evidence]:
    """Up to MAX_EVIDENCE, at least one per present source, then priority to the signals that go the verdict's way (rule 9).

    "The verdict's way": +1 for durable, -1 for buzz, the sign of the score for a-confirmer. Sources are ranked: agreeing,
    then value 0, then contrary; inside a rank, by effective weight, then contract order. Inside a signal, evidence
    by reliability (the source's order on a tie). Signals of confidence 0 ("does not know") give no evidence.
    """
    direction = {"durable": 1, "buzz": -1}.get(verdict, _sign(scoring.score))

    def rank(s: str) -> tuple:
        v = by_source[s].value
        agree = 0 if (direction != 0 and v == direction) else (1 if v == 0 or direction == 0 else 2)
        return (agree, -scoring.effective[s], SOURCES.index(s))

    present = sorted((s for s, sig in by_source.items() if sig.confidence > 0 and sig.evidence), key=rank)
    pools = {s: sorted(by_source[s].evidence, key=lambda e: -e.reliability) for s in present}  # stable sort
    seen: set = set()
    picked: dict[str, list[Evidence]] = {s: [] for s in present}

    def take(s: str) -> bool:
        while pools[s]:
            e = pools[s].pop(0)
            if _evidence_key(e) not in seen:
                seen.add(_evidence_key(e))
                picked[s].append(e)
                return True
        return False

    count = 0
    for s in present:  # at least one per present source
        if count < MAX_EVIDENCE and take(s):
            count += 1
    for s in present:  # then fill, best-ranked sources first
        while count < MAX_EVIDENCE and take(s):
            count += 1
    return [e for s in present for e in picked[s]]


# ---------------------------------------------------------------- Verdicts


def judge(trend: Trend, by_source: dict[str, Signal], forecast: Forecast | None) -> TrendVerdict:
    """The verdict of one trend from its signals (at most one per source) and its forecast."""
    scoring = score_signals(by_source)
    verdict = decide(scoring, by_source)
    if forecast is not None:
        phase, curve, momentum, growth = forecast.phase, forecast.curve, forecast.momentum, forecast.growth_yoy
    else:
        phase, curve = NO_FORECAST_PHASE[verdict], None
        momentum, growth = NO_FORECAST_MOMENTUM, NO_FORECAST_GROWTH
    cutoff = next((sig.cutoff for sig in by_source.values() if sig.cutoff), None)
    if cutoff is None and forecast is not None:
        cutoff = forecast.cutoff
    return TrendVerdict(
        trend=trend.id,
        name=trend.name,
        verdict=verdict,
        score=round(scoring.score, DECIMALS),
        confidence=round(scoring.confidence, DECIMALS),
        coverage=round(scoring.coverage, DECIMALS),
        phase=phase,
        why=why_lines(by_source, scoring),
        what_would_change=what_would_change(by_source, verdict),
        evidence=select_evidence(by_source, scoring, verdict),
        curve=curve,
        momentum=momentum,
        growth_yoy=growth,
        signals=list(by_source.values()),
        cutoff=cutoff,
    )


def cross(signals: list[Signal], forecasts: dict[str, Forecast], trends: list[Trend]) -> list[TrendVerdict]:
    """One TrendVerdict per trend, in the order of `trends` (contract section 4)."""
    grouped = group_signals(signals, [t.id for t in trends])
    forecasts = forecasts or {}
    missing = [t.id for t in trends if t.id not in forecasts]
    if missing:
        log.warning("No forecast for %s: default phase, no curve", ", ".join(missing))
    return [judge(t, grouped[t.id], forecasts.get(t.id)) for t in trends]


# ---------------------------------------------------------------- Files


def write_verdicts(verdicts: list[TrendVerdict], path: Path | None = None) -> Path:
    """Write the verdicts (a JSON list of TrendVerdict) to sorties/cross/verdicts.json, or to `path`."""
    return write_json(path or VERDICTS_PATH, verdicts)


def _evidence_from(d: dict) -> Evidence:
    return Evidence(**d)


def _signal_from(d: dict) -> Signal:
    d = dict(d)
    d["evidence"] = [_evidence_from(e) for e in d.get("evidence", [])]
    return Signal(**d)


def load_verdicts(path: Path | None = None) -> list[TrendVerdict]:
    """Read back a file written by write_verdicts() (dataclasses rebuilt)."""
    out = []
    for d in read_json(path or VERDICTS_PATH):
        d = dict(d)
        d["why"] = [WhyLine(**w) for w in d["why"]]
        d["evidence"] = [_evidence_from(e) for e in d["evidence"]]
        d["curve"] = Curve(**d["curve"]) if d.get("curve") else None
        d["signals"] = [_signal_from(s) for s in d["signals"]]
        out.append(TrendVerdict(**d))
    return out
