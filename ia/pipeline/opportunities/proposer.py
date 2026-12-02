"""Propose products for a judged trend: the local model writes the words, the code checks every field.

One model call per product (the previous products of the trend are given, and their labs are excluded from the
schema, so the next product differs). Each product has two attempts (local_ai.ask_json, validated; the second one
shows the refused answer and the reason); when both fail, the code builds a fallback product from the catalogue.
"""

from __future__ import annotations

import json
import logging
import re

from .. import local_ai
from ..common import PROMPTS, cache_get, cache_key, cache_put
from ..contract import LABS, LEAD_TIMES, SOURCE_LABEL, Flavor, ProductIdea, TrendVerdict, to_dict
from .catalogue import Catalogue, CatalogueItem, load_catalogue, new_flavor_color, normalize, relevance, select_for_trend

log = logging.getLogger("pipeline.opportunities")

NAMESPACE = "opportunities/propose"
SYSTEM_PROMPT_FILE = PROMPTS / "propose_products.md"
ATTEMPTS = 2  # ask_json(retries=ATTEMPTS - 1)

NAME_MAX = 40
FLAVOR_NAME_MAX = 45
INGREDIENT_MAX = 50
ACTION_MIN, ACTION_MAX = 8, 90
DIFF_MIN, DIFF_MAX = 20, 240
SLOW_LEAD_TIMES = {"6 à 12 mois", "plus d'un an"}  # a product with a new flavor cannot be faster
SUGGESTED_LABS = 3  # the model chooses the lab among the 3 labs that use the trend's flavors most (not used yet)

# A product filed in one of these sub-categories must say so in its name or ingredients (accent-free word starts)
SUB_CATEGORY_WORDS: dict[str, list[str]] = {
    "Yaourts": ["yaourt", "yogourt", "skyr", "ferments", "fromage blanc"],
    "Glaces": ["glace", "sorbet", "creme glacee"],
    "Chips et nachos": ["chips", "nachos", "tortilla"],
    "Biscuits et crackers": ["biscuit", "cookie", "sable", "cracker", "galette", "farine"],
    "Sauces et dips": ["sauce", "dip", "condiment", "mayonnaise", "ketchup", "vinaigrette", "houmous", "tartinade"],
    "Boissons lactées": ["lait", "latte", "boisson lactee", "milk"],
    "Boissons gazeuses": ["gazeu", "petillant", "soda", "limonade"],
    "Gâteaux": ["gateau", "cake", "financier", "madeleine", "muffin", "brownie", "tarte", "moelleux", "brioche"],
    "Thés et infusions de plantes": ["the", "infusion", "tisane"],
}
# A product whose name says one of these words belongs to one of these sub-categories (a yogurt is in "Yaourts")
NAME_SUB_CATEGORY: dict[str, set[str]] = {
    "yaourt": {"Yaourts"}, "skyr": {"Yaourts"},
    "chips": {"Chips et nachos", "Snacks « meilleurs pour la santé »"},
    "biscuit": {"Biscuits et crackers"}, "cookie": {"Biscuits et crackers"}, "sable": {"Biscuits et crackers"},
    "cracker": {"Biscuits et crackers"},
    "sauce": {"Sauces et dips"}, "latte": {"Boissons lactées"},
    "soda": {"Boissons gazeuses"}, "limonade": {"Boissons gazeuses"},
    "croquette": {"Aliments pour chiens", "Aliments pour chats"}, "patee": {"Aliments pour chiens", "Aliments pour chats"},
    "creme glacee": {"Glaces"}, "sorbet": {"Glaces"},
}
# Strong flavors that never go twice in one product: a tea (or coffee) family, chocolates
TEA_WORDS = ["the", "matcha", "hojicha", "sencha", "oolong", "cafe", "chai"]
LAB_ID = re.compile(r"\blabo-[a-z]+")
# Words too vague to say that a flavor appears in a recipe ("Thé vert matcha" is found by "matcha", not "vert")
FLAVOR_STOP_WORDS = {
    "note", "fleur", "fleurs", "zeste", "frais", "fraiche", "grille", "grillee", "torrefie", "torrefiee", "roti",
    "rotie", "doux", "douce", "fume", "fumee", "vert", "verte", "noir", "noire", "blanc", "blanche", "nature", "sucre",
    "sucree", "affine", "madagascar", "ceylan", "sicile", "damas", "alphonso", "poivree", "feu", "bois", "aigre",
    "caramelise", "mure", "concentre", "assam", "the", "des", "aux", "les",
}

