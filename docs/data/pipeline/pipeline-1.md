# Pipeline G18 : buzz ou tendance durable

Pour chaque tendance alimentaire suivie, le pipeline lit des sources réelles (Google Trends, presse mondiale GDELT, commentaires YouTube) et rend **un verdict** : `durable`, `a-confirmer` ou `buzz`. Le verdict est livré avec sa confiance, sa phase de vie, ses raisons source par source (« Pourquoi ce verdict »), ce qui le ferait changer, des preuves avec leurs liens, et la courbe mesurée et prévue.

Ce README couvre le **pipeline 1** (des sources au verdict). Le pipeline 2 (les produits proposés aux clients, et l'export vers l'écran) se branche à sa suite (section 8) : il est décrit dans [`pipeline-2.md`](pipeline-2.md).

Le contrat qui fixe tous les formats et toutes les règles : [`docs/data/pipeline/contrat.md`](contrat.md). En cas de doute, c'est lui qui fait foi.

---

## 1. Le flux, de bout en bout

```
 ENTRÉES (data/)                         SIGNAUX (un par source et par tendance)            CROISEMENT
 ─────────────────────────────────────   ─────────────────────────────────────────────────   ─────────────────────────
 google_trends/<tendance>.csv ────────▶  google_trends       attention  (Valentin)      ─┐
 gdelt/gdelt_raw.csv ─────────────────▶  gdelt_curve         attention  (Jae-heun)       │
 youtube_raw/<clé>_top_to_keep_….csv ─▶  youtube_curve       attention  (Jae-heun)       │   signaux × poids × confiance
 youtube_jugements/<clé>_yt_….csv ────▶  youtube_vocabulary  contenu    (Jae-heun)       ├─▶  → verdict, confiance, raisons,
                                     └─▶  youtube_negative    contenu    (Jae-heun)       │     « ce qui ferait changer »,
 Internet (API GDELT + pages) ────────▶  gdelt_content       contenu    (en ligne, IA)  ─┘     preuves
                                                                                              │
 google_trends/<tendance>.csv ────────▶  PRÉVISIONS (Ayoub) : phase, courbe 12 + 6 mois ──────┘
                                                                                              ▼
                                                                   SORTIES : sorties/cross/verdicts.json
                                                                             sorties/cross/signals.json
```

Chaque source rend un **signal** au même format : une valeur **+1** (signe de tendance durable), **0** (à confirmer, ou pas assez de données) ou **−1** (signe de buzz), une confiance de 0 à 1, des raisons en français et des preuves. Le croisement pèse les signaux et rend le verdict.

---

## 2. Installer

