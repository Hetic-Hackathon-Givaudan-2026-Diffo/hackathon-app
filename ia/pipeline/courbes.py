"""Classement durable ou buzz d'une courbe de recherche (Google Trends).

Auteur : Valentin (Data, équipe G18). Copié tel quel le 2026-12-02 depuis
docs/sources-equipe/valentin/courbes.py ; seule cette mention d'auteur a été
ajoutée. Le pipeline l'utilise par pipeline/signals/google_trends.py, sans le
modifier : les choix propres au pipeline (règle « éclair » lue comme « à
confirmer ») sont faits là-bas.

Règles version 7, décrites dans docs/data/regles-courbes.md. Calcul avec
pandas et numpy, repris du notebook d'exploration où les règles ont été réglées.

Une courbe passe par cinq étapes :

1. `charger` lit un export (mensuel ou hebdomadaire, propre ou abîmé) et rend
   une série mensuelle propre, avec le journal des corrections (règles N1 à N16) ;
2. `controler` écarte une courbe inexploitable, avec son motif (règles E1 à E3) ;
3. `mesurer` calcule les mesures M1 à M11 sur les 60 derniers mois ;
4. `classer` applique les règles 4.1 à 4.8 et rend le verdict, la règle
   utilisée et au moins deux raisons en texte ;
5. `fiabilite` rejoue le classement sur des variantes bruitées de la courbe.

La procédure d'export est décrite dans ia/docs/export_google_trends.md.
Depuis le dossier ia/ :

    python -m pipeline.courbes <dossier> [--csv <dossier>/_verdicts.csv]
"""

from __future__ import annotations

import argparse
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

# ---------------------------------------------------------------- Réglages
FENETRE = 60  # mois analysés, pris à la fin de l'export (5 ans)
LISSAGE = 3  # moyenne glissante centrée, en mois
FENETRE_ACTUEL = 3  # derniers mois qui donnent le niveau actuel
FENETRE_ANNEE = 12  # derniers mois regardés pour un produit saisonnier
SEUIL_SAISON = 0.5  # ressemblance d'une année sur l'autre à partir de laquelle on parle de saison
RECENT = 6  # un sommet dans les 6 derniers mois est récent
ECLAIR = 0.3  # 12 mois avant un sommet récent, niveau sous 30 % du sommet : montée éclair
SEUIL_ABSOLU = 25  # si la fenêtre ne dépasse jamais 25 sur 100, le vrai sommet est plus ancien
MARGE_ABSOLU = 6  # ... seulement si l'export dépasse la fenêtre d'au moins 6 mois
SEUIL_FORT = 0.5  # niveau gardé au-dessus duquel c'est durable
SEUIL_FAIBLE = 0.25  # niveau gardé en dessous duquel c'est buzz
NIVEAU_HAUT = 0.4  # un mois compte comme haut au-dessus de 40 % du sommet
PART_LONGUE = 0.68  # entre les deux seuils : durable si au moins 68 % des mois sont hauts
CROISSANCE = 2.0  # dernière année au moins 2 fois la première : durable...
TENUE = 0.8  # ... si la dernière année reste à au moins 80 % de la meilleure année
DECLIN = 0.5  # dernière année au plus la moitié de la première : buzz

HISTORIQUE_MIN = 24  # E1 : il faut au moins 2 ans de données dans la fenêtre
PART_COMBLES_MAX = 0.2  # E2 : au plus 20 % de mois comblés par interpolation
MOIS_NON_NULS_MIN = 12  # E3 : au moins 12 mois au-dessus de 0

VARIANTES = 20  # fiabilité : nombre de variantes bruitées
BRUIT = 0.08  # fiabilité : bruit relatif ajouté à chaque mois

MOIS_FR = {
    "janv": 1, "févr": 2, "fevr": 2, "mars": 3, "avr": 4, "mai": 5, "juin": 6,
    "juil": 7, "août": 8, "aout": 8, "sept": 9, "oct": 10, "nov": 11, "déc": 12, "dec": 12,
}  # fmt: skip
ZONES = {"dans tous les pays": "MONDE", "dans le monde": "MONDE", "worldwide": "MONDE"}
SYNONYMES = {
    "durable": "durable", "trend": "durable", "tendance": "durable",
    "buzz": "buzz", "ephemere": "buzz", "éphémère": "buzz", "fad": "buzz",
}  # fmt: skip