VERDICT_WORD = {"durable": "tendance durable", "a-confirmer": "à confirmer", "buzz": "buzz"}
PHASE_WORD = {"emergence": "émergence", "croissance": "croissance", "maturite": "maturité", "declin": "déclin"}

# The words that say a product carries the trend (accent-free). Alternatives; inside one, every word must appear
# (hot honey = a honey and a chili). Default: the trend's name. A catalogue flavor matching one alternative by
# itself is the trend's own flavor ("signature").
TREND_WORDS: dict[str, list[list[str]]] = {
    "hot_honey": [["hot honey"], ["miel pimente"], ["miel epice"], ["miel", "piment"]],
    "smash_burger": [["smash"], ["burger"], ["boeuf"]],  # a smash burger is grilled beef first
    "prime_drink": [["prime"]],
    "grimace_shake": [["grimace"]],
    "chamoy_pickle": [["chamoy"]],
}

DASHES = re.compile("[—–‒―]")  # em dash, en dash, figure dash, horizontal bar
EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿⬀-⯿️‍]")
ENGLISH = re.compile(r"\b(the|with|and|for|of|your|our)\b", re.I)

# Fallback (built by code): one sub-category and four base ingredients per lab
FALLBACK_THEME = {
    "labo-boissons": "Boissons peu ou pas alcoolisées",
    "labo-laitiers": "Desserts frais et instantanés",
    "labo-sucre": "Biscuits et crackers",
    "labo-sale": "Sauces et dips",
    "labo-snacks": "Snacks cuits au four ou soufflés",
    "labo-complements": "Esprit et énergie",
    "labo-animal": "Aliments pour chiens",
}
FALLBACK_INGREDIENTS = {
    "labo-boissons": ["Eau gazeuse", "Sucre de canne", "Jus de citron", "Acide citrique"],
    "labo-laitiers": ["Lait entier", "Crème", "Sucre", "Amidon de maïs"],
    "labo-sucre": ["Farine de blé", "Beurre", "Sucre", "Œufs"],
    "labo-sale": ["Huile de colza", "Vinaigre", "Moutarde", "Sel"],
    "labo-snacks": ["Maïs", "Huile de tournesol", "Sel", "Sucre"],
    "labo-complements": ["Pectine", "Sucre de canne", "Acide citrique", "Extraits de plantes"],
    "labo-animal": ["Viande de poulet", "Riz", "Pois", "Huile de saumon"],
}
LAB_SHORT = {
    "labo-boissons": "boissons", "labo-laitiers": "laitiers", "labo-sucre": "sucré", "labo-sale": "salé",
    "labo-snacks": "snacks", "labo-complements": "compléments", "labo-animal": "animaux",
}  # fmt: skip
FALLBACK_DIFFERENTIATION = ("Piste construite par le code à partir du catalogue, faute de réponse valide de l'IA : "
                            "à préciser par l'équipe avant tout brief.")  # fmt: skip
FALLBACK_ACTIONS = ["Qualifier la piste avec le labo", "Choisir les arômes à tester", "Relancer la proposition au prochain calcul"]


class InvalidProduct(ValueError):
    pass


def system_prompt() -> str:
    return SYSTEM_PROMPT_FILE.read_text(encoding="utf-8").strip()


# ---------------------------------------------------------------- Input to the model