Python 3.11 ou plus (testé en 3.14 ; le service `ia/` de l'équipe tourne en 3.13).

Depuis la racine du dépôt :

```bash
python3 -m venv .venv
.venv/bin/pip install -r ia/requirements-dev.txt
```

Seule l'étape en ligne (contenu GDELT) a besoin, en plus, d'**Ollama** avec le modèle **qwen3:8b** (`ollama pull qwen3:8b`, 5 Go, local et gratuit). Le reste tourne sans réseau ni modèle.

---

## 3. Exécuter

Toutes les commandes se lancent **depuis le dossier `ia/`**.

| Je veux… | Commande | Durée |
|---|---|---|
| **le pipeline 1 complet, sans réseau** | `../.venv/bin/python -m pipeline.run --sans-reseau --jusqua-croisement` | environ 10 s |
| le même, avec le contenu GDELT déjà lu et jugé (aucun appel réseau) | `../.venv/bin/python -m pipeline.run --contenu-en-cache --jusqua-croisement` | environ 10 s |
| le même, avec l'étape en ligne (lit Internet et appelle le modèle) | `../.venv/bin/python -m pipeline.run --jusqua-croisement` | de quelques minutes à plus d'une heure : GDELT limite les requêtes ; tout est gardé en cache |
| ce qu'aurait dit le système à une date passée | `../.venv/bin/python -m pipeline.run --sans-reseau --date-decision 2024-12` | environ 5 s |
| l'évaluation (après coup et à 4 dates passées) | `../.venv/bin/python -m pipeline.evaluate --skip gdelt_content` | environ 1 min |
| les tests | `../.venv/bin/python -m pytest -q tests/test_google_trends.py tests/test_forecasts.py tests/test_gdelt_curve.py tests/test_youtube_curve.py tests/test_youtube_comments.py tests/test_gdelt_content.py tests/test_cross.py` | environ 30 s |

Une brique seule (pour comprendre ou déboguer) :

| Brique | Commande |
|---|---|
| Google Trends | `../.venv/bin/python -m pipeline.signals.google_trends [--cutoff AAAA-MM] [--replay]` |
| Prévisions | `../.venv/bin/python -m pipeline.forecasts [--cutoff AAAA-MM] [--fast]` |
| Courbe GDELT | `../.venv/bin/python -m pipeline.signals.gdelt_curve [AAAA-MM …]` |
| Courbe YouTube | `../.venv/bin/python -m pipeline.signals.youtube_curve [AAAA-MM …]` |
| Commentaires YouTube | `../.venv/bin/python -m pipeline.signals.youtube_comments --all` |
| Contenu GDELT | `../.venv/bin/python -m pipeline.signals.gdelt_content [--offline] [id de tendance …]` |

Le journal du lancement affiche chaque étape et, à la fin, une ligne par tendance (verdict, score, confiance, phase).

---

## 4. Les entrées : quoi, où, quel format

Tout vit dans `data/`, à la racine. Le chemin est fixé par `ia/pipeline/common.py` (`DATA` = racine du dépôt / `data`).

| Fichier | Format (colonnes) | Exemple de ligne | D'où il vient |
|---|---|---|---|
| `google_trends/<id>.csv` (un par tendance) | `semaine;valeur;partiel` (séparateur `;`), une ligne par semaine, valeur de 0 à 100 | `2021-11-28;13;False` | export manuel de Google Trends, 5 ans, monde |
| `gdelt/gdelt_raw.csv` | `date,product,articles,total_articles`, une ligne par mois et par produit | `2022-01-01,chamoy_pickle,0,9105356` | BigQuery, table GDELT GKG (requête de Jae-heun) |
| `youtube_raw/<clé>_top_to_keep_comments.csv` | `product,text,date` (date ISO 8601) | `hojicha,I love their energy lol,2026-11-30T23:13:28Z` | API YouTube (notebook de Jae-heun) |
| `youtube_jugements/<clé>_yt_comments_verdicts.csv` | `product,text,date,verdict,sentiment` ; `verdict` 1 tendance, 0 buzz, −1 hors sujet ; `sentiment` positive, neutral, negative | `hojicha,…,2026-11-27T04:28:34Z,0,neutral` | les commentaires jugés par qwen3:8b (notebook de Jae-heun) |

**Les 10 tendances**, et le lien entre une tendance et ses fichiers, sont définies dans `ia/pipeline/contract.py` (`TRENDS`) : identifiant, nom affiché, fichier Google Trends, clé GDELT, clé YouTube, motif de recherche dans un texte, requête GDELT.

**Ajouter une tendance** : déposer son export Google Trends, ajouter ses lignes dans `gdelt_raw.csv` et ses deux fichiers YouTube, puis une ligne `Trend(...)` dans `TRENDS`. Une source sans données pour une tendance n'arrête rien : elle rend un signal à 0, de confiance 0 (« pas de données »), et le verdict s'en ressent dans la confiance.

Le champ `expected` de `TRENDS` (durable ou buzz) est une **hypothèse d'évaluation** : aucun calcul ne le lit.

---

## 5. Les sorties et leurs schémas

| Fichier | Contenu |
|---|---|
| `sorties/cross/verdicts.json` | la liste des verdicts, un par tendance (`TrendVerdict`) : **le résultat du pipeline 1** |
| `sorties/cross/signals.json` | tous les signaux (`Signal`), 5 ou 6 par tendance |
| `sorties/rejeu/<AAAA-MM>/` | les mêmes, calculés à une date passée (`--date-decision`) |
| `sorties/evaluation/evaluation.md` et `.json` | la réussite après coup et aux dates passées, source par source |

### Un signal (`Signal`)

```json
{
  "trend": "hojicha",
  "source": "google_trends",            // google_trends | gdelt_curve | youtube_curve | gdelt_content | youtube_vocabulary | youtube_negative
  "family": "attention",                // attention (les courbes) | content (ce que disent les gens)
  "value": 1,                           // +1 durable · 0 à confirmer ou pas assez de données · −1 buzz
  "confidence": 1.0,                    // 0 à 1 ; 0 = la source n'a rien pu dire
  "rule": "croissance",                 // la règle appliquée
  "reasons": ["moyenne de la dernière année 82 sur 100, contre 15 la première année : 5.4 fois plus haut", "…"],
  "measures": { "sommet": 91.9, "sommet_mois": "2026-10", "evolution": 5.45, "tenue": 1.0 },
  "evidence": [{
    "title": "Recherches Google « hojicha » : la dernière année est 5,4 fois plus haute que la première",
    "source": "Google Trends", "date": "2026-11-30", "reliability": 100, "status": "Retenu",
    "url": "https://trends.google.com/trends/explore?date=today%205-y&q=hojicha", "excerpt": null
  }],
  "months_since_peak": 1,               // pour les courbes : mois depuis le sommet ; sinon null
  "cutoff": null                        // la date de décision AAAA-MM si le calcul a été coupé
}
```

### Un verdict (`TrendVerdict`) : ce que l'écran affichera

```json
{
  "trend": "hojicha",
  "name": "Hojicha",
  "verdict": "durable",                 // durable | a-confirmer | buzz
  "score": 0.353,                       // de −1 (buzz) à +1 (durable)
  "confidence": 0.7229,                 // accord des sources × couverture
  "coverage": 0.75,                     // part du poids total portée par des sources qui ont pu parler
  "phase": "croissance",                // emergence | croissance | maturite | declin (prévisions d'Ayoub)
  "momentum": 0.444,                    // l'élan, de −1 à +1
  "growth_yoy": 1.36,                   // 12 derniers mois / 12 mois d'avant
  "why": [{                             // « Pourquoi ce verdict » : une ligne par source, même absente
    "source": "google_trends", "label": "Recherches Google (courbe)", "family": "attention",
    "value": 1, "weight": 0.3, "effective_weight": 0.15, "confidence": 1.0,
    "reason": "moyenne de la dernière année 82 sur 100, contre 15 la première année : 5.4 fois plus haut"
  }, "… 5 autres lignes"],
  "what_would_change": ["Sans Recherches Google (courbe), le verdict passerait à à confirmer."],
  "evidence": ["… jusqu'à 6 preuves, même format que dans un signal"],
  "curve": {                            // null si pas de courbe
    "months":   ["2025-12", "2026-01", "…"],   // 12 derniers mois complets
    "measured": [69.5, 72.0, "…"],             // 12 valeurs, échelle Google Trends du produit (0-100)
    "forecast": [95.9, 98.6, "…"],             // 6 mois prévus (médiane)
    "low":      [84.5, 83.5, "…"],             // 10e centile
    "high":     [110.4, 119.3, "…"]            // 90e centile (au-dessus de 100 = nouveau record)
  },
  "signals": ["… les signaux complets de la tendance"],
  "cutoff": null
}
```

Les types exacts sont dans `ia/pipeline/contract.py` (`Signal`, `Evidence`, `TrendVerdict`, `WhyLine`, `Curve`, `Forecast`).

---

## 6. Le calcul, en bref

1. **Les signaux** : chaque brique applique les règles de son auteur (section 9) et rend +1, 0 ou −1, avec une confiance.
2. **Les poids** (version 1.1, validés par Valentin le 02/12) :

| Famille | Source | Poids |
|---|---|---:|
| Attention dans le temps | Google Trends | 30 % |
| | GDELT, nombre d'articles (part de la presse) | 20 % |
| | YouTube, nombre de commentaires | 5 % |
| Ce que disent les gens | GDELT, contenu des articles (en ligne) | 25 % |
| | YouTube, vocabulaire | 12 % |
| | YouTube, ressenti négatif | 8 % |

3. **Le poids effectif** d'un signal = poids × confiance, divisé par deux pour une courbe dont le sommet date de moins de 12 mois (une courbe prend souvent un buzz pour une tendance durable dans l'année qui suit son pic).
4. **Le score** = somme des poids effectifs × valeurs, divisée par la somme des poids. Une source muette garde son poids au dénominateur : moins on en sait, plus le score reste proche de 0.
5. **Le verdict** : `durable` si le score dépasse +0,25, qu'au moins un signal de **chaque famille** dit +1 et que la couverture atteint 40 % ; `buzz` sous −0,25 (couverture 40 % au moins) ; sinon `a-confirmer`.
6. **La confiance** = accord des sources avec le verdict × couverture. **« Ce qui ferait changer le verdict »** : on retire chaque source tour à tour et on regarde si le verdict change.

