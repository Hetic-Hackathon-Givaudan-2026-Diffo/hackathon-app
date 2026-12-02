"""Press curve signal from GDELT (source "gdelt_curve", family "attention").

Port of Jae-heun Lee's rules (docs/data/pipeline/sources-equipe/jaeheun/gdelt_articles_analysis.code.txt): monthly count of
the articles that cite the product (title or address) since 2022-01, from the GDELT GKG through BigQuery, then
ordered questions where the first "yes" wins. His output 1 / 0 / -1 (trend / buzz / cannot tell) becomes the
contract value +1 / -1 / 0.

One team change (02/12/2026): the growth, level and spike comparisons use the press share (articles divided by
all the articles GDELT followed that month), because that total varies a lot from month to month (4.7 to 13
million). The volume gates (MIN_VOLUME, active months) stay on raw article counts. The raw-count variant, exactly
as Jae-heun ran it, is still computed and kept in measures["raw_variant"] for comparison.

Run: cd ia && ../.venv/bin/python -m pipeline.signals.gdelt_curve [AAAA-MM ...]
"""

from __future__ import annotations

import calendar
import sys
from urllib.parse import quote

import pandas as pd

from .. import common
from ..contract import SOURCE_FAMILY, TRENDS, Evidence, Signal, Trend, empty_signal

SOURCE = "gdelt_curve"

# ---------------------------------------------------------------- Jae-heun's settings (unchanged)
RECENT_MONTHS = 6  # the last 6 months count as "now"
PAST_MONTHS = 12  # the 12 months before that count as "before"
TREND_GROWTH = 1.5  # rising: "now" at least 1.5x "before"
SPIKE_RATIO = 5  # buzz: the biggest month at least 5x a normal month
MIN_VOLUME = 5  # 5 articles a month is already a real signal
LONG_TERM_MONTHS = 12  # long-term growth: first 12 months of data vs last 12 months
ACTIVE_WINDOW = 12  # steady trend: look at the last 12 months...
MIN_MONTHLY = 1  # ... a month is "active" with at least 1 article...
ACTIVE_SHARE = 0.75  # ... and the product must be active 9 months out of 12
MAX_DROP = 0.5  # the level now must be at least half the level before
MAX_PEAK_VS_NOW = 10  # the biggest month must stay under 10x the level now (else: leftovers of an old buzz)

# ---------------------------------------------------------------- Brick settings
SHARE_SCALE = 10_000_000  # the share is expressed as articles per 10 million articles followed by GDELT
FULL_VOLUME_ARTICLES = 120  # articles read in the window for a full volume factor (about 2 a month over 5 years)
RULE_STRENGTH = {  # how much a rule says on its own, multiplied by the volume factor
    "croissance": 1.0,
    "croissance_longue": 0.9,
    "installee": 0.8,
    "retombee": 1.0,
    "incertain": 0.5,
    "trop_peu": 0.0,
    "historique_court": 0.0,
}
CODE_TO_VALUE = {1: 1, 0: -1, -1: 0}  # Jae-heun's code -> contract value

FR_MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
             "novembre", "décembre"]  # fmt: skip


# ---------------------------------------------------------------- Small helpers (also used by youtube_curve)


def month_label_fr(month: str) -> str:
    """'2023-03' -> 'mars 2023'."""
    return f"{FR_MONTHS[int(month[5:7]) - 1]} {month[:4]}"


def from_month_fr(month: str) -> str:
    """'2024-04' -> "d'avril 2024", '2024-03' -> 'de mars 2024'."""
    label = month_label_fr(month)
    return f"d'{label}" if label[0] in "aeiou" else f"de {label}"


def month_end(month: str) -> str:
    """'2026-11' -> '2026-11-30'."""
    year, mon = int(month[:4]), int(month[5:7])
    return f"{month}-{calendar.monthrange(year, mon)[1]:02d}"


def months_between(a: str, b: str) -> int:
    """Number of months from month a to month b ('2025-11', '2026-11' -> 12)."""
    return (int(b[:4]) - int(a[:4])) * 12 + int(b[5:7]) - int(a[5:7])


def fr_count(x: float) -> str:
    """A count for a French sentence: one decimal under 10 when needed, else a rounded integer (half up)."""
    x = float(x)
    if x < 10 and abs(x - round(x)) > 1e-9:
        return f"{x:.1f}".replace(".", ",")
    n = int(x + 0.5)
    return f"{n:,}".replace(",", " ")


def fr_ratio(x: float) -> str:
    """1.876 -> '1,9'; 172.9 -> '173' (no decimal from 10 up)."""
    x = float(x)
    if x >= 10:
        return f"{int(x + 0.5):,}".replace(",", " ")
    return f"{x:.1f}".replace(".", ",")


