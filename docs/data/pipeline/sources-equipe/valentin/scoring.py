"""Score pondéré sur les 4 sources : durable ou buzz par tendance, avec confiance et désaccords.

Sources lues dans un dossier (fichiers produits à la main ou par des scripts de collecte) :

- Google Trends : les exports bruts, classés ici par `courbes.py` ;
- GDELT, nombre d'articles : `*_gdelt_articles_curve_verdict*.csv`, colonnes produit et verdict ;
- YouTube, nombre de commentaires : `*_yt_comment_curve_verdict*.csv`, colonnes produit et verdict ;
- YouTube, commentaires étiquetés : `*_yt_comments_verdict*.csv`, une ligne par commentaire, colonnes produit,
  verdict (1 : le commentaire exprime une trend) et sentiment.

La lecture tolère ce que produisent les scripts : séparateur `,` ou `;`, BOM, noms de colonnes en anglais ou en
français, verdicts écrits 1/0/-1 ou trend/durable/buzz, sentiments positive/negative/neutral ou positif/négatif/
neutre, noms de produits avec tirets, espaces ou majuscules. Un verdict -1 (ou illisible) veut dire « à ignorer ».

Lancer :  python -m pipeline.scoring <dossier des sources> --google-trends <dossier des exports> --sortie <dossier>
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

import pandas as pd

if __package__ in (None, ""):  # lancé comme fichier : python scoring.py ...
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pipeline import courbes  # noqa: E402

# ---------------------------------------------------------------- Réglages
POIDS = {"google_trends": 0.30, "gdelt": 0.30, "yt_comment_curve": 0.20, "yt_comments": 0.20}
SEUIL_TREND = 0.5  # score à partir duquel la tendance est durable
SOURCES_MIN = 2  # en dessous, pas de verdict (-1)
VALEUR_ABSENTE = 0.5  # une source absente ou à -1 garde son poids et compte pour 0,5 (« ne sait pas »)
NOTE_SENTIMENT = {"positive": 1.0, "neutral": 0.5, "negative": 0.0}
POIDS_NEUTRE = 0.5  # un commentaire neutre compte moitié moins
POIDS_TREND = 2  # un commentaire qui exprime une trend compte 2 fois plus, pour ne pas être noyé
COMMENTAIRES_MIN = 30  # en dessous, le poids des commentaires est réduit en proportion
ALIAS = {"yuzu_citrus": "yuzu"}  # noms des sources ramenés au nom Google Trends
DEDOUBLONNER = True  # un même texte posté plusieurs fois sur un produit ne compte qu'une fois (copier-coller, spam)

MOTIFS = {
    "gdelt": "*_gdelt_articles_curve_verdict*.csv",
    "yt_comment_curve": "*_yt_comment_curve_verdict*.csv",
    "yt_comments": "*_yt_comments_verdict*.csv",
}
NOMS = {"google_trends": "Google Trends", "gdelt": "GDELT", "yt_comment_curve": "courbe YouTube",
        "yt_comments": "commentaires YouTube"}  # fmt: skip
COLONNES_PRODUIT = ("product", "produit", "terme", "term", "keyword", "name", "nom")
COLONNES_VERDICT = ("verdict", "label", "classe", "class", "classification", "trend")
COLONNES_SENTIMENT = ("sentiment", "polarity", "polarite", "polarité")
SENTIMENTS = {
    "positive": "positive", "positif": "positive", "pos": "positive", "+": "positive",
    "negative": "negative", "négatif": "negative", "negatif": "negative", "neg": "negative", "-": "negative",
    "neutral": "neutral", "neutre": "neutral", "neu": "neutral", "0": "neutral",
}  # fmt: skip


# ---------------------------------------------------------------- Lecture tolérante
def nom_produit(texte: object) -> str:
    """Nom de produit normalisé : minuscules, séparateurs ramenés à _, alias appliqués (« Yuzu-Citrus » -> yuzu)."""
    p = re.sub(r"[\s\-]+", "_", str(texte).strip().lower())
    return ALIAS.get(p, p)


def lire_table(chemin: Path) -> pd.DataFrame:
    """CSV avec séparateur deviné sur l'en-tête (; , ou tabulation), BOM retiré, colonnes en minuscules."""
    with open(chemin, encoding="utf-8-sig") as f:
        entete = f.readline()
    sep = max((";", ",", "\t"), key=entete.count) if any(c in entete for c in ";,\t") else ","
    d = pd.read_csv(chemin, sep=sep, encoding="utf-8-sig", dtype=str, keep_default_na=False)
    d.columns = [str(c).strip().lower().lstrip("") for c in d.columns]
    return d


def colonne(d: pd.DataFrame, choix: tuple[str, ...], chemin: Path) -> str:
    for c in choix:
        if c in d.columns:
            return c
    raise ValueError(f"{chemin.name} : aucune colonne parmi {', '.join(choix)} (colonnes lues : {', '.join(d.columns)})")