def periode(debut: str, fin: str) -> pd.PeriodIndex:
    return pd.period_range(debut, fin, freq="M")


# ---------------------------------------------------------------- Lecture
def lire_mois(texte: str) -> pd.Period | None:
    """Mois d'une date écrite 2023-12, 2023/12, 2023-11-01, 2023-11-01T00:00:00Z, 04-2026 ou sept. 2023."""
    t = texte.strip().lower()
    t = re.sub(r"^(\d{4}-\d{2}-\d{2})[ t]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?(z|[+-]\d{2}:?\d{2})?$", r"\1", t)  # heure ignorée
    if m := re.fullmatch(r"(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?", t):
        a, mo = m.groups()
    elif m := re.fullmatch(r"(\d{1,2})[-/](\d{4})", t):
        mo, a = m.groups()
    elif m := re.fullmatch(r"([a-zéèûô]+)\.?\s+(\d{4})", t):
        if m.group(1) not in MOIS_FR:
            return None
        mo, a = MOIS_FR[m.group(1)], m.group(2)
    else:
        return None
    if not 1 <= int(mo) <= 12:
        return None
    return pd.Period(year=int(a), month=int(mo), freq="M")


def lire_valeur(texte: str) -> tuple[float, str | None]:
    """Valeur de 0 à 100, ou NaN avec le motif (règles N6 à N8)."""
    brut = texte.strip()
    t = re.sub(r"\s", "", brut).replace("%", "").replace(",", ".")  # \s couvre l'espace insécable de « < 1 »
    if t == "<1":
        return 0.0, "<1 lu comme 0"
    try:
        v = float(t)
    except ValueError:
        return np.nan, f"valeur illisible {brut!r}" if t else "valeur vide"
    if np.isnan(v) or v < 0 or v > 100:
        return np.nan, f"valeur hors de 0 à 100 ({v:g})"
    if t != brut:
        return v, f"{brut!r} lu comme {v:g}"
    return v, None


def lire_lignes(chemin: Path) -> tuple[list[list[str]], int]:
    """Lignes de données (date, valeur, ...) ; préambule et en-tête sautés (N1 à N3)."""
    texte = Path(chemin).read_text(encoding="utf-8-sig")
    lignes = [l for l in texte.splitlines() if l.strip()]
    debut = next((i for i, l in enumerate(lignes) if lire_mois(re.split(r"[;,]", l)[0]) is not None), None)
    if debut is None:
        raise ValueError(f"{Path(chemin).name} : aucune date lisible")
    modele = lignes[debut - 1] if debut else lignes[debut]
    sep = ";" if modele.count(";") > modele.count(",") else ","
    rangs = [r + [""] if len(r) < 2 else r for r in csv.reader(lignes[debut:], delimiter=sep)]
    return rangs, debut


def lire_zone(chemin: Path) -> str | None:
    """Zone écrite dans l'en-tête d'un export Google Trends, par exemple « (Dans tous les pays) »."""
    for ligne in Path(chemin).read_text(encoding="utf-8-sig").splitlines()[:5]:
        if m := re.search(r"\(([^)]*)\)\s*$", ligne.strip()):
            return ZONES.get(m.group(1).strip().lower(), m.group(1).strip())
    return None


def periode_auto(fichiers: list[Path]) -> pd.PeriodIndex:
    """Période commune : premier et dernier mois les plus fréquents parmi les fichiers."""
    debuts, fins = Counter(), Counter()
    for f in fichiers:
        try:
            rangs = lire_lignes(f)[0]
        except (ValueError, UnicodeDecodeError):
            continue  # fichier illisible : rejeté plus loin, sans fausser la période
        mois = [m for m in (lire_mois(r[0]) for r in rangs) if m is not None]
        if mois:
            debuts[min(mois)] += 1
            fins[max(mois)] += 1
    if not debuts:
        raise ValueError("aucun fichier lisible : aucune date reconnue dans les CSV")
    return pd.period_range(debuts.most_common(1)[0][0], fins.most_common(1)[0][0], freq="M")


