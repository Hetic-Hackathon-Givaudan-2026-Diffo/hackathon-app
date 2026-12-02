"""Tests of the opportunities brick (pipeline 2): catalogue, proposals (model mocked), scores, run.

Run from ia/:  ../.venv/bin/python -m pytest tests/test_opportunities.py
"""

from __future__ import annotations

import copy
import itertools
import json
import re
from dataclasses import replace

import pytest

from pipeline import common, local_ai
from pipeline.contract import (
    CRITERIA, LABS, LEAD_TIMES, PRODUCTS_PER_VERDICT, SOURCE_FAMILY, SOURCE_LABEL, SOURCES, WEIGHTS, Flavor, ProductIdea,
    WhyLine, to_dict,
)  # fmt: skip
from pipeline.opportunities import catalogue as catalogue_mod
from pipeline.opportunities import proposer, run, scorer
from pipeline.opportunities.catalogue import check_catalogue, load_catalogue, select_for_trend
from pipeline.opportunities.fixtures import fixture_verdicts
from pipeline.opportunities.proposer import InvalidProduct, idea_from_answer, propose
from pipeline.opportunities.scorer import round_half_up, score

DASH = re.compile("[—–]")


@pytest.fixture(autouse=True)
def isolated_cache(monkeypatch, tmp_path):
    """Every test caches in a temporary folder, never in the real g18-pipeline/cache/ (propose() freezes its ideas)."""
    path = tmp_path / "cache"
    monkeypatch.setattr(common, "CACHE", path)
    return path


@pytest.fixture(scope="module")
def cat():
    return load_catalogue()


@pytest.fixture()
def verdicts():
    return {v.trend: v for v in fixture_verdicts()}


def answer(**over) -> dict:
    """A valid model answer for hojicha (dairy drink, one new flavor)."""
    obj = {
        "name": "Latte glacé au hojicha",
        "lab": "labo-laitiers",
        "sub_category": "Boissons lactées",
        "flavors": [{"code": None, "name": "Hojicha (thé vert torréfié)"}, {"code": "AR-SUC-1017", "name": "Caramel"}],
        "ingredients": ["Lait entier", "Poudre de hojicha", "Caramel", "Crème"],
        "differentiation": "Une note torréfiée et douce, sans amertume : les boissons lactées du rayon restent au café ou au cacao.",
        "actions": ["Vérifier l'intérêt de deux clients laitiers", "Rédiger le brief de l'arôme hojicha",
                    "Préparer un échantillon peu sucré"],
        "lead_time": "6 à 12 mois",
    }  # fmt: skip
    obj.update(over)
    return obj


def assert_idea_valid(idea: ProductIdea, cat) -> None:
    assert idea.lab in LABS
    assert idea.sub_category in LABS[idea.lab]["themes"]
    assert idea.lead_time in LEAD_TIMES
    assert len(idea.ingredients) == 4 and all(i.strip() for i in idea.ingredients)
    assert len(idea.actions) == 3 and all(a.strip() for a in idea.actions)
    assert 1 <= len(idea.flavors) <= 3
    assert len(idea.name) <= 40
    for f in idea.flavors:
        assert re.match(r"^#[0-9A-Fa-f]{6}$", f.color)
        if f.in_catalogue:
            assert cat.get(f.code) is not None and cat.get(f.code).name == f.name
        else:
            assert f.code is None and f.name
    for text in [idea.name, idea.differentiation, *idea.ingredients, *idea.actions]:
        assert not DASH.search(text)


# ---------------------------------------------------------------- Catalogue


def test_catalogue_is_sound(cat):
    assert cat.simulated is True
    assert 70 <= len(cat) <= 90
    assert check_catalogue(cat) == []
    per_lab = {lab: sum(lab in i.labs for i in cat.items) for lab in LABS}
    assert all(n >= 8 for n in per_lab.values()), per_lab
    for i in cat.items:
        assert re.match(r"^AR-[A-Z]{3}-\d{4}$", i.code) and i.in_catalogue


def test_catalogue_colors_are_pastel_not_green_nor_orange(cat):
    for i in cat.items:
        r, g, b = (int(i.color[k : k + 2], 16) for k in (1, 3, 5))
        assert min(r, g, b) >= 0xA0, i  # light
        assert not (g - max(r, b) > 25), i  # not a plain green
        assert not (r - g > 40 and g - b > 25), i  # not a plain orange


def test_catalogue_leaves_some_trends_out(cat):
    names = [catalogue_mod.normalize(i.name) for i in cat.items]
    assert any("matcha" in n for n in names) and any("yuzu" in n for n in names)
    assert any("miel" in n for n in names) and any("piment" in n for n in names)
    assert not any("hojicha" in n for n in names)  # products must ask for a new flavor
    assert not any("hot honey" in n or "miel pimente" in n for n in names)