def month_range(first: str, last: str) -> list[str]:
    """Every month 'AAAA-MM' from first to last, both included."""
    return [str(p) for p in pd.period_range(first, last, freq="M")]


# ---------------------------------------------------------------- Data


def load_monthly(trend: Trend, cutoff: str | None = None, raw: pd.DataFrame | None = None) -> pd.DataFrame | None:
    """One row per month (index 'AAAA-MM'), from the product's first month to the last visible month.

    Columns: articles (raw count, 0 for missing months), total (articles followed by GDELT), share (per
    SHARE_SCALE). Months after common.visible_until(cutoff) are never read (December 2026 is partial).
    """
    if trend.gdelt_key is None:
        return None
    if raw is None:
        raw = read_raw()
    last = common.visible_until(cutoff)
    df = raw[raw["product"] == trend.gdelt_key].copy()
    df["month"] = df["date"].astype(str).str[:7]
    df = df[df["month"].map(lambda m: common.month_le(m, last))]
    if df.empty:
        return None
    g = df.groupby("month").agg(articles=("articles", "sum"), total=("total_articles", "max"))
    months = month_range(g.index.min(), last)
    g = g.reindex(months)
    g["articles"] = g["articles"].fillna(0).astype(int)
    total = g["total"].where(g["total"] > 0)
    g["share"] = (g["articles"] / total * SHARE_SCALE).fillna(0.0)
    g.index.name = "month"
    return g


def read_raw() -> pd.DataFrame:
    return pd.read_csv(common.DATA / "gdelt" / "gdelt_raw.csv")


# ---------------------------------------------------------------- Jae-heun's rules


def judge(levels: pd.Series, counts: pd.Series) -> dict:
    """Jae-heun's get_verdict, questions in his order, the first "yes" wins.

    `levels` feed the growth, level and spike comparisons; `counts` (raw articles) feed the volume gates.
    With levels == counts this is exactly his code. Returns his code (1 trend, 0 buzz, -1 cannot tell), the rule
    name and every figure the rules looked at.
    """
    n = len(levels)
    out: dict = {"months": n}
    if n < RECENT_MONTHS + PAST_MONTHS:
        return {**out, "code": -1, "rule": "historique_court"}

    now = float(levels.iloc[-RECENT_MONTHS:].median())
    before = float(levels.iloc[-(RECENT_MONTHS + PAST_MONTHS):-RECENT_MONTHS].median())
    typical = float(levels.median())
    peak = float(levels.max())
    now_count = float(counts.iloc[-RECENT_MONTHS:].median())
    peak_count = float(counts.max())
    active_share = float((counts.iloc[-ACTIVE_WINDOW:] >= MIN_MONTHLY).mean())
    growth = (now + 1) / (before + 1)
    spike = (peak + 1) / (typical + 1)
    peak_vs_now = (peak + 1) / (now + 1)
    out.update(now=now, before=before, typical=typical, peak=peak, now_count=now_count, peak_count=peak_count,
               active_share=active_share, growth=growth, spike=spike, peak_vs_now=peak_vs_now)  # fmt: skip
    has_long = n >= 2 * LONG_TERM_MONTHS
    if has_long:
        first_year = float(levels.iloc[:LONG_TERM_MONTHS].median())
        last_12 = float(levels.iloc[-LONG_TERM_MONTHS:].median())
        last_12_count = float(counts.iloc[-LONG_TERM_MONTHS:].median())
        out.update(first_year=first_year, last_12=last_12, last_12_count=last_12_count,
                   long_growth=(last_12 + 1) / (first_year + 1))  # fmt: skip

    # Rule 1: tiny AND irregular -> too little data
    if peak_count < 2 * MIN_VOLUME and active_share < ACTIVE_SHARE:
        return {**out, "code": -1, "rule": "trop_peu"}
    # Rule 2: rising now (last 6 months vs the 12 before)
    if growth >= TREND_GROWTH and now_count >= MIN_VOLUME:
        return {**out, "code": 1, "rule": "croissance"}
    # Rule 2b: grew over the whole history (first 12 months vs last 12 months)
    if has_long and out["long_growth"] >= TREND_GROWTH and out["last_12_count"] >= MIN_VOLUME:
        return {**out, "code": 1, "rule": "croissance_longue"}
    # Rule 3: steady (regular, not dying out, not an old buzz's tail)
    is_regular = active_share >= ACTIVE_SHARE
    is_not_dying = now >= MAX_DROP * before
    is_not_buzz_tail = peak_vs_now < MAX_PEAK_VS_NOW
    if is_regular and is_not_dying and is_not_buzz_tail:
        return {**out, "code": 1, "rule": "installee"}
    # Rule 4: one month far above normal, and no trend rule matched -> buzz
    if spike >= SPIKE_RATIO:
        return {**out, "code": 0, "rule": "retombee"}
    # Rule 5: nothing clear
    return {**out, "code": -1, "rule": "incertain"}