Le détail, avec un exemple pas à pas : [`docs/data/pipeline/croisement.md`](croisement.md).

---

## 7. Les résultats au 02/12/2026 (sans le contenu GDELT)

| Tendance | Verdict | Score | Confiance | Phase |
|---|---|---:|---:|---|
| Matcha | durable | +0,37 | 0,75 | maturité |
| Hojicha | durable | +0,35 | 0,72 | croissance |
| Hot honey | à confirmer | +0,26 | 0,75 | croissance |
| Smash burger | durable | +0,42 | 0,75 | maturité |
| Yuzu | durable | +0,38 | 0,50 | déclin |
| Prime | buzz | −0,52 | 0,73 | déclin |
| Grimace shake | buzz | −0,52 | 0,70 | déclin |
| Crookie | buzz | −0,58 | 0,75 | déclin |
| Lunchly | buzz | −0,54 | 0,75 | déclin |
| Chamoy pickle | buzz | −0,38 | 0,55 | déclin |

**Évaluation** (`sorties/evaluation/evaluation.md`), en justes / faux / à confirmer :

| Date de décision | Croisement | Google Trends seul | GDELT courbe seule |
|---|---|---|---|
| après coup (nov. 2026) | 9 / 0 / 1 | 10 / 0 / 0 | 8 / 0 / 2 |
| juin 2024 | 3 / 0 / 7 | 7 / 1 / 2 | 4 / 2 / 4 |
| décembre 2024 | 3 / 0 / 7 | 8 / 1 / 1 | 4 / 3 / 3 |
| juin 2025 | 5 / 0 / 5 | 8 / 1 / 1 | 7 / 0 / 3 |
| décembre 2025 | 9 / 0 / 1 | 10 / 0 / 0 | 8 / 0 / 2 |