def lire_verdict(texte: object) -> int:
    """1 (trend), 0 (buzz) ou -1 (à ignorer : -1, vide ou illisible)."""
    t = str(texte).strip().lower()
    if t in ("1", "1.0", "true", "vrai", "trend", "durable", "tendance"):
        return 1
    if t in ("0", "0.0", "false", "faux", "buzz", "fad", "éphémère", "ephemere"):
        return 0
    return -1


def produit_du_fichier(chemin: Path, motif: str) -> str:
    """Nom de produit tiré du nom de fichier, si la colonne produit manque : matcha_gdelt_... -> matcha."""
    fixe = motif.strip("*").split("*")[0]  # par exemple « _gdelt_articles_curve_verdict »
    return nom_produit(chemin.name.split(fixe)[0])


def lire_verdicts(dossier: Path, motif: str) -> tuple[dict[str, float], list[str]]:
    """Verdicts d'une source de courbes : {produit: 0 ou 1}, et le journal des lignes ignorées."""
    out, journal = {}, []
    for f in sorted(Path(dossier).rglob(motif)):
        d = lire_table(f)
        c_v = colonne(d, COLONNES_VERDICT, f)
        c_p = next((c for c in COLONNES_PRODUIT if c in d.columns), None)
        for _, l in d.iterrows():
            p = nom_produit(l[c_p]) if c_p and str(l[c_p]).strip() else produit_du_fichier(f, motif)
            v = lire_verdict(l[c_v])
            if v == -1:
                journal.append(f"{f.name} : {p} à ignorer (verdict {l[c_v]!r})")
                continue
            out[p] = float(v)
    return out, journal


def noter_commentaires(d: pd.DataFrame) -> tuple[float, int, str]:
    """Score des commentaires d'un produit (de 0 à 1), nombre de commentaires retenus, détail lisible.

    `d` a les colonnes verdict (1 : exprime une trend) et sentiment, déjà normalisées.
    Note : positif 1, neutre 0,5, négatif 0, ou 1 s'il exprime une trend.
    Poids : 1, neutre POIDS_NEUTRE, trend POIDS_TREND. Score : moyenne pondérée des notes.
    """
    trend = d["verdict"] == 1
    note = d["sentiment"].map(NOTE_SENTIMENT).fillna(0.5).where(~trend, 1.0)
    poids = pd.Series(1.0, index=d.index).where(d["sentiment"] != "neutral", POIDS_NEUTRE).where(~trend, POIDS_TREND)
    part = d["sentiment"].value_counts(normalize=True)
    detail = (f"{len(d)} commentaires, {part.get('positive', 0):.0%} positifs, {part.get('negative', 0):.0%} négatifs, "
              f"{int(trend.sum())} expriment une trend")  # fmt: skip
    return float((poids * note).sum() / poids.sum()), len(d), detail


def lire_commentaires(dossier: Path) -> tuple[dict[str, tuple[float, int, str]], dict[str, int]]:
    """Score des commentaires par produit, et le compte des commentaires écartés par motif."""
    lignes = []
    for f in sorted(Path(dossier).rglob(MOTIFS["yt_comments"])):
        d = lire_table(f)
        c_p = next((c for c in COLONNES_PRODUIT if c in d.columns), None)
        lignes.append(pd.DataFrame({
            "produit": d[c_p].map(nom_produit) if c_p else produit_du_fichier(f, MOTIFS["yt_comments"]),
            "texte": d["text"] if "text" in d.columns else d.get("texte", ""),
            "verdict": d[colonne(d, COLONNES_VERDICT, f)].map(lire_verdict),
            "sentiment": d[colonne(d, COLONNES_SENTIMENT, f)].str.strip().str.lower().map(SENTIMENTS),
        }))  # fmt: skip
    ecartes = {"Hors sujet": 0, "Source non vérifiable": 0, "Doublons": 0}
    if not lignes:
        return {}, ecartes
    tout = pd.concat(lignes, ignore_index=True)
    vides = tout["sentiment"].isna() | tout["produit"].isin(["", "nan"])
    ecartes["Source non vérifiable"] = int(vides.sum())
    tout = tout[~vides]
    doublons = tout.duplicated(["produit", "texte"]) & tout["texte"].astype(str).str.strip().ne("") & DEDOUBLONNER
    ecartes["Doublons"] = int(doublons.sum())
    tout = tout[~doublons]
    hors_sujet = tout["verdict"] == -1
    ecartes["Hors sujet"] = int(hors_sujet.sum())
    tout = tout[~hors_sujet]
    return {p: noter_commentaires(g) for p, g in tout.groupby("produit")}, ecartes


# ---------------------------------------------------------------- Score
def combiner(scores: dict[str, float], poids: dict[str, float]) -> tuple[float, int, float, float]:
    """(score, verdict 1/0/-1, confiance, couverture). Une source absente compte pour VALEUR_ABSENTE avec son poids.

    Confiance : accord des sources présentes avec le verdict, multiplié par la couverture (part du poids présent).
    """
    present = sum(poids[k] for k in scores)
    if len(scores) < SOURCES_MIN or present == 0:
        return float("nan"), -1, float("nan"), 0.0
    total = sum(poids.values())
    score = (sum(poids[k] * s for k, s in scores.items()) + (total - present) * VALEUR_ABSENTE) / total
    classe = int(score >= SEUIL_TREND)
    accord = sum(poids[k] * (s if classe else 1 - s) for k, s in scores.items()) / present
    couverture = present / total
    return score, classe, accord * couverture, couverture