def charger(chemin: Path, mois_periode: pd.PeriodIndex) -> tuple[pd.DataFrame, list[str]]:
    """Export mensuel ou hebdomadaire -> (série mensuelle propre, journal des corrections).

    Le tableau rendu a une ligne par mois de la période et deux colonnes :
    `valeur` (de 0 à 100) et `comble` (vrai si le mois était vide et a été interpolé).
    """
    mois_periode = pd.PeriodIndex(mois_periode, freq="M")  # accepte aussi une liste de « AAAA-MM »
    journal: list[str] = []
    rangs, sautees = lire_lignes(chemin)
    if sautees > 1:
        journal.append(f"{sautees} lignes de préambule et d'en-tête sautées")
    hebdo = sum(bool(re.match(r"\d{4}-\d{2}-\d{2}", r[0].strip())) for r in rangs) > len(rangs) / 2  # semaines ou jours
    if rangs and len(rangs[0]) >= 3 and rangs[0][2].strip().lower() not in ("true", "false", "vrai", "faux", ""):
        journal.append(f"{len(rangs[0]) - 1} colonnes de valeurs : seule la première est lue, un fichier par terme attendu")
    lus: dict[pd.Period, float] = {}
    semaines: dict[pd.Period, list[float]] = defaultdict(list)
    for brut in rangs:
        mois = lire_mois(brut[0])
        if mois is None:
            journal.append(f"date illisible {brut[0]!r}, ligne ignorée")
            continue
        if len(brut) >= 3 and brut[2].strip().lower() in ("true", "vrai"):
            journal.append(f"{brut[0].strip()} : période incomplète (partiel), ligne ignorée")
            continue
        if not hebdo and not re.fullmatch(r"\d{4}-\d{2}", brut[0].strip()):
            journal.append(f"date {brut[0].strip()!r} lue comme {mois}")
        if not (mois_periode[0] <= mois <= mois_periode[-1]):
            journal.append(f"{mois} hors période, ligne ignorée")
            continue
        v, note = lire_valeur(brut[1])
        if note:
            journal.append(f"{brut[0].strip() if hebdo else mois} : {note}")
        if hebdo:
            semaines[mois].append(v)
            continue
        if mois in lus:
            if lus[mois] == v or (np.isnan(lus[mois]) and np.isnan(v)):
                journal.append(f"{mois} en double, même valeur, un seul gardé")
            else:
                journal.append(f"{mois} en double avec deux valeurs ({lus[mois]:g} et {v:g}), mis à vide")
                v = np.nan
        lus[mois] = v
    if hebdo:
        for mois, vals in semaines.items():
            vals = [x for x in vals if not np.isnan(x)]
            lus[mois] = float(np.mean(vals)) if vals else np.nan
        nb = sum(map(len, semaines.values()))
        journal.append(f"export hebdomadaire : {nb} semaines regroupées en {len(semaines)} mois (moyenne)")
    serie = pd.Series(lus, dtype=float).sort_index().reindex(mois_periode)
    for m in serie.index[serie.isna()]:
        if m not in lus:
            journal.append(f"{m} absent du fichier")
    voisins = serie.rolling(5, center=True, min_periods=1).median()
    for m in serie.index:
        if serie[m] == 0 and lus.get(m) == 0 and voisins[m] > 10:
            serie[m] = np.nan
            journal.append(f"{m} : 0 entouré de valeurs hautes ({voisins[m]:g}), mis à vide")
    combles = serie.isna()
    trous = int(combles.sum())
    if trous == len(serie):
        raise ValueError(f"{Path(chemin).name} : aucune valeur lisible")
    if trous:
        serie = serie.interpolate(limit_direction="both")
        journal.append(f"{trous} mois vides comblés par interpolation")
    return pd.DataFrame({"valeur": serie, "comble": combles}), journal


def lire_termes(dossier: Path) -> dict[str, dict[str, str]]:
    """Correspondance fichier -> terme et tube, lue dans _termes.csv s'il existe."""
    chemin = Path(dossier) / "_termes.csv"
    if not chemin.exists():
        return {}
    table = pd.read_csv(chemin, dtype=str, keep_default_na=False)
    return {Path(l["fichier"].strip()).stem.lower(): {k: v.strip() for k, v in l.items()} for l in table.to_dict("records")}