def reasons_for_prompt(verdict: TrendVerdict, k: int = 3) -> list[str]:
    """2 or 3 French reasons from verdict.why: the heaviest sources with data, those that agree with the verdict first."""
    lines = [w for w in verdict.why if w.confidence > 0 and w.reason]
    want = -1 if verdict.verdict == "buzz" else 1
    if verdict.verdict == "durable":
        lines.sort(key=lambda w: (w.value != want, -w.effective_weight))
    else:  # a-confirmer: show the mixed picture, heaviest first
        lines.sort(key=lambda w: -w.effective_weight)
    out = [f"{w.label or SOURCE_LABEL.get(w.source, w.source)} : {w.reason}" for w in lines[:k]]
    if not out:
        out = [s.reasons[0] for s in verdict.signals if s.confidence > 0 and s.reasons][:k]
    return out


def _trend_words(verdict: TrendVerdict) -> list[list[str]]:
    return TREND_WORDS.get(verdict.trend, [[normalize(verdict.name)]])


def _matches(text: str, alternatives: list[list[str]]) -> bool:
    text = normalize(text)
    return any(all(re.search(r"\b" + re.escape(w), text) for w in alt) for alt in alternatives)


def _readable(verdict: TrendVerdict) -> str:
    """The trend words for the model: 'hojicha' ; for hot honey: 'hot honey' or 'miel pimente' or ... or 'miel' + 'piment'."""
    return " or ".join(" + ".join(f'"{w}"' for w in alt) for alt in _trend_words(verdict))


def signature_in_catalogue(verdict: TrendVerdict, cat: Catalogue) -> CatalogueItem | None:
    """The catalogue flavor that is the trend's own flavor, if any (matcha, yuzu: yes; hojicha, hot honey: no)."""
    words = _trend_words(verdict)
    return next((item for item in cat.items if _matches(item.name, words)), None)


def lab_affinity(verdict: TrendVerdict, subset: list[CatalogueItem]) -> list[str]:
    """Labs ranked by how much they already use the trend's flavors (sum of relevance of the subset's flavors)."""
    weight = {lab: sum(relevance(i, verdict.trend, verdict.name) for i in subset if lab in i.labs) for lab in LABS}
    order = list(LABS)
    return sorted(LABS, key=lambda lab: (-weight[lab], order.index(lab)))


def carries_trend(flavors: list[Flavor], name: str, verdict: TrendVerdict, cat: Catalogue) -> bool:
    """The product carries the trend: it has a flavor to develop, or its name and flavors name the trend
    (for hot honey: a honey and a chili)."""
    if any(not f.in_catalogue for f in flavors):
        return True
    return _matches(" | ".join([name] + [f.name for f in flavors]), _trend_words(verdict))


