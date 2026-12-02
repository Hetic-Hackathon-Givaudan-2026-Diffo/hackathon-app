# Contrat du pipeline G18 (version 1, 02/12/2026)

Ce fichier est la référence du pipeline. Chaque brique s'y conforme, et la vérification finale se fait à partir de lui seul.
Décisions prises avec Juan-Salvador (Product) le 02/12, poids validés par Valentin (Data) le 02/12.

## 0. Cadre technique (pour toutes les briques)

- Racine : `g18-pipeline/` (local, hors du dépôt de l'équipe pour l'instant). Elle reprend la forme du dépôt de l'équipe :
  le code vit dans `ia/pipeline/`, et se lance depuis `ia/` : `cd ia && ../.venv/bin/python -m pipeline.<module>`.
- Python : l'environnement `g18-pipeline/.venv` (déjà installé). **Ne jamais lancer `pip install`** : si une
  bibliothèque manque, le dire dans le compte rendu, sans l'installer.
- Code (noms, commentaires, messages de log) **en anglais** ; textes destinés à l'écran (raisons, phrases) **en français**,
  sans tiret cadratin, sans emoji. Exception : `courbes.py` et la logique reprise de Valentin restent en français.
- Prompts système des IA **en anglais**, réponses demandées en français quand elles vont à l'écran.
- Fichiers partagés, en lecture seule pour les briques : `ia/pipeline/contract.py` (types et réglages),
  `ia/pipeline/common.py` (chemins, cache, lecture), `ia/pipeline/local_ai.py` (appel au modèle local).
  Une brique qui a besoin d'y changer quelque chose le demande dans son compte rendu, sans le modifier.
- Chaque brique possède ses fichiers (section 8) et n'écrit nulle part ailleurs, sauf dans `cache/` et `sorties/`
  sous un sous-dossier à son nom.
