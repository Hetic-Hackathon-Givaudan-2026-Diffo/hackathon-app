"""Tests of the export brick (docs/data/pipeline/contrat.md, sections 0 and 7).

The expected shapes are transcribed here from the screen's TypeScript types (g18-trendlab-ui, src/donnees/fictives.ts
and src/emblemes/modele.ts), on purpose without reusing export.check_front: the tests read the contract, not the code.
Run from ia/: ../.venv/bin/python -m pytest tests/test_export.py
"""

from __future__ import annotations

import colorsys
import copy
import json
import logging
import re
from pathlib import Path

import pytest

from pipeline import export as ex
from pipeline.common import read_json
from pipeline.contract import LABS, TRENDS, Evidence

FIX = Path(__file__).resolve().parent / "fixtures"
NUM = (int, float)

# ---------------------------------------------------------------- The screen's types, transcribed

TENDANCE = {"id": str, "nom": str, "embleme": dict, "couleur": str, "verdict": str, "confiance": NUM, "phase": str}
TENDANCE_EXTRAS = {"pourquoi": list, "ceQuiFeraitChanger": list, "preuves": list, "courbe": (dict, type(None)),
                   "sources": list, "score": NUM}  # fmt: skip
POURQUOI = {"source": str, "libelle": str, "famille": str, "valeur": int, "poids": NUM, "poidsEffectif": NUM,
            "confiance": NUM, "raison": str}  # fmt: skip
PREUVE = {"titre": str, "source": str, "date": str, "fiabilite": int, "statut": str}
PREUVE_OPTIONAL = {"lien": str, "extrait": str}
COURBE = {"mois": list, "mesure": list, "prevu": list, "bas": list, "haut": list}
BRUT = {"id": str, "nom": str, "labo": str, "sousCategorie": str, "emplacement": str, "tendances": list, "aromes": list,
        "ingredients": list, "differenciation": str, "concurrence": list, "criteres": list, "elan": NUM, "delai": str,
        "preuves": list, "actions": list}  # fmt: skip
BRUT_EXTRAS = {"courbe": (dict, type(None)), "redigeParIA": bool, "notesCriteres": list}
AROME = {"code": str, "nom": str, "couleur": str, "catalogue": bool}
ETAPE = {"numero": int, "nom": str, "phrase": str, "chiffre": str}
SOURCE = {"nom": str, "court": str, "forme": str, "pourquoi": str, "regle": str, "volumeJour": NUM}

VERDICTS = {"durable", "a-confirmer", "buzz"}
PHASES = {"emergence", "croissance", "maturite", "declin"}
STATUTS = {"Retenu", "À confirmer"}
EMPLACEMENTS = {"devant", "fond-gauche", "fond-droite"}
FORMES = {"sphere", "cube", "cone", "boite", "journal", "piece"}
ETAPES = ["Les signaux", "Le tri", "L’analyse", "Le score"]
# src/emblemes/modele.ts (FAMILLES): (kind, min, max)
FAMILLES = {
    "fruit-rond": {"couleur": ("c",), "picots": ("n", 0, 1), "feuille": ("b",), "aplati": ("n", 0.6, 1.25)},
    "fleur": {"couleur": ("c",), "coeur": ("c",), "petales": ("i", 4, 8)},
    "feuilles": {"couleur": ("c",), "nombre": ("i", 3, 7)},
    "pot": {"couleur": ("c",), "couvercle": ("c",)},
    "tasse": {"couleur": ("c",), "dessus": ("c",)},
    "bonbon": {"couleur": ("c",), "rayure": ("c",)},
    "graine": {"couleur": ("c",), "allonge": ("n", 1, 2.2), "fente": ("b",)},
    "coque": {"couleur": ("c",), "pointe": ("b",), "chapeau": ("b",)},
    "bouteille": {"liquide": ("c",), "etiquette": ("c",), "bouchon": ("c",)},
    "baies": {"couleur": ("c",), "nombre": ("i", 3, 9), "grappe": ("b",)},
    "baton": {"couleur": ("c",), "nombre": ("i", 1, 3), "roule": ("b",)},
    "tranche": {"chair": ("c",), "ecorce": ("c",), "quartiers": ("i", 6, 12)},
}
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿️]")


