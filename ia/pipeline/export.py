"""Export brick: the pipeline's English dataclasses -> the screen's French JSON (docs/data/pipeline/contrat.md, section 7).

The screen (the "combinée", web/ in this repository) calls no API: it reads pre-computed JSON in
web/src/donnees/pipeline/ (team ADR 0005). This module writes, in sorties/front/:

- tendances.json: the screen's `Tendance` (src/donnees/fictives.ts: id, nom, embleme, couleur, verdict, confiance,
  phase) plus pourquoi, ceQuiFeraitChanger, preuves, courbe, sources, score;
- produits.json: the screen's `Brut` (a `Produit` without the fields computed by `fini`), `concurrence` always empty,
  plus courbe, redigeParIA, notesCriteres;
- coulisses.json: the real figures of the 4 steps of "Les coulisses" (`EtapeTraitement`), the sources used (`Source`)
  and the origin of the data ("pipeline", or "essai" for the test fixtures).

Every text that goes to the screen is in French, without em dash or emoji. See docs/data/pipeline/export-ecran.md.

CLI (from ia/):
    ../.venv/bin/python -m pipeline.export                 # real outputs if present, else the test fixtures
    ../.venv/bin/python -m pipeline.export --fixtures      # force the test fixtures
    ../.venv/bin/python -m pipeline.export --vers-ecran    # also copy the three JSON into the screen repository
"""

from __future__ import annotations

import argparse
import csv
import logging
import re
import shutil
import zlib
from collections import defaultdict
from dataclasses import fields
from datetime import date
from pathlib import Path

from .common import DATA, OUTPUTS, ROOT, read_json, write_json
from .contract import (
    DISPLAY_SOURCE, LABS, LEAD_TIMES, REFERENCE_MONTH, SOURCE_FAMILY, TREND_BY_ID, TRENDS,
    Curve, Evidence, Flavor, ProductIdea, ScoredProduct, Signal, TrendVerdict, WhyLine,
)

log = logging.getLogger("pipeline.export")

# ---------------------------------------------------------------- Paths

FRONT_OUT = OUTPUTS / "front"
VERDICTS_FILE = OUTPUTS / "cross" / "verdicts.json"  # written by the cross brick
PRODUCTS_FILE = OUTPUTS / "opportunities" / "products.json"  # written by the opportunities brick
FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
SCREEN_REPO = ROOT / "web"  # the team's front, in this repository
SCREEN_DATA = Path("src") / "donnees" / "pipeline"  # inside the screen repository
FILES = ("tendances", "produits", "coulisses")

# ---------------------------------------------------------------- The screen's closed values (src/donnees/fictives.ts)

VERDICTS = ("durable", "a-confirmer", "buzz")
PHASES = ("emergence", "croissance", "maturite", "declin")
STATUSES = ("Retenu", "À confirmer")
PLACES = ("devant", "fond-gauche", "fond-droite")  # the three benches of a 3D lab, best product in front
FORMS = ("sphere", "cube", "cone", "boite", "journal", "piece")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

# The emblem families the screen can draw (src/emblemes/modele.ts, FAMILLES): colors are required, numbers have bounds.
EMBLEM_FAMILIES: dict[str, dict[str, tuple]] = {
    "fruit-rond": {"couleur": ("color",), "picots": ("number", 0, 1), "feuille": ("bool",), "aplati": ("number", 0.6, 1.25)},
    "fleur": {"couleur": ("color",), "coeur": ("color",), "petales": ("int", 4, 8)},
    "feuilles": {"couleur": ("color",), "nombre": ("int", 3, 7)},
    "pot": {"couleur": ("color",), "couvercle": ("color",)},
    "tasse": {"couleur": ("color",), "dessus": ("color",)},
    "bonbon": {"couleur": ("color",), "rayure": ("color",)},
    "graine": {"couleur": ("color",), "allonge": ("number", 1, 2.2), "fente": ("bool",)},
    "coque": {"couleur": ("color",), "pointe": ("bool",), "chapeau": ("bool",)},
    "bouteille": {"liquide": ("color",), "etiquette": ("color",), "bouchon": ("color",)},
    "baies": {"couleur": ("color",), "nombre": ("int", 3, 9), "grappe": ("bool",)},
    "baton": {"couleur": ("color",), "nombre": ("int", 1, 3), "roule": ("bool",)},
    "tranche": {"chair": ("color",), "ecorce": ("color",), "quartiers": ("int", 6, 12)},
}

# ---------------------------------------------------------------- Explicit choices for the 10 trends

# One emblem per trend (shape first, then color). No family draws a burger or a cookie: a flattened round shape.
EMBLEMS: dict[str, dict] = {
    "matcha": {"type": "feuilles", "couleur": "#5E8C3A", "nombre": 5},
    "hojicha": {"type": "tasse", "couleur": "#EFE4D4", "dessus": "#8B5A36"},  # roasted tea: brown in a cream cup
    "hot_honey": {"type": "pot", "couleur": "#E0A030", "couvercle": "#B8322A"},  # amber honey, red (chili) lid
    "smash_burger": {"type": "fruit-rond", "couleur": "#B9783F", "picots": 0.1, "aplati": 0.6},  # a flat bun
    "yuzu": {"type": "fruit-rond", "couleur": "#E8C33A", "picots": 0.35, "feuille": True, "aplati": 0.92},
    "prime_drink": {"type": "bouteille", "liquide": "#5FB8E0", "etiquette": "#F4EEE4", "bouchon": "#2F3A8F"},
    "grimace_shake": {"type": "tasse", "couleur": "#8A5BB8", "dessus": "#D9C3F0"},  # purple shake
    "crookie": {"type": "fruit-rond", "couleur": "#D9A45F", "picots": 0.8, "aplati": 0.65},  # a cookie with chips
    "lunchly": {"type": "pot", "couleur": "#F2C94C", "couvercle": "#2E6FB7"},  # the lunch box
    "chamoy_pickle": {"type": "fruit-rond", "couleur": "#6A8A3A", "picots": 0.8, "aplati": 1.25},  # a pickle
}
# The trend's own pastel color (crates, beaker liquid), away from the verdict green and the buzz orange.
COLORS: dict[str, str] = {
    "matcha": "#CFE3B4", "hojicha": "#E3CDB5", "hot_honey": "#F5DDA8", "smash_burger": "#E9C9B0", "yuzu": "#F3DC85",
    "prime_drink": "#BFE3EA", "grimace_shake": "#D9C8EE", "crookie": "#EAD7C8", "lunchly": "#F2D3C4", "chamoy_pickle": "#F0C2B8",
}  # fmt: skip
FALLBACK_COLORS = ["#DCE3BE", "#E7C1D9", "#C6DDD2", "#E6E1F2", "#EDE2CF"]  # a trend outside the table
VERDICT_GREEN, BUZZ_ORANGE = "#2F9E6E", "#C9651E"  # the screen's verdict colors (src/style/palette.ts)

# The sources shown on screen, in the order of the mine's veins. Group = DISPLAY_SOURCE key (contract.py).
# Forms: GDELT keeps the globe and Google Trends the cone (same code as the invented data); YouTube takes the cube,
# an unused form ("boite" is already the flavor vials carried in the labs).
SCREEN_SOURCES: list[dict] = [
    {"groupe": "gdelt", "nom": "GDELT (presse mondiale)", "forme": "sphere", "pourquoi": "le globe : la presse du monde entier",
     "regle": "données publiques (BigQuery et API)", "lu": "la presse mondiale (GDELT)"},
    {"groupe": "google_trends", "nom": "Google Trends (recherches)", "forme": "cone", "pourquoi": "la flèche des recherches qui montent",
     "regle": "export fait à la main", "lu": "les recherches Google"},
    {"groupe": "youtube", "nom": "YouTube (commentaires)", "forme": "cube", "pourquoi": "l’écran des vidéos",
     "regle": "API publique", "lu": "les commentaires YouTube"},
]  # fmt: skip
SOURCE_GROUP = {"google_trends": "google_trends", "gdelt_curve": "gdelt", "gdelt_content": "gdelt",
                "youtube_curve": "youtube", "youtube_vocabulary": "youtube", "youtube_negative": "youtube"}  # fmt: skip
DEFAULT_VEIN_WEIGHT = 1000  # volumeJour when the volumes are unknown: equal veins in the mine

# The discreet line of the product window (the screen adds "Textes rédigés par une IA." when redigeParIA).
MENTIONS = {
    "pipeline": "Tendances : données réelles ({sources}). Produit et catalogue d’arômes simulés.",
    "essai": "Tendances : données d’essai du pipeline, pas encore le calcul final. Produit et catalogue d’arômes simulés.",
}

# ---------------------------------------------------------------- Small helpers


def screen_id(text: str) -> str:
    """'hot_honey' -> 'hot-honey' (the screen's ids use dashes)."""
    return str(text).strip().replace("_", "-")


def _clamp(x: float, lo: float, hi: float) -> float:
    return float(max(lo, min(hi, x)))


def _number(n: int) -> str:
    """12400 -> '12 400' (French, non-breaking space)."""
    return f"{int(n):,}".replace(",", " ")


def _date(text) -> str:
    """'2026-11-08T10:00Z' or '2026-11' -> 'AAAA-MM-JJ' (the screen reads a full day)."""
    t = str(text or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}", t):
        return t[:10]
    if re.match(r"^\d{4}-\d{2}$", t):
        return f"{t}-01"
    return f"{REFERENCE_MONTH}-01"


def _link(url) -> str | None:
    """Only http(s) links are shown (no javascript: or file: link on screen)."""
    u = str(url or "").strip()
    return u if re.match(r"^https?://\S+$", u) else None


def _color(c, fallback: str) -> str:
    return c if isinstance(c, str) and HEX.match(c) else fallback


def _clean(text) -> str:
    """Screen text: one line, no em dash (contract, section 0)."""
    return re.sub(r"\s+", " ", str(text or "")).replace("\u2014", ",").strip()


# ---------------------------------------------------------------- Reading the other bricks' JSON


def _pick(cls, data: dict) -> dict:
    names = {f.name for f in fields(cls)}
    return {k: v for k, v in data.items() if k in names}


def evidence_from(d) -> Evidence:
    return d if isinstance(d, Evidence) else Evidence(**_pick(Evidence, d))


def curve_from(d) -> Curve | None:
    if d is None or isinstance(d, Curve):
        return d
    return Curve(**_pick(Curve, d))


def signal_from(d) -> Signal:
    if isinstance(d, Signal):
        return d
    kw = _pick(Signal, d)
    kw["evidence"] = [evidence_from(e) for e in kw.get("evidence") or []]
    return Signal(**kw)


def verdict_from(d) -> TrendVerdict:
    """A TrendVerdict, or its JSON form (sorties/cross/verdicts.json)."""
    if isinstance(d, TrendVerdict):
        return d
    kw = _pick(TrendVerdict, d)
    kw["why"] = [w if isinstance(w, WhyLine) else WhyLine(**_pick(WhyLine, w)) for w in kw.get("why") or []]
    kw["evidence"] = [evidence_from(e) for e in kw.get("evidence") or []]
    kw["curve"] = curve_from(kw.get("curve"))
    kw["signals"] = [signal_from(s) for s in kw.get("signals") or []]
    kw.setdefault("what_would_change", [])
    return TrendVerdict(**kw)


def product_from(d) -> ScoredProduct:
    """A ScoredProduct, or its JSON form (sorties/opportunities/products.json)."""
    if isinstance(d, ScoredProduct):
        return d
    kw = _pick(ScoredProduct, d)
    idea = kw["idea"]
    if not isinstance(idea, ProductIdea):
        ikw = _pick(ProductIdea, idea)
        ikw["flavors"] = [f if isinstance(f, Flavor) else Flavor(**_pick(Flavor, f)) for f in ikw.get("flavors") or []]
        idea = ProductIdea(**ikw)
    kw["idea"] = idea
    kw.setdefault("criteria_notes", [])
    return ScoredProduct(**kw)


def _items(data, key: str) -> list:
    """A list, or a dict that wraps it ({"verdicts": [...]})."""
    if isinstance(data, dict):
        data = data.get(key, [])
    return list(data or [])


def load_verdicts(path: Path) -> list[TrendVerdict]:
    return [verdict_from(d) for d in _items(read_json(path), "verdicts")]


def load_products(path: Path) -> list[ScoredProduct]:
    return [product_from(d) for d in _items(read_json(path), "products")]