def lire_profils(dossier: Path) -> dict[str, str]:
    """Profils voulus : _classification.csv (colonnes trouvées seules) ou _defauts_injectes.csv."""
    noms = {f.stem.lower() for f in Path(dossier).glob("*.csv") if not f.name.startswith("_")}
    classif, defauts = Path(dossier) / "_classification.csv", Path(dossier) / "_defauts_injectes.csv"
    if classif.exists():
        table = pd.read_csv(classif, dtype=str, sep=None, engine="python", keep_default_na=False, encoding="utf-8-sig")
        col_p = max(table.columns, key=lambda c: table[c].map(lambda v: Path(v.strip()).stem.lower() in noms).sum())
        col_c = max(table.columns, key=lambda c: table[c].str.strip().str.lower().isin(SYNONYMES).sum())
        return {
            Path(p.strip()).stem.lower(): SYNONYMES[c.strip().lower()]
            for p, c in zip(table[col_p], table[col_c])
            if c.strip().lower() in SYNONYMES
        }
    if defauts.exists():
        table = pd.read_csv(defauts, dtype=str, keep_default_na=False)
        voulus = table[table["defaut"] == "profil_voulu"]
        return {f[:-4].lower(): d for f, d in zip(voulus["fichier"], voulus["detail"])}
    return {}


# ---------------------------------------------------------------- Exploitabilité
def controler(courbe: pd.DataFrame) -> list[str]:
    """Motifs de rejet de la fenêtre analysée (E1 à E3) ; liste vide si la courbe est exploitable."""
    f = courbe.iloc[-FENETRE:]
    n = len(f)
    motifs = []
    if n < HISTORIQUE_MIN:
        motifs.append(f"historique de {n} mois, il en faut au moins {HISTORIQUE_MIN}")
    combles = int(f["comble"].sum())
    if n and combles / n > PART_COMBLES_MAX:
        motifs.append(f"{combles} mois sur {n} comblés par interpolation, au plus {PART_COMBLES_MAX:.0%} admis")
    non_nuls = int((f["valeur"] > 0).sum())
    if non_nuls < MOIS_NON_NULS_MIN:
        motifs.append(f"{non_nuls} mois au-dessus de 0, il en faut au moins {MOIS_NON_NULS_MIN} : volume trop faible")
    return motifs


# ---------------------------------------------------------------- Mesures
def mesurer(serie: pd.Series, export_long: bool = True) -> dict:
    """Mesures M1 à M11 sur la série (déjà réduite à la fenêtre)."""
    l = serie.rolling(LISSAGE, center=True, min_periods=1).mean().to_numpy()
    n = len(l)
    t = np.arange(n)
    sommet = float(l.max())
    i_pic = int(l.argmax())
    residu = l - np.polyval(np.polyfit(t, l, 1), t)
    with np.errstate(invalid="ignore", divide="ignore"):  # série constante : corrélation indéfinie
        annuel = float(np.corrcoef(residu[:-12], residu[12:])[0, 1]) if n >= 24 else 0.0
    saisonnier = bool(annuel >= SEUIL_SAISON)  # faux si NaN
    actuel = float(l[-FENETRE_ACTUEL:].mean() / sommet) if sommet else 0.0
    annee = float(l[-FENETRE_ANNEE:].max() / sommet) if sommet else 0.0
    avant = float(l[max(i_pic - 12, 0)] / sommet) if sommet else 0.0
    an1, an5 = float(l[:12].mean()), float(l[-12:].mean())
    annees = [float(l[i - 12 : i].mean()) for i in range(n, 11, -12)]  # blocs de 12 mois depuis la fin
    meilleure = max(annees) if annees else an5
    return {
        "n": n,
        "export_long": export_long,
        "sommet": sommet,
        "sommet_mois": str(serie.index[i_pic]),
        "mois_depuis_sommet": n - 1 - i_pic,
        "actuel": actuel,
        "annee": annee,
        "annuel": annuel,
        "saisonnier": saisonnier,
        "garde": annee if saisonnier else actuel,
        "mois_haut": int((l >= NIVEAU_HAUT * sommet).sum()),
        "mois_longs": round(PART_LONGUE * n),
        "avant_sommet": avant,
        "eclair": (n - 1 - i_pic) < RECENT and avant < ECLAIR,
        "an1": an1,
        "an5": an5,
        "evolution": an5 / an1 if an1 > 0 else float("inf"),
        "meilleure_annee": meilleure,
        "tenue": an5 / meilleure if meilleure > 0 else 0.0,
    }