def build_user_prompt(verdict: TrendVerdict, n: int, k: int, subset: list[CatalogueItem], previous: list[ProductIdea],
                      cat: Catalogue, refused: str | None = None) -> str:  # fmt: skip
    lines = [
        f"TREND: {verdict.name}",
        f"VERDICT: {verdict.verdict} ({VERDICT_WORD.get(verdict.verdict, verdict.verdict)})",
        f"PHASE: {PHASE_WORD.get(verdict.phase, verdict.phase)}",
        "WHY (from our data, in French):",
        *[f"- {r}" for r in reasons_for_prompt(verdict)],
        "",
        "LABS (id: name; sub-categories separated by ' | '):",
        *[f"- {lab}: {info['name']}; " + " | ".join(info["themes"]) for lab, info in LABS.items()],
        "",
        "LEAD TIMES: " + " | ".join(f'"{t}"' for t in LEAD_TIMES),
        "",
        "FLAVOUR CATALOGUE EXTRACT (code | name | labs that already use it):",
        *[f"{i.code} | {i.name} | {', '.join(i.labs)}" for i in subset],
        "",
    ]
    sig = signature_in_catalogue(verdict, cat)
    if sig is not None and sig in subset:
        lines.append(f"TREND'S OWN FLAVOUR: in the catalogue ({sig.code} | {sig.name}).")
    else:
        lines.append(f"TREND'S OWN FLAVOUR: no catalogue flavour is named after {verdict.name}. If the product needs "
                     "the trend's own flavour, add it as a new flavour (code null).")  # fmt: skip
        combos = [alt for alt in _trend_words(verdict) if len(alt) > 1]
        if combos:
            lines.append("It can also be made from catalogue flavours used together: "
                         + " ; ".join(" + ".join(alt) for alt in combos) + ".")  # fmt: skip
    lines.append(f"TREND WORDS: at least one ingredient, and the name or a flavour, must contain {_readable(verdict)}.")
    suggested = allowed_labs(verdict, subset, previous)
    lines.append("SUGGESTED LABS (where our catalogue flavours for this trend are already used, best first): "
                 + ", ".join(suggested))  # fmt: skip
    lines += ["", "ALREADY PROPOSED FOR THIS TREND:"]
    if previous:
        lines += [f'- "{p.name}" ({p.lab}, {p.sub_category})' for p in previous]
        used = ", ".join(sorted({p.lab for p in previous}))
        lines.append(f"The new product must be another kind of product, in another lab than: {used}.")
    else:
        lines.append("- none")
    if refused:
        lines += ["", "YOUR PREVIOUS ANSWER WAS REFUSED BY OUR CHECKER:", refused,
                  "Write a corrected product that follows every rule."]  # fmt: skip
    lines += ["", f"TASK: write product {k + 1} of {n} for this trend, as one JSON object."]
    return "\n".join(lines)


def refusal_text(obj, error: Exception) -> str:
    """What the model is told on its second attempt: the refused answer (short) and the reason."""
    if isinstance(obj, dict):
        short = {key: obj.get(key) for key in ("name", "lab", "sub_category", "flavors", "lead_time")}
        answer = json.dumps(short, ensure_ascii=False)
    else:
        answer = "(no JSON object)"
    return f"answer: {answer}\nreason: {error}"


def allowed_labs(verdict: TrendVerdict, subset: list[CatalogueItem], previous: list[ProductIdea]) -> list[str]:
    """The labs the model may choose: the SUGGESTED_LABS labs that use the trend's flavors most, among those not used
    yet by a previous product of the trend (each product of a trend goes to another lab)."""
    used = {p.lab for p in previous}
    return [lab for lab in lab_affinity(verdict, subset) if lab not in used][:SUGGESTED_LABS] or list(LABS)


def product_schema(subset: list[CatalogueItem], labs: list[str] | None = None) -> dict:
    """JSON schema for Ollama's structured output (one product): only the allowed labs and their themes."""
    labs = list(labs or LABS)
    themes = sorted({t for lab in labs for t in LABS[lab]["themes"]})
    return {
        "type": "object",
        "properties": {  # order matters: the model settles the lab and the shelf before naming the product
            "lab": {"type": "string", "enum": labs},
            "sub_category": {"type": "string", "enum": themes},
            "name": {"type": "string"},
            "flavors": {
                "type": "array", "minItems": 1, "maxItems": 3,
                "items": {
                    "type": "object",
                    "properties": {
                        "code": {"anyOf": [{"type": "string", "enum": [i.code for i in subset]}, {"type": "null"}]},
                        "name": {"type": "string"},
                    },
                    "required": ["code", "name"],
                },
            },  # fmt: skip
            "ingredients": {"type": "array", "minItems": 4, "maxItems": 4, "items": {"type": "string"}},
            "differentiation": {"type": "string"},
            "actions": {"type": "array", "minItems": 3, "maxItems": 3, "items": {"type": "string"}},
            "lead_time": {"type": "string", "enum": LEAD_TIMES},
        },
        "required": ["lab", "sub_category", "name", "flavors", "ingredients", "differentiation", "actions", "lead_time"],
    }


# ---------------------------------------------------------------- Checking the answer


def _lab_names(text: str) -> str:
    """An internal lab id written by the model ("au labo-boissons") becomes the lab's name ("au labo Boissons"): a
    deterministic repair, nothing invented (coordinator fix, 2026-12-02: this alone refused 3 of 9 products)."""
    def name(m: re.Match) -> str:
        lab = LABS.get(m.group(0))
        return f"labo {lab['name']}" if lab else m.group(0)
    return LAB_ID.sub(name, text)


def _clean(text) -> str:
    return re.sub(r"\s+", " ", str(text)).strip()


def _clean_item(text) -> str:
    """An ingredient or an action: no trailing period, capital first letter."""
    t = _lab_names(_clean(text)).rstrip(" .;")  # screen text: a lab id becomes the lab's name
    return t[:1].upper() + t[1:] if t else t


def _canonical(value: str, allowed) -> str | None:
    """The allowed value that matches `value` (exact, or same once accents, case and quotes are removed)."""
    if value in allowed:
        return value
    key = re.sub(r"[«»\"'’]", "", normalize(value)).strip()
    for a in allowed:
        if re.sub(r"[«»\"'’]", "", normalize(a)).strip() == key:
            return a
    return None


def _check_text(field: str, text: str) -> None:
    if LAB_ID.search(text):
        raise InvalidProduct(f"{field}: internal lab id in a screen text ({text[:60]!r}); write the lab's name")
    if DASHES.search(text):
        raise InvalidProduct(f"{field}: dash character")
    if EMOJI.search(text):
        raise InvalidProduct(f"{field}: emoji")
    if ENGLISH.search(text):
        raise InvalidProduct(f"{field}: English words ({text[:60]!r})")


def resolve_flavors(raw_flavors, cat: Catalogue) -> list[Flavor]:
    """Model flavors -> contract Flavors. A code must exist in the catalogue; a null code is a new flavor, unless its
    name is exactly a catalogue flavor (then that flavor is used)."""
    if not isinstance(raw_flavors, list) or not 1 <= len(raw_flavors) <= 3:
        raise InvalidProduct("flavors: 1 to 3 expected")
    out: list[Flavor] = []
    for f in raw_flavors:
        if not isinstance(f, dict):
            raise InvalidProduct("flavors: objects expected")
        code = f.get("code")
        code = _clean(code) if code not in (None, "", "null", "NULL", "None") else None
        name = _clean(f.get("name") or "")
        if code is not None:
            item = cat.get(code)
            if item is None:
                raise InvalidProduct(f"flavors: unknown code {code}")
            out.append(Flavor(name=item.name, code=item.code, in_catalogue=True, color=item.color))
            continue
        if not name or len(name) > FLAVOR_NAME_MAX:
            raise InvalidProduct(f"flavors: bad new flavor name {name!r}")
        _check_text("flavor", name)
        item = cat.find_by_name(name)
        if item is not None:
            out.append(Flavor(name=item.name, code=item.code, in_catalogue=True, color=item.color))
        else:
            out.append(Flavor(name=name, code=None, in_catalogue=False, color=new_flavor_color(name)))
    keys = [f.code or normalize(f.name) for f in out]
    if len(set(keys)) != len(keys):
        raise InvalidProduct("flavors: duplicates")
    teas = [f.name for f in out if (cat.get(f.code) and cat.get(f.code).family_code == "THE")
            or (not f.in_catalogue and _matches(f.name, [[w] for w in TEA_WORDS]))]  # fmt: skip
    if len(teas) > 1:
        raise InvalidProduct(f"flavors: two teas or coffees in one product ({', '.join(teas)}): keep only the first")
    if sum(_matches(f.name, [["chocolat"]]) for f in out) > 1:
        raise InvalidProduct("flavors: two chocolates in one product: keep only one")
    return out