def has_shape(obj: dict, required: dict, optional: dict | None = None) -> list[str]:
    """Problems of obj against a transcribed type: missing keys, unknown keys, wrong value types."""
    optional = optional or {}
    problems = [f"missing {k}" for k in required if k not in obj]
    problems += [f"unknown {k}" for k in obj if k not in required and k not in optional]
    for k, t in {**required, **optional}.items():
        if k not in obj:
            continue
        v, kinds = obj[k], t if isinstance(t, tuple) else (t,)
        if isinstance(v, bool) and bool not in kinds or not isinstance(v, kinds):  # True is an int in Python
            problems.append(f"{k} is {type(v).__name__}")
    return problems


def screen_strings(obj, path=""):
    """Every text the screen may show (the quoted excerpt and the links excepted)."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k not in ("extrait", "lien"):
                yield from screen_strings(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from screen_strings(v, f"{path}[{i}]")
    elif isinstance(obj, str):
        yield path, obj


# ---------------------------------------------------------------- Fixtures


@pytest.fixture(scope="module")
def inputs():
    return ex.load_verdicts(FIX / "verdicts.json"), ex.load_products(FIX / "products.json"), read_json(FIX / "stats.json")


@pytest.fixture(scope="module")
def written(inputs, tmp_path_factory):
    out = tmp_path_factory.mktemp("front")
    paths = ex.export(*inputs, out_dir=out, origin="essai")
    return paths, {name: json.loads(p.read_text(encoding="utf-8")) for name, p in paths.items()}


@pytest.fixture(scope="module")
def docs(written):
    return written[1]


# ---------------------------------------------------------------- Files


def test_export_writes_three_files(written):
    paths, docs = written
    assert set(paths) == {"tendances", "produits", "coulisses"}
    for name, p in paths.items():
        assert p.name == f"{name}.json" and p.exists()
    assert isinstance(docs["tendances"], list) and isinstance(docs["produits"], list) and isinstance(docs["coulisses"], dict)


def test_fixtures_cover_the_brief(inputs):
    verdicts, products, _ = inputs
    assert len(verdicts) == 4 and any(v.verdict == "buzz" for v in verdicts)
    assert len(products) == 5


# ---------------------------------------------------------------- tendances.json


def test_tendances_match_the_screen_type(docs):
    for t in docs["tendances"]:
        assert has_shape(t, TENDANCE, TENDANCE_EXTRAS) == [], t["id"]
        assert t["verdict"] in VERDICTS and t["phase"] in PHASES
        assert 0 <= t["confiance"] <= 1 and -1 <= t["score"] <= 1
        for line in t["pourquoi"]:
            assert has_shape(line, POURQUOI) == []
            assert line["valeur"] in (-1, 0, 1) and line["famille"] in ("attention", "content")
        for p in t["preuves"]:
            assert has_shape(p, PREUVE, PREUVE_OPTIONAL) == []
        assert all(isinstance(x, str) and x for x in t["ceQuiFeraitChanger"])


def test_tendance_ids_and_names(inputs, docs):
    verdicts = inputs[0]
    ids = [t["id"] for t in docs["tendances"]]
    assert len(ids) == len(set(ids))
    assert ids == [v.trend.replace("_", "-") for v in verdicts]
    assert {t["id"]: t["nom"] for t in docs["tendances"]}["hot-honey"] == "Hot honey"


def test_pourquoi_has_one_line_per_source(docs):
    for t in docs["tendances"]:
        assert len(t["pourquoi"]) == 6
        assert {x["source"] for x in t["pourquoi"]} == {"google_trends", "gdelt_curve", "youtube_curve", "gdelt_content",
                                                        "youtube_vocabulary", "youtube_negative"}  # fmt: skip


def test_courbe_has_12_measured_and_6_forecast_months(docs):
    for t in docs["tendances"]:
        c = t["courbe"]
        assert c is not None and has_shape(c, COURBE) == []
        assert len(c["mois"]) == 12 and all(re.match(r"^\d{4}-\d{2}$", m) for m in c["mois"])
        assert len(c["mesure"]) == 12 and all(len(c[k]) == 6 for k in ("prevu", "bas", "haut"))
        assert all(lo <= mid <= hi for lo, mid, hi in zip(c["bas"], c["prevu"], c["haut"]))


def test_all_ten_trends_have_a_valid_emblem_and_a_pastel_color():
    green, orange = (0x2F, 0x9E, 0x6E), (0xC9, 0x65, 0x1E)
    colors = set()
    for trend in TRENDS:
        spec = ex.emblem_of(trend.id)
        family = FAMILLES[spec["type"]]
        for key, value in spec.items():
            if key == "type":
                continue
            rule = family[key]
            if rule[0] == "c":
                assert HEX.match(value), (trend.id, key)
            elif rule[0] == "b":
                assert isinstance(value, bool)
            else:
                assert rule[1] <= value <= rule[2] and (rule[0] == "n" or float(value).is_integer()), (trend.id, key)
        assert all(k in spec for k, r in family.items() if r[0] == "c"), trend.id
        color = ex.color_of(trend.id)
        rgb = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
        lightness = colorsys.rgb_to_hls(*(x / 255 for x in rgb))[1]
        assert lightness >= 0.7, (trend.id, color)
        for far in (green, orange):
            assert sum((a - b) ** 2 for a, b in zip(rgb, far)) ** 0.5 > 100, (trend.id, color)
        colors.add(color)
    assert len(colors) == len(TRENDS)


def test_unknown_trend_gets_the_fallback_emblem():
    assert ex.emblem_of("ube") == {"type": "aucun"}
    assert HEX.match(ex.color_of("ube"))


# ---------------------------------------------------------------- produits.json


def test_produits_match_the_brut_type(docs):
    for p in docs["produits"]:
        assert has_shape(p, BRUT, BRUT_EXTRAS) == [], p["id"]
        for a in p["aromes"]:
            assert has_shape(a, AROME) == [] and HEX.match(a["couleur"])
        for x in p["preuves"]:
            assert has_shape(x, PREUVE, PREUVE_OPTIONAL) == []
        assert all(isinstance(x, str) for x in p["ingredients"] + p["actions"] + p["notesCriteres"])


def test_produits_values(docs):
    for p in docs["produits"]:
        assert len(p["criteres"]) == 4 and all(isinstance(c, int) and 0 <= c <= 100 for c in p["criteres"])
        assert p["emplacement"] in EMPLACEMENTS
        assert p["concurrence"] == []
        assert -1 <= p["elan"] <= 1
        assert p["redigeParIA"] is True
        assert len(p["notesCriteres"]) == 4


def test_product_ids_unique_and_links_valid(docs):
    ids = [p["id"] for p in docs["produits"]]
    assert len(ids) == len(set(ids))
    tendances = {t["id"] for t in docs["tendances"]}
    for p in docs["produits"]:
        assert p["tendances"] and all(t in tendances for t in p["tendances"]), p["id"]
        assert p["labo"] in LABS
        assert p["sousCategorie"] in LABS[p["labo"]]["themes"]
        codes = [a["code"] for a in p["aromes"]]
        assert len(codes) == len(set(codes))


def test_no_product_for_a_buzz(docs):
    buzz = {t["id"] for t in docs["tendances"] if t["verdict"] == "buzz"}
    assert buzz and not any(set(p["tendances"]) & buzz for p in docs["produits"])


def test_products_carry_the_trend_evidence_and_curve(docs):
    by_id = {t["id"]: t for t in docs["tendances"]}
    for p in docs["produits"]:
        t = by_id[p["tendances"][0]]
        assert p["preuves"] == t["preuves"]
        assert p["courbe"] == t["courbe"]
    assert any("lien" in x for p in docs["produits"] for x in p["preuves"])


def test_emplacement_by_rank_within_the_lab(docs):
    by_lab = {}
    for p in docs["produits"]:
        by_lab.setdefault(p["labo"], []).append(p)
    for items in by_lab.values():
        places = [p["emplacement"] for p in sorted(items, key=lambda p: -sum(c * w for c, w in zip(p["criteres"], (.3, .2, .25, .25))))]
        assert places == ["devant", "fond-gauche", "fond-droite"][: len(items)]
    boissons = {p["id"]: p["emplacement"] for p in by_lab["labo-boissons"]}
    assert boissons == {"matcha-the-glace": "devant", "yuzu-limonade": "fond-gauche"}


def test_new_flavor_gets_a_code_and_is_not_in_catalogue(docs):
    glace = next(p for p in docs["produits"] if p["id"] == "matcha-glace-sesame")
    sesame = next(a for a in glace["aromes"] if a["nom"] == "Sésame grillé")
    assert sesame["catalogue"] is False and sesame["code"].startswith("AR-NOUV-")


def test_dates_and_links(docs):
    for t in docs["tendances"]:
        for p in t["preuves"]:
            assert re.match(r"^\d{4}-\d{2}-\d{2}$", p["date"])
            assert p["statut"] in STATUTS and 0 <= p["fiabilite"] <= 100
            if "lien" in p:
                assert re.match(r"^https?://", p["lien"])


# ---------------------------------------------------------------- coulisses.json


def test_coulisses_steps(docs, inputs):
    c = docs["coulisses"]
    assert [e["nom"] for e in c["etapes"]] == ETAPES and [e["numero"] for e in c["etapes"]] == [1, 2, 3, 4]
    for e in c["etapes"]:
        assert has_shape(e, ETAPE) == [] and e["phrase"] and e["chiffre"]
    stats = inputs[2]
    nb = lambda n: f"{n:,}".replace(",", " ")  # noqa: E731
    assert nb(stats["signals_read"]) in c["etapes"][0]["chiffre"]
    # step 2 shows what the AI really read (judged comments, articles read), never the raw counts (coordinator fix 02/12)
    if stats.get("comments_judged") or stats.get("articles_read"):
        assert "lus par l’IA" in c["etapes"][1]["chiffre"]
    else:
        assert c["etapes"][1]["chiffre"].endswith("signaux rangés")
    assert nb(stats["comments"]) not in c["etapes"][1]["chiffre"]
    assert c["etapes"][2]["chiffre"] == "4 tendances jugées"
    assert c["etapes"][3]["chiffre"] == "5 produits notés"
    assert c["origine"] == "essai" and c["mention"]


def test_coulisses_sources(docs):
    sources = docs["coulisses"]["sources"]
    for s in sources:
        assert has_shape(s, SOURCE) == [] and s["forme"] in FORMES and s["volumeJour"] >= 1
    assert {s["court"] for s in sources} == {"Google Trends", "GDELT", "YouTube"}
    assert len({s["forme"] for s in sources}) == len(sources)
    # every evidence line names a source the screen knows (its form and its full name)
    courts = {s["court"] for s in sources}
    assert all(x["source"] in courts for t in docs["tendances"] for x in t["preuves"])
    assert all(set(t["sources"]) <= courts for t in docs["tendances"])


def test_coulisses_without_stats_still_says_something(inputs, tmp_path):
    verdicts, products, _ = inputs
    paths = ex.export(verdicts, products, {}, out_dir=tmp_path)
    c = read_json(paths["coulisses"])
    assert [e["nom"] for e in c["etapes"]] == ETAPES and all(e["chiffre"] for e in c["etapes"])
    assert c["etapes"][2]["chiffre"] == "4 tendances jugées" and c["etapes"][3]["chiffre"] == "5 produits notés"
    assert c["origine"] == "pipeline" and "GDELT" in c["mention"]


# ---------------------------------------------------------------- Screen texts (contract, section 0)


def test_screen_texts_have_no_em_dash_and_no_emoji(docs):
    for name, doc in docs.items():
        for path, text in screen_strings(doc):
            assert "\u2014" not in text, (name, path)
            assert not EMOJI.search(text), (name, path)


# ---------------------------------------------------------------- Robustness


def test_json_inputs_give_the_same_export(inputs, tmp_path):
    verdicts = json.loads((FIX / "verdicts.json").read_text(encoding="utf-8"))
    products = json.loads((FIX / "products.json").read_text(encoding="utf-8"))
    a = ex.build(verdicts, products, inputs[2], "essai")
    b = ex.build(*inputs, "essai")
    assert a == b
    wrapped = ex.build({"verdicts": verdicts}["verdicts"], products, inputs[2], "essai")
    assert wrapped == b


def test_unusable_products_are_dropped_with_a_warning(inputs, caplog):
    verdicts, products, stats = inputs
    bad = copy.deepcopy(products[:3])
    bad[0].idea.trend = "ube"  # no verdict
    bad[1].idea.sub_category = "Pizzas"  # not a theme of the lab
    bad[2].idea.lab = "labo-futur"  # not a lab of the screen
    with caplog.at_level(logging.WARNING, logger="pipeline.export"):
        docs = ex.build(verdicts, bad + products[3:], stats)
    assert {p["id"] for p in docs["produits"]} == {products[3].id, products[4].id}
    assert sum("not exported" in r.message for r in caplog.records) == 3


def test_more_than_three_products_in_a_lab(inputs, caplog):
    verdicts, products, stats = inputs
    extra = []
    for k in range(3):
        p = copy.deepcopy(products[0])
        p.id = f"matcha-extra-{k}"
        p.score -= k + 1
        extra.append(p)
    with caplog.at_level(logging.WARNING, logger="pipeline.export"):
        docs = ex.build(verdicts, products + extra, stats)
    boissons = [p for p in docs["produits"] if p["labo"] == "labo-boissons"]
    assert len(boissons) == 5
    assert all(p["emplacement"] in EMPLACEMENTS for p in boissons)
    assert any("benches" in r.message for r in caplog.records)


def test_duplicate_product_ids_are_made_unique(inputs):
    verdicts, products, stats = inputs
    twin = copy.deepcopy(products[0])
    twin.idea.lab, twin.idea.sub_category = "labo-sucre", "Desserts"
    docs = ex.build(verdicts, products + [twin], stats)
    ids = [p["id"] for p in docs["produits"]]
    assert len(ids) == len(set(ids)) == 6


def test_unsafe_link_and_partial_date():
    p = ex.preuve(Evidence("Titre \u2014 long", "GDELT", "2026-11", 120, "Retenu", "javascript:alert(1)", "x" * 400))
    assert "lien" not in p and p["date"] == "2026-11-01" and p["fiabilite"] == 100
    assert "\u2014" not in p["titre"] and len(p["extrait"]) == 280
    p = ex.preuve(Evidence("T", "YouTube", "2026-11-08T10:00:00Z", 50, "Peut-être", "https://www.youtube.com/watch?v=abc"))
    assert p["lien"] == "https://www.youtube.com/watch?v=abc" and p["date"] == "2026-11-08" and p["statut"] == "À confirmer"


def test_bad_curve_becomes_null(inputs):
    verdicts, products, stats = inputs
    v = copy.deepcopy(verdicts)
    v[0].curve.measured = v[0].curve.measured[:6]
    docs = ex.build(v, products, stats)
    assert docs["tendances"][0]["courbe"] is None
    assert all(p["courbe"] is None for p in docs["produits"] if p["tendances"] == [docs["tendances"][0]["id"]])


# ---------------------------------------------------------------- CLI


def test_cli_with_fixtures_and_copy_to_screen(tmp_path, monkeypatch):
    out = tmp_path / "front"
    screen = tmp_path / "ecran"
    (screen / "src" / "donnees").mkdir(parents=True)
    monkeypatch.setattr(ex, "FRONT_OUT", out)
    assert ex.main(["--fixtures", "--vers-ecran", "--ecran", str(screen)]) == 0
    for name in ("tendances", "produits", "coulisses"):
        copied = screen / "src" / "donnees" / "pipeline" / f"{name}.json"
        assert copied.read_text(encoding="utf-8") == (out / f"{name}.json").read_text(encoding="utf-8")
    assert read_json(out / "coulisses.json")["origine"] == "essai"


def test_cli_refuses_a_folder_that_is_not_the_screen(tmp_path, monkeypatch):
    monkeypatch.setattr(ex, "FRONT_OUT", tmp_path / "front")
    with pytest.raises(FileNotFoundError):
        ex.main(["--fixtures", "--vers-ecran", "--ecran", str(tmp_path / "ailleurs")])


def test_cli_uses_real_outputs_when_present(tmp_path, monkeypatch):
    verdicts = tmp_path / "cross" / "verdicts.json"
    products = tmp_path / "opportunities" / "products.json"
    verdicts.parent.mkdir()
    products.parent.mkdir()
    verdicts.write_text((FIX / "verdicts.json").read_text(encoding="utf-8"), encoding="utf-8")
    products.write_text(json.dumps({"products": read_json(FIX / "products.json")[:2]}), encoding="utf-8")
    monkeypatch.setattr(ex, "VERDICTS_FILE", verdicts)
    monkeypatch.setattr(ex, "PRODUCTS_FILE", products)
    monkeypatch.setattr(ex, "FRONT_OUT", tmp_path / "front")
    monkeypatch.setattr(ex, "count_inputs", lambda: {"signals_read": 10, "comments": 4, "articles": 6})
    assert ex.main([]) == 0
    c = read_json(tmp_path / "front" / "coulisses.json")
    assert c["origine"] == "pipeline" and c["etapes"][0]["chiffre"] == "10 données comptées"
    assert len(read_json(tmp_path / "front" / "produits.json")) == 2


def test_count_inputs_reads_the_data_folder():
    stats = ex.count_inputs()
    assert stats["source_volumes"]["google_trends"] > 0 and stats["period_days"] > 365
    assert stats["signals_read"] == sum(stats["source_volumes"].values())