# ---------------------------------------------------------------- Décision
def classer(m: dict) -> tuple[str, str, list[str]]:
    """Règles 4.1 à 4.8 -> (verdict, règle, raisons)."""
    if m["export_long"] and m["sommet"] < SEUIL_ABSOLU:
        return "buzz", "absolu", [
            f"la période ne dépasse jamais {m['sommet']:.0f} sur 100 : le sommet est plus ancien",
            f"les 3 derniers mois sont à {m['actuel'] * m['sommet']:.0f} sur 100",
        ]
    if m["eclair"]:
        return "buzz", "eclair", [
            f"sommet en {m['sommet_mois']}, il y a {m['mois_depuis_sommet']} mois",
            f"12 mois plus tôt, le niveau n'était qu'à {m['avant_sommet']:.0%} du sommet : montée éclair",
            "trop tôt pour parler d'installation : à confirmer dans les prochains mois",
        ]
    base = f"moyenne de la dernière année {m['an5']:.0f} sur 100, contre {m['an1']:.0f} la première année"
    if m["evolution"] >= CROISSANCE and m["garde"] >= SEUIL_FAIBLE and m["tenue"] >= TENUE:
        fois = "plus de 100 fois" if m["evolution"] == float("inf") else f"{m['evolution']:.1f} fois"
        return "durable", "croissance", [
            f"{base} : {fois} plus haut",
            f"la dernière année tient à {m['tenue']:.0%} de la meilleure année",
        ]
    if m["evolution"] >= CROISSANCE and m["tenue"] < TENUE:
        return "buzz", "retombee", [
            f"{base}, mais la meilleure année était à {m['meilleure_annee']:.0f} sur 100",
            f"la dernière année n'en garde que {m['tenue']:.0%} : la montée est retombée",
            f"sommet en {m['sommet_mois']}, il y a {m['mois_depuis_sommet']} mois",
        ]
    if m["evolution"] <= DECLIN:
        return "buzz", "declin", [
            f"{base} : perte de {1 - m['evolution']:.0%}",
            f"sommet en {m['sommet_mois']}, le niveau n'y est jamais revenu",
        ]
    if m["saisonnier"]:
        mesure = f"le pic de l'année écoulée atteint {m['garde']:.0%} du sommet ({m['sommet_mois']})"
    else:
        mesure = f"les 3 derniers mois sont à {m['garde']:.0%} du sommet ({m['sommet_mois']})"
    duree = f"{m['mois_haut']} mois sur {m['n']} au-dessus de {NIVEAU_HAUT:.0%} du sommet"
    if m["garde"] >= SEUIL_FORT:
        classe, regle, raisons = "durable", "fort", [mesure, duree]
    elif m["garde"] < SEUIL_FAIBLE:
        classe, regle, raisons = "buzz", "faible", [mesure, duree]
    elif m["mois_haut"] >= m["mois_longs"]:
        classe, regle = "durable", "milieu"
        raisons = [mesure, f"{duree}, au moins {m['mois_longs']} : la baisse est lente"]
    else:
        classe, regle = "buzz", "milieu"
        raisons = [mesure, f"{duree}, moins de {m['mois_longs']} : la retombée a été rapide"]
    if m["saisonnier"]:
        raisons.append(
            f"motif qui revient chaque année (ressemblance {m['annuel']:.2f}), on compare donc les pics annuels"
        )
    return classe, regle, raisons


def verdict(serie: pd.Series) -> tuple[str, str, list[str]]:
    """Verdict d'une série complète : mesure sur les 60 derniers mois."""
    return classer(mesurer(serie.iloc[-FENETRE:], export_long=len(serie) >= FENETRE + MARGE_ABSOLU))