def test_subset_is_short_and_relevant(cat):
    for trend in fixture_verdicts():
        sub = select_for_trend(cat, trend.trend, trend.name)
        assert 1 <= len(sub) <= 60
        assert len({i.code for i in sub}) == len(sub)
        assert all(catalogue_mod.relevance(i, trend.trend, trend.name) > 0 for i in sub)
        for lab in proposer.allowed_labs(trend, sub, []):  # the suggested labs have flavors to offer
            assert sum(lab in i.labs for i in sub) >= 2
        assert sub == select_for_trend(cat, trend.trend, trend.name)  # deterministic
    matcha = select_for_trend(cat, "matcha", "Matcha")
    assert matcha[0].code == "AR-THE-0802"
    assert len(select_for_trend(cat, "matcha", "Matcha", limit=500)) <= 60


# ---------------------------------------------------------------- Checking the model's answer


def test_valid_answer_gives_a_valid_idea(cat, verdicts):
    idea = idea_from_answer(answer(), verdicts["hojicha"], cat)
    assert_idea_valid(idea, cat)
    assert idea.written_by_ai and not idea.fallback
    assert idea.flavors[0].in_catalogue is False and idea.flavors[0].code is None
    assert idea.flavors[1].name == "Caramel au beurre salé"  # catalogue name wins over the model's


def test_new_flavor_named_like_a_catalogue_flavor_is_the_catalogue_one(cat, verdicts):
    obj = answer(name="Latte glacé au matcha", flavors=[{"code": None, "name": "Thé vert matcha"}], lead_time="3 à 6 mois",
                 ingredients=["Lait entier", "Thé vert matcha en poudre", "Sucre de canne", "Crème"])  # fmt: skip
    idea = idea_from_answer(obj, verdicts["matcha"], cat)
    assert idea.flavors[0].code == "AR-THE-0802" and idea.flavors[0].in_catalogue


@pytest.mark.parametrize(
    "over",
    [
        {"lab": "labo-cosmetiques"},
        {"sub_category": "Glaces", "lab": "labo-boissons"},  # a theme of another lab
        {"flavors": [{"code": "AR-ZZZ-9999", "name": "Inventé"}]},
        {"flavors": []},
        {"ingredients": ["Lait", "Sucre", "Thé"]},
        {"ingredients": ["Lait", "Sucre", "Thé", "Crème", "Sel"]},
        {"actions": ["Qualifier la piste", "Préparer le brief"]},
        {"lead_time": "2 semaines"},
        {"lead_time": "1 à 2 mois"},  # a new flavor cannot be that fast
        {"name": "Un nom de produit beaucoup trop long pour tenir sur le pack"},
        {"name": "Latte glacé — hojicha"},
        {"differentiation": "Une boisson douce \U0001F375 et torréfiée, pour tous les rayons frais."},
        {"differentiation": "The best roasted tea latte for the chilled shelf."},
        # nothing in the product carries the trend
        {"name": "Yaourt vanille et caramel", "lead_time": "3 à 6 mois", "sub_category": "Yaourts",
         "flavors": [{"code": "AR-SUC-1004", "name": "Vanille"}, {"code": "AR-SUC-1017", "name": "Caramel"}]},
        # no ingredient names the trend
        {"ingredients": ["Lait entier", "Thé vert", "Sucre de canne", "Crème"]},
        # a milk drink filed under yogurts
        {"sub_category": "Yaourts"},
    ],
)
def test_invalid_answers_are_refused(cat, verdicts, over):
    with pytest.raises(InvalidProduct):
        idea_from_answer(answer(**over), verdicts["hojicha"], cat)


def test_second_product_must_differ(cat, verdicts):
    first = idea_from_answer(answer(), verdicts["hojicha"], cat)
    with pytest.raises(InvalidProduct):
        idea_from_answer(answer(name="Boisson lactée hojicha"), verdicts["hojicha"], cat, [first])
    other = answer(name="Sablé au hojicha", lab="labo-sucre", sub_category="Biscuits et crackers",
                   ingredients=["Farine de blé", "Beurre", "Sucre", "Poudre de hojicha"])  # fmt: skip
    assert idea_from_answer(other, verdicts["hojicha"], cat, [first]).lab == "labo-sucre"


# ---------------------------------------------------------------- Proposing (model mocked)


def test_propose_with_mocked_model(cat, verdicts, monkeypatch):
    answers = iter([answer(), answer(name="Sablé au hojicha", lab="labo-sucre", sub_category="Biscuits et crackers",
                                     ingredients=["Farine de blé", "Beurre", "Sucre", "Poudre de hojicha"])])  # fmt: skip
    calls = []

    def fake_ask_json(system, user, *, namespace, schema=None, validate=None, retries=2, **kw):
        calls.append((namespace, retries, user, schema))
        obj = next(answers)
        if validate:
            validate(obj)
        return obj

    monkeypatch.setattr(local_ai, "ask_json", fake_ask_json)
    ideas = propose(verdicts["hojicha"], 2, catalogue=cat)
    assert [i.lab for i in ideas] == ["labo-laitiers", "labo-sucre"]
    assert all(not i.fallback for i in ideas)
    for i in ideas:
        assert_idea_valid(i, cat)
    assert len(calls) == 2 and calls[0][0] == "opportunities/propose"
    assert calls[0][1] == 0  # one call per attempt: the brick runs its own two attempts
    assert "Latte glacé au hojicha" in calls[1][2]  # the second call knows the first product
    assert "labo-laitiers" not in calls[1][3]["properties"]["lab"]["enum"]  # and must go to another lab