def idea_from_answer(obj: dict, verdict: TrendVerdict, cat: Catalogue, previous: list[ProductIdea] = (),
                     labs: list[str] | None = None) -> ProductIdea:  # fmt: skip
    """Check every field of the model's answer and build the ProductIdea. Raises InvalidProduct.
    `labs`: the labs allowed for this product (None: any of the 7)."""
    if not isinstance(obj, dict):
        raise InvalidProduct("not an object")
    name = _lab_names(_clean(obj.get("name", "")))
    if not 3 <= len(name) <= NAME_MAX:
        raise InvalidProduct(f"name: 3 to {NAME_MAX} characters ({name!r})")
    lab = _canonical(_clean(obj.get("lab", "")), list(LABS))
    if lab is None:
        raise InvalidProduct(f"lab: unknown {obj.get('lab')!r}")
    sub = _canonical(_clean(obj.get("sub_category", "")), LABS[lab]["themes"])
    if sub is None:
        raise InvalidProduct(f"sub_category: {obj.get('sub_category')!r} is not a theme of {lab}")
    flavors = resolve_flavors(obj.get("flavors"), cat)
    ingredients = obj.get("ingredients")
    if not isinstance(ingredients, list) or len(ingredients) != 4:
        raise InvalidProduct("ingredients: exactly 4 expected")
    ingredients = [_clean_item(i) for i in ingredients]
    if any(not i or len(i) > INGREDIENT_MAX for i in ingredients) or len({normalize(i) for i in ingredients}) != 4:
        raise InvalidProduct("ingredients: empty, too long or duplicated")
    actions = obj.get("actions")
    if not isinstance(actions, list) or len(actions) != 3:
        raise InvalidProduct("actions: exactly 3 expected")
    actions = [_clean_item(a) for a in actions]
    if any(not ACTION_MIN <= len(a) <= ACTION_MAX for a in actions) or len({normalize(a) for a in actions}) != 3:
        raise InvalidProduct("actions: too short, too long or duplicated")
    differentiation = _lab_names(_clean(obj.get("differentiation", "")))
    if not DIFF_MIN <= len(differentiation) <= DIFF_MAX:
        raise InvalidProduct(f"differentiation: {DIFF_MIN} to {DIFF_MAX} characters")
    lead_time = _canonical(_clean(obj.get("lead_time", "")), LEAD_TIMES)
    if lead_time is None:
        raise InvalidProduct(f"lead_time: {obj.get('lead_time')!r} not allowed")
    if any(not f.in_catalogue for f in flavors) and lead_time not in SLOW_LEAD_TIMES:
        raise InvalidProduct("lead_time: a new flavor needs at least 6 to 12 months")
    if labs is not None and lab not in labs:
        raise InvalidProduct(f"lab: {lab} is not one of the suggested labs ({', '.join(labs)})")
    if not _matches(" | ".join(ingredients), _trend_words(verdict)) and not any(
            _matches(i, [[normalize(f.name).split(" (")[0]]]) for i in ingredients for f in flavors if not f.in_catalogue):
        raise InvalidProduct(f"ingredients: one ingredient must name the trend itself, with {_readable(verdict)}")
    for word, subs in NAME_SUB_CATEGORY.items():
        if _matches(name, [[word]]) and sub not in subs:
            raise InvalidProduct(f"sub_category: a product named {name!r} belongs to {' or '.join(sorted(subs))}; "
                                 f"if that is not possible in the suggested labs, choose another kind of product")
    words = SUB_CATEGORY_WORDS.get(sub)
    if words and not _matches(" | ".join([name] + ingredients), [[w] for w in words]):
        raise InvalidProduct(f"sub_category: a product in {sub!r} must say so in its name or ingredients "
                             f"(one of: {', '.join(words)}); choose the sub-category that matches the product")
    recipe = " | ".join([name] + ingredients)
    absent = []
    for f in flavors:
        if not f.in_catalogue:
            continue
        words = [w for w in re.split(r"[^a-z]+", normalize(f.name)) if len(w) >= 3 and w not in FLAVOR_STOP_WORDS]
        if words and not _matches(recipe, [[w] for w in words]):
            absent.append(f)
    if absent:
        # Repair rather than refuse (coordinator fix, 2026-12-02): a catalogue flavour the recipe never mentions is
        # simply dropped, as the refusal itself suggested, when the remaining flavours still carry the trend.
        kept = [f for f in flavors if f not in absent]
        if not kept or not carries_trend(kept, name, verdict, cat):
            raise InvalidProduct(f"flavors: {absent[0].name!r} appears neither in the name nor in the ingredients: add it "
                                 "to the ingredients or remove this flavour")  # fmt: skip
        flavors = kept
    if not carries_trend(flavors, name, verdict, cat):
        raise InvalidProduct(f"flavors: none of them carries the trend {verdict.name} (put the trend's own flavour "
                             "first, from the catalogue or as a new flavour)")  # fmt: skip
    for field, text in [("name", name), ("differentiation", differentiation)] + \
            [("ingredient", i) for i in ingredients] + [("action", a) for a in actions]:  # fmt: skip
        _check_text(field, text)
    for p in previous:
        if normalize(p.name) == normalize(name):
            raise InvalidProduct("name: same as a previous product")
        if (p.lab, p.sub_category) == (lab, sub):
            raise InvalidProduct(f"same lab and sub-category as the previous product {p.name!r} ({lab}, {sub}): "
                                 "choose another lab")  # fmt: skip
    return ProductIdea(
        trend=verdict.trend, name=name, lab=lab, sub_category=sub, flavors=flavors, ingredients=ingredients,
        differentiation=differentiation, actions=actions, lead_time=lead_time, written_by_ai=True, fallback=False,
    )  # fmt: skip


# ---------------------------------------------------------------- Fallback (built by code)


def fallback_idea(verdict: TrendVerdict, cat: Catalogue, subset: list[CatalogueItem], previous: list[ProductIdea]) -> ProductIdea:
    """A plain product built by code, in the lab where the trend's flavors are most at home (a lab not used yet):
    the trend's own flavor first (from the catalogue, or a new flavor to develop), then the most relevant catalogue
    flavor of that lab."""
    used = {p.lab for p in previous}
    lab = next((x for x in lab_affinity(verdict, subset) if x not in used), lab_affinity(verdict, subset)[0])
    sig = signature_in_catalogue(verdict, cat)
    if sig is not None:
        first = Flavor(name=sig.name, code=sig.code, in_catalogue=True, color=sig.color)
    else:
        first = Flavor(name=verdict.name, code=None, in_catalogue=False, color=new_flavor_color(verdict.name))
    # the second flavor pairs with the first: another family than the trend's own (no tea with a tea)
    own_family = sig.family_code if sig is not None else (subset[0].family_code if subset else None)
    second = next((i for i in subset if lab in i.labs and i.family_code != own_family), None)
    flavors = [first] + ([Flavor(name=second.name, code=second.code, in_catalogue=True, color=second.color)]
                         if second else [])  # fmt: skip
    name = f"Piste {verdict.name} ({LAB_SHORT[lab]})"
    if len(name) > NAME_MAX:
        name = f"Piste {verdict.name}"[:NAME_MAX].rstrip()
    return ProductIdea(
        trend=verdict.trend, name=name, lab=lab, sub_category=FALLBACK_THEME[lab], flavors=flavors,
        ingredients=list(FALLBACK_INGREDIENTS[lab]), differentiation=FALLBACK_DIFFERENTIATION,
        actions=list(FALLBACK_ACTIONS), lead_time="3 à 6 mois" if first.in_catalogue else "6 à 12 mois",
        written_by_ai=False, fallback=True,
    )  # fmt: skip


# ---------------------------------------------------------------- Entry point


FINAL_NAMESPACE = "opportunities/final"  # the accepted ideas of a trend, frozen (see propose)


def _final_key(verdict: TrendVerdict, n: int, subset: list[CatalogueItem], system: str) -> str:
    """Everything the proposals depend on: same inputs -> same frozen products, model on or off."""
    return cache_key("v1", verdict.trend, verdict.name, verdict.verdict, verdict.phase, n,
                     reasons_for_prompt(verdict), [c.code for c in subset], system)  # fmt: skip


def _idea_from_dict(d: dict) -> ProductIdea:
    return ProductIdea(**{**d, "flavors": [Flavor(**f) for f in d["flavors"]]})


def propose(verdict: TrendVerdict, n: int, catalogue: Catalogue | None = None) -> list[ProductIdea]:
    """n product ideas for a trend (n = contract.PRODUCTS_PER_VERDICT[verdict.verdict] in the run).

    The accepted ideas are frozen in cache/opportunities/final/ (coordinator fix, 2026-12-02): a refused first answer
    is never cached by local_ai, and the second attempt's input contains the refusal, so without this freeze a rerun
    had to call the model again, and with the model off it fell back to code-built ideas. Fallbacks are never frozen:
    the next run tries the model again.
    """
    if n <= 0:
        return []
    cat = catalogue or load_catalogue()
    subset = select_for_trend(cat, verdict.trend, verdict.name)
    system = system_prompt()
    key = _final_key(verdict, n, subset, system)
    frozen = cache_get(FINAL_NAMESPACE, key)
    if frozen is not None:
        return [_idea_from_dict(d) for d in frozen["ideas"]]
    ideas = _propose_with_model(verdict, n, cat, subset, system)
    if not any(i.fallback for i in ideas):
        cache_put(FINAL_NAMESPACE, key, {"trend": verdict.trend, "ideas": [to_dict(i) for i in ideas]})
    return ideas


def _propose_with_model(verdict: TrendVerdict, n: int, cat: Catalogue, subset: list[CatalogueItem], system: str
                        ) -> list[ProductIdea]:  # fmt: skip
    ideas: list[ProductIdea] = []
    for k in range(n):
        previous = list(ideas)
        labs = allowed_labs(verdict, subset, previous)
        schema = product_schema(subset, labs)
        refused: str | None = None
        idea = None
        # Two attempts. The model runs at temperature 0: asking again with the same input gives the same answer,
        # so the second attempt shows the model its refused answer and the reason (a new input, a new answer).
        for attempt in range(ATTEMPTS):
            user = build_user_prompt(verdict, n, k, subset, previous, cat, refused)
            seen: dict = {}

            def validate(obj, previous=previous, seen=seen, labs=labs):
                seen["obj"] = obj
                try:
                    idea_from_answer(obj, verdict, cat, previous, labs)
                except InvalidProduct as e:
                    seen["error"] = e
                    raise

            obj = None
            try:
                obj = local_ai.ask_json(system, user, namespace=NAMESPACE, schema=schema, validate=validate, retries=0)
                idea = idea_from_answer(obj, verdict, cat, previous, labs)  # also re-checks a cached answer
                break
            except InvalidProduct as e:  # a cached answer that today's checks refuse
                seen.setdefault("obj", obj)
                seen["error"] = e
            except local_ai.AIError as e:
                seen.setdefault("error", e)
            log.info("%s product %d/%d, attempt %d refused: %s", verdict.trend, k + 1, n, attempt + 1, seen["error"])
            refused = refusal_text(seen.get("obj"), seen["error"])
        if idea is None:
            log.warning("%s product %d/%d: no valid model answer after %d attempts, fallback built by code",
                        verdict.trend, k + 1, n, ATTEMPTS)  # fmt: skip
            idea = fallback_idea(verdict, cat, subset, ideas)
        ideas.append(idea)
    return ideas