# ---------------------------------------------------------------- Trends -> tendances.json


def emblem_of(trend: str) -> dict:
    spec = EMBLEMS.get(trend)
    return dict(spec) if spec else {"type": "aucun"}  # "aucun": the screen draws its fallback emblem


def color_of(trend: str) -> str:
    return COLORS.get(trend) or FALLBACK_COLORS[zlib.crc32(trend.encode("utf-8")) % len(FALLBACK_COLORS)]


def preuve(e: Evidence) -> dict:
    """Evidence -> the screen's Preuve (+ lien and extrait when they exist)."""
    p = {
        "titre": _clean(e.title),
        "source": _clean(e.source),
        "date": _date(e.date),
        "fiabilite": int(round(_clamp(float(e.reliability or 0), 0, 100))),
        "statut": e.status if e.status in STATUSES else "À confirmer",
    }
    link = _link(e.url)
    if link:
        p["lien"] = link
    if e.excerpt:
        p["extrait"] = _clean(e.excerpt)[:280]
    return p


def courbe(c: Curve | None, trend: str) -> dict | None:
    """Curve -> {mois, mesure, prevu, bas, haut}: 12 measured months, 6 forecast months with the 80 % band."""
    if c is None:
        return None
    if len(c.months) != 12 or len(c.measured) != 12 or any(len(x) != 6 for x in (c.forecast, c.low, c.high)):
        log.warning("%s: curve without 12 measured and 6 forecast months, not exported", trend)
        return None
    r = lambda xs: [round(float(x), 1) for x in xs]  # noqa: E731
    return {"mois": [str(m)[:7] for m in c.months], "mesure": r(c.measured), "prevu": r(c.forecast), "bas": r(c.low), "haut": r(c.high)}


def pourquoi(w: WhyLine) -> dict:
    return {
        "source": w.source,
        "libelle": _clean(w.label),
        "famille": w.family or SOURCE_FAMILY.get(w.source, ""),
        "valeur": int(w.value),
        "poids": round(float(w.weight), 3),
        "poidsEffectif": round(float(w.effective_weight), 3),
        "confiance": round(float(w.confidence), 2),
        "raison": _clean(w.reason),
    }


def sources_of(v: TrendVerdict) -> list[str]:
    """The screen names of the sources that said something about this trend (confidence > 0), in the mine's order."""
    lines = v.why or [WhyLine(s.source, "", s.family, s.value, 0, 0, s.confidence, "") for s in v.signals]
    groups = {SOURCE_GROUP.get(w.source) for w in lines if w.confidence > 0}
    return [DISPLAY_SOURCE[s["groupe"]] for s in SCREEN_SOURCES if s["groupe"] in groups]


def tendance(v: TrendVerdict) -> dict:
    """TrendVerdict -> the screen's Tendance, plus the details of the verdict."""
    return {
        "id": screen_id(v.trend),
        "nom": _clean(v.name or (TREND_BY_ID[v.trend].name if v.trend in TREND_BY_ID else v.trend)),
        "embleme": emblem_of(v.trend),
        "couleur": color_of(v.trend),
        "verdict": v.verdict,
        "confiance": round(_clamp(float(v.confidence), 0, 1), 2),
        "phase": v.phase,
        "pourquoi": [pourquoi(w) for w in v.why],
        "ceQuiFeraitChanger": [_clean(x) for x in v.what_would_change],
        "preuves": [preuve(e) for e in v.evidence],
        "courbe": courbe(v.curve, v.trend),
        "sources": sources_of(v),
        "score": round(_clamp(float(v.score), -1, 1), 3),
    }


# ---------------------------------------------------------------- Products -> produits.json


def arome(f: Flavor, taken: set[str]) -> dict:
    """Flavor -> the screen's Arome. A flavor to develop has no catalogue code: it gets a stable placeholder."""
    code = f.code if f.code else f"AR-NOUV-{zlib.crc32(_clean(f.name).lower().encode('utf-8')) % 10000:04d}"
    base, k = code, 2
    while code in taken:  # the screen keys the flavors by code
        code, k = f"{base}-{k}", k + 1
    taken.add(code)
    return {"code": code, "nom": _clean(f.name), "couleur": _color(f.color, "#D9D2C5"), "catalogue": bool(f.in_catalogue and f.code)}