def fiabilite(serie: pd.Series, cle: str, variantes: int = VARIANTES, bruit: float = BRUIT) -> float:
    """Part des variantes bruitées (même échelle, de 0 à 100) qui gardent le verdict de la courbe."""
    reference = verdict(serie)[0]
    gardes = 0
    for g in range(1, variantes + 1):
        rng = np.random.default_rng([g, sum(map(ord, cle))])
        valeurs = np.round(np.clip(serie.to_numpy() * (1 + rng.normal(0, bruit, len(serie))), 0, 100))
        gardes += verdict(pd.Series(valeurs, index=serie.index))[0] == reference
    return gardes / variantes


# ---------------------------------------------------------------- Dossier
def analyser(dossier: Path, avec_fiabilite: bool = True) -> list[dict]:
    """Classe chaque CSV du dossier (sans les fichiers qui commencent par _)."""
    fichiers = sorted(f for f in Path(dossier).glob("*.csv") if not f.name.startswith("_"))
    if not fichiers:
        raise FileNotFoundError(f"Aucun CSV dans {dossier}")
    mois_periode = periode_auto(fichiers)
    voulu = lire_profils(Path(dossier))
    termes = lire_termes(Path(dossier))
    resultats = []
    for f in fichiers:
        info = termes.get(f.stem.lower(), {})
        base = {"produit": f.stem, "terme": info.get("terme") or None, "tube": info.get("tube") or None,
                "voulu": voulu.get(f.stem.lower())}  # fmt: skip
        try:
            courbe, journal = charger(f, mois_periode)
        except (ValueError, UnicodeDecodeError) as erreur:
            resultats.append({**base, "zone": None, "debut": None, "fin": None, "journal": [], "statut": "rejetee",
                              "verdict": None, "regle": None, "fiabilite": None,
                              "raisons": [f"fichier illisible : {erreur}"]})  # fmt: skip
            continue
        r = {**base, "zone": lire_zone(f), "debut": str(courbe.index[-FENETRE:][0]), "fin": str(courbe.index[-1]),
             "journal": journal}  # fmt: skip
        motifs = controler(courbe)
        if motifs:
            r.update(statut="rejetee", verdict=None, regle=None, raisons=motifs, fiabilite=None)
        else:
            classe, regle, raisons = verdict(courbe["valeur"])
            fiab = fiabilite(courbe["valeur"], f.stem) if avec_fiabilite else None
            r.update(statut="classee", verdict=classe, regle=regle, raisons=raisons, fiabilite=fiab)
        resultats.append(r)
    return resultats


COLONNES = ["produit", "terme", "tube", "zone", "debut", "fin", "statut", "verdict", "regle", "fiabilite", "raisons"]


def main(argv: list[str] | None = None) -> int:
    parseur = argparse.ArgumentParser(description="Classe des courbes Google Trends en durable ou buzz.")
    parseur.add_argument("dossier", type=Path, help="dossier des exports CSV, un fichier par produit")
    parseur.add_argument("--csv", type=Path, help="écrit les verdicts dans ce fichier CSV (par exemple <dossier>/_verdicts.csv)")
    parseur.add_argument("--sans-fiabilite", action="store_true", help="ne rejoue pas les variantes bruitées")
    args = parseur.parse_args(argv)

    resultats = analyser(args.dossier, avec_fiabilite=not args.sans_fiabilite)
    for r in resultats:
        attendu = f" [voulu : {r['voulu']}]" if r["voulu"] else ""
        if r["statut"] == "rejetee":
            print(f"{r['produit']} -> rejetée{attendu}")
        else:
            fiab = f", fiabilité {r['fiabilite']:.0%}" if r["fiabilite"] is not None else ""
            print(f"{r['produit']} -> {r['verdict']} (règle {r['regle']}{fiab}){attendu}")
        for raison in r["raisons"]:
            print(f"    - {raison}")
    rejetees = [r["produit"] for r in resultats if r["statut"] == "rejetee"]
    if rejetees:
        print(f"\n{len(rejetees)} courbe(s) rejetée(s) : {', '.join(rejetees)}")
    connus = [r for r in resultats if r["voulu"] and r["statut"] == "classee"]
    if connus:
        justes = sum(r["verdict"] == r["voulu"] for r in connus)
        print(f"\n{justes} / {len(connus)} conformes au profil voulu")
    if args.csv:
        table = pd.DataFrame([{**r, "raisons": " | ".join(r["raisons"])} for r in resultats], columns=COLONNES)
        table.to_csv(args.csv, index=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())