"""Shared types and settings of the G18 pipeline (see docs/data/pipeline/contrat.md, the reference).

Read-only for every brick: ask the coordinator to change anything here.
Data keys stay in English inside the pipeline; the export brick converts them to the screen's French types.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Literal

# ---------------------------------------------------------------- Trends (input)

Expected = Literal["durable", "buzz"]


@dataclass(frozen=True)
class Trend:
    id: str  # stable id, e.g. "hot_honey"
    name: str  # display name (French screen)
    gtrends_file: str  # file in data/google_trends/
    gdelt_key: str | None  # value of the "product" column in data/gdelt/gdelt_raw.csv (None: no GDELT data)
    youtube_key: str  # prefix of the files in data/youtube_raw/ and data/youtube_jugements/
    pattern: str  # regex (lowercase text) that says an article talks about the trend (Jae-heun's BigQuery patterns)
    gdelt_query: str  # query for the GDELT DOC 2.0 API
    expected: Expected  # EVALUATION ONLY: a hypothesis, never read by a computation


TRENDS: list[Trend] = [
    Trend("matcha", "Matcha", "matcha.csv", "matcha", "matcha", r"matcha", "matcha", "durable"),
    Trend("hojicha", "Hojicha", "hojicha.csv", "hojicha", "hojicha", r"hojicha", "hojicha", "durable"),
    Trend("hot_honey", "Hot honey", "hot_honey.csv", "hot_honey", "hot_honey", r"hot[-_ ]honey", '"hot honey"', "durable"),
    Trend("smash_burger", "Smash burger", "smash_burger.csv", "smash_burger", "smash_burger", r"smash[-_ ]burger",
          '"smash burger"', "durable"),  # fmt: skip
    Trend("yuzu", "Yuzu", "yuzu.csv", None, "yuzu_citrus", r"yuzu", "yuzu", "durable"),
    Trend("prime_drink", "Prime", "prime_drink.csv", "prime_drink", "prime_drink",
          r"prime[-_ ](drink|hydration|energy)|logan[-_ ]paul.{0,4}prime|ksi.{0,4}prime",
          '("prime hydration" OR "prime energy" OR "prime drink")', "buzz"),  # fmt: skip
    Trend("grimace_shake", "Grimace shake", "grimace_shake.csv", "grimace_shake", "grimace_shake", r"grimace[-_ ]?shake",
          '"grimace shake"', "buzz"),  # fmt: skip
    Trend("crookie", "Crookie", "crookie.csv", "crookie", "crookie", r"crookie", "crookie", "buzz"),
    Trend("lunchly", "Lunchly", "lunchly.csv", "lunchly", "lunchly", r"lunchly", "lunchly", "buzz"),
    Trend("chamoy_pickle", "Chamoy pickle", "chamoy_pickle.csv", "chamoy_pickle", "chamoy_pickle", r"chamoy[-_ ]?pickle",
          '"chamoy pickle"', "buzz"),  # fmt: skip
]
TREND_BY_ID = {t.id: t for t in TRENDS}

# The last complete month of the data (the exports run to late November 2026; December 2026 is partial).
REFERENCE_MONTH = "2026-11"

# ---------------------------------------------------------------- Signals

SourceId = Literal["google_trends", "gdelt_curve", "youtube_curve", "gdelt_content", "youtube_vocabulary", "youtube_negative"]
Family = Literal["attention", "content"]
Value = Literal[-1, 0, 1]  # +1 lasting trend, 0 to confirm / not enough data, -1 buzz

SOURCES: list[str] = ["google_trends", "gdelt_curve", "youtube_curve", "gdelt_content", "youtube_vocabulary", "youtube_negative"]
SOURCE_FAMILY: dict[str, Family] = {
    "google_trends": "attention", "gdelt_curve": "attention", "youtube_curve": "attention",
    "gdelt_content": "content", "youtube_vocabulary": "content", "youtube_negative": "content",
}  # fmt: skip
SOURCE_LABEL: dict[str, str] = {  # French, for the screen ("Pourquoi ce verdict")
    "google_trends": "Recherches Google (courbe)",
    "gdelt_curve": "Presse mondiale (nombre d'articles)",
    "youtube_curve": "Commentaires YouTube (nombre)",
    "gdelt_content": "Presse mondiale (ce que disent les articles)",
    "youtube_vocabulary": "Commentaires YouTube (vocabulaire)",
    "youtube_negative": "Commentaires YouTube (ressenti négatif)",
}
# Source name shown on an evidence line (the screen's short source names)
DISPLAY_SOURCE = {"google_trends": "Google Trends", "gdelt": "GDELT", "youtube": "YouTube"}

Status = Literal["Retenu", "À confirmer"]


@dataclass
class Evidence:
    title: str  # French or original title, one line
    source: str  # one of DISPLAY_SOURCE values
    date: str  # AAAA-MM-JJ
    reliability: int  # 0-100
    status: Status = "Retenu"
    url: str | None = None  # https link when the evidence has one (articles, videos)
    excerpt: str | None = None  # short quote, at most 280 characters


@dataclass
class Signal:
    trend: str
    source: str  # SourceId
    family: str  # Family, always SOURCE_FAMILY[source]
    value: int  # Value
    confidence: float  # 0-1
    rule: str
    reasons: list[str]  # at least one French sentence, with a figure
    measures: dict = field(default_factory=dict)
    evidence: list[Evidence] = field(default_factory=list)
    months_since_peak: int | None = None
    cutoff: str | None = None  # "AAAA-MM" when computed as of a past decision date


def empty_signal(trend: str, source: str, reason: str, cutoff: str | None = None, rule: str = "pas_de_donnees") -> Signal:
    """A source with nothing to say still answers, with value 0 and confidence 0."""
    return Signal(trend, source, SOURCE_FAMILY[source], 0, 0.0, rule, [reason], cutoff=cutoff)


# ---------------------------------------------------------------- Cross (pipeline 1)

WEIGHTS: dict[str, float] = {  # version 1.1, validated by Valentin on 2026-12-02 (YouTube 25 % in total)
    "google_trends": 0.30, "gdelt_curve": 0.20, "youtube_curve": 0.05,
    "gdelt_content": 0.25, "youtube_vocabulary": 0.12, "youtube_negative": 0.08,
}  # fmt: skip
THRESHOLD = 0.25  # |score| needed for a verdict
MIN_COVERAGE = 0.4  # below this share of nominal weight, the verdict stays "a-confirmer"
RECENT_PEAK_MONTHS = 12  # an attention curve whose peak is more recent weighs less...
PEAK_FACTOR = 0.5  # ... by this factor

Verdict = Literal["durable", "a-confirmer", "buzz"]
Phase = Literal["emergence", "croissance", "maturite", "declin"]


@dataclass
class Curve:
    months: list[str]  # 12 x "AAAA-MM", the last 12 complete months
    measured: list[float]  # 12 values, 0-100 (the trend's own Google Trends scale)
    forecast: list[float]  # 6 values: median
    low: list[float]  # 6 values: 10th percentile
    high: list[float]  # 6 values: 90th percentile


@dataclass
class Forecast:
    trend: str
    phase: str  # Phase
    label: str  # Ayoub's class, in French
    curve: Curve | None
    momentum: float  # -1..1, becomes "elan" on screen
    growth_yoy: float  # last 12 months / previous 12 months (1.0 = flat)
    backtest: dict = field(default_factory=dict)  # {"mae": float, "coverage80": float}
    cutoff: str | None = None


@dataclass
class WhyLine:
    source: str
    label: str
    family: str
    value: int
    weight: float  # nominal
    effective_weight: float
    confidence: float
    reason: str


@dataclass
class TrendVerdict:
    trend: str
    name: str
    verdict: str  # Verdict
    score: float  # -1..1
    confidence: float  # 0..1
    coverage: float  # 0..1
    phase: str  # Phase
    why: list[WhyLine]
    what_would_change: list[str]
    evidence: list[Evidence]
    curve: Curve | None
    momentum: float
    growth_yoy: float
    signals: list[Signal]
    cutoff: str | None = None


# ---------------------------------------------------------------- Opportunities (pipeline 2)

LABS: dict[str, dict] = {  # the screen's 7 labs (src/donnees/fictives.ts, LABOS): id -> name and themes
    "labo-boissons": {"name": "Boissons", "themes": ["Jus prêts à boire", "Boissons gazeuses", "Eaux en bouteille",
        "Thés et infusions de plantes", "Boissons alcoolisées", "Boissons peu ou pas alcoolisées", "Boissons santé"]},
    "labo-laitiers": {"name": "Produits laitiers et fromages", "themes": ["Boissons lactées", "Yaourts", "Glaces",
        "Desserts frais et instantanés", "Fromages frais à tartiner", "Pâtes à tartiner"]},
    "labo-sucre": {"name": "Sucré", "themes": ["Biscuits et crackers", "Céréales", "Gâteaux", "Desserts", "Chocolat",
        "Confiserie"]},
    "labo-sale": {"name": "Salé et culinaire", "themes": ["Soupes et bouillons", "Plats préparés", "Sauces et dips",
        "Plats de nouilles", "Charcuteries et viandes transformées", "Alternatives végétales"]},
    "labo-snacks": {"name": "Snacks", "themes": ["Chips et nachos", "Fruits à coque", "Snacks cuits au four ou soufflés",
        "Snacks « meilleurs pour la santé »"]},
    "labo-complements": {"name": "Compléments et nutraceutiques", "themes": ["Digestion et immunité",
        "Esprit et énergie", "Santé intime", "Santé physique"]},
    "labo-animal": {"name": "Alimentation animale", "themes": ["Aliments pour chiens", "Aliments pour chats"]},
}  # fmt: skip
LEAD_TIMES = ["1 à 2 mois", "3 à 6 mois", "6 à 12 mois", "plus d'un an"]
CRITERIA = [  # the screen's order and weights (src/donnees/fictives.ts, CRITERES)
    ("Dynamique des signaux", 0.30), ("Diversité des sources", 0.20),
    ("Crédibilité des signaux", 0.25), ("Potentiel Givaudan", 0.25),
]  # fmt: skip
PRODUCTS_PER_VERDICT = {"durable": 2, "a-confirmer": 1, "buzz": 0}


@dataclass
class Flavor:
    name: str
    code: str | None  # catalogue code, None for a flavor to develop
    in_catalogue: bool
    color: str  # hex


@dataclass
class ProductIdea:
    trend: str
    name: str
    lab: str  # a key of LABS
    sub_category: str  # one of LABS[lab]["themes"]
    flavors: list[Flavor]
    ingredients: list[str]  # 4 items
    differentiation: str
    actions: list[str]  # 3 items
    lead_time: str  # one of LEAD_TIMES
    written_by_ai: bool = True
    fallback: bool = False  # True when the code built it after the model failed


@dataclass
class ScoredProduct:
    id: str
    idea: ProductIdea
    criteria: list[int]  # 4 values 0-100, order of CRITERIA
    score: int  # round(sum(criteria * weights))
    criteria_notes: list[str]  # one French sentence per criterion, how it was computed


def to_dict(obj) -> dict:
    """Dataclass -> plain dict (JSON-ready)."""
    return asdict(obj)