def assign_places(products: list[ScoredProduct]) -> dict[str, str]:
    """Emplacement by rank within the lab (best score in front). A 3D lab has 3 benches: beyond, the places repeat
    and the screen keeps only the first product of each bench in the 3D lab (all stay on the shelf)."""
    by_lab: dict[str, list[ScoredProduct]] = defaultdict(list)
    for p in products:
        by_lab[p.idea.lab].append(p)
    places = {}
    for lab, items in by_lab.items():
        items.sort(key=lambda p: (-p.score, p.id))
        if len(items) > len(PLACES):
            log.warning("%s: %d products for %d benches in the 3D lab", lab, len(items), len(PLACES))
        for i, p in enumerate(items):
            places[p.id] = PLACES[i % len(PLACES)]
    return places


def produit(sp: ScoredProduct, place: str, v: TrendVerdict, preuves: list[dict]) -> dict:
    """ScoredProduct -> the screen's Brut, plus the trend's curve and the notes of the criteria."""
    idea = sp.idea
    taken: set[str] = set()
    return {
        "id": screen_id(sp.id),
        "nom": _clean(idea.name),
        "labo": idea.lab,
        "sousCategorie": idea.sub_category,
        "emplacement": place,
        "tendances": [screen_id(idea.trend)],
        "aromes": [arome(f, taken) for f in idea.flavors],
        "ingredients": [_clean(x) for x in idea.ingredients],
        "differenciation": _clean(idea.differentiation),
        "concurrence": [],  # the team decided not to show the competition
        "criteres": [int(round(_clamp(float(c), 0, 100))) for c in sp.criteria],
        "elan": round(_clamp(float(v.momentum), -1, 1), 2),
        "delai": idea.lead_time,
        "preuves": preuves,
        "actions": [_clean(x) for x in idea.actions],
        "courbe": courbe(v.curve, v.trend),
        "redigeParIA": bool(idea.written_by_ai),
        "notesCriteres": [_clean(x) for x in sp.criteria_notes],
    }


def _usable(sp: ScoredProduct, verdicts: dict[str, TrendVerdict]) -> str | None:
    """Why a product cannot be shown (None if it can): the screen would crash or misplace it."""
    idea = sp.idea
    if idea.trend not in verdicts:
        return f"trend {idea.trend} not judged"
    if idea.lab not in LABS:
        return f"unknown lab {idea.lab}"
    if idea.sub_category not in LABS[idea.lab]["themes"]:
        return f"sub-category {idea.sub_category!r} not a theme of {idea.lab}"
    if len(sp.criteria) != 4:
        return f"{len(sp.criteria)} criteria instead of 4"
    if idea.lead_time not in LEAD_TIMES:
        log.warning("%s: lead time %r outside LEAD_TIMES (kept)", sp.id, idea.lead_time)
    return None


# ---------------------------------------------------------------- Stats -> coulisses.json


def count_inputs(data: Path = DATA) -> dict:
    """The volumes really read in data/ (read-only), for "Les coulisses" when the coordinator gives no stats."""
    gt_points, start = 0, None
    for t in TRENDS:
        p = data / "google_trends" / t.gtrends_file
        if not p.exists():
            continue
        with open(p, encoding="utf-8-sig", newline="") as f:
            rows = list(csv.reader(f, delimiter=";"))[1:]
        rows = [r for r in rows if r and r[0][:7] <= REFERENCE_MONTH and (len(r) < 3 or r[2].strip().lower() != "true")]
        gt_points += len(rows)
        if rows and (start is None or rows[0][0] < start):
            start = rows[0][0]
    gdelt_articles = 0
    keys = {t.gdelt_key for t in TRENDS if t.gdelt_key}
    p = data / "gdelt" / "gdelt_raw.csv"
    if p.exists():
        with open(p, encoding="utf-8", newline="") as f:
            gdelt_articles = sum(int(r["articles"] or 0) for r in csv.DictReader(f)
                                 if r["product"] in keys and r["date"][:7] <= REFERENCE_MONTH)
    comments, comments_judged = 0, 0
    for t in TRENDS:
        raw = data / "youtube_raw" / f"{t.youtube_key}_top_to_keep_comments.csv"
        judged = data / "youtube_jugements" / f"{t.youtube_key}_yt_comments_verdicts.csv"
        p = raw if raw.exists() else judged  # youtube_raw/ is not shared (.gitignore): fall back to the judged sample
        if p.exists():
            with open(p, encoding="utf-8-sig", newline="") as f:
                comments += sum(1 for r in csv.DictReader(f) if (r.get("date") or "")[:7] <= REFERENCE_MONTH)
        if judged.exists():  # the sample the local model really read (Jae-heun's notebook)
            with open(judged, encoding="utf-8-sig", newline="") as f:
                comments_judged += sum(1 for r in csv.DictReader(f) if (r.get("date") or "")[:7] <= REFERENCE_MONTH)
    end = date(int(REFERENCE_MONTH[:4]), int(REFERENCE_MONTH[5:7]), 28)
    days = (end - date.fromisoformat(start)).days if start else 0
    return {
        "signals_read": gt_points + gdelt_articles + comments,
        "comments": comments,
        "comments_judged": comments_judged,
        "articles": gdelt_articles,
        "source_volumes": {"google_trends": gt_points, "gdelt": gdelt_articles, "youtube": comments},
        "period_days": days,
    }