- Réseau : seule la brique « contenu GDELT » appelle Internet (API GDELT et pages d'articles). Toutes les autres
  travaillent sur `data/`. Le modèle local (Ollama, `qwen3:8b`, http://localhost:11434) passe uniquement par
  `local_ai.py`.
- Pas de commit dans `g18-pipeline/` (une seule personne committe à la fin). Le dépôt `g18-trendlab-ui` ne
  concerne que la brique « export et écran ».
- Chaque brique livre : son code, ses tests (`ia/tests/test_<brique>.py`, lancés par `../.venv/bin/python -m pytest`),
  une page `docs/data/pipeline/<brique>.md` (en français, pour l'équipe : ce que fait la brique, d'où viennent les données, ses
  règles, ses réglages, ses limites, qui en est l'auteur d'origine), et un compte rendu court.

## 1. Les 10 tendances d'entrée

Elles sont définies dans `contract.py` (`TRENDS`). Le champ `expected` (durable ou buzz) est une **hypothèse
d'évaluation** : aucun calcul ne doit le lire, seule l'évaluation le compare aux verdicts.

| id | nom affiché | attendu (hypothèse) |
|---|---|---|
| matcha, hojicha, hot_honey, smash_burger, yuzu | Matcha, Hojicha, Hot honey, Smash burger, Yuzu | durable |
| prime_drink, grimace_shake, crookie, lunchly, chamoy_pickle | Prime, Grimace shake, Crookie, Lunchly, Chamoy pickle | buzz |

## 2. Les données d'entrée (`data/`)

| Dossier | Contenu | Origine |
|---|---|---|
| `google_trends/<id>.csv` | export hebdomadaire `semaine;valeur;partiel`, nov. 2021 à nov. 2026 | branche 93 de l'équipe (Valentin, Jae-heun) |
| `gdelt/gdelt_raw.csv` | `date,product,articles,total_articles` : par mois depuis 2022-01, articles qui citent le produit (titre ou adresse) et total des articles suivis par GDELT | BigQuery GKG (Jae-heun), branche 93 |
| `youtube_raw/<clé>_top_to_keep_comments.csv` | `product,text,date` : commentaires des vidéos choisies à la main | API YouTube (Jae-heun), branche 93 |
| `youtube_jugements/<clé>_yt_comments_verdicts.csv` | `product,text,date,verdict,sentiment` : un échantillon de commentaires jugés par qwen3:8b (verdict 1 tendance, 0 buzz ; hors sujet déjà retirés) | dépôt de Jae-heun |

**Interdit** : le fichier `gdelt_articles.json` du dépôt personnel de Jae-heun est simulé (19 sites inventés, adresses
au même gabarit) : il ne doit jamais servir.

## 3. Le signal : ce que rend chaque source

Une source rend, par tendance, **un signal** (type `Signal` de `contract.py`) :

| Champ | Sens |
|---|---|
| `trend` | id de la tendance |
| `source` | `google_trends`, `gdelt_curve`, `youtube_curve`, `gdelt_content`, `youtube_vocabulary`, `youtube_negative` |
| `family` | `attention` (les courbes) ou `content` (ce que disent les gens) : fixé par `SOURCE_FAMILY` |
| `value` | **+1** signe de tendance durable, **0** à confirmer ou pas assez de données, **−1** signe de buzz |
| `confidence` | de 0 à 1 : la solidité du signal (fiabilité, quantité de données) ; 0 si la source n'a rien pu dire |
| `rule` | nom court de la règle appliquée (ex. `croissance`, `retombee`, `eclair`, `trop_peu`) |
| `reasons` | au moins une phrase en français, lisible par Camille, qui justifie `value` avec un chiffre |
| `measures` | les chiffres utiles (croissance, part, nombre de commentaires…), pour le pipeline 2 et l'évaluation |
| `evidence` | des preuves (type `Evidence`) : titre, source affichée, date, lien éventuel, extrait, fiabilité, statut |
| `months_since_peak` | pour les courbes : mois écoulés depuis le sommet ; `None` sinon |
| `cutoff` | la date de décision (`AAAA-MM`) si le calcul a été coupé, `None` sinon |

Une source qui n'a pas de données pour une tendance rend quand même un signal, avec `value = 0`, `confidence = 0`
et une raison (« pas de données GDELT pour ce produit »).

**Date de décision (`cutoff`)** : toute source datée accepte `cutoff="AAAA-MM"` et ne lit alors que les données
jusqu'à ce mois inclus. Cela sert au rejeu (« qu'aurait dit le système à cette date ? »). La brique « contenu
GDELT », qui lit des articles récents, rend `value = 0, confidence = 0` quand un `cutoff` est donné.

Signature commune : `compute_signals(trends: list[Trend], cutoff: str | None = None) -> list[Signal]`.

## 4. Le croisement : la tendance jugée

`cross(signals, forecasts, trends) -> list[TrendVerdict]` (brique « croisement »). Réglages dans `contract.py`.

1. **Poids nominaux** (`WEIGHTS`, version 1.1, validés par Valentin) : Google Trends 0,30 ; GDELT courbe 0,20 ;
   YouTube courbe 0,05 ; GDELT contenu 0,25 ; YouTube vocabulaire 0,12 ; YouTube négatif 0,08. Total 1.
2. **Poids effectif** d'un signal = poids nominal × `confidence` × facteur de pic. Facteur de pic = `PEAK_FACTOR`
   (0,5) pour un signal de la famille `attention` dont `months_since_peak` < `RECENT_PEAK_MONTHS` (12), sinon 1.
3. **Score** = somme(poids effectif × `value`) / somme(poids nominaux) : de −1 à +1. Une source absente ou à 0
   garde son poids au dénominateur (elle « ne sait pas ») : moins on en sait, plus le score se rapproche de 0.
4. **Couverture** = somme des poids nominaux des signaux de `confidence` > 0, divisée par la somme des poids.
5. **Accord** = somme des poids effectifs des signaux dont la valeur a le signe du score, divisée par la somme des
   poids effectifs des signaux de valeur non nulle (1 si aucun). **Confiance** = accord × couverture.
6. **Verdict** :
   - `durable` si score ≥ `THRESHOLD` (0,25) **et** au moins un signal +1 dans chacune des deux familles
     **et** couverture ≥ `MIN_COVERAGE` (0,4) ;
   - `buzz` si score ≤ −`THRESHOLD` et couverture ≥ `MIN_COVERAGE` ;
   - `a-confirmer` sinon.
7. **Pourquoi** (`why`) : une ligne par source (même absente), avec son libellé, sa famille, sa valeur, son poids
   nominal et effectif, sa confiance, sa première raison. C'est le contenu de « Pourquoi ce verdict » (#83).
8. **Ce qui ferait changer le verdict** (`what_would_change`) : pour chaque source retirée tour à tour, si le verdict
   change, une phrase (« Sans Google Trends, le verdict deviendrait « à confirmer ». ») ; sinon, une phrase qui dit que
   le verdict tient sans chacune des sources.
9. **Preuves** : jusqu'à 6, prises en priorité dans les signaux qui vont dans le sens du verdict, avec au moins une par
   source présente. Dans un verdict, le statut d'une preuve dit si elle le soutient : « Retenu » si son signal va dans
   le sens du verdict, « À confirmer » sinon (précisé le 02/12 ; les signaux gardent leur propre statut).
10. **Phase, courbe, élan** : reprises des prévisions (section 5).

## 5. Les prévisions (Ayoub) : phase, courbe, élan

`compute_forecasts(trends, cutoff=None) -> dict[str, Forecast]` (brique « courbes Google Trends et prévisions »).
Reprise de `analyse.py` d'Ayoub (Google Trends, lissage exponentiel ETS sur le logarithme, saisonnalité si elle est
nette, 2 000 simulations, graine fixée).