def test_second_attempt_shows_the_refused_answer(cat, verdicts, monkeypatch):
    calls = []
    answers = iter([answer(lab="labo-boissons"), answer()])  # Boissons lactées is not a theme of labo-boissons

    def fake_ask_json(system, user, *, namespace, schema=None, validate=None, retries=2, **kw):
        calls.append(user)
        obj = next(answers)
        try:
            validate(obj)
        except InvalidProduct as e:
            raise local_ai.AIError(f"no valid answer after 1 attempts: {e}") from e
        return obj

    monkeypatch.setattr(local_ai, "ask_json", fake_ask_json)
    ideas = propose(verdicts["hojicha"], 1, catalogue=cat)
    assert len(calls) == 2 and not ideas[0].fallback and ideas[0].lab == "labo-laitiers"
    assert "REFUSED" not in calls[0]
    assert "REFUSED" in calls[1] and "sub_category" in calls[1] and "labo-boissons" in calls[1]


def test_fallback_when_the_answer_is_invalid_twice(cat, verdicts, monkeypatch, tmp_path):
    raw_calls = []

    def bad_call(system, user, schema, model, num_ctx, timeout):
        raw_calls.append(user)
        return json.dumps(answer(ingredients=["Lait", "Sucre"]), ensure_ascii=False)  # always invalid

    monkeypatch.setattr(common, "CACHE", tmp_path)
    monkeypatch.setattr(local_ai, "_call", bad_call)
    monkeypatch.setattr(local_ai.time, "sleep", lambda s: None)
    ideas = propose(verdicts["hojicha"], 1, catalogue=cat)
    assert len(raw_calls) == 2  # two attempts, then the code takes over
    assert "REFUSED" in raw_calls[1] and "ingredients" in raw_calls[1]
    assert len(ideas) == 1
    idea = ideas[0]
    assert idea.fallback is True and idea.written_by_ai is False
    assert_idea_valid(idea, cat)
    # the fallback carries the trend: hojicha is not in the catalogue, so it is a flavor to develop
    assert idea.flavors[0].name == "Hojicha" and not idea.flavors[0].in_catalogue
    assert idea.lead_time == "6 à 12 mois"
    assert not list(tmp_path.rglob("*.json"))  # an invalid answer is never cached


def test_fallback_when_the_model_is_down(cat, verdicts, monkeypatch):
    def down(*a, **kw):
        raise local_ai.AIError("no valid answer after 2 attempts: connection refused")

    monkeypatch.setattr(local_ai, "ask_json", down)
    ideas = propose(verdicts["hot_honey"], 2, catalogue=cat)
    assert len(ideas) == 2 and all(i.fallback for i in ideas)
    assert ideas[0].lab != ideas[1].lab
    assert {i.lab for i in ideas} == {"labo-sale", "labo-snacks"}  # where honey and chili flavors are used
    matcha = propose(verdicts["matcha"], 1, catalogue=cat)[0]
    assert matcha.flavors[0].code == "AR-THE-0802" and matcha.lead_time == "3 à 6 mois"
    assert matcha.flavors[1].code[3:6] != "THE"  # no tea with a tea
    for i in ideas:
        assert_idea_valid(i, cat)


def test_propose_zero(cat, verdicts):
    assert propose(verdicts["crookie"], 0, catalogue=cat) == []


def test_accepted_ideas_are_frozen_and_fallbacks_are_not(cat, verdicts, monkeypatch, isolated_cache):
    calls = []

    def fake_ask_json(system, user, *, namespace, schema=None, validate=None, retries=2, **kw):
        calls.append(user)
        obj = answer()
        if validate:
            validate(obj)
        return obj

    monkeypatch.setattr(local_ai, "ask_json", fake_ask_json)
    first = propose(verdicts["hojicha"], 1, catalogue=cat)
    assert len(calls) == 1 and not first[0].fallback
    frozen = list((isolated_cache / "opportunities" / "final").glob("*.json"))
    assert len(frozen) == 1

    def must_not_be_called(*a, **kw):
        raise AssertionError("the model was asked again for a trend whose ideas are frozen")

    monkeypatch.setattr(local_ai, "ask_json", must_not_be_called)
    assert propose(verdicts["hojicha"], 1, catalogue=cat) == first  # same ideas, no model call

    down_calls = []

    def down(*a, **kw):
        down_calls.append(1)
        raise local_ai.AIError("no valid answer after 1 attempts: connection refused")

    monkeypatch.setattr(local_ai, "ask_json", down)
    fallback = propose(verdicts["matcha"], 1, catalogue=cat)
    assert fallback[0].fallback
    after_first = len(down_calls)
    assert after_first >= 1
    assert list((isolated_cache / "opportunities" / "final").glob("*.json")) == frozen  # the fallback is not frozen
    assert propose(verdicts["matcha"], 1, catalogue=cat)[0].fallback
    assert len(down_calls) > after_first  # the next call tries the model again