# ---------------------------------------------------------------- Signal


def gdelt_url(trend: Trend) -> str:
    """GDELT DOC 2.0 API link that shows the raw volume timeline of the trend's query (never called here)."""
    return (f"https://api.gdeltproject.org/api/v2/doc/doc?query={quote(trend.gdelt_query, safe='')}"
            "&mode=timelinevolraw&timespan=5y&format=html")  # fmt: skip


def confidence_of(rule: str, total_articles: int) -> float:
    """Rule strength x volume factor (articles read in the window / FULL_VOLUME_ARTICLES, capped at 1)."""
    volume = min(1.0, total_articles / FULL_VOLUME_ARTICLES)
    return round(RULE_STRENGTH[rule] * volume, 2)


def _reasons(rule: str, j: dict, m: pd.DataFrame, peak_month: str | None) -> list[str]:
    c = m["articles"]
    if rule == "historique_court":
        return [f"Pas assez de mois de presse pour comparer : {len(m)} mois lus, il en faut "
                f"{RECENT_MONTHS + PAST_MONTHS}."]  # fmt: skip
    active = int(round(j["active_share"] * ACTIVE_WINDOW))
    if rule == "trop_peu":
        if j["peak_count"] == 0:
            return [f"Aucun article de presse sur ce produit dans les {len(m)} mois lus : trop peu pour juger."]
        return [f"Trop peu d'articles pour juger : au plus {fr_count(j['peak_count'])} articles dans un mois (il en "
                f"faut {2 * MIN_VOLUME} au moins une fois) et des articles {active} mois sur {ACTIVE_WINDOW} "
                f"seulement (il en faut {int(ACTIVE_SHARE * ACTIVE_WINDOW)})."]  # fmt: skip
    now_c = float(c.iloc[-RECENT_MONTHS:].median())
    before_c = float(c.iloc[-(RECENT_MONTHS + PAST_MONTHS):-RECENT_MONTHS].median())
    peak_c = int(c.loc[peak_month]) if peak_month else 0
    peak_txt = f"{fr_count(peak_c)} articles en {month_label_fr(peak_month)}" if peak_month else "aucun article"
    if rule == "croissance":
        return [f"La presse en parle de plus en plus : {fr_count(now_c)} articles par mois ces 6 derniers mois "
                f"contre {fr_count(before_c)} les 12 mois d'avant (part de la presse multipliée par "
                f"{fr_ratio(j['growth'])})."]  # fmt: skip
    if rule == "croissance_longue":
        first_c = float(c.iloc[:LONG_TERM_MONTHS].median())
        start = m.index[0]
        since = "en 2022" if start == "2022-01" else f"sur les 12 mois à partir de {month_label_fr(start)}"
        return [f"La presse en parle bien plus qu'au début : {fr_count(j['last_12_count'])} articles par mois sur "
                f"les 12 derniers mois contre {fr_count(first_c)} {since} (part de la presse multipliée par "
                f"{fr_ratio(j['long_growth'])})."]  # fmt: skip
    if rule == "installee":
        return [f"La presse en parle presque tous les mois : des articles {active} mois sur {ACTIVE_WINDOW}, "
                f"{fr_count(now_c)} par mois ces 6 derniers mois, et aucun vieux pic qui écrase le présent "
                f"(le plus fort : {peak_txt})."]  # fmt: skip
    if rule == "retombee":
        typical_c = float(c.median())
        return [f"Un gros pic puis la retombée : {peak_txt}, contre {fr_count(typical_c)} par mois d'habitude "
                f"(part de la presse {fr_ratio(j['spike'])} fois au-dessus de la normale), et "
                f"{fr_count(now_c)} par mois ces 6 derniers mois."]  # fmt: skip
    return [f"Rien de net dans la presse : {fr_count(now_c)} articles par mois ces 6 derniers mois contre "
            f"{fr_count(before_c)} les 12 mois d'avant, sans pic assez fort pour un buzz (le plus fort : {peak_txt})."]


def _raw_note(raw_value: int, value: int) -> str | None:
    if raw_value == value:
        return None
    words = {1: "tendance", -1: "buzz", 0: "on ne peut pas savoir"}
    return (f"En nombre brut d'articles (sans tenir compte du volume suivi par GDELT), la règle aurait dit "
            f"« {words[raw_value]} » : on garde la part de la presse.")


