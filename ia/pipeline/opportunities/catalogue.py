"""The simulated flavor catalogue (data/catalogue_aromes.json) and the subset shown to the model for one trend.

The catalogue is fictitious (real flavor names, invented codes, colors and labs): see docs/data/pipeline/opportunites.md.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from ..common import DATA, read_json
from ..contract import LABS

CATALOGUE_PATH = DATA / "catalogue_aromes.json"
CODE_PATTERN = re.compile(r"^AR-[A-Z]{3}-\d{4}$")
HEX_PATTERN = re.compile(r"^#[0-9A-Fa-f]{6}$")

DEFAULT_LIMIT = 40  # flavors shown to the model for one trend (keeps the prompt short)
MAX_LIMIT = 60
PER_LAB_MIN = 3  # each lab keeps up to this many of its relevant flavors in the subset

# Keywords (accent-free, lowercase, matched inside flavor names) and family codes (the XXX of AR-XXX-0000)
# that relate a trend to the catalogue. Hand-written, one line per trend of contract.TRENDS; an unknown trend
# falls back on the words of its name.
TREND_HINTS: dict[str, tuple[list[str], list[str]]] = {
    "matcha": (["matcha", "the vert", "lait", "vanille", "fraise", "chocolat blanc", "coco", "yuzu", "riz grille"],
               ["THE", "LAI", "SUC"]),
    "hojicha": (["the", "torrefi", "grille", "caramel", "lait", "noisette", "erable", "vanille", "sesame"],
                ["THE", "LAI", "SUC", "COQ"]),
    "hot_honey": (["miel", "piment", "paprika", "poulet", "citron vert", "fume", "note de grill"], ["EPI", "SUC", "UMA"]),
    "smash_burger": (["boeuf", "grill", "oignon", "cheddar", "cornichon", "poivre", "fume"], ["VIA", "UMA", "LAI", "EPI"]),
    "yuzu": (["yuzu", "citron", "gingembre", "bergamote", "mandarine", "pamplemousse"], ["AGR", "FLE"]),
    "prime_drink": (["citron", "mangue", "framboise", "ananas", "passion", "myrtille"], ["FRU", "AGR"]),
    "grimace_shake": (["myrtille", "framboise", "vanille", "lait"], ["FRU", "LAI", "SUC"]),
    "crookie": (["cookie", "beurre", "chocolat", "vanille", "noisette"], ["SUC", "LAI", "COQ"]),
    "lunchly": (["cheddar", "poulet", "parmesan", "boeuf"], ["LAI", "VIA", "UMA"]),
    "chamoy_pickle": (["cornichon", "piment", "prune", "citron vert", "aneth"], ["UMA", "EPI", "FRU"]),
}

# Pastel colors for a flavor to develop (not in the catalogue): chosen by a stable hash of its name.
NEW_FLAVOR_COLORS = ["#E7D3EC", "#D6E4F0", "#F2D7CF", "#E9E2C3", "#D9D3EC", "#F0DCE6", "#DDE6D8", "#EADBC8"]


@dataclass(frozen=True)
class CatalogueItem:
    code: str
    name: str
    family: str
    color: str
    labs: tuple[str, ...]
    in_catalogue: bool = True

    @property
    def family_code(self) -> str:
        return self.code[3:6]


@dataclass
class Catalogue:
    items: list[CatalogueItem]
    simulated: bool = True
    note: str = ""

    def __post_init__(self):
        self.by_code = {i.code: i for i in self.items}
        self.by_name = {normalize(i.name): i for i in self.items}

    def get(self, code: str | None) -> CatalogueItem | None:
        return self.by_code.get(code) if code else None

    def find_by_name(self, name: str) -> CatalogueItem | None:
        return self.by_name.get(normalize(name))

    def __len__(self) -> int:
        return len(self.items)


def normalize(text: str) -> str:
    """Lowercase, accent-free, single spaces ('Bœuf grillé' -> 'boeuf grille')."""
    text = str(text).replace("œ", "oe").replace("Œ", "oe").replace("æ", "ae").replace("’", "'")
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return re.sub(r"\s+", " ", text).strip()


def load_catalogue(path: Path = CATALOGUE_PATH) -> Catalogue:
    raw = read_json(path)
    items = [
        CatalogueItem(
            code=a["code"], name=a["name"], family=a["family"], color=a["color"],
            labs=tuple(a["labs"]), in_catalogue=bool(a.get("in_catalogue", True)),
        )  # fmt: skip
        for a in raw["aromes"]
    ]
    return Catalogue(items=items, simulated=bool(raw.get("simule", True)), note=raw.get("note", ""))


def check_catalogue(cat: Catalogue) -> list[str]:
    """Problems found in the catalogue (empty list when it is sound)."""
    problems = []
    seen = set()
    for i in cat.items:
        if not CODE_PATTERN.match(i.code):
            problems.append(f"bad code {i.code}")
        if i.code in seen:
            problems.append(f"duplicate code {i.code}")
        seen.add(i.code)
        if not HEX_PATTERN.match(i.color):
            problems.append(f"bad color {i.code} {i.color}")
        if not i.labs or any(lab not in LABS for lab in i.labs):
            problems.append(f"bad labs {i.code} {i.labs}")
        if not i.name.strip():
            problems.append(f"empty name {i.code}")
    missing = set(LABS) - {lab for i in cat.items for lab in i.labs}
    if missing:
        problems.append(f"labs without flavors: {sorted(missing)}")
    return problems


def _hints(trend_id: str, trend_name: str) -> tuple[list[str], list[str]]:
    if trend_id in TREND_HINTS:
        return TREND_HINTS[trend_id]
    words = [w for w in re.split(r"[^a-z0-9]+", normalize(trend_name)) if len(w) >= 3]
    return words, []


def relevance(item: CatalogueItem, trend_id: str, trend_name: str) -> int:
    """3 points when a keyword of the trend is in the flavor name, 1 point when its family is a family of the trend."""
    keywords, families = _hints(trend_id, trend_name)
    name = normalize(item.name)
    # a keyword matches at the start of a word ("the" matches "the vert", not "menthe")
    score = 3 if any(re.search(r"\b" + re.escape(k), name) for k in keywords) else 0
    if item.family_code in families:
        score += 1
    return score


def select_for_trend(
    cat: Catalogue, trend_id: str, trend_name: str, limit: int = DEFAULT_LIMIT, per_lab: int = PER_LAB_MIN
) -> list[CatalogueItem]:
    """The flavors shown to the model for a trend: only relevant flavors (relevance > 0), the best of each lab first,
    at most `limit`. Order: relevance (descending), then catalogue order. Deterministic.
    """
    limit = max(1, min(limit, MAX_LIMIT))
    order = {i.code: k for k, i in enumerate(cat.items)}
    ranked = sorted(cat.items, key=lambda i: (-relevance(i, trend_id, trend_name), order[i.code]))
    chosen: list[CatalogueItem] = []
    # 1. a few flavors per lab, the most relevant of each lab
    for lab in LABS:
        for i in [x for x in ranked if lab in x.labs and relevance(x, trend_id, trend_name) > 0][:per_lab]:
            if i not in chosen:
                chosen.append(i)
    # 2. then every relevant flavor, best first
    for i in ranked:
        if len(chosen) >= limit:
            break
        if i not in chosen and relevance(i, trend_id, trend_name) > 0:
            chosen.append(i)
    chosen = sorted(chosen, key=lambda i: (-relevance(i, trend_id, trend_name), order[i.code]))
    return chosen[:limit]


def new_flavor_color(name: str) -> str:
    digest = hashlib.sha256(normalize(name).encode("utf-8")).digest()
    return NEW_FLAVOR_COLORS[digest[0] % len(NEW_FLAVOR_COLORS)]