| Champ | Sens |
|---|---|
| `phase` | `emergence`, `croissance`, `maturite`, `declin`. Correspondance avec le classement d'Ayoub : montante → croissance ; forte → maturite ; stable → maturite ; declin → declin ; buzz retombé → declin ; et `emergence` si le niveau sort de zéro depuis moins de 12 mois ou si la règle « éclair » de Valentin s'applique |
| `label` | le classement d'Ayoub en clair (« Tendance montante »…) |
| `curve` | `months` (12 mois `AAAA-MM`), `measured` (12 valeurs de 0 à 100, moyennes mensuelles), `forecast`, `low`, `high` (6 mois : médiane, 10e et 90e centiles) |
| `momentum` | l'élan de −1 à +1 (évolution sur un an, bornée) : il devient `elan` à l'écran |
| `growth_yoy` | évolution sur un an, calcul d'Ayoub : (moyenne des 52 dernières semaines + 1) / (moyenne des 52 précédentes + 1) ; 1,0 = stable (précisé le 02/12 : sur une courbe proche de zéro, le « + 1 » l'écarte d'un ratio mensuel) |
| `backtest` | erreur moyenne et part des vraies valeurs dans la zone 80 % (test d'Ayoub sur les 6 derniers mois) |

## 6. Les opportunités (pipeline 2)

Pour chaque tendance `durable` (2 produits) ou `a-confirmer` (1 produit). Les buzz n'en donnent pas.

1. **Catalogue fictif** (`data/catalogue_aromes.json`, marqué simulé) : environ 80 arômes répartis sur les 7 labos ;
   chacun : `code` (`AR-XXX-0000`), `name` (français), `family`, `color` (hexadécimal pastel), `labs` (ids de labos),
   `in_catalogue` (vrai). Noms d'arômes réels, codes inventés. Il doit couvrir les 10 tendances sans les nommer toutes
   (certains produits doivent demander un « nouvel arôme »).
2. **Proposer** (qwen3:8b via `local_ai.py`) : pour une tendance, l'IA propose des produits (`ProductIdea`) : nom,
   labo (un des 7 ids), sous-catégorie (un des thèmes du labo), arômes (codes du catalogue, ou un arôme absent du
   catalogue, qui deviendra « nouvel arôme »), 4 ingrédients, ce qui distingue le produit, 3 actions, délai (une
   des valeurs de `LEAD_TIMES`). Réponse JSON vérifiée par le code ; deux essais, puis une proposition de repli
   construite par le code.
3. **Noter** (le code, jamais l'IA) : 4 critères sur 100, dans l'ordre de l'écran :
   - dynamique des signaux (30 %) : croissance et élan de la tendance (prévisions) ;
   - diversité des sources (20 %) : part des sources qui vont dans le sens du verdict, et familles couvertes ;
   - crédibilité des signaux (25 %) : confiance du verdict ;
   - potentiel Givaudan (25 %) : part des arômes du produit déjà au catalogue, et accord avec le labo.
   Chaque formule est écrite dans `docs/data/pipeline/opportunites.md`, monotone et bornée de 0 à 100.

## 7. L'export vers l'écran

L'écran (la combinée) lit ses données dans `src/donnees/` (il n'appelle pas d'API, ADR 0005 de l'équipe). Le pipeline
écrit des JSON au format des types de l'écran (`src/donnees/fictives.ts`) :

- `sorties/front/tendances.json` : des `Tendance` (id, nom, embleme, couleur, verdict, confiance, phase), plus
  `pourquoi`, `ceQuiFeraitChanger`, `preuves`, `courbe`, `sources` ;
- `sorties/front/produits.json` : des produits au format `Brut` (sans les champs calculés par `fini`), `concurrence`
  vide (elle n'est plus affichée), plus `preuves` (avec `lien` quand il existe) et `courbe` ;
- `sorties/front/coulisses.json` : les vrais chiffres des 4 étapes (« Les coulisses ») et la liste des sources.

Les mentions à l'écran : les tendances viennent de données réelles (Google Trends, GDELT, YouTube) ; le catalogue et
les produits sont simulés ; tout texte écrit par l'IA porte « Rédigé par une IA ».

## 8. Les briques et leurs fichiers (propriété exclusive)

| Brique | Fichiers (dans `ia/` sauf mention) |
|---|---|
| Courbes Google Trends et prévisions | `pipeline/courbes.py`, `pipeline/signals/google_trends.py`, `pipeline/forecasts.py`, `tests/test_google_trends.py`, `tests/test_forecasts.py`, `docs/data/pipeline/google-trends.md`, `docs/data/pipeline/previsions.md` |
| Courbes GDELT et YouTube | `pipeline/signals/gdelt_curve.py`, `pipeline/signals/youtube_curve.py`, leurs tests, `docs/data/pipeline/courbes-gdelt-youtube.md` |
| Commentaires YouTube | `pipeline/signals/youtube_comments.py` (sources `youtube_vocabulary` et `youtube_negative`), test, `docs/data/pipeline/commentaires-youtube.md` |
| Contenu GDELT (en ligne) | `pipeline/sources/articles.py`, `pipeline/signals/gdelt_content.py`, `pipeline/prompts/judge_article.md`, test, `docs/data/pipeline/contenu-gdelt.md`, `cache/gdelt_content/` |
| Croisement | `pipeline/cross.py`, `pipeline/evaluate.py`, test, `docs/data/pipeline/croisement.md` |
| Opportunités | `pipeline/opportunities/*.py`, `pipeline/prompts/propose_products.md`, `data/catalogue_aromes.json`, test, `docs/data/pipeline/opportunites.md`, `cache/opportunities/` |
| Export et écran | `pipeline/export.py`, test, `docs/data/pipeline/export-ecran.md` ; dans `g18-trendlab-ui` : une branche `feature/donnees-pipeline` |

Le chef d'orchestre `pipeline/run.py` et ce contrat appartiennent à la personne qui coordonne.

## 9. L'évaluation (honnête)

- **Après coup** : verdict de chaque source et du croisement contre l'hypothèse `expected` des 10 tendances.
- **Au moment de décider** : rejeu avec `cutoff` à plusieurs dates (au moins 2024-06, 2024-12, 2025-06, 2025-12).
- Les règles de Valentin et de Jae-heun ont été réglées en regardant ces mêmes cas : la réussite après coup est
  flatteuse. Toute page de doc qui donne un taux de réussite le dit.