def sources_used(verdicts: list[TrendVerdict]) -> list[dict]:
    """SCREEN_SOURCES that said something for at least one trend (all of them if nothing is known)."""
    groups = {g for v in verdicts for g in (SOURCE_GROUP.get(w.source) for w in v.why if w.confidence > 0)}
    groups |= {SOURCE_GROUP.get(s.source) for v in verdicts for s in v.signals if s.confidence > 0}
    used = [s for s in SCREEN_SOURCES if s["groupe"] in groups]
    return used or list(SCREEN_SOURCES)


def coulisses(verdicts: list[TrendVerdict], produits: list[dict], stats: dict, origin: str) -> dict:
    """The 4 steps of "Les coulisses" with the real figures, and the sources (the mine's veins)."""
    stats = stats or {}
    used = sources_used(verdicts)
    volumes = stats.get("source_volumes") or {}
    days = stats.get("period_days") or 0
    n_trends = int(stats.get("trends_judged") or len(verdicts))
    n_products = int(stats.get("products_scored") or len(produits))
    signals_read, comments, articles = stats.get("signals_read"), stats.get("comments"), stats.get("articles")
    n_signals = sum(1 for v in verdicts for w in v.why if w.confidence > 0)

    read = [s["lu"] for s in used]
    read_text = read[0] if len(read) == 1 else ", ".join(read[:-1]) + " et " + read[-1]
    judged, articles_read = stats.get("comments_judged"), stats.get("articles_read")
    sorted_parts = [f"{_number(judged)} commentaires" if judged else "", f"{_number(articles_read)} articles" if articles_read else ""]
    sorted_text = (" et ".join(x for x in sorted_parts if x) + " lus par l’IA") if any(sorted_parts) else f"{n_signals} signaux rangés"
    split = {k: sum(1 for v in verdicts if v.verdict == k) for k in VERDICTS}

    etapes = [
        {"numero": 1, "nom": "Les signaux", "phrase": f"On lit {read_text}.",
         "chiffre": f"{_number(signals_read)} données comptées" if signals_read else f"{len(used)} sources ouvertes"},
        {"numero": 2, "nom": "Le tri", "phrase": "Chaque donnée est rangée sous sa tendance ; le hors sujet est écarté.",
         "chiffre": sorted_text},
        {"numero": 3, "nom": "L’analyse", "phrase": "Chaque source donne un signal par tendance ; on les croise : durable, à confirmer ou buzz.",
         "chiffre": f"{n_trends} tendances jugées"},
        {"numero": 4, "nom": "Le score", "phrase": "Le calcul : chaque produit reçoit une note sur 100, critère par critère.",
         "chiffre": f"{n_products} produits notés"},
    ]  # fmt: skip
    sources = []
    for s in used:
        volume = volumes.get(s["groupe"])
        per_day = max(1, round(volume / days)) if volume and days else DEFAULT_VEIN_WEIGHT
        sources.append({"nom": s["nom"], "court": DISPLAY_SOURCE[s["groupe"]], "forme": s["forme"], "pourquoi": s["pourquoi"],
                        "regle": s["regle"], "volumeJour": per_day})
    mention = MENTIONS.get(origin, MENTIONS["pipeline"]).format(sources=", ".join(DISPLAY_SOURCE[s["groupe"]] for s in used))
    return {
        "origine": origin,
        "mention": mention,
        "etapes": etapes,
        "sources": sources,
        "chiffres": {
            "donneesLues": signals_read, "commentaires": comments, "articles": articles,
            "tendancesJugees": n_trends, "produitsNotes": n_products, "verdicts": split,
        },
    }  # fmt: skip