def verdicts_google_trends(dossier: Path) -> tuple[dict[str, float], list[dict]]:
    """Verdicts Google Trends (1 durable, 0 buzz) calculés par courbes.py, et le détail de chaque courbe."""
    resultats = courbes.analyser(dossier)
    sortie = {nom_produit(r["produit"]): float(r["verdict"] == "durable") for r in resultats if r["statut"] == "classee"}
    return sortie, resultats


def scorer(sources: dict[str, dict[str, float]], commentaires: dict[str, tuple[float, int, str]]) -> pd.DataFrame:
    """Une ligne par produit : verdict, score, confiance, score de chaque source (-1 si absente), désaccords."""
    sources = {**sources, "yt_comments": {p: v[0] for p, v in commentaires.items()}}
    lignes = []
    for p in sorted(set().union(*sources.values())):
        scores = {k: v[p] for k, v in sources.items() if p in v}
        poids = dict(POIDS)
        if p in commentaires and commentaires[p][1] < COMMENTAIRES_MIN:
            poids["yt_comments"] *= commentaires[p][1] / COMMENTAIRES_MIN
        score, classe, confiance, couverture = combiner(scores, poids)
        contre = [NOMS[k] for k, s in scores.items() if classe != -1 and (s >= SEUIL_TREND) != bool(classe)]
        ligne = {"product": p, "verdict": classe, "score": round(score, 3), "confiance": round(confiance, 3)}
        ligne.update({k: round(scores[k], 3) if k in scores else -1 for k in POIDS})
        ligne.update(sources=len(scores), couverture=round(couverture, 2), desaccords=", ".join(contre),
                     commentaires=commentaires[p][2] if p in commentaires else "")  # fmt: skip
        lignes.append(ligne)
    return pd.DataFrame(lignes)


def robustesse(sources: dict[str, dict[str, float]], tableau: pd.DataFrame) -> dict[str, list[str]]:
    """Pour chaque source retirée, les produits dont le verdict change."""
    reference = tableau.set_index("product")["verdict"]
    out = {}
    for retiree in POIDS:
        w = {k: v for k, v in POIDS.items() if k != retiree}
        out[retiree] = [p for p in reference.index
                        if (v := combiner({k: sources[k][p] for k in w if p in sources.get(k, {})}, w)[1]) != -1
                        and v != reference[p]]  # fmt: skip
    return out


def lire_sources(dossier: Path, google_trends: Path | None) -> tuple[dict, dict, dict, list[str], list[dict]]:
    """Toutes les sources : (verdicts par source, commentaires, écartés, journal, détail Google Trends)."""
    journal: list[str] = []
    sources: dict[str, dict[str, float]] = {}
    detail_gt: list[dict] = []
    if google_trends:
        sources["google_trends"], detail_gt = verdicts_google_trends(google_trends)
    for k in ("gdelt", "yt_comment_curve"):
        sources[k], j = lire_verdicts(dossier, MOTIFS[k])
        journal += j
    commentaires, ecartes = lire_commentaires(dossier)
    return sources, commentaires, ecartes, journal, detail_gt


def main(argv: list[str] | None = None) -> int:
    parseur = argparse.ArgumentParser(description="Score pondéré durable ou buzz sur les 4 sources.")
    parseur.add_argument("sources", type=Path, help="dossier des verdicts GDELT et YouTube (sous-dossiers compris)")
    parseur.add_argument("--google-trends", type=Path, help="dossier des exports Google Trends, classés par courbes.py")
    parseur.add_argument("--sortie", type=Path, help="dossier où écrire un CSV par produit et _scores.csv")
    args = parseur.parse_args(argv)

    sources, commentaires, ecartes, journal, _ = lire_sources(args.sources, args.google_trends)
    for k in POIDS:
        n = len(commentaires) if k == "yt_comments" else len(sources.get(k, {}))
        print(f"{NOMS[k]:21} : {n} produits")
    for j in journal:
        print(f"  {j}")
    print("commentaires écartés :", ", ".join(f"{m} {n}" for m, n in ecartes.items()))
    tableau = scorer(sources, commentaires)
    with pd.option_context("display.width", 200, "display.max_columns", 20, "display.max_colwidth", 30):
        print(tableau.drop(columns=["commentaires"]).to_string(index=False))
    for retiree, changes in robustesse({**sources, "yt_comments": {p: v[0] for p, v in commentaires.items()}},
                                       tableau).items():  # fmt: skip
        print(f"sans {NOMS[retiree]:21} : verdicts changés {changes or 'aucun'}")
    if args.sortie:
        args.sortie.mkdir(parents=True, exist_ok=True)
        tableau.to_csv(args.sortie / "_scores.csv", index=False)
        for _, l in tableau.iterrows():
            pd.DataFrame([l]).to_csv(args.sortie / f"{l['product']}_weighted_score_verdicts.csv", index=False)
        print(f"\n{len(tableau)} fichiers écrits dans {args.sortie}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())