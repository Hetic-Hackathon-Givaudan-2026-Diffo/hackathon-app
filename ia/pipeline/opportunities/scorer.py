"""The opportunity score of a product: 4 criteria out of 100, computed by code only (never by the model).

Every formula is written in docs/data/pipeline/opportunites.md. Each criterion is bounded (0-100) and monotone in its inputs.
The final score rounds like the screen (Math.round in src/donnees/fictives.ts): half-up, same summation order.
"""

from __future__ import annotations

import math
import re
import unicodedata

from ..contract import CRITERIA, LABS, ProductIdea, ScoredProduct, TrendVerdict
from .catalogue import Catalogue

# ---------------------------------------------------------------- Settings (see docs/data/pipeline/opportunites.md)

# Dynamique des signaux
DYN_BASE = 50
DYN_MOMENTUM = 25  # points for momentum = +1 (and minus for -1)
DYN_GROWTH = 15  # points for growth_yoy >= 1 + GROWTH_FULL (and minus for <= 1 - GROWTH_FULL)
GROWTH_FULL = 0.5  # +50 % in a year counts as full growth
PHASE_BONUS = {"emergence": 5, "croissance": 10, "maturite": 0, "declin": -15}
PHASE_WORD = {"emergence": "émergence", "croissance": "croissance", "maturite": "maturité", "declin": "déclin"}

# Diversité des sources
DIV_SHARE = 85  # points when every source with data goes the product's way
DIV_FAMILIES = 15  # bonus when both families (curves and content) have a source that goes the product's way

# Potentiel Givaudan
POT_BASE = 30  # a product made only of flavors to develop
POT_CATALOGUE = 50  # points when every flavor is already in the catalogue
POT_LAB = 20  # points when every flavor is already used by the product's lab

FAMILY_WORD = {"attention": "courbes", "content": "contenus"}


def round_half_up(x: float) -> int:
    """Like JavaScript Math.round for the values we meet (the screen recomputes the score this way)."""
    return int(math.floor(x + 0.5))


def clamp(x: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, x))


def _num(x, default: float) -> float:
    """A finite number, else the neutral default (a missing or NaN figure must never inflate a criterion)."""
    try:
        x = float(x)
    except (TypeError, ValueError):
        return default
    return x if math.isfinite(x) else default


def _fr(x: float, digits: int = 2, sign: bool = False) -> str:
    """French decimal: 0.36 -> '0,36' ; sign=True -> '+0,36'."""
    text = f"{x:+.{digits}f}" if sign else f"{x:.{digits}f}"
    return text.replace(".", ",")


def direction(verdict: TrendVerdict) -> int:
    """The way a product bets: +1 (a lasting trend) for durable and a-confirmer, -1 for buzz."""
    return -1 if verdict.verdict == "buzz" else 1


# ---------------------------------------------------------------- The 4 criteria


def dynamique(verdict: TrendVerdict) -> tuple[int, str]:
    growth_yoy = _num(verdict.growth_yoy, 1.0)
    m = clamp(_num(verdict.momentum, 0.0), -1.0, 1.0)
    g = clamp((growth_yoy - 1.0) / GROWTH_FULL, -1.0, 1.0)
    bonus = PHASE_BONUS.get(verdict.phase, 0)
    value = round_half_up(clamp(DYN_BASE + DYN_MOMENTUM * m + DYN_GROWTH * g + bonus))
    growth_pct = round_half_up((growth_yoy - 1.0) * 100)
    trend_word = f"en hausse de {growth_pct} %" if growth_pct > 0 else (
        f"en baisse de {-growth_pct} %" if growth_pct < 0 else "stable")  # fmt: skip
    phase = PHASE_WORD.get(verdict.phase, verdict.phase)
    bonus_text = f"bonus de {bonus}" if bonus > 0 else (f"malus de {-bonus}" if bonus < 0 else "sans bonus")
    note = (f"L'intérêt est {trend_word} sur un an, avec un élan de {_fr(m, sign=True)}, "
            f"et la tendance est en phase de {phase} ({bonus_text}) : {value} sur 100.")  # fmt: skip
    return value, note


def _source_lines(verdict: TrendVerdict) -> list[tuple[str, str, int, float]]:
    """(source, family, value, confidence) for every source: from `why` (one line per source), else from signals."""
    if verdict.why:
        return [(w.source, w.family, w.value, w.confidence) for w in verdict.why]
    return [(s.source, s.family, s.value, s.confidence) for s in verdict.signals]


def diversite(verdict: TrendVerdict) -> tuple[int, str]:
    lines = _source_lines(verdict)
    present = [x for x in lines if _num(x[3], 0.0) > 0]
    d = direction(verdict)
    agree = [x for x in present if x[2] == d]
    share = len(agree) / len(present) if present else 0.0
    families = {x[1] for x in agree}
    both = families >= {"attention", "content"}
    value = round_half_up(clamp(DIV_SHARE * share + (DIV_FAMILIES if both else 0)))
    way = "d'une tendance durable" if d > 0 else "d'un buzz"
    if not present:
        return value, f"Aucune source n'a de données sur cette tendance : {value} sur 100."
    if both:
        fam_text = "dans les deux familles (courbes et contenus)"
    elif families:
        fam_text = f"seulement du côté des {FAMILY_WORD.get(next(iter(families)), 'sources')}"
    else:
        fam_text = "dans aucune famille"
    note = (f"{len(agree)} sources sur les {len(present)} qui ont des données vont dans le sens {way}, "
            f"{fam_text} : {value} sur 100.")  # fmt: skip
    return value, note


# A trend that is only "to confirm" must not look as credible as a lasting one, whatever its sources' agreement:
# its credibility is scaled down (coordinator fix, 2026-12-02: a hot honey product ranked first while the trend
# was still "a-confirmer").
UNCONFIRMED_FACTOR = 0.6


def credibilite(verdict: TrendVerdict) -> tuple[int, str]:
    conf = clamp(_num(verdict.confidence, 0.0), 0.0, 1.0)
    factor = 1.0 if verdict.verdict == "durable" else UNCONFIRMED_FACTOR
    value = round_half_up(clamp(100 * conf * factor))
    note = (f"La confiance du verdict est de {round_half_up(conf * 100)} % (accord entre les sources multiplié par "
            f"la part des sources qui ont des données, {round_half_up(clamp(_num(verdict.coverage, 0.0), 0, 1) * 100)} %)")
    if factor < 1:
        note += f", réduite de {round_half_up((1 - factor) * 100)} % car la tendance reste à confirmer"
    note += f" : {value} sur 100."
    return value, note


def potentiel(idea: ProductIdea, catalogue: Catalogue) -> tuple[int, str]:
    n = len(idea.flavors)
    known = [catalogue.get(f.code) for f in idea.flavors]
    in_cat = [k for k in known if k is not None]
    same_lab = [k for k in in_cat if idea.lab in k.labs]
    cat_share = len(in_cat) / n if n else 0.0
    lab_share = len(same_lab) / n if n else 0.0
    value = round_half_up(clamp(POT_BASE + POT_CATALOGUE * cat_share + POT_LAB * lab_share))
    lab_name = LABS[idea.lab]["name"] if idea.lab in LABS else idea.lab
    new = n - len(in_cat)
    if n == 0:
        return value, f"Aucun arôme indiqué : {value} sur 100."
    parts = [f"{len(in_cat)} arôme{'s' if len(in_cat) > 1 else ''} sur {n} déjà au catalogue"]
    if in_cat:
        parts.append(f"dont {len(same_lab)} déjà utilisé{'s' if len(same_lab) > 1 else ''} par le labo {lab_name}")
    text = ", ".join(parts)
    if new:
        text += f" ; {new} arôme{'s' if new > 1 else ''} à développer"
    return value, f"{text} : {value} sur 100."


# ---------------------------------------------------------------- The score


def weighted(criteria: list[int]) -> int:
    """round(sum(criterion x weight)), summed in the screen's order, half-up like Math.round."""
    total = 0.0
    for value, (_, w) in zip(criteria, CRITERIA):
        total = total + value * w
    return round_half_up(total)


def slugify(text: str) -> str:
    """'Latte glacé à l'hojicha' -> 'latte-glace-hojicha' (French small words dropped)."""
    text = str(text).replace("œ", "oe").replace("Œ", "oe").replace("æ", "ae")
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    words = [w for w in re.split(r"[^a-z0-9]+", text) if w]
    small = {"a", "au", "aux", "de", "des", "du", "d", "et", "la", "le", "les", "l", "en", "un", "une", "pour",
             "avec", "sur", "ou"}  # fmt: skip
    kept = [w for w in words if w not in small] or words
    return "-".join(kept) or "produit"


def score(idea: ProductIdea, verdict: TrendVerdict, catalogue: Catalogue, product_id: str | None = None) -> ScoredProduct:
    """The 4 criteria (order of contract.CRITERIA), their notes, and the weighted score."""
    results = [dynamique(verdict), diversite(verdict), credibilite(verdict), potentiel(idea, catalogue)]
    criteria = [int(v) for v, _ in results]
    notes = [n for _, n in results]
    return ScoredProduct(
        id=product_id or slugify(idea.name), idea=idea, criteria=criteria, score=weighted(criteria),
        criteria_notes=notes,
    )  # fmt: skip