# ---------------------------------------------------------------- The export


def build(verdicts: list, products: list, stats: dict, origin: str = "pipeline") -> dict[str, object]:
    """The three screen documents, in memory (no file written)."""
    verdicts = [verdict_from(v) for v in verdicts]
    products = [product_from(p) for p in products]
    by_trend = {v.trend: v for v in verdicts}
    if len(by_trend) != len(verdicts):
        raise ValueError("two verdicts for the same trend")

    kept = []
    for sp in products:
        why_not = _usable(sp, by_trend)
        if not why_not and sp.idea.fallback:
            # A code-built placeholder is not an opportunity: never shown on screen (coordinator decision, 2026-12-02).
            why_not = "piste de repli construite par le code (le modèle n'a pas donné de réponse valide)"
        if why_not:
            log.warning("product %s not exported: %s", sp.id, why_not)
            continue
        if by_trend[sp.idea.trend].verdict == "buzz":
            log.warning("product %s comes from a buzz (kept)", sp.id)
        kept.append(sp)

    places = assign_places(kept)
    lab_order = list(LABS)
    kept.sort(key=lambda p: (lab_order.index(p.idea.lab), -p.score, p.id))
    tendances = [tendance(v) for v in verdicts]
    preuves_of = {t["id"]: t["preuves"] for t in tendances}
    produits, ids = [], set()
    for sp in kept:
        p = produit(sp, places[sp.id], by_trend[sp.idea.trend], preuves_of[screen_id(sp.idea.trend)])
        base, k = p["id"], 2
        while p["id"] in ids:
            p["id"], k = f"{base}-{k}", k + 1
        ids.add(p["id"])
        produits.append(p)
    docs = {"tendances": tendances, "produits": produits, "coulisses": coulisses(verdicts, produits, stats, origin)}
    problems = check_front(docs)
    if problems:
        raise ValueError("export does not match the screen's types: " + "; ".join(problems[:5]))
    return docs


def export(verdicts: list[TrendVerdict], products: list[ScoredProduct], stats: dict, *, out_dir: Path | None = None,
           origin: str = "pipeline") -> dict[str, Path]:
    """Write sorties/front/{tendances,produits,coulisses}.json; return the written paths by name."""
    docs = build(verdicts, products, stats, origin)
    out = Path(out_dir) if out_dir else FRONT_OUT
    return {name: write_json(out / f"{name}.json", docs[name]) for name in FILES}


def copy_to_screen(paths: dict[str, Path], screen_repo: Path = SCREEN_REPO) -> Path:
    """Copy the three JSON into <screen repository>/src/donnees/pipeline/."""
    if not (screen_repo / "src" / "donnees").is_dir():
        raise FileNotFoundError(f"no src/donnees/ in {screen_repo}: is it the web/ folder of the front?")
    target = screen_repo / SCREEN_DATA
    target.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(paths[name], target / f"{name}.json")
    return target


# ---------------------------------------------------------------- Self-check (the screen would crash otherwise)


def _check_emblem(spec) -> str | None:
    if not isinstance(spec, dict) or "type" not in spec:
        return "emblem without type"
    if spec["type"] == "aucun":
        return None if len(spec) == 1 else "emblem 'aucun' with settings"
    family = EMBLEM_FAMILIES.get(spec["type"])
    if family is None:
        return f"unknown emblem family {spec['type']}"
    for key, value in spec.items():
        if key == "type":
            continue
        if key not in family:
            return f"unknown emblem setting {key}"
        rule = family[key]
        if rule[0] == "color" and not (isinstance(value, str) and HEX.match(value)):
            return f"bad emblem color {key}"
        if rule[0] == "bool" and not isinstance(value, bool):
            return f"emblem {key} must be a boolean"
        if rule[0] in ("number", "int"):
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not rule[1] <= value <= rule[2]:
                return f"emblem {key} out of bounds"
            if rule[0] == "int" and not float(value).is_integer():
                return f"emblem {key} must be an integer"
    missing = [k for k, r in family.items() if r[0] == "color" and k not in spec]
    return f"emblem color missing: {missing[0]}" if missing else None


def check_front(docs: dict) -> list[str]:
    """What would break the screen (empty list when everything is fine)."""
    problems = []
    tendances, produits, cou = docs["tendances"], docs["produits"], docs["coulisses"]
    t_ids = [t["id"] for t in tendances]
    if len(set(t_ids)) != len(t_ids):
        problems.append("duplicate trend ids")
    for t in tendances:
        if t["verdict"] not in VERDICTS or t["phase"] not in PHASES:
            problems.append(f"{t['id']}: verdict or phase outside the screen's values")
        if (e := _check_emblem(t["embleme"])) is not None:
            problems.append(f"{t['id']}: {e}")
    p_ids = [p["id"] for p in produits]
    if len(set(p_ids)) != len(p_ids):
        problems.append("duplicate product ids")
    for p in produits:
        if p["labo"] not in LABS or p["sousCategorie"] not in LABS[p["labo"]]["themes"]:
            problems.append(f"{p['id']}: lab or sub-category unknown to the screen")
        if p["emplacement"] not in PLACES or len(p["criteres"]) != 4 or p["concurrence"]:
            problems.append(f"{p['id']}: emplacement, criteria or competition")
        if any(x not in t_ids for x in p["tendances"]):
            problems.append(f"{p['id']}: trend not in tendances.json")
        if len({a["code"] for a in p["aromes"]}) != len(p["aromes"]):
            problems.append(f"{p['id']}: duplicate flavor codes")
    if [e["numero"] for e in cou["etapes"]] != [1, 2, 3, 4]:
        problems.append("coulisses: the 4 steps")
    if any(s["forme"] not in FORMS for s in cou["sources"]):
        problems.append("coulisses: unknown source form")
    return problems


# ---------------------------------------------------------------- CLI


def _rel(path: Path) -> str:
    try:
        return str(Path(path).relative_to(ROOT))
    except ValueError:
        return str(path)


def _inputs(force_fixtures: bool) -> tuple[list, list, dict, str]:
    """Real outputs when they exist, else the test fixtures (origin "essai")."""
    fixtures = (load_verdicts(FIXTURES / "verdicts.json"), load_products(FIXTURES / "products.json"),
                read_json(FIXTURES / "stats.json"), "essai")  # fmt: skip
    if force_fixtures:
        log.info("test fixtures (forced)")
        return fixtures
    if not VERDICTS_FILE.exists():
        log.warning("%s missing: test fixtures used (origin 'essai')", _rel(VERDICTS_FILE))
        return fixtures
    verdicts = load_verdicts(VERDICTS_FILE)
    products = load_products(PRODUCTS_FILE) if PRODUCTS_FILE.exists() else []
    if not PRODUCTS_FILE.exists():
        log.warning("%s missing: no product exported", _rel(PRODUCTS_FILE))
    return verdicts, products, count_inputs(), "pipeline"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m pipeline.export", description="Write the screen's JSON (sorties/front/).")
    parser.add_argument("--fixtures", action="store_true", help="use the test fixtures even if real outputs exist")
    parser.add_argument("--vers-ecran", action="store_true", help="also copy the three JSON into the screen repository")
    parser.add_argument("--ecran", type=Path, default=SCREEN_REPO, help=f"screen repository (default: {SCREEN_REPO})")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    verdicts, products, stats, origin = _inputs(args.fixtures)
    paths = export(verdicts, products, stats, origin=origin)
    docs = {name: read_json(path) for name, path in paths.items()}
    log.info("origin %s: %d trends, %d products -> %s", origin, len(docs["tendances"]), len(docs["produits"]),
             _rel(FRONT_OUT))  # fmt: skip
    if args.vers_ecran:
        target = copy_to_screen(paths, args.ecran)
        log.info("copied to %s", target)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