# ---------------------------------------------------------------- Scores


def idea_with(cat, codes: list[str | None], lab: str = "labo-laitiers") -> ProductIdea:
    flavors = [Flavor(cat.get(c).name, c, True, cat.get(c).color) if c else Flavor("Nouvel arôme", None, False, "#E7D3EC")
               for c in codes]  # fmt: skip
    return ProductIdea("hojicha", "Test", lab, LABS[lab]["themes"][0], flavors, ["a", "b", "c", "d"], "Texte.",
                       ["Un", "Deux", "Trois"], "3 à 6 mois")  # fmt: skip


def test_criteria_are_bounded_even_for_extreme_inputs(cat, verdicts):
    base = verdicts["hojicha"]
    for momentum, growth, conf, phase in itertools.product([-5, -1, 0, 1, 5], [0.0, 0.5, 1.0, 3.0, 50.0], [-1, 0, 0.5, 1, 2],
                                                           ["emergence", "croissance", "maturite", "declin", "inconnue"]):  # fmt: skip
        v = replace(base, momentum=momentum, growth_yoy=growth, confidence=conf, phase=phase)
        for codes in ([None], ["AR-LAI-0902"], [None, "AR-SUC-1017", "AR-VIA-1336"], []):
            sp = score(idea_with(cat, codes), v, cat)
            assert len(sp.criteria) == len(CRITERIA) == 4
            assert all(isinstance(c, int) and 0 <= c <= 100 for c in sp.criteria)
            assert 0 <= sp.score <= 100


def test_score_is_the_weighted_sum(cat, verdicts):
    for v in verdicts.values():
        for codes in ([None, "AR-LAI-0902"], ["AR-THE-0802", "AR-SUC-1004"], ["AR-VIA-1336"]):
            sp = score(idea_with(cat, codes), v, cat)
            total = sum(c * w for c, (_, w) in zip(sp.criteria, CRITERIA))
            assert sp.score == round_half_up(total)
            assert abs(sp.score - total) <= 0.5
    assert round_half_up(80.5) == 81 and round_half_up(80.49) == 80  # like Math.round on the screen


def test_notes_are_french_sentences(cat, verdicts):
    sp = score(idea_with(cat, [None, "AR-SUC-1017"]), verdicts["hojicha"], cat)
    assert len(sp.criteria_notes) == 4
    for note, value in zip(sp.criteria_notes, sp.criteria):
        assert note.endswith(f"{value} sur 100.") and not DASH.search(note)


def test_credibility_never_drops_when_confidence_rises(cat, verdicts):
    idea = idea_with(cat, ["AR-LAI-0902"])
    values = [score(idea, replace(verdicts["hojicha"], confidence=c / 100), cat).criteria[2] for c in range(0, 101)]
    assert values == sorted(values) and values[0] == 0 and values[-1] == 100


def test_potential_never_drops_with_more_catalogue_flavors(cat, verdicts):
    v = verdicts["hojicha"]
    full = ["AR-LAI-0902", "AR-SUC-1017", "AR-VIA-1336"]  # the last one is not used by the dairy lab
    for mask in itertools.product([False, True], repeat=3):
        codes = [c if keep else None for c, keep in zip(full, mask)]
        before = score(idea_with(cat, codes), v, cat).criteria[3]
        for k in range(3):  # turning one new flavor into a catalogue flavor
            if codes[k] is None:
                after_codes = list(codes)
                after_codes[k] = full[k]
                assert score(idea_with(cat, after_codes), v, cat).criteria[3] >= before
    # a catalogue flavor already used by the product's lab counts at least as much as one that is not
    same_lab = score(idea_with(cat, [None, "AR-LAI-0902"]), v, cat).criteria[3]
    other_lab = score(idea_with(cat, [None, "AR-VIA-1336"]), v, cat).criteria[3]
    assert same_lab >= other_lab > score(idea_with(cat, [None, None]), v, cat).criteria[3]


def test_dynamics_and_diversity_are_monotone(cat, verdicts):
    idea = idea_with(cat, ["AR-LAI-0902"])
    v = verdicts["hojicha"]
    dyn_m = [score(idea, replace(v, momentum=m / 10), cat).criteria[0] for m in range(-10, 11)]
    dyn_g = [score(idea, replace(v, growth_yoy=g / 10), cat).criteria[0] for g in range(0, 31)]
    assert dyn_m == sorted(dyn_m) and dyn_g == sorted(dyn_g)
    # one more source going the product's way never lowers the diversity
    why = copy.deepcopy(v.why)
    before = score(idea, replace(v, why=why), cat).criteria[1]
    for k, line in enumerate(why):
        if line.confidence > 0 and line.value != 1:
            changed = copy.deepcopy(why)
            changed[k] = replace(line, value=1)
            assert score(idea, replace(v, why=changed), cat).criteria[1] >= before
    nobody = [replace(w, confidence=0.0) for w in why]
    assert score(idea, replace(v, why=nobody, signals=[]), cat).criteria[1] == 0


