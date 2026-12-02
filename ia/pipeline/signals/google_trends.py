"""Google Trends signal: Valentin's curve rules (pipeline/courbes.py, rules v7) as one Signal per trend.

The rules themselves live in pipeline/courbes.py (Valentin's code, copied as is). This module only:
- loads data/google_trends/<trend.gtrends_file> as a monthly curve that stops at the decision month,
- runs Valentin's checks (controler), verdict and reliability (fiabilite),
- maps his verdict to the contract's value (+1 durable, -1 buzz, 0 to confirm).

Team decision (2026-12-02): Valentin's "eclair" rule (a peak less than 6 months old, after a fast rise from
under 30 % of the peak) gives value 0, "to confirm", not -1. His own reason text already says "à confirmer".
The mapping is done here, courbes.py is untouched. See docs/data/pipeline/google-trends.md.

Run from ia/:
    ../.venv/bin/python -m pipeline.signals.google_trends [--cutoff AAAA-MM] [--replay]
"""

from __future__ import annotations

import argparse
import calendar
import math
from pathlib import Path
from urllib.parse import quote

import pandas as pd

from .. import courbes
from ..common import DATA, visible_until
from ..contract import DISPLAY_SOURCE, SOURCE_FAMILY, TRENDS, Evidence, Signal, Trend, empty_signal

SOURCE = "google_trends"
GTRENDS_DIR = DATA / "google_trends"
EXPLORE_URL = "https://trends.google.com/trends/explore?date=today%205-y&q={q}"
REPLAY_DATES = ["2023-12", "2024-06", "2024-12", "2025-06", "2025-12"]

MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
             "novembre", "décembre"]  # fmt: skip


# ---------------------------------------------------------------- Loading


def search_term(trend: Trend) -> str:
    """The Google Trends search term, read from the export's file name (no term list is stored with the data)."""
    return Path(trend.gtrends_file).stem.replace("_", " ")


def load_monthly(trend: Trend, cutoff: str | None = None, data_dir: Path | None = None):
    """Valentin's monthly curve of the trend, cut at the decision month.

    Returns (curve, journal) where curve is courbes.charger's table (columns valeur, comble), or None when the
    file is missing or has no month up to the decision month. Raises ValueError for an unreadable file.
    The period ends at the decision month, so charger ignores every row after it (no look-ahead, not even
    through its neighbour checks or its interpolation). A week counts in the month of its first day, as in
    Valentin's code.
    """
    path = Path(data_dir or GTRENDS_DIR) / trend.gtrends_file
    if not path.exists():
        return None
    file_period = courbes.periode_auto([path])  # first and last month written in the file
    last = min(file_period[-1], pd.Period(visible_until(cutoff), freq="M"))
    if last < file_period[0]:
        return None
    return courbes.charger(path, courbes.periode(str(file_period[0]), str(last)))


def measures_of(serie: pd.Series) -> dict:
    """Valentin's measures M1 to M11, computed exactly as courbes.verdict does before classifying."""
    export_long = len(serie) >= courbes.FENETRE + courbes.MARGE_ABSOLU
    return courbes.mesurer(serie.iloc[-courbes.FENETRE :], export_long=export_long)


# ---------------------------------------------------------------- Mapping


def to_value(verdict: str, rule: str) -> int:
    """Valentin's verdict -> contract value. The "eclair" exception is the team decision of 2026-12-02."""
    if verdict == "durable":
        return 1
    if rule == "eclair":
        return 0  # a fresh flash rise is "to confirm", not yet a buzz
    return -1


def _pct(x: float) -> str:
    return f"{round(100 * x)} %"


def _month_fr(period_text: str) -> str:
    year, month = str(period_text)[:7].split("-")
    return f"{MONTHS_FR[int(month) - 1]} {year}"


def _times(x: float) -> str:
    return "plus de 100 fois" if math.isinf(x) else f"{x:.1f} fois".replace(".", ",")


def evidence_title(term: str, rule: str, m: dict | None, motifs: list[str] | None = None) -> str:
    """One French line with a figure, for the evidence list."""
    head = f"Recherches Google « {term} »"
    if motifs:
        return f"{head} : courbe écartée, {motifs[0]}"
    if rule == "croissance":
        return f"{head} : la dernière année est {_times(m['evolution'])} plus haute que la première"
    if rule == "retombee":
        return f"{head} : la dernière année ne garde que {_pct(m['tenue'])} de la meilleure année"
    if rule == "declin":
        return f"{head} : perte de {_pct(1 - m['evolution'])} entre la première et la dernière année"
    if rule == "eclair":
        return f"{head} : montée éclair, sommet en {_month_fr(m['sommet_mois'])}, à confirmer"
    if rule == "absolu":
        return f"{head} : jamais plus de {m['sommet']:.0f} sur 100 sur la période"
    if m["saisonnier"]:
        peak = _month_fr(m["sommet_mois"])
        return f"{head} : le pic de l'année écoulée atteint {_pct(m['garde'])} du sommet de {peak}"
    return f"{head} : les 3 derniers mois sont à {_pct(m['garde'])} du sommet de {_month_fr(m['sommet_mois'])}"


def _month_end(period) -> str:
    p = pd.Period(str(period), freq="M")
    return f"{p.year:04d}-{p.month:02d}-{calendar.monthrange(p.year, p.month)[1]:02d}"