Le croisement ne se trompe jamais : quand ses sources se contredisent, il dit « à confirmer » plutôt que de trancher à tort. **À dire honnêtement** : les règles des sources ont été réglées en regardant ces mêmes 10 cas, la réussite est donc flatteuse. Seul un test sur de nouvelles tendances dira la vraie réussite.

---

## 8. Dans le dépôt de l'équipe (`hackathon-app`)

Le pipeline est branché dans le dépôt depuis le 02/12 (branche `feature/97-pipeline-partie-1`). Il n'est **pas** une route de l'API : il calcule à l'avance, et l'API relira ses réponses (`AGENTS.md` : « En production, l'API n'appelle jamais de modèle : elle relit les réponses pré-calculées par la Data »).

1. **Le code** vit dans `ia/pipeline/` et se lance depuis `ia/` (l'ancien échantillon #14, `echantillon.py`, a été retiré le 02/12). Ses tests sont dans `ia/tests/`, avec ceux du service FastAPI. Sa doc est ici, dans `docs/data/pipeline/`.
2. **Les dépendances** sont dans `ia/requirements-dev.txt`. L'image Docker du service `ia` n'en a pas besoin : elle ne copie que `main.py`.
3. **Les données** sont dans `data/` à la racine du dépôt (`common.DATA`), dont `data/gdelt/gdelt_raw.csv` et `data/youtube_jugements/`.
4. **Les sorties** (`sorties/`) sont versionnées ; `cache/` ne l'est pas, sauf `cache/opportunities/` (les produits figés).
5. **Vers l'écran** : l'écran (`web/`) ne lit pas encore l'API (ADR 0005). La brique « export » du pipeline 2 écrit `tendances.json`, `produits.json` et `coulisses.json` au format exact des types de l'écran et les copie dans `web/src/donnees/pipeline/` (`--vers-ecran`) ; l'écran les lit par `web/src/donnees/depuis-pipeline.ts` (voir `docs/data/pipeline/export-ecran.md`). Pour #94, les mêmes JSON peuvent remplir la base et être servis par l'API sans changer de format.
6. **Les règles de l'équipe** : le code est en anglais (sauf `courbes.py`, copie fidèle du code de Valentin, en français), les textes de l'écran en français, sans tiret cadratin ni emoji, et tout texte écrit par l'IA porte « Rédigé par une IA ».

---

## 9. Les briques, leurs auteurs, leur page

| Brique | Fichiers | Logique d'origine | Page |
|---|---|---|---|
| Google Trends | `pipeline/courbes.py`, `pipeline/signals/google_trends.py` | Valentin (règles version 7, copiées telles quelles) | [`docs/data/pipeline/google-trends.md`](google-trends.md) |
| Prévisions | `pipeline/forecasts.py` | Ayoub (classement, lissage exponentiel, simulations) | [`docs/data/pipeline/previsions.md`](previsions.md) |
| Courbes GDELT et YouTube | `pipeline/signals/gdelt_curve.py`, `youtube_curve.py` | Jae-heun (règles reprises à l'identique, GDELT en part de la presse) | [`docs/data/pipeline/courbes-gdelt-youtube.md`](courbes-gdelt-youtube.md) |
| Commentaires YouTube | `pipeline/signals/youtube_comments.py` | Jae-heun (jugements par qwen3:8b) | [`docs/data/pipeline/commentaires-youtube.md`](commentaires-youtube.md) |
| Contenu GDELT (en ligne) | `pipeline/sources/articles.py`, `pipeline/signals/gdelt_content.py`, `pipeline/prompts/judge_article.md` | nouvelle ; règles du juge adaptées de celles de Jae-heun pour YouTube | [`docs/data/pipeline/contenu-gdelt.md`](contenu-gdelt.md) |
| Croisement et évaluation | `pipeline/cross.py`, `pipeline/evaluate.py` | Valentin (score pondéré), adapté aux décisions du 02/12 | [`docs/data/pipeline/croisement.md`](croisement.md) |
| Fichiers communs | `pipeline/contract.py`, `common.py`, `local_ai.py`, `run.py` | coordination | [`docs/data/pipeline/contrat.md`](contrat.md) |

Le travail d'origine de chacun est copié, pour référence, dans `docs/data/pipeline/sources-equipe/`.

---

## 10. Limites et points à trancher

- **Réussite flatteuse** : les règles ont été réglées sur les 10 cas qui servent à l'évaluation.
- **Contenu GDELT** : l'API ne donne que les articles des 3 derniers mois (pas de rejeu dans le passé) ; une partie des pages ne se lit pas (robots, murs payants) ; au 02/12, seules quelques tendances ont été lues, les autres le seront ensuite. Ne jamais utiliser `gdelt_articles.json` du dépôt personnel de Jae-heun : il est simulé.
- **Google Trends** : export manuel, pas d'API ouverte ; l'échelle 0-100 est fixée sur toute la période, si bien qu'une courbe coupée à une date passée garde une trace du futur.
- **YouTube** : 3 à 5 vidéos choisies à la main par produit, des échantillons de 54 à 147 commentaires jugés.
- **À trancher par l'équipe Data** :
  - GDELT a élargi ses sources au printemps 2023 (de 8 à 12 millions d'articles par mois) : la part de la presse prend cet élargissement pour une baisse d'intérêt. Piste : diviser par le volume lissé sur 12 mois.
  - Un produit saisonnier qui revient chaque année est-il durable ? La règle de Jae-heun pour YouTube dit buzz, celle de Valentin pour Google Trends peut dire durable.
  - La montée éclair de Google Trends rend désormais « à confirmer » au lieu de « buzz ».