def test_sanity_targets(cat, verdicts):
    # a durable, growing, well covered trend with catalogue flavors used by the lab
    for trend, codes, lab in [("hot_honey", ["AR-SUC-1023", "AR-EPI-0603"], "labo-sale"),
                              ("matcha", ["AR-THE-0802", "AR-SUC-1004"], "labo-laitiers")]:  # fmt: skip
        s = score(idea_with(cat, codes, lab), verdicts[trend], cat).score
        assert 70 <= s <= 85, (trend, s)
    # a trend still to confirm
    s = score(idea_with(cat, ["AR-AGR-0087", "AR-FRU-0277"], "labo-boissons"), verdicts["yuzu"], cat).score
    assert 45 <= s <= 65, s


# The screen's criteria (contract section 6, src/donnees/fictives.ts CRITERES): written here, not read from CRITERIA.
SCREEN_CRITERIA = [("dynamique des signaux", 0.30), ("diversité des sources", 0.20), ("crédibilité des signaux", 0.25),
                   ("potentiel givaudan", 0.25)]  # fmt: skip


def why_of(rows: list[tuple[str, int, float]]) -> list[WhyLine]:
    """Six why lines in contract order; `rows` gives (source, value, confidence), the other sources have no data."""
    given = {s: (v, c) for s, v, c in rows}
    return [WhyLine(s, SOURCE_LABEL[s], SOURCE_FAMILY[s], given.get(s, (0, 0.0))[0], WEIGHTS[s],
                    WEIGHTS[s] * given.get(s, (0, 0.0))[1], given.get(s, (0, 0.0))[1], "raison") for s in SOURCES]  # fmt: skip


def test_criteria_order_and_weights_are_the_screen_ones():
    assert [name.lower() for name, _ in CRITERIA] == [name for name, _ in SCREEN_CRITERIA]
    assert [w for _, w in CRITERIA] == pytest.approx([w for _, w in SCREEN_CRITERIA])


def test_score_uses_the_screen_weights_in_the_screen_order(cat, verdicts):
    # a product built by the scorer whose four criteria are far apart, so that each criterion sits at a known place
    v = replace(verdicts["hojicha"], verdict="durable", phase="croissance", momentum=1.0, growth_yoy=1.5, confidence=0.55,
                why=why_of([("google_trends", 1, 0.9), ("gdelt_curve", -1, 0.5), ("youtube_curve", 0, 0.4),
                            ("gdelt_content", -1, 0.6)]))  # fmt: skip
    sp = score(idea_with(cat, [None, None, "AR-VIA-1336"]), v, cat)  # tuna: in the catalogue, not used by the dairy lab
    # dynamique 50 + 25 + 15 + 10 ; diversité 85 x 1/4 ; crédibilité 100 x 0.55 ; potentiel 30 + 50 x 1/3 + 20 x 0
    assert sp.criteria == [100, 21, 55, 47]
    weights = [w for _, w in SCREEN_CRITERIA]
    expected = round_half_up(sum(c * w for c, w in zip(sp.criteria, weights)))  # 30 + 4.2 + 13.75 + 11.75 = 59.7
    assert sp.score == expected == 60
    # the case is discriminating: swapping any two different weights would change the expected score
    for i, j in itertools.combinations(range(4), 2):
        if weights[i] != weights[j]:
            swapped = list(weights)
            swapped[i], swapped[j] = swapped[j], swapped[i]
            assert round_half_up(sum(c * w for c, w in zip(sp.criteria, swapped))) != expected, (i, j)


@pytest.mark.parametrize("confidence, durable, to_confirm", [
    (0.0, 0, 0), (0.25, 25, 15), (0.5, 50, 30), (0.73, 73, 44), (0.9, 90, 54), (1.0, 100, 60),
])  # fmt: skip
def test_credibility_of_a_durable_and_of_a_trend_to_confirm(cat, verdicts, confidence, durable, to_confirm):
    # docs/data/pipeline/opportunites.md: 100 x confidence, multiplied by 0.6 when the trend is only "a-confirmer"
    assert scorer.UNCONFIRMED_FACTOR == 0.6
    idea = idea_with(cat, ["AR-LAI-0902"])
    base = verdicts["hojicha"]
    d = score(idea, replace(base, verdict="durable", confidence=confidence), cat)
    a = score(idea, replace(base, verdict="a-confirmer", confidence=confidence), cat)
    assert d.criteria[2] == durable  # 100 x confidence
    assert a.criteria[2] == to_confirm  # 0.6 x 100 x confidence
    assert "réduite de 40 %" in a.criteria_notes[2] and "réduite" not in d.criteria_notes[2]


def test_potential_formula_of_the_doc(cat, verdicts):
    # docs/data/pipeline/opportunites.md: Potentiel = 30 + 50 x share in the catalogue + 20 x share already used by the product's lab
    v = verdicts["hojicha"]

    def pot(codes, lab="labo-laitiers"):
        return score(idea_with(cat, codes, lab), v, cat).criteria[3]

    assert pot([None]) == 30 and pot([None, None]) == 30  # only flavors to develop: the base
    assert pot([None, "AR-VIA-1336"]) == 55  # 30 + 50 x 1/2 (tuna: not used by the dairy lab)
    assert pot([None, "AR-LAI-0902"]) == 65  # 30 + 50 x 1/2 + 20 x 1/2 (the doc's example)
    assert pot(["AR-VIA-1336"]) == 80  # 30 + 50
    assert pot([None, None, "AR-LAI-0902"]) == 53  # 30 + 50/3 + 20/3 = 53.3
    assert pot([None, "AR-VIA-1336", "AR-LAI-0902"]) == 70  # 30 + 50 x 2/3 + 20 x 1/3
    assert pot(["AR-LAI-0902", "AR-SUC-1017"]) == 100  # 30 + 50 + 20


def test_diversity_formula_and_two_families_bonus_of_the_doc(cat, verdicts):
    # docs/data/pipeline/opportunites.md: Diversité = 85 x share of the sources with data that go the product's way (+1),
    # + 15 when at least one source of each family (curves and content) goes that way
    idea = idea_with(cat, ["AR-LAI-0902"])
    base = verdicts["hojicha"]

    def div(rows, verdict="durable"):
        return score(idea, replace(base, verdict=verdict, why=why_of(rows)), cat).criteria[1]

    both = [("google_trends", 1, 0.9), ("gdelt_content", 1, 0.6), ("youtube_negative", -1, 0.5)]
    assert div(both) == 72  # 85 x 2/3 + 15 = 71.7
    one_family = [("google_trends", 1, 0.9), ("gdelt_curve", 1, 0.6), ("gdelt_content", -1, 0.5)]
    assert div(one_family) == 57  # 85 x 2/3 = 56.7: data in both families, but agreeing sources only in the curves
    assert div(both + [("youtube_vocabulary", 1, 0.0), ("youtube_curve", -1, 0.0)]) == 72  # no data: not counted
    assert div([("google_trends", 1, 0.9), ("youtube_vocabulary", 1, 0.4)]) == 100  # 85 x 1 + 15
    assert div([("google_trends", 1, 0.9), ("gdelt_curve", 1, 0.4)]) == 85  # 85 x 1, one family: no bonus
    assert div(both, verdict="a-confirmer") == 72  # a trend to confirm: the product bets on +1 too


# ---------------------------------------------------------------- The run


def stub_propose(verdict, n, catalogue=None):
    labs = list(LABS)
    return [
        ProductIdea(verdict.trend, f"Produit {verdict.name} {k}", labs[k], LABS[labs[k]]["themes"][0],
                    [Flavor("Lait frais", "AR-LAI-0902", True, "#F7F3EA")], ["a", "b", "c", "d"], "Texte.",
                    ["Un", "Deux", "Trois"], "3 à 6 mois")  # fmt: skip
        for k in range(n)
    ]


def test_run_counts_ids_and_order(cat):
    vs = fixture_verdicts()
    products = run.run_opportunities(vs, catalogue=cat, propose_fn=stub_propose)
    expected = sum(PRODUCTS_PER_VERDICT[v.verdict] for v in vs)
    assert len(products) == expected
    per_trend = {v.trend: sum(p.idea.trend == v.trend for p in products) for v in vs}
    for v in vs:
        assert per_trend[v.trend] == PRODUCTS_PER_VERDICT[v.verdict]
    assert per_trend["crookie"] == 0  # buzz -> no product
    ids = [p.id for p in products]
    assert len(set(ids)) == len(ids) and all(re.match(r"^[a-z0-9]+(-[a-z0-9]+)*$", i) for i in ids)
    assert [p.score for p in products] == sorted((p.score for p in products), reverse=True)


def test_fallbacks_always_rank_after_the_model_products(cat):
    # a fallback made of catalogue flavors used by its lab scores higher than a model product with a new flavor,
    # yet it must come after every product written by the model
    def mixed(verdict, n, catalogue=None):
        ideas = stub_propose(verdict, n, catalogue)
        new_flavor = [Flavor("Nouvel arôme", None, False, "#E7D3EC")]
        out = [replace(ideas[0], flavors=new_flavor)]
        if n > 1:
            out.append(replace(ideas[1], lab="labo-laitiers", sub_category=LABS["labo-laitiers"]["themes"][0],
                               flavors=[Flavor("Lait frais", "AR-LAI-0902", True, "#F7F3EA")],
                               written_by_ai=False, fallback=True))  # fmt: skip
        return out

    products = run.run_opportunities(fixture_verdicts(), catalogue=cat, propose_fn=mixed)
    flags = [p.idea.fallback for p in products]
    assert any(flags) and not all(flags)
    assert flags == sorted(flags)  # every model product first, then every fallback
    model = [p for p in products if not p.idea.fallback]
    fallbacks = [p for p in products if p.idea.fallback]
    assert max(p.score for p in fallbacks) > min(p.score for p in model)  # the rule, not the scores, orders them
    for group in (model, fallbacks):
        assert [p.score for p in group] == sorted((p.score for p in group), reverse=True)


def test_buzz_gives_no_product(cat):
    buzz = [v for v in fixture_verdicts() if v.verdict == "buzz"]
    assert buzz and run.run_opportunities(buzz, catalogue=cat, propose_fn=stub_propose) == []


def test_duplicate_names_get_unique_ids(cat):
    def same_name(verdict, n, catalogue=None):
        return [replace(i, name="Latte glacé au hojicha") for i in stub_propose(verdict, n, catalogue)]

    products = run.run_opportunities(fixture_verdicts(), catalogue=cat, propose_fn=same_name)
    ids = sorted(p.id for p in products)
    assert len(set(ids)) == len(ids) and "latte-glace-hojicha" in ids and "latte-glace-hojicha-2" in ids


def test_verdicts_round_trip_through_json(verdicts):
    for v in verdicts.values():
        back = run.verdict_from_dict(json.loads(json.dumps(to_dict(v), ensure_ascii=False)))
        assert back == v and isinstance(back.why[0], WhyLine)


def test_fixture_verdicts():
    got = {v.trend: v.verdict for v in fixture_verdicts()}
    assert got == {"hojicha": "durable", "hot_honey": "durable", "matcha": "durable", "yuzu": "a-confirmer",
                   "crookie": "buzz"}  # fmt: skip


def test_hot_honey_needs_honey_and_chili(cat, verdicts):
    hh = verdicts["hot_honey"]
    base = dict(name="Chips sucrées et relevées", lab="labo-snacks", sub_category="Chips et nachos", lead_time="1 à 2 mois",
                ingredients=["Pommes de terre", "Huile de tournesol", "Miel", "Piment de Cayenne"])  # fmt: skip
    ok = answer(**base, flavors=[{"code": "AR-SUC-1023", "name": "Miel"}, {"code": "AR-EPI-0603", "name": "Piment"}])
    assert idea_from_answer(ok, hh, cat).lab == "labo-snacks"
    honey_only = answer(**base, flavors=[{"code": "AR-SUC-1023", "name": "Miel"}, {"code": "AR-FLE-0505", "name": "Thym"}])
    with pytest.raises(InvalidProduct):
        idea_from_answer(honey_only, hh, cat)


def test_prompt_suggests_labs_and_says_when_the_flavor_is_missing(cat, verdicts):
    hh = verdicts["hot_honey"]
    sub = select_for_trend(cat, hh.trend, hh.name)
    user = proposer.build_user_prompt(hh, 2, 0, sub, [], cat)
    assert "SUGGESTED LABS (where our catalogue flavours for this trend are already used, best first): labo-sale, labo-snacks" in user
    assert "no catalogue flavour is named after Hot honey" in user
    m = verdicts["matcha"]
    assert "in the catalogue (AR-THE-0802 | Thé vert matcha)" in proposer.build_user_prompt(
        m, 2, 0, select_for_trend(cat, m.trend, m.name), [], cat)


def test_lab_must_be_one_of_the_suggested_labs(cat, verdicts):
    hh = verdicts["hot_honey"]
    sub = select_for_trend(cat, hh.trend, hh.name)
    labs = proposer.allowed_labs(hh, sub, [])
    assert labs == ["labo-sale", "labo-snacks", "labo-sucre"]
    yogurt = answer(name="Yaourt au miel et piment", sub_category="Yaourts", lead_time="3 à 6 mois",
                    flavors=[{"code": "AR-SUC-1023", "name": "Miel"}, {"code": "AR-EPI-0603", "name": "Piment"}],
                    ingredients=["Yaourt nature", "Miel", "Piment de Cayenne", "Sucre"])  # fmt: skip
    assert idea_from_answer(yogurt, hh, cat).lab == "labo-laitiers"  # valid in itself...
    with pytest.raises(InvalidProduct):
        idea_from_answer(yogurt, hh, cat, [], labs)  # ...but not among the labs where honey and chili are used


def test_every_catalogue_flavor_appears_in_the_recipe(cat, verdicts):
    # repaired: the mint is in neither the name nor the ingredients, and the new hojicha flavor still carries the trend
    obj = answer(flavors=[{"code": None, "name": "Hojicha (thé vert torréfié)"}, {"code": "AR-FLE-0452", "name": "Menthe"}])
    idea = idea_from_answer(obj, verdicts["hojicha"], cat)
    assert [(f.name, f.code) for f in idea.flavors] == [("Hojicha (thé vert torréfié)", None)]
    assert all(f.code != "AR-FLE-0452" for f in idea.flavors)
    # still refused: dropping the absent flavor would leave no flavor at all
    obj = answer(flavors=[{"code": "AR-FLE-0452", "name": "Menthe"}])
    with pytest.raises(InvalidProduct, match="Menthe poivrée"):
        idea_from_answer(obj, verdicts["hojicha"], cat)


def test_schema_offers_only_the_allowed_labs_and_their_themes(cat, verdicts):
    hh = verdicts["hot_honey"]
    sub = select_for_trend(cat, hh.trend, hh.name)
    schema = proposer.product_schema(sub, ["labo-sale", "labo-sucre"])
    assert schema["properties"]["lab"]["enum"] == ["labo-sale", "labo-sucre"]
    themes = set(schema["properties"]["sub_category"]["enum"])
    assert themes == set(LABS["labo-sale"]["themes"]) | set(LABS["labo-sucre"]["themes"]) and "Yaourts" not in themes


def test_name_and_shelf_agree_and_no_lab_id_on_screen(cat, verdicts):
    hh = verdicts["hot_honey"]
    yogurt_as_dessert = answer(name="Yaourt au miel et piment", lab="labo-sucre", sub_category="Desserts",
                               lead_time="3 à 6 mois", flavors=[{"code": "AR-SUC-1023", "name": "Miel"},
                                                                {"code": "AR-EPI-0603", "name": "Piment"}],
                               ingredients=["Yaourt nature", "Miel", "Piment de Cayenne", "Sucre"])  # fmt: skip
    with pytest.raises(InvalidProduct, match="Yaourts"):
        idea_from_answer(yogurt_as_dessert, hh, cat)
    # a known lab id written in a screen text is repaired into the lab's name (the "lab" field keeps its id)
    obj = answer(actions=["Vérifier l'intérêt de deux clients laitiers", "Envoyer le brief au labo-laitiers",
                          "Préparer un échantillon peu sucré"])  # fmt: skip
    idea = idea_from_answer(obj, verdicts["hojicha"], cat)
    assert idea.lab == "labo-laitiers"
    assert idea.actions[1] == "Envoyer le brief au labo Produits laitiers et fromages"
    for text in [idea.name, idea.differentiation, *idea.ingredients, *idea.actions]:
        assert "labo-" not in text
    # an unknown id cannot be repaired: it stays, and the answer is refused
    obj = answer(actions=["Vérifier l'intérêt de deux clients laitiers", "Envoyer le brief au labo-inconnu",
                          "Préparer un échantillon peu sucré"])  # fmt: skip
    with pytest.raises(InvalidProduct, match="lab id"):
        idea_from_answer(obj, verdicts["hojicha"], cat)


def test_never_two_teas(cat, verdicts):
    obj = answer(name="Lait matcha au hojicha", flavors=[{"code": None, "name": "Hojicha (thé vert torréfié)"},
                                                         {"code": "AR-THE-0802", "name": "Matcha"}],
                 ingredients=["Lait entier", "Poudre de hojicha", "Thé vert matcha en poudre", "Sucre"])  # fmt: skip
    with pytest.raises(InvalidProduct, match="two teas"):
        idea_from_answer(obj, verdicts["hojicha"], cat)


def test_hot_honey_prompt_mentions_the_honey_and_chili_combination(cat, verdicts):
    hh = verdicts["hot_honey"]
    user = proposer.build_user_prompt(hh, 2, 0, select_for_trend(cat, hh.trend, hh.name), [], cat)
    assert "miel + piment" in user
    system = proposer.system_prompt().lower()
    assert "hot honey" not in system and "matcha" not in system and "hojicha" not in system  # no trend leaks


def test_real_verdict_json_with_extra_keys_and_missing_figures(cat, verdicts):
    raw = to_dict(verdicts["hojicha"])
    raw["new_field_from_cross"] = 1
    raw["why"][0]["extra"] = "x"
    raw["growth_yoy"] = None  # a forecast may be missing
    raw["momentum"] = float("nan")
    v = run.verdict_from_dict(json.loads(json.dumps(raw, ensure_ascii=False, allow_nan=True)))
    products = run.run_opportunities([v], catalogue=cat, propose_fn=stub_propose)
    assert len(products) == 2
    for p in products:
        assert all(0 <= c <= 100 for c in p.criteria)
        assert p.criteria[0] == 60  # neutral figures: 50 + phase bonus of growth (10), nothing inflated


def test_smash_burger_can_be_carried_by_beef(cat):
    from pipeline.contract import TREND_BY_ID
    v = replace(fixture_verdicts()[0], trend="smash_burger", name=TREND_BY_ID["smash_burger"].name)
    assert proposer.signature_in_catalogue(v, cat).code == "AR-VIA-1348"  # Bœuf grillé
    obj = answer(name="Sauce burger fumée", lab="labo-sale", sub_category="Sauces et dips", lead_time="1 à 2 mois",
                 flavors=[{"code": "AR-VIA-1348", "name": "Bœuf"}, {"code": "AR-UMA-1222", "name": "Oignon"}],
                 ingredients=["Jus de bœuf", "Oignon caramélisé", "Moutarde", "Vinaigre"])  # fmt: skip
    assert idea_from_answer(obj, v, cat).lab == "labo-sale"
