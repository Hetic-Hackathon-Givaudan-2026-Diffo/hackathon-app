"""YouTube comment curve signal (source "youtube_curve", family "attention").

Port of Jae-heun Lee's get_verdict (docs/data/pipeline/sources-equipe/jaeheun/yt_comment_curve_analysis.code.txt): number of
comments per month on the 3 to 5 videos he kept by hand for each product, zeros for the months without comments,
medians, questions in his order. His output 1 / 0 / -1 (trend / buzz / cannot tell) becomes the contract value
+1 / -1 / 0.

Caveat: the videos are hand-picked and few, so one viral video makes a peak, and the comment dates follow the
publication of those videos. The confidence stays modest (at most MAX_CONFIDENCE).

Run: cd ia && ../.venv/bin/python -m pipeline.signals.youtube_curve [AAAA-MM ...]
"""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

from .. import common
from ..contract import SOURCE_FAMILY, TRENDS, Evidence, Signal, Trend, empty_signal
from .gdelt_curve import fr_count, fr_ratio, from_month_fr, month_end, month_label_fr, month_range, months_between

SOURCE = "youtube_curve"

# ---------------------------------------------------------------- Jae-heun's settings (unchanged)
RECENT_MONTHS = 6  # the last 6 months count as "now"
PAST_MONTHS = 12  # the 12 months before that count as "before"
TREND_GROWTH = 1.5  # "now" at least 1.5x "before" -> trend
SPIKE_RATIO = 5  # the biggest month at least 5x a normal month -> buzz
MIN_VOLUME = 50  # fewer than this per month: too little data to judge

# ---------------------------------------------------------------- Brick settings
MAX_CONFIDENCE = 0.8  # hand-picked videos: never fully trusted
FULL_MONTHS = 18  # months with comments for a full history factor (the rules compare 18 months)
FULL_COMMENTS = 1000  # comments read for a full volume factor
RULE_STRENGTH = {"croissance": 1.0, "retombee": 1.0, "incertain": 0.5, "trop_peu": 0.0, "historique_court": 0.0}
CODE_TO_VALUE = {1: 1, 0: -1, -1: 0}  # Jae-heun's code -> contract value
CAVEAT = ("Prudence : ces commentaires viennent de 3 à 5 vidéos choisies à la main, une seule vidéo virale peut "
          "faire un pic.")  # fmt: skip

_month_cache: dict[tuple, pd.Series] = {}


# ---------------------------------------------------------------- Data


def comments_file(trend: Trend) -> Path:
    return common.DATA / "youtube_raw" / f"{trend.youtube_key}_top_to_keep_comments.csv"


def read_month_counts(path: Path) -> pd.Series:
    """Comments per month 'AAAA-MM' over the whole file. Only the date column is read (the files are big)."""
    st = path.stat()
    key = (str(path), st.st_mtime_ns, st.st_size)
    if key not in _month_cache:
        df = pd.read_csv(path, usecols=["date"], dtype=str, encoding="utf-8-sig")
        months = df["date"].dropna().str[:7]
        months = months[months.str.fullmatch(r"\d{4}-\d{2}")]
        _month_cache[key] = months.value_counts().sort_index()
    return _month_cache[key]


def monthly_series(trend: Trend, cutoff: str | None = None) -> pd.Series | None:
    """Comments per month from the first month with comments to the last visible month (zeros for empty months).

    Months after common.visible_until(cutoff) are never used (December 2026 is partial). None when there is
    no file or no comment before the cutoff.
    """
    path = comments_file(trend)
    if not path.exists():
        return None
    counts = read_month_counts(path)
    last = common.visible_until(cutoff)
    counts = counts[[common.month_le(m, last) for m in counts.index]]
    if counts.empty:
        return None
    return counts.reindex(month_range(counts.index.min(), last), fill_value=0).astype(int)


# ---------------------------------------------------------------- Jae-heun's rules


def judge(s: pd.Series) -> dict:
    """Jae-heun's get_verdict, exactly: his code (1 trend, 0 buzz, -1 cannot tell), the rule name and the figures."""
    n = len(s)
    out: dict = {"months": n}
    if n < RECENT_MONTHS + PAST_MONTHS:
        return {**out, "code": -1, "rule": "historique_court"}

    now = float(s.iloc[-RECENT_MONTHS:].median())
    before = float(s.iloc[-(RECENT_MONTHS + PAST_MONTHS):-RECENT_MONTHS].median())
    typical = float(s.median())
    peak = float(s.max())
    growth = (now + 1) / (before + 1)
    spike = (peak + 1) / (typical + 1)
    out.update(now=now, before=before, typical=typical, peak=peak, growth=growth, spike=spike)

    # Rule 1: even the biggest month is tiny -> too little data
    if peak < 2 * MIN_VOLUME:
        return {**out, "code": -1, "rule": "trop_peu"}
    # Rule 2: the normal level keeps going up
    if growth >= TREND_GROWTH and now >= MIN_VOLUME:
        return {**out, "code": 1, "rule": "croissance"}
    # Rule 3: one month far above normal, but the normal level did not rise
    if spike >= SPIKE_RATIO:
        return {**out, "code": 0, "rule": "retombee"}
    # Nothing clear (flat curve, slow decline...)
    return {**out, "code": -1, "rule": "incertain"}


# ---------------------------------------------------------------- Signal


def confidence_of(rule: str, months_with_comments: int, total_comments: int) -> float:
    """MAX_CONFIDENCE x rule strength x history factor x volume factor (each factor capped at 1)."""
    history = min(1.0, months_with_comments / FULL_MONTHS)
    volume = min(1.0, total_comments / FULL_COMMENTS)
    return round(MAX_CONFIDENCE * RULE_STRENGTH[rule] * history * volume, 2)


def _reasons(rule: str, j: dict, peak_month: str | None) -> list[str]:
    if rule == "historique_court":
        return [f"Pas assez de mois de commentaires pour comparer : {j['months']} mois lus, il en faut "
                f"{RECENT_MONTHS + PAST_MONTHS}."]  # fmt: skip
    peak_txt = f"{fr_count(j['peak'])} en {month_label_fr(peak_month)}" if peak_month else "aucun"
    if rule == "trop_peu":
        return [f"Trop peu de commentaires pour juger : au plus {fr_count(j['peak'])} dans un mois (il en faut "
                f"{2 * MIN_VOLUME} au moins une fois)."]  # fmt: skip
    if rule == "croissance":
        return [f"Les commentaires montent : {fr_count(j['now'])} par mois ces 6 derniers mois contre "
                f"{fr_count(j['before'])} les 12 mois d'avant (multipliés par {fr_ratio(j['growth'])})."]
    if rule == "retombee":
        return [f"Un pic de commentaires sans hausse durable : {peak_txt}, contre {fr_count(j['typical'])} par mois "
                f"d'habitude ({fr_ratio(j['spike'])} fois plus), et {fr_count(j['now'])} par mois ces 6 derniers "
                "mois."]  # fmt: skip
    return [f"Rien de net dans les commentaires : {fr_count(j['now'])} par mois ces 6 derniers mois contre "
            f"{fr_count(j['before'])} les 12 mois d'avant, sans pic assez fort pour un buzz (le plus fort : "
            f"{peak_txt})."]  # fmt: skip


def signal_for(trend: Trend, cutoff: str | None = None) -> Signal:
    cut = cutoff[:7] if cutoff else None
    if not comments_file(trend).exists():
        return empty_signal(trend.id, SOURCE, "Pas de commentaires YouTube pour ce produit.", cutoff=cut)
    s = monthly_series(trend, cutoff)
    if s is None:
        return empty_signal(trend.id, SOURCE, "Pas de commentaires YouTube avant cette date pour ce produit : les "
                            "vidéos retenues sont plus récentes.", cutoff=cut)  # fmt: skip

    j = judge(s)
    rule = j["rule"]
    value = CODE_TO_VALUE[j["code"]]
    total = int(s.sum())
    active_months = int((s > 0).sum())
    confidence = confidence_of(rule, active_months, total)

    last = s.index[-1]
    peak_month = str(s.idxmax()) if s.max() > 0 else None
    since_peak = months_between(peak_month, last) if peak_month else None

    measures = {
        "first_month": s.index[0],
        "last_month": last,
        "months": len(s),
        "months_with_comments": active_months,
        "total_comments": total,
        "monthly_comments": {k: int(v) for k, v in s.items()},
        "peak_month": peak_month,
        "peak_comments": int(s.max()),
        "rule_figures": {k: (round(v, 4) if isinstance(v, float) else v) for k, v in j.items()},
    }
    if "growth" in j:
        measures.update(growth=round(j["growth"], 3), spike=round(j["spike"], 3))

    title = (f"{trend.name} : {fr_count(total)} commentaires YouTube lus {from_month_fr(s.index[0])} à "
             f"{month_label_fr(last)}"
             + (f", mois le plus fort {month_label_fr(peak_month)} ({fr_count(s.max())})" if peak_month else ""))
    evidence = Evidence(
        title=title,
        source="YouTube",
        date=month_end(last),
        reliability=int(round(confidence * 100)),
        status="Retenu" if value != 0 else "À confirmer",
    )
    return Signal(trend.id, SOURCE, SOURCE_FAMILY[SOURCE], value, confidence, rule,
                  _reasons(rule, j, peak_month) + [CAVEAT], measures, [evidence],
                  months_since_peak=since_peak, cutoff=cut)  # fmt: skip


def compute_signals(trends: list[Trend], cutoff: str | None = None) -> list[Signal]:
    """One "youtube_curve" signal per trend (contract section 3)."""
    return [signal_for(t, cutoff) for t in trends]


# ---------------------------------------------------------------- CLI


def main(argv: list[str]) -> None:
    for cutoff in argv or [None]:
        print(f"--- youtube_curve, cutoff={cutoff}")
        for s in compute_signals(TRENDS, cutoff):
            print(f"{s.trend:14} value={s.value:+d} rule={s.rule:16} conf={s.confidence:.2f} "
                  f"peak-{s.months_since_peak}")  # fmt: skip
            print(f"{'':14} {s.reasons[0]}")


if __name__ == "__main__":
    main(sys.argv[1:])