def _evidence(trend: Trend, title: str, last_month, confidence: float, value: int) -> Evidence:
    return Evidence(
        title=title,
        source=DISPLAY_SOURCE["google_trends"],
        date=_month_end(last_month),
        reliability=round(confidence * 100),
        status="Retenu" if value != 0 else "À confirmer",
        url=EXPLORE_URL.format(q=quote(search_term(trend))),
    )


def _round(x, digits: int):
    """Round a measure; an infinite ratio (first year at 0) becomes None so the JSON stays valid."""
    if x is None or (isinstance(x, float) and (math.isinf(x) or math.isnan(x))):
        return None
    return round(float(x), digits)


# ---------------------------------------------------------------- Signal


def signal_for(trend: Trend, cutoff: str | None = None, data_dir: Path | None = None) -> Signal:
    """The Google Trends signal of one trend, as of the decision month (cutoff) or the last complete month."""
    try:
        loaded = load_monthly(trend, cutoff, data_dir)
    except (ValueError, UnicodeDecodeError) as error:
        return empty_signal(trend.id, SOURCE, f"export Google Trends illisible : {error}", cutoff)
    if loaded is None:
        until = f" jusqu'à {visible_until(cutoff)}" if cutoff else ""
        reason = f"pas de données Google Trends pour ce produit : 0 semaine lue{until}"
        return empty_signal(trend.id, SOURCE, reason, cutoff)
    curve, _journal = loaded
    serie = curve["valeur"]
    last_month = curve.index[-1]
    term = search_term(trend)

    motifs = courbes.controler(curve)
    if motifs:  # E1 to E3: no verdict on this curve
        reasons = [f"courbe écartée : {motifs[0]}"] + motifs[1:]
        title = evidence_title(term, "rejetee", None, motifs)
        return Signal(
            trend=trend.id, source=SOURCE, family=SOURCE_FAMILY[SOURCE], value=0, confidence=0.0, rule="rejetee",
            reasons=reasons, measures={"regle": "rejetee", "motifs": motifs, "mois": min(len(serie), courbes.FENETRE)},
            evidence=[_evidence(trend, title, last_month, 0.0, 0)], months_since_peak=None, cutoff=cutoff,
        )  # fmt: skip

    verdict, rule, reasons = courbes.verdict(serie)
    m = measures_of(serie)
    confidence = float(courbes.fiabilite(serie, Path(trend.gtrends_file).stem))
    value = to_value(verdict, rule)
    measures = {
        "sommet": _round(m["sommet"], 1),  # smoothed peak, 0-100
        "sommet_mois": m["sommet_mois"],
        "actuel": _round(m["actuel"], 3),  # last 3 months / peak
        "evolution": _round(m["evolution"], 2),  # last year / first year of the window (None: first year at 0)
        "tenue": _round(m["tenue"], 3),  # last year / best year
        "garde": _round(m["garde"], 3),  # level kept (actuel, or the past year's peak if seasonal)
        "saisonnier": bool(m["saisonnier"]),
        "regle": rule,
        "verdict_valentin": verdict,  # his raw verdict (an "eclair" curve is buzz for him, 0 here)
        "mois": int(m["n"]),  # months in the analysed window
    }
    return Signal(
        trend=trend.id, source=SOURCE, family=SOURCE_FAMILY[SOURCE], value=value, confidence=confidence, rule=rule,
        reasons=list(reasons), measures=measures,
        evidence=[_evidence(trend, evidence_title(term, rule, m), last_month, confidence, value)],
        months_since_peak=int(m["mois_depuis_sommet"]), cutoff=cutoff,
    )  # fmt: skip


def compute_signals(trends: list[Trend], cutoff: str | None = None, data_dir: Path | None = None) -> list[Signal]:
    """One Google Trends signal per trend (contract section 3). data_dir: another folder of exports (tests)."""
    return [signal_for(t, cutoff, data_dir) for t in trends]


# ---------------------------------------------------------------- Command line


def _cell(s: Signal) -> str:
    return f"{s.value:+d} {s.rule} {s.confidence:.2f}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Google Trends signal (Valentin's rules v7).")
    parser.add_argument("--cutoff", help="decision month AAAA-MM (default: the last complete month)")
    parser.add_argument("--replay", action="store_true", help="table of the signals at the replay dates")
    args = parser.parse_args(argv)
    if args.replay:
        rows = {d: {s.trend: s for s in compute_signals(TRENDS, d)} for d in REPLAY_DATES}
        print(f"{'trend':<15}" + "".join(f"{d:>24}" for d in REPLAY_DATES))
        for t in TRENDS:
            print(f"{t.id:<15}" + "".join(f"{_cell(rows[d][t.id]):>24}" for d in REPLAY_DATES))
        return 0
    for s in compute_signals(TRENDS, args.cutoff):
        print(f"{s.trend:<15}{s.value:+d}  {s.rule:<11} confidence {s.confidence:.2f}  "
              f"months_since_peak {s.months_since_peak}")
        for r in s.reasons:
            print(f"    - {r}")
        for e in s.evidence:
            print(f"    > {e.title} ({e.date}, {e.reliability}, {e.status})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