def signal_for(trend: Trend, cutoff: str | None = None, raw: pd.DataFrame | None = None) -> Signal:
    cut = cutoff[:7] if cutoff else None
    if trend.gdelt_key is None:
        return empty_signal(trend.id, SOURCE, "Pas de données GDELT pour ce produit.", cutoff=cut)
    m = load_monthly(trend, cutoff, raw)
    if m is None:
        return empty_signal(trend.id, SOURCE, "Pas d'articles GDELT lus avant cette date pour ce produit.", cutoff=cut)

    j = judge(m["share"], m["articles"])  # decision: press share (team change)
    j_raw = judge(m["articles"].astype(float), m["articles"])  # Jae-heun's raw-count variant, for comparison
    rule = j["rule"]
    value = CODE_TO_VALUE[j["code"]]
    raw_value = CODE_TO_VALUE[j_raw["code"]]
    total = int(m["articles"].sum())
    confidence = confidence_of(rule, total)  # 0 for "trop_peu" and "historique_court" (strength 0)

    last = m.index[-1]
    peak_month = str(m["share"].idxmax()) if m["share"].max() > 0 else None
    peak_month_raw = str(m["articles"].idxmax()) if m["articles"].max() > 0 else None
    since_peak = months_between(peak_month, last) if peak_month else None

    reasons = _reasons(rule, j, m, peak_month)
    note = _raw_note(raw_value, value)
    if note:
        reasons.append(note)

    measures = {
        "variant": "share",
        "first_month": m.index[0],
        "last_month": last,
        "months": len(m),
        "total_articles": total,
        "monthly_articles": {k: int(v) for k, v in m["articles"].items()},
        "monthly_share_per_10m": {k: round(float(v), 3) for k, v in m["share"].items()},
        "peak_month": peak_month,
        "peak_articles": int(m.loc[peak_month, "articles"]) if peak_month else 0,
        "peak_month_raw": peak_month_raw,
        "peak_articles_raw": int(m["articles"].max()),
        "rule_figures": _round_dict(j),
        "raw_variant": {"value": raw_value, "rule": j_raw["rule"], "rule_figures": _round_dict(j_raw)},
    }
    if "growth" in j:
        measures.update(growth=round(j["growth"], 3), spike=round(j["spike"], 3))
    if "long_growth" in j:
        measures["long_growth"] = round(j["long_growth"], 3)

    last_12 = int(m["articles"].iloc[-12:].sum())
    volume_txt = (f"{fr_count(last_12)} article{'s' if last_12 > 1 else ''} de presse" if last_12
                  else "aucun article de presse")  # fmt: skip
    title = (f"{trend.name} : {volume_txt} sur les 12 derniers mois"
             + (f", plus forte part de la presse en {month_label_fr(peak_month)} "
                f"({fr_count(measures['peak_articles'])} articles)" if peak_month else ""))  # fmt: skip
    evidence = Evidence(
        title=title,
        source="GDELT",
        date=month_end(last),
        reliability=int(round(confidence * 100)),
        status="Retenu" if value != 0 else "À confirmer",
        url=gdelt_url(trend),
    )
    return Signal(trend.id, SOURCE, SOURCE_FAMILY[SOURCE], value, confidence, rule, reasons, measures, [evidence],
                  months_since_peak=since_peak, cutoff=cut)  # fmt: skip


def _round_dict(d: dict) -> dict:
    return {k: (round(v, 4) if isinstance(v, float) else v) for k, v in d.items()}


def compute_signals(trends: list[Trend], cutoff: str | None = None) -> list[Signal]:
    """One "gdelt_curve" signal per trend (contract section 3)."""
    raw = read_raw()
    return [signal_for(t, cutoff, raw) for t in trends]


# ---------------------------------------------------------------- CLI


def main(argv: list[str]) -> None:
    cutoffs = argv or [None]
    for cutoff in cutoffs:
        print(f"--- gdelt_curve, cutoff={cutoff}")
        for s in compute_signals(TRENDS, cutoff):
            raw = s.measures.get("raw_variant", {})
            print(f"{s.trend:14} value={s.value:+d} rule={s.rule:18} conf={s.confidence:.2f} "
                  f"peak-{s.months_since_peak} raw={raw.get('value', '-')!s:>2} {raw.get('rule', '')}")  # fmt: skip
            print(f"{'':14} {s.reasons[0]}")


if __name__ == "__main__":
    main(sys.argv[1:])
