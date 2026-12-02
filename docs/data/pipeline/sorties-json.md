# Les sorties JSON du pipeline : chaque clé expliquée

Cette page s'adresse à toute l'équipe G18 (Data, Tech, Product), développeurs ou non. Elle explique, fichier par
fichier, **chaque clé** des JSON que le pipeline écrit dans `sorties/` : ce qu'elle veut dire, son unité, une vraie
valeur tirée du calcul du 02/12/2026, qui l'écrit, et où elle se voit à l'écran. Elle sert à lire les résultats, à les
brancher sur l'écran (la « combinée », dépôt `g18-trendlab-ui`) et, plus tard, sur l'API (#94).

Les règles de calcul font foi dans [`contrat.md`](contrat.md) ; les types exacts sont dans `ia/pipeline/contract.py`.
Cette page décrit les fichiers tels qu'ils sont.

**Comment lire les tableaux**

- **Clé** : le chemin de la clé. Quand le fichier est une liste, le chemin part d'un élément de la liste.
  `why[].source` veut dire « la clé `source` de chaque élément de la liste `why` » ; `curve.months` veut dire « la clé
  `months` dans l'objet `curve` ». Un nom entre chevrons, comme `<date>`, remplace une clé qui change (un mois, une
  tendance…).
- **Type** : texte, entier, décimal, vrai/faux, liste, objet, ou `null` (vide).
- **Écrit par** : **code** (calculé par le pipeline, ou réglage fixé dans le code), **IA** (écrit par l'IA locale
  qwen3:8b, puis vérifié par le code), **source** (copié tel quel d'une source de données ou de la liste des tendances).
- **À l'écran** : où la valeur se voit dans la combinée (code de l'écran au 02/12, branche `feature/donnees-pipeline`),
  ou « non affiché ».

**Le calcul du 02/12/2026 a tourné sans réseau** (`--sans-reseau`). La source « contenu des articles GDELT »
(`gdelt_content`) n'a donc pas tourné : elle n'a aucun signal dans `signals.json` ni dans `verdicts.json`, et sa ligne
« Pourquoi » dit « pas de signal ». Ses clés se lisent dans `sorties/evaluation/verdicts/apres-coup.json`, où
l'évaluation l'a lue depuis son cache pour deux tendances (matcha, hojicha).

**Mise à jour du 02/12 au soir** : la page suit les changements du code faits dans l'après-midi (volumes arrêtés à
novembre 2026, nouvelles clés de `run_stats.json`, chiffres des coulisses, statut des preuves d'un verdict, phrases
de Google Trends, `run_info.json` réécrit à chaque calcul complet). Pour les clés touchées, les exemples viennent de la
relance de 16 h 51 (contenu GDELT lu depuis son cache) ; les autres exemples restent ceux du calcul de 16 h 24.

## Sommaire

1. [Quel fichier nourrit quel fichier](#1-quel-fichier-nourrit-quel-fichier)
2. [Lire un verdict en 30 secondes : la hojicha](#2-lire-un-verdict-en-30-secondes--la-hojicha)
3. [Les échelles et les unités](#3-les-échelles-et-les-unités)
4. [`sorties/cross/signals.json`](#4-sortiescrosssignalsjson)
5. [`sorties/cross/verdicts.json`](#5-sortiescrossverdictsjson)
6. [`sorties/opportunities/products.json` et `run_info.json`](#6-sortiesopportunitiesproductsjson-et-run_infojson)
7. [`sorties/front/tendances.json`](#7-sortiesfronttendancesjson)
8. [`sorties/front/produits.json`](#8-sortiesfrontproduitsjson)
9. [`sorties/front/coulisses.json`](#9-sortiesfrontcoulissesjson)
10. [`sorties/run_stats.json`](#10-sortiesrun_statsjson)
11. [`sorties/evaluation/evaluation.json` et `verdicts/<date>.json`](#11-sortiesevaluationevaluationjson-et-verdictsdatejson)
12. [Les mesures de chaque source (`measures`)](#12-les-mesures-de-chaque-source-measures)
13. [Correspondance pipeline vers écran](#13-correspondance-pipeline-vers-écran)
14. [Points d'attention sur les fichiers du 02/12](#14-points-dattention-sur-les-fichiers-du-0212)

---

## 1. Quel fichier nourrit quel fichier

```
 data/ (Google Trends, GDELT, YouTube)
   │
   ├──▶ 6 sources de signaux ──────────────────▶ sorties/cross/signals.json          un signal par source et par tendance
   │            │
   └──▶ prévisions (phase, courbe, élan)
                │
                ▼
          croisement ──────────────────────────▶ sorties/cross/verdicts.json         un verdict par tendance
                │
                ▼
          opportunités (IA locale + code) ─────▶ sorties/opportunities/products.json  les produits notés
                │                                 (+ run_info.json)
                │
 comptage de data/ ────────────────────────────▶ sorties/run_stats.json              les volumes comptés
                │
                ▼
          export vers l'écran ─────────────────▶ sorties/front/tendances.json
                                                  sorties/front/produits.json         ──▶ écran : src/donnees/pipeline/
                                                  sorties/front/coulisses.json

 à part : évaluation ──────────────────────────▶ sorties/evaluation/evaluation.json
                                                  sorties/evaluation/verdicts/<date>.json
```

Toutes les commandes se lancent depuis le dossier `ia/`.

| Fichier | Brique qui l'écrit | Commande | Qui le lit |
|---|---|---|---|
| `cross/signals.json` | les sources (`pipeline/signals/`), rassemblées par le chef d'orchestre `run.py` | `../.venv/bin/python -m pipeline.run --sans-reseau` (avec ou sans `--jusqua-croisement`) | Data, pour vérifier une source |
| `cross/verdicts.json` | croisement (`cross.py`) | la même | opportunités, export |
| `opportunities/products.json` | opportunités (`opportunities/`) | `pipeline.run` sans `--jusqua-croisement`, ou `python -m pipeline.opportunities` | export |
| `opportunities/run_info.json` | le chef d'orchestre `run.py` à chaque calcul complet, ou la brique opportunités en commande seule | `pipeline.run` sans `--jusqua-croisement`, ou `python -m pipeline.opportunities` | Data (contrôle du modèle) |
| `run_stats.json` | chef d'orchestre (`run.py`) | `pipeline.run` complet | export (« Les coulisses ») |
| `front/*.json` | export (`export.py`) | `pipeline.run` complet (`--vers-ecran` copie aussi dans l'écran), ou `python -m pipeline.export` | l'écran (`src/donnees/depuis-pipeline.ts`) |
| `evaluation/…` | évaluation (`evaluate.py`) | `python -m pipeline.evaluate` | l'équipe (taux de réussite), pas l'écran |

Le rejeu à une date passée (`pipeline.run --date-decision AAAA-MM`) écrit les mêmes `signals.json` et `verdicts.json`
dans `sorties/rejeu/<AAAA-MM>/`, avec le même format (dossier absent au 02/12).

---

## 2. Lire un verdict en 30 secondes : la hojicha

Le verdict de la hojicha, tel qu'il est dans `sorties/cross/verdicts.json` (les listes sont raccourcies) :

```json
{ "trend": "hojicha", "name": "Hojicha", "verdict": "durable",
  "score": 0.353, "confidence": 0.7229, "coverage": 0.75,
  "phase": "croissance", "momentum": 0.444, "growth_yoy": 1.36,
  "what_would_change": ["Sans Recherches Google (courbe), le verdict deviendrait « à confirmer »."] }
```

1. **Le verdict** : `durable`, une tendance qui s'installe.
2. **Le score** : +0,353, sur une échelle de -1 (buzz) à +1 (durable). Il dépasse le seuil de +0,25.
3. **La confiance** : 0,72, affichée « confiance 72 % ». C'est l'accord des sources avec le verdict (0,96) multiplié par
   la couverture (0,75).
4. **La couverture** : 0,75. Les sources qui ont parlé portent 75 % du poids total ; il manque le contenu des articles
   GDELT (25 %), qui n'a pas tourné ce jour-là.
5. **Pourquoi** (`why`, une ligne par source) :

   | Source | Valeur | Poids | Poids effectif | Raison (abrégée) |
   |---|---|---|---|---|
   | Recherches Google (courbe) | +1 | 0,30 | 0,15 | dernière année 82 sur 100, contre 15 la première : 5,4 fois plus haut |
   | Presse mondiale (nombre d'articles) | +1 | 0,20 | 0,10 | 6 articles par mois ces 6 derniers mois, contre 4 avant |
   | Commentaires YouTube (nombre) | -1 | 0,05 | 0,0138 | un pic de 342 commentaires en novembre 2026, sans hausse durable |
   | Presse mondiale (ce que disent les articles) | 0 | 0,25 | 0 | pas de signal |
   | Commentaires YouTube (vocabulaire) | +1 | 0,12 | 0,0744 | 5,2 % des commentaires parlent d'habitude, de recette ou de rachat |
   | Commentaires YouTube (ressenti négatif) | +1 | 0,08 | 0,0424 | 6,9 % de commentaires négatifs seulement |

   Poids effectif = poids × confiance de la source, divisé par 2 pour une courbe dont le sommet a moins de 12 mois.
   Google : sommet il y a 1 mois, donc 0,30 × 1 × 0,5 = 0,15.
   Score = 0,15 + 0,10 - 0,0138 + 0 + 0,0744 + 0,0424 = 0,353 (divisé par la somme des poids, qui vaut 1).
6. **Pourquoi « durable » et pas « à confirmer »** : le score dépasse 0,25, il y a au moins un +1 dans chaque famille
   (courbes : Google ; contenus : vocabulaire YouTube) et la couverture dépasse 0,4.
7. **Ce qui ferait changer le verdict** : sans Google Trends, il deviendrait « à confirmer ». Le verdict tient donc
   surtout à Google Trends.
8. **La courbe** : 12 mois mesurés de recherches Google (69,5 en décembre 2025, 93,0 en novembre 2026), puis 6 mois
   prévus : de 95,9 à 111,5 en mai 2027, avec une zone probable de 85,5 à 151,7 au 6e mois. Au-dessus de 100, la
   prévision dépasse la meilleure semaine des 5 dernières années : un nouveau record.
9. **La phase** : `croissance`. **L'élan** : +0,44 (les recherches ont été multipliées par 1,36 en un an).
10. **Les preuves** : 6. La courbe Google (avec lien), le compte d'articles GDELT (avec lien), 3 commentaires YouTube
    cités mot pour mot, le compte de commentaires YouTube.

À l'écran, la fiche du produit « Lait à la hojicha » montre la pastille « Durable », « Hojicha, confiance 72 % », les
6 preuves et la courbe.

---

## 3. Les échelles et les unités

| Grandeur | Échelle | Comment la lire |
|---|---|---|
| `value` d'un signal, `valeur` à l'écran | -1, 0 ou +1 | +1 signe de tendance durable ; 0 à confirmer, ou pas assez de données ; -1 signe de buzz |
| `confidence` d'un signal | 0 à 1 | la solidité du signal ; 0 = la source n'a rien pu dire |
| `score` d'un verdict | -1 à +1 | +0,25 ou plus penche vers durable ; -0,25 ou moins penche vers buzz |
| `confidence` d'un verdict, `confiance` | 0 à 1 | accord des sources × couverture ; l'écran l'affiche en % |
| `coverage` | 0 à 1 | part du poids total portée par les sources qui ont pu parler |
| `weight`, `effective_weight` | 0 à 0,30 | la part de chaque source dans le score ; la somme des poids vaut 1 |
| Courbe (`curve`, `courbe`) | 0 à 100, **échelle Google Trends propre à chaque tendance** | 100 = la semaine la plus haute de l'export de 5 ans de cette tendance. On ne compare pas deux tendances entre elles. Une prévision au-dessus de 100 = un nouveau record (l'écran coupe le dessin à 100) |
| `momentum`, `elan` | -1 à +1 | l'élan sur un an : +1 = doublé ou plus, -1 = divisé par 2 ou plus, 0 = stable |
| `growth_yoy` | rapport, 1,0 = stable | (moyenne des 52 dernières semaines + 1) / (moyenne des 52 d'avant + 1) ; 1,36 = +36 % (détail dans [`previsions.md`](previsions.md)) |
| `reliability`, `fiabilite` | 0 à 100 | la fiabilité d'une preuve, en % |
| `criteria`, `criteres` | 0 à 100 | les 4 notes d'un produit |
| `score` d'un produit | 0 à 100 | la somme pondérée des 4 notes |
| Dates | `AAAA-MM` (un mois) ou `AAAA-MM-JJ` (un jour) | `cutoff` : la date de décision d'un rejeu |
| Identifiants | pipeline : `hot_honey` ; écran : `hot-honey` | l'export remplace `_` par `-` |

---

## 4. `sorties/cross/signals.json`

**Ce que c'est** : tous les signaux, un par source et par tendance. Le 02/12, 50 signaux : 5 sources × 10 tendances (la
6e source, `gdelt_content`, n'a pas tourné). **Qui l'écrit** : chaque brique de signaux (`ia/pipeline/signals/`)
calcule ses signaux ; le chef d'orchestre `run.py` les rassemble et écrit le fichier. **Commande** :
`../.venv/bin/python -m pipeline.run --sans-reseau --jusqua-croisement` (ou le pipeline complet). **Qui le lit** :
personne dans la chaîne (le croisement reçoit les signaux en mémoire) ; il sert à Data pour vérifier une source. Les
mêmes signaux sont recopiés dans chaque verdict (`verdicts.json`, clé `signals`). Le fichier est une liste de signaux
(type `Signal` de `contract.py`) ; chaque preuve est de type `Evidence`.

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `trend` | texte | `matcha`, `hojicha`, `hot_honey`, `smash_burger`, `yuzu`, `prime_drink`, `grimace_shake`, `crookie`, `lunchly`, `chamoy_pickle` | la tendance | `"hojicha"` | source (liste `TRENDS`) | non affiché |
| `source` | texte | `google_trends`, `gdelt_curve`, `youtube_curve`, `gdelt_content`, `youtube_vocabulary`, `youtube_negative` | la source qui parle | `"google_trends"` | code | non affiché |
| `family` | texte | `attention` (les courbes), `content` (ce que disent les gens) | la famille de la source, fixée par source | `"attention"` | code | non affiché |
| `value` | entier | -1, 0, +1 | ce que dit la source (section 3) | `1` | code | via `pourquoi[].valeur`, non affiché |
| `confidence` | décimal | 0 à 1 | la solidité du signal ; formule propre à chaque source (section 12) | `1.0` | code | non affiché |
| `rule` | texte | nom court de la règle appliquée ; liste par source en section 12 | la règle qui a décidé | `"croissance"` | code | non affiché |
| `reasons` | liste de textes | au moins une phrase en français, avec un chiffre (virgule décimale, espace avant « % ») | les raisons ; la première devient `why[].reason` | `"Moyenne de la dernière année 82 sur 100, contre 15 la première année : 5,4 fois plus haut"` | code (phrases modèles) | non affiché |
| `measures` | objet | les clés changent selon la source | les chiffres utiles au calcul et à l'évaluation | voir section 12 | code | non affiché |
| `evidence` | liste d'objets | 1 pour une courbe, jusqu'à 3 pour les commentaires, jusqu'à 4 pour les articles ; vide si la source n'a rien | les preuves du signal | voir les lignes suivantes | code | via « Les preuves » |
| `evidence[].title` | texte | une ligne | le titre de la preuve | `"Recherches Google « hojicha » : la dernière année est 5,4 fois plus haute que la première"` | code (phrase modèle) ; pour un article GDELT, titre de l'article copié (source) | « Les preuves » de la fiche produit (le titre, cliquable s'il y a un lien) |
| `evidence[].source` | texte | `"Google Trends"`, `"GDELT"`, `"YouTube"` | le nom court de la source | `"Google Trends"` | code | sous le titre de la preuve (avec le nom long de la source) |
| `evidence[].date` | texte | `AAAA-MM-JJ` | courbe : dernier jour du dernier mois lu ; commentaire : son jour ; article : son jour | `"2026-11-30"` | code ou source | sous le titre (« 30 nov. 2026 ») |
| `evidence[].reliability` | entier | 0 à 100 | la fiabilité : la confiance du signal × 100 ; pour un article GDELT, 40 points plus des bonus (tendance dans le titre, dans la citation, texte complet lu, date dans la fenêtre) | `100` | code | « fiabilité 100 % » |
| `evidence[].status` | texte | `"Retenu"`, `"À confirmer"` | dans un signal : « Retenu » quand le signal vaut +1 ou -1, « À confirmer » quand il vaut 0. Dans un verdict, le statut est recalculé : « Retenu » veut dire « soutient ce verdict » (section 5) | `"Retenu"` | code | dans un verdict seulement (section 5) |
| `evidence[].url` | texte ou `null` | lien https ; `null` pour YouTube | Google Trends : la recherche du terme sur 5 ans ; GDELT courbe : la courbe de l'API GDELT (pas la table BigQuery qui a servi au calcul) ; article : l'adresse de l'article | `"https://trends.google.com/trends/explore?date=today%205-y&q=hojicha"` | code ; adresse d'article copiée (source) | le titre devient un lien (nouvel onglet) |
| `evidence[].excerpt` | texte ou `null` | 280 caractères au plus ; seulement les commentaires YouTube et les articles GDELT | une citation, mot pour mot | `"my fav way having hojicha is put some evaporated milk in it."` | source (commentaire copié) ; pour un article, phrase choisie par l'IA et vérifiée mot pour mot par le code | non affiché |
| `months_since_peak` | entier ou `null` | 0 ou plus ; `null` pour les sources de contenu et pour une source sans données | mois écoulés depuis le sommet de la courbe ; sous 12, le poids de la courbe est divisé par 2 | `1` | code | non affiché |
| `cutoff` | texte ou `null` | `AAAA-MM` | la date de décision d'un rejeu ; `null` pour le calcul du jour | `null` | code (option de la commande) | non affiché |

---

## 5. `sorties/cross/verdicts.json`

**Ce que c'est** : le résultat du pipeline 1, une liste de 10 verdicts (un par tendance, dans l'ordre de `TRENDS`, type
`TrendVerdict`). **Qui l'écrit** : la brique croisement (`ia/pipeline/cross.py`) ; la phase, la courbe et l'élan
viennent des prévisions (`forecasts.py`, méthode d'Ayoub sur Google Trends). **Commande** : la même que
`signals.json`. **Qui le lit** : la brique opportunités (pour proposer et noter les produits) et l'export (qui le
traduit en `tendances.json`).

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `trend` | texte | les 10 identifiants | la tendance | `"hojicha"` | source (`TRENDS`) | devient `tendance.id`, non affiché |
| `name` | texte | | le nom affiché | `"Hojicha"` | source (`TRENDS`) | « La tendance qui le porte » (fiche produit), mur des dossiers (tour de tri) |
| `verdict` | texte | `durable`, `a-confirmer`, `buzz` | `durable` si score ≥ 0,25, au moins un +1 dans chaque famille et couverture ≥ 0,4 ; `buzz` si score ≤ -0,25 et couverture ≥ 0,4 ; sinon `a-confirmer` | `"durable"` | code | pastille « Durable », « À confirmer » ou « Buzz » |
| `score` | décimal (4 décimales) | -1 à +1 | somme des poids effectifs × valeurs, divisée par la somme des poids (1) | `0.353` | code | non affiché |
| `confidence` | décimal (4 décimales) | 0 à 1 | accord des sources avec le verdict × couverture | `0.7229` | code | « confiance 72 % » |
| `coverage` | décimal | 0 à 1 | part du poids total portée par les sources de confiance > 0 | `0.75` | code | non affiché, non exporté |
| `phase` | texte | `emergence`, `croissance`, `maturite`, `declin` | la phase de vie, tirée des prévisions d'Ayoub : tendance montante = croissance ; forte ou stable = maturité ; qui s'essouffle ou buzz retombé = déclin ; émergence si la courbe sort de zéro depuis moins de 12 mois ou si la règle « éclair » s'applique. Indépendante du verdict | `"croissance"` | code | non affiché |
| `why` | liste de 6 objets | une ligne par source, dans l'ordre du contrat, même absente | « Pourquoi ce verdict » | voir les lignes suivantes | code | non affiché |
| `why[].source` | texte | les 6 sources | la source de la ligne | `"google_trends"` | code | non affiché |
| `why[].label` | texte | 6 libellés fixes | le nom de la source en français | `"Recherches Google (courbe)"` | code (table fixe) | non affiché |
| `why[].family` | texte | `attention`, `content` | la famille | `"attention"` | code | non affiché |
| `why[].value` | entier | -1, 0, +1 | la valeur du signal ; 0 si la source n'a rien envoyé | `1` | code | non affiché |
| `why[].weight` | décimal | 0,30 Google ; 0,20 GDELT courbe ; 0,05 YouTube courbe ; 0,25 GDELT contenu ; 0,12 YouTube vocabulaire ; 0,08 YouTube négatif | le poids nominal (réglage v1.1, validé par Valentin) | `0.3` | code (réglage) | non affiché |
| `why[].effective_weight` | décimal (4 décimales) | 0 à 0,30 | poids × confiance × 0,5 si c'est une courbe dont le sommet a moins de 12 mois | `0.15` | code | non affiché |
| `why[].confidence` | décimal | 0 à 1 | la confiance du signal ; 0 = source muette | `1.0` | code | non affiché |
| `why[].reason` | texte | | la première raison du signal, ou « pas de signal » | `"Moyenne de la dernière année 82 sur 100, contre 15 la première année : 5,4 fois plus haut"` | code | non affiché |
| `what_would_change` | liste de textes | au moins une phrase | on retire chaque source tour à tour ; pour chaque source dont l'absence change le verdict, la phrase « Sans <libellé de la source>, le verdict deviendrait « <verdict> ». », le verdict écrit comme à l'écran (« durable », « à confirmer », « buzz ») ; si aucune ne le change, « Le verdict tient sans chacune des sources… » | `"Sans Recherches Google (courbe), le verdict deviendrait « à confirmer »."` | code | non affiché |
| `evidence` | liste d'objets | 0 à 6 | les preuves du verdict : au moins une par source qui a parlé, puis celles qui vont dans le sens du verdict, les plus fiables d'abord ; jamais une source muette | | code | « Les preuves » de la fiche produit |
| `evidence[].title`, `evidence[].source`, `evidence[].date`, `evidence[].reliability`, `evidence[].url`, `evidence[].excerpt` | | mêmes clés et mêmes valeurs que dans un signal (section 4) | | `"Hojicha : 93 articles de presse sur les 12 derniers mois, plus forte part de la presse en mai 2026 (19 articles)"` | code | voir section 4 |
| `evidence[].status` | texte | `"Retenu"`, `"À confirmer"` | **« soutient ce verdict »** : « Retenu » seulement si le signal de la preuve va dans le sens du verdict (+1 pour durable, -1 pour buzz, le signe du score pour à confirmer ; un score nul ne donne que des « À confirmer ») ; sinon « À confirmer ». Recalculé sur une copie : la même preuve garde son statut de signal dans `signals[].evidence` et dans `signals.json` (section 4) | `"À confirmer"` (la preuve de la courbe YouTube du Grimace shake, qui vaut +1, dans un verdict buzz) | code | l'étiquette à droite de la preuve, et le compte « X signaux retenus sur Y » |
| `curve` | objet ou `null` | | les recherches Google : 12 mois mesurés et 6 mois prévus ; `null` si moins de 2 ans d'historique ou aucune recherche mesurable | | code (prévisions d'Ayoub) | « L'intérêt, mesuré et prévu » (fiche produit) |
| `curve.months` | liste de 12 textes | `AAAA-MM` | les 12 derniers mois complets | `["2025-12", …, "2026-11"]` | code | les mois sous le graphique |
| `curve.measured` | liste de 12 décimaux | 0 à 100, échelle Google Trends de la tendance | la moyenne des semaines de chaque mois | `[69.5, …, 93.0]` | code, à partir de Google Trends | le trait plein |
| `curve.forecast` | liste de 6 décimaux | 0 ou plus ; au-dessus de 100 = nouveau record | la prévision des 6 mois suivants : la valeur du milieu (médiane) de 2 000 trajectoires simulées | `[95.9, …, 111.5]` | code | les pointillés |
| `curve.low` | liste de 6 décimaux | 0 ou plus | le bas de la zone probable : 9 chances sur 10 d'être au-dessus (10e centile) | `[84.5, …, 85.5]` | code | le bas de la zone colorée |
| `curve.high` | liste de 6 décimaux | 0 ou plus, souvent au-dessus de 100 | le haut de la zone probable : 9 chances sur 10 d'être en dessous (90e centile) | `[110.4, …, 151.7]` | code | le haut de la zone colorée (coupé à 100 par l'écran) |
| `momentum` | décimal (3 décimales) | -1 à +1 | l'élan : logarithme en base 2 de `growth_yoy`, borné | `0.444` | code | non affiché (devient `produit.elan`) |
| `growth_yoy` | décimal (2 décimales) | plus de 0 ; 1 = stable | (moyenne des 52 dernières semaines + 1) / (moyenne des 52 semaines d'avant + 1) | `1.36` | code | non affiché ; entre dans la note « Dynamique des signaux » |
| `signals` | liste d'objets | 5 ou 6 | les signaux complets de la tendance, au format de `signals.json` : toutes les clés `signals[].trend` … `signals[].cutoff` sont celles de la section 4, et `signals[].measures` celles de la section 12 | | code | non affiché |
| `cutoff` | texte ou `null` | `AAAA-MM` | la date de décision d'un rejeu ; `null` pour le calcul du jour | `null` | code (option) | non affiché |

---

## 6. `sorties/opportunities/products.json` et `run_info.json`

### `products.json`

**Ce que c'est** : les produits proposés aux clients (pipeline 2) : 2 par tendance durable, 1 par tendance à
confirmer, aucun pour un buzz. Le 02/12 : 9 produits (type `ScoredProduct`), du meilleur score au moins bon ; depuis
le 02/12 au soir, les produits de repli viennent toujours après ceux écrits par l'IA (chaque groupe trié par score).
**Qui l'écrit** : la brique opportunités (`ia/pipeline/opportunities/`). L'IA locale qwen3:8b écrit le produit (nom,
labo, arômes, ingrédients, textes) ; le code vérifie chaque champ (deux essais, sinon un produit « de repli » construit
par le code), puis calcule les 4 notes et le score. **L'IA ne note jamais.** Le catalogue d'arômes est simulé.
Les produits acceptés d'une tendance sont figés en cache (`cache/opportunities/final/`) : une relance avec les mêmes
entrées redonne les mêmes produits, modèle allumé ou non ; un produit de repli n'est jamais figé. **Commande** : le pipeline complet (`pipeline.run --sans-reseau`, sans `--jusqua-croisement`) ou
`python -m pipeline.opportunities`. **Qui le lit** : l'export (`produits.json` de l'écran).

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `id` | texte | unique ; tiré du nom, sans accents ni petits mots | l'identifiant du produit | `"lait-hojicha"` | code | non affiché (clé de la fiche) |
| `idea` | objet | | la proposition du produit (type `ProductIdea`) | voir les lignes suivantes | IA + code | |
| `idea.trend` | texte | un des 10 identifiants | la tendance qui porte le produit | `"hojicha"` | code | « La tendance qui le porte » |
| `idea.name` | texte | 3 à 40 caractères | le nom du produit | `"Lait à la hojicha"` | IA | titre de la fiche, étagère, labo 3D |
| `idea.lab` | texte | `labo-boissons`, `labo-laitiers`, `labo-sucre`, `labo-sale`, `labo-snacks`, `labo-complements`, `labo-animal` | le labo (segment de Givaudan) | `"labo-laitiers"` | IA, vérifié | le labo où le produit se range |
| `idea.sub_category` | texte | un des thèmes du labo (`LABS` dans `contract.py`) | la sous-catégorie | `"Boissons lactées"` | IA, vérifié | sous le titre de la fiche |
| `idea.flavors` | liste de 1 à 3 objets | | les arômes du produit (type `Flavor`) | voir les lignes suivantes | IA + code | « Les arômes » |
| `idea.flavors[].name` | texte | 45 caractères au plus | le nom de l'arôme | `"Hojicha torréfié"` | catalogue simulé (source) ; nom d'un arôme à développer : IA | « Les arômes » |
| `idea.flavors[].code` | texte ou `null` | `AR-XXX-0000` ; `null` = arôme à développer | le code au catalogue simulé | `null` (et `"AR-SUC-1004"` pour la vanille) | catalogue simulé | non affiché |
| `idea.flavors[].in_catalogue` | vrai/faux | | vrai si l'arôme est déjà au catalogue | `false` | code | « au catalogue » ou « à développer » ; étiquette « Sur étagère » ou « Nouvel arôme » |
| `idea.flavors[].color` | texte | couleur `#RRGGBB` | la pastille de l'arôme : celle du catalogue, ou une couleur choisie par le code pour un arôme à développer | `"#D6E4F0"` | catalogue ou code | la pastille de couleur |
| `idea.ingredients` | liste de 4 textes | 50 caractères au plus chacun ; l'un d'eux nomme la tendance | les ingrédients | `["Lait entier", "Poudre de hojicha", "Beurre noisette", "Vanille de Madagascar"]` | IA, vérifié | non affiché |
| `idea.differentiation` | texte | 20 à 240 caractères | ce qui distingue le produit | `"Les laits à la vanille restent classiques : ce lait apporte une touche de torréfaction et de douceur unique."` | IA | « Ce qui le distingue » |
| `idea.actions` | liste de 3 textes | 8 à 90 caractères chacun | les prochaines actions | `"Vérifier la disponibilité des fournisseurs de poudre de hojicha"` | IA | « L'action » |
| `idea.lead_time` | texte | `1 à 2 mois`, `3 à 6 mois`, `6 à 12 mois`, `plus d'un an` (au moins 6 à 12 mois s'il y a un arôme à développer) | le délai de mise sur le marché | `"6 à 12 mois"` | IA, vérifié | « Mise sur le marché estimée » |
| `idea.written_by_ai` | vrai/faux | | vrai quand les textes viennent de l'IA | `true` | code | ajoute « Textes rédigés par une IA. » en bas de la fiche |
| `idea.fallback` | vrai/faux | | vrai quand l'IA a échoué deux fois et que le code a construit un produit simple (nom « Piste … ») | `false` | code | non affiché, non exporté |
| `criteria` | liste de 4 entiers | 0 à 100 chacun, dans l'ordre : dynamique, diversité, crédibilité, potentiel Givaudan | les 4 notes (formules ci-dessous) | `[82, 83, 72, 65]` | code | « Le score, critère par critère » (barres) |
| `score` | entier | 0 à 100 | arrondi de 0,30 × dynamique + 0,20 × diversité + 0,25 × crédibilité + 0,25 × potentiel | `75` | code | non exporté : l'écran recalcule le même score (`scoreOpportunite`) |
| `criteria_notes` | liste de 4 textes | une phrase par note | comment chaque note a été calculée, en clair | `"L'intérêt est en hausse de 36 % sur un an, avec un élan de +0,44, et la tendance est en phase de croissance (bonus de 10) : 82 sur 100."` | code | au survol de chaque barre de critère |

**Les 4 notes, en bref** (détail dans [`opportunites.md`](opportunites.md)) :

1. **Dynamique des signaux** (30 %) = 50 + 25 × élan + 15 × croissance sur un an (bornée : +50 % en un an compte en
   plein) + bonus de phase (émergence +5, croissance +10, maturité 0, déclin -15), ramené entre 0 et 100.
2. **Diversité des sources** (20 %) = 85 × part des sources (qui ont des données) qui vont dans le sens du produit,
   + 15 si les deux familles (courbes et contenus) y vont.
3. **Crédibilité des signaux** (25 %) = 100 × confiance du verdict, multipliée par 0,6 si la tendance est seulement
   « à confirmer ».
4. **Potentiel Givaudan** (25 %) = 30 + 50 × part des arômes déjà au catalogue + 20 × part des arômes déjà utilisés
   par le labo du produit.

### `run_info.json`

**Ce que c'est** : un petit compte rendu du dernier lancement de la brique opportunités. **Qui l'écrit** : depuis le
02/12 au soir, le chef d'orchestre (`pipeline.run`) le **réécrit à chaque calcul complet** (étape 4, juste après
`products.json`, mêmes clés) ; la brique en commande seule (`python -m pipeline.opportunities`) l'écrit aussi. Il
décrit donc le même lancement que `products.json`, sauf si l'on relance la brique seule entre-temps. (Le fichier du
calcul de 16 h 24 datait encore de 16 h 03 et décrivait 7 produits faits sur les verdicts d'essai ; la relance de
16 h 51 l'a remplacé.) **Qui le lit** : Data, pour contrôler le modèle. Non affiché à l'écran.

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `verdicts_from` | texte | `pipeline` (calcul complet) ; en commande seule : `sorties/cross/verdicts.json`, ou `fixtures (pipeline/opportunities/fixtures.py)` (jeux d'essai) quand les verdicts n'existent pas encore | d'où venaient les verdicts | `"pipeline"` | code | non affiché |
| `model` | texte | | le modèle local appelé | `"qwen3:8b"` | code | non affiché |
| `model_up` | vrai/faux | | vrai si le modèle répondait au lancement ; s'il est éteint, seuls les produits déjà figés en cache sont repris, les autres deviennent des produits de repli | `true` | code | non affiché |
| `generated_at` | texte | date et heure `AAAA-MM-JJTHH:MM:SS` | l'heure de fin du lancement | `"2026-12-02T16:51:49"` | code | non affiché |
| `seconds` | décimal | secondes | la durée de l'étape opportunités | `296.5` | code | non affiché |
| `products` | entier | | le nombre de produits écrits | `9` | code | non affiché |
| `fallbacks` | entier | | combien sont des produits de repli construits par le code | `3` | code | non affiché |
| `per_trend` | objet `{ <tendance> : entier }` | | le nombre de produits par tendance (chaque tendance jugée, 0 pour un buzz) | `{"matcha": 2, "hojicha": 2, "hot_honey": 1, …, "crookie": 0}` | code | non affiché |

---

## 7. `sorties/front/tendances.json`

**Ce que c'est** : les 10 tendances au format `Tendance` de l'écran (`src/donnees/fictives.ts`), avec le détail du
verdict ; les clés sont en français. **Qui l'écrit** : la brique export (`ia/pipeline/export.py`), à partir de
`verdicts.json`. **Commande** : le pipeline complet (`--vers-ecran` copie aussi les trois fichiers dans
`g18-trendlab-ui/src/donnees/pipeline/`), ou `python -m pipeline.export`. **Qui le lit** : l'écran
(`src/donnees/depuis-pipeline.ts`) ; plus tard, l'API (#94) peut servir ce fichier tel quel. Les 7 premières clés sont
obligatoires pour l'écran ; les autres sont « en plus » (facultatives dans son type). Tous les textes sont sur une
ligne, sans tiret cadratin.

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `id` | texte | identifiant avec des tirets | la tendance | `"hot-honey"`, `"hojicha"` | code (depuis `trend`) | non affiché ; relie les produits à leur tendance (`produits[].tendances`) |
| `nom` | texte | | le nom affiché | `"Hojicha"` | source | « La tendance qui le porte » (fiche produit), mur des dossiers, recherche |
| `embleme` | objet | `type` + réglages de la famille | le petit objet 3D qui représente la tendance ; choix fixé par l'export, à valider par Product | `{"type": "tasse", "couleur": "#EFE4D4", "dessus": "#8B5A36"}` | code (table fixe) | le dossier de la tendance sur le mur de la tour de tri |
| `embleme.type` | texte | ici : `feuilles`, `tasse`, `pot`, `fruit-rond`, `bouteille` | la famille d'emblème | `"tasse"` | code | idem |
| `embleme.couleur` | texte | `#RRGGBB` | couleur principale (feuilles, tasse, pot, fruit rond) | `"#EFE4D4"` | code | idem |
| `embleme.nombre` | entier | 3 à 7 (feuilles) | nombre de feuilles | `5` (matcha) | code | idem |
| `embleme.dessus` | texte | `#RRGGBB` (tasse) | couleur du liquide dans la tasse | `"#8B5A36"` | code | idem |
| `embleme.couvercle` | texte | `#RRGGBB` (pot) | couleur du couvercle | `"#B8322A"` (hot honey) | code | idem |
| `embleme.picots` | décimal | 0 à 1 (fruit rond) | grain de la peau | `0.1` (smash burger) | code | idem |
| `embleme.aplati` | décimal | 0,6 à 1,25 (fruit rond) | forme : sous 1 aplati, au-dessus de 1 allongé | `0.6` (smash burger) | code | idem |
| `embleme.feuille` | vrai/faux | (fruit rond) | une feuille sur le fruit | `true` (yuzu) | code | idem |
| `embleme.liquide` | texte | `#RRGGBB` (bouteille) | couleur du liquide | `"#5FB8E0"` (Prime) | code | idem |
| `embleme.etiquette` | texte | `#RRGGBB` (bouteille) | couleur de l'étiquette | `"#F4EEE4"` (Prime) | code | idem |
| `embleme.bouchon` | texte | `#RRGGBB` (bouteille) | couleur du bouchon | `"#2F3A8F"` (Prime) | code | idem |
| `couleur` | texte | `#RRGGBB`, pastel | la couleur de la tendance, loin du vert du verdict et de l'orange du buzz | `"#E3CDB5"` | code (table fixe) | couleur des paquets de signaux dans l'usine 3D et des fioles au poste du labo |
| `verdict` | texte | `durable`, `a-confirmer`, `buzz` | le verdict | `"durable"` | code | pastille de la fiche produit ; couleur du dossier sur le mur ; un buzz part à la benne dans l'animation |
| `confiance` | décimal (2 décimales) | 0 à 1 | la confiance du verdict | `0.72` | code | « confiance 72 % » (fiche produit) ; niveau du tube sur le mur des dossiers |
| `phase` | texte | `emergence`, `croissance`, `maturite`, `declin` | la phase de vie | `"croissance"` | code | non affiché |
| `pourquoi` | liste de 6 objets | une ligne par source | « Pourquoi ce verdict » | voir les lignes suivantes | code | non affiché (prévu pour #83) |
| `pourquoi[].source` | texte | les 6 sources (identifiant du pipeline) | la source | `"google_trends"` | code | non affiché |
| `pourquoi[].libelle` | texte | | le nom de la source en français | `"Recherches Google (courbe)"` | code | non affiché |
| `pourquoi[].famille` | texte | `attention`, `content` | la famille | `"attention"` | code | non affiché |
| `pourquoi[].valeur` | entier | -1, 0, +1 | ce que dit la source | `1` | code | non affiché |
| `pourquoi[].poids` | décimal (3 décimales) | 0 à 0,30 | le poids nominal | `0.3` | code | non affiché |
| `pourquoi[].poidsEffectif` | décimal (3 décimales) | 0 à 0,30 | le poids effectif | `0.15` | code | non affiché |
| `pourquoi[].confiance` | décimal (2 décimales) | 0 à 1 | la confiance de la source | `1.0` | code | non affiché |
| `pourquoi[].raison` | texte | | la première raison de la source | `"Moyenne de la dernière année 82 sur 100, contre 15 la première année : 5,4 fois plus haut"` | code | non affiché |
| `ceQuiFeraitChanger` | liste de textes | au moins une phrase | ce qui ferait changer le verdict | `"Sans Recherches Google (courbe), le verdict deviendrait « à confirmer »."` | code | non affiché |
| `preuves` | liste d'objets | 0 à 6 | les preuves du verdict | voir les lignes suivantes | code | recopiées dans chaque produit : « Les preuves » de la fiche produit |
| `preuves[].titre` | texte | | le titre | `"Recherches Google « hojicha » : la dernière année est 5,4 fois plus haute que la première"` | code ou source | titre de la preuve |
| `preuves[].source` | texte | `GDELT`, `Google Trends`, `YouTube` | le nom court | `"Google Trends"` | code | sous le titre (nom long de la source) |
| `preuves[].date` | texte | `AAAA-MM-JJ` | la date | `"2026-11-30"` | code ou source | sous le titre (« 30 nov. 2026 ») |
| `preuves[].fiabilite` | entier | 0 à 100 | la fiabilité en % | `100` | code | « fiabilité 100 % » |
| `preuves[].statut` | texte | `Retenu`, `À confirmer` | le statut de la preuve dans le verdict : « Retenu » si elle soutient ce verdict, sinon « À confirmer » (voir `evidence[].status`, section 5) | `"Retenu"` | code | l'étiquette de la preuve |
| `preuves[].lien` | texte, **absent** s'il n'y a pas de lien | adresse http ou https | le lien de la preuve | `"https://trends.google.com/trends/explore?date=today%205-y&q=hojicha"` | code ou source | le titre devient cliquable (nouvel onglet) |
| `preuves[].extrait` | texte, **absent** s'il n'y a pas de citation | 280 caractères au plus | la citation mot pour mot | `"my fav way having hojicha is put some evaporated milk in it."` | source | non affiché |
| `courbe` | objet ou `null` | | la courbe des recherches Google | voir les lignes suivantes | code | recopiée dans chaque produit : « L'intérêt, mesuré et prévu » |
| `courbe.mois` | liste de 12 textes | `AAAA-MM` | les 12 mois mesurés | `["2025-12", …, "2026-11"]` | code | les mois sous le graphique |
| `courbe.mesure` | liste de 12 décimaux | 0 à 100 (1 décimale) | le mesuré | `[69.5, …, 93.0]` | code | trait plein |
| `courbe.prevu` | liste de 6 décimaux | 0 ou plus | la prévision | `[95.9, …, 111.5]` | code | pointillés et « Prévision à 6 mois : +19 points » (6e mois prévu moins dernier mois mesuré) |
| `courbe.bas` | liste de 6 décimaux | 0 ou plus | le bas de la zone probable | `[84.5, …, 85.5]` | code | bas de la zone |
| `courbe.haut` | liste de 6 décimaux | 0 ou plus | le haut de la zone probable | `[110.4, …, 151.7]` | code | haut de la zone (coupé à 100) |
| `sources` | liste de textes | `GDELT`, `Google Trends`, `YouTube`, dans cet ordre | les sources qui ont dit quelque chose de la tendance (confiance > 0) | `["GDELT", "Google Trends", "YouTube"]` | code | non affiché |
| `score` | décimal (3 décimales) | -1 à +1 | le score du croisement | `0.353` | code | non affiché |

---

## 8. `sorties/front/produits.json`

**Ce que c'est** : les produits au format `Brut` de l'écran (`src/donnees/fictives.ts`), rangés par labo puis par
score. L'écran ajoute lui-même `scoreOpportunite` (même formule que `score`), `etape`, `decisions` (une copie des
actions) et `composition` (fonction `fini`) : ces clés ne sont pas dans le fichier. **Qui l'écrit** : la brique
export, à partir de `products.json` et de `verdicts.json`. Un produit qui ferait planter l'écran (labo ou
sous-catégorie inconnus, pas 4 notes) n'est pas exporté. **Commande et lecteur** : comme `tendances.json`.

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `id` | texte | unique, avec des tirets | l'identifiant | `"lait-hojicha"` | code | non affiché |
| `nom` | texte | | le nom du produit | `"Lait à la hojicha"` | IA | titre de la fiche, étagère, labo 3D, recherche |
| `labo` | texte | les 7 labos | le labo | `"labo-laitiers"` | IA, vérifié | le labo où il se range ; nom du segment sous le titre |
| `sousCategorie` | texte | un thème du labo | la sous-catégorie | `"Boissons lactées"` | IA, vérifié | sous le titre de la fiche ; recherche |
| `emplacement` | texte | `devant`, `fond-gauche`, `fond-droite` | l'établi dans le labo 3D : le meilleur score du labo devant, puis les suivants | `"fond-gauche"` | code | la place du produit dans le labo 3D |
| `tendances` | liste de textes | identifiants de `tendances.json` | les tendances qui portent le produit (une seule aujourd'hui) | `["hojicha"]` | code | « La tendance qui le porte » |
| `aromes` | liste de 1 à 3 objets | | les arômes | voir les lignes suivantes | IA + code | « Les arômes » |
| `aromes[].code` | texte | `AR-XXX-0000` ; `AR-NOUV-0000` pour un arôme à développer (code de remplacement stable) | le code de l'arôme | `"AR-NOUV-5592"` | catalogue simulé ou code | non affiché (sert de clé) |
| `aromes[].nom` | texte | | le nom | `"Hojicha torréfié"` | catalogue ou IA | « Les arômes » ; recherche |
| `aromes[].couleur` | texte | `#RRGGBB` | la couleur de l'arôme | `"#D6E4F0"` | catalogue ou code | la pastille de couleur |
| `aromes[].catalogue` | vrai/faux | | vrai si l'arôme est déjà au catalogue simulé | `false` | code | « au catalogue » ou « à développer » ; étiquette « Sur étagère » (tous au catalogue) ou « Nouvel arôme » |
| `ingredients` | liste de 4 textes | | les ingrédients | `["Lait entier", "Poudre de hojicha", "Beurre noisette", "Vanille de Madagascar"]` | IA | non affiché |
| `differenciation` | texte | | ce qui distingue le produit | `"Les laits à la vanille restent classiques : ce lait apporte une touche de torréfaction et de douceur unique."` | IA | « Ce qui le distingue » |
| `concurrence` | liste | toujours vide | l'équipe a décidé de ne plus montrer la concurrence | `[]` | code | la partie « La concurrence » disparaît quand elle est vide |
| `criteres` | liste de 4 entiers | 0 à 100 chacun ; ordre : dynamique, diversité, crédibilité, potentiel Givaudan | les 4 notes | `[82, 83, 72, 65]` | code | « Le score, critère par critère » ; l'écran en tire le score sur 100 |
| `elan` | décimal (2 décimales) | -1 à +1 | l'élan de la tendance | `0.44` | code | non affiché quand la vraie courbe est là (il ne sert qu'à dessiner une courbe inventée) |
| `delai` | texte | les 4 délais | le délai de mise sur le marché | `"6 à 12 mois"` | IA, vérifié | « Mise sur le marché estimée » |
| `preuves` | liste d'objets | 0 à 6 | les preuves de la tendance, recopiées telles quelles depuis `tendances.json` | | code | « Les preuves » (gauche de la fiche) |
| `preuves[].titre`, `preuves[].source`, `preuves[].date`, `preuves[].fiabilite`, `preuves[].statut`, `preuves[].lien`, `preuves[].extrait` | | mêmes clés que dans `tendances.json` (section 7) | | `"Recherches Google « hojicha » : la dernière année est 5,4 fois plus haute que la première"` | code ou source | titre, source, date, statut et fiabilité affichés ; `extrait` non affiché |
| `actions` | liste de 3 textes | | les prochaines actions | `"Tester la stabilité de la couleur et du goût en conservation"` | IA | « L'action » |
| `courbe` | objet ou `null` | | la courbe de la tendance, recopiée | | code | « L'intérêt, mesuré et prévu » ; sans courbe, « Pas assez de recherches Google pour tracer la courbe. » |
| `courbe.mois`, `courbe.mesure`, `courbe.prevu`, `courbe.bas`, `courbe.haut` | | mêmes clés que dans `tendances.json` | | `"prevu": [95.9, …, 111.5]` | code | le graphique (valeurs coupées entre 0 et 100) |
| `redigeParIA` | vrai/faux | | vrai si les textes viennent de l'IA | `true` | code | ajoute « Textes rédigés par une IA. » à la ligne du bas de la fiche |
| `notesCriteres` | liste de 4 textes | | comment chaque note a été calculée | `"1 arôme sur 2 déjà au catalogue, dont 1 déjà utilisé par le labo Produits laitiers et fromages ; 1 arôme à développer : 65 sur 100."` | code | au survol de chaque barre de critère |

---

## 9. `sorties/front/coulisses.json`

**Ce que c'est** : les vrais chiffres des 4 étapes de « Les coulisses », les sources (une veine de la mine chacune)
et l'origine des données. C'est un objet, pas une liste. **Qui l'écrit** : la brique export, à partir de
`run_stats.json` et des verdicts. **Commande et lecteur** : comme `tendances.json`. L'écran lit `origine`, `mention`,
`etapes` et `sources` (type `CoulissesPipeline` de `depuis-pipeline.ts`) ; il ne lit pas `chiffres`.

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `origine` | texte | `pipeline` (le vrai calcul) ou `essai` (les jeux d'essai) | d'où viennent les données | `"pipeline"` | code | lu, pas affiché tel quel (la `mention` le dit) |
| `mention` | texte | | la ligne discrète du bas de la fiche produit : ce qui est réel, ce qui est simulé | `"Tendances : données réelles (GDELT, Google Trends, YouTube). Produit et catalogue d’arômes simulés."` | code | bas de la fiche produit |
| `etapes` | liste de 4 objets | | les 4 étapes de « Les coulisses » | voir les lignes suivantes | code | le panneau « Les coulisses » |
| `etapes[].numero` | entier | 1 à 4 | le numéro de l'étape | `1` | code | ordre des étapes |
| `etapes[].nom` | texte | « Les signaux », « Le tri », « L’analyse », « Le score » | le nom | `"Les signaux"` | code | le nom de l'étape |
| `etapes[].phrase` | texte | une phrase | ce que fait l'étape | `"On lit la presse mondiale (GDELT), les recherches Google et les commentaires YouTube."` | code | s'affiche quand l'étape s'allume pendant « suivre un signal » |
| `etapes[].chiffre` | texte | | le chiffre du jour (espace insécable entre les milliers). Étape 1 : « N données comptées » (`run_stats.signals_read` : des volumes comptés dans `data/`, pas des données lues une à une ; « K sources ouvertes » si le nombre manque). Étape 2 : « X commentaires et Y articles lus par l’IA » (`run_stats.comments_judged` et `run_stats.articles_read`, chacun seulement s'il n'est pas nul), sinon « N signaux rangés » (signaux de confiance > 0). Étape 3 : « N tendances jugées ». Étape 4 : « N produits notés » | `"361 553 données comptées"`, `"881 commentaires et 30 articles lus par l’IA"` (relance de 16 h 51) | code | sous le nom de l'étape |
| `sources` | liste d'objets | une par source utilisée (3 le 02/12) | les veines de la mine | voir les lignes suivantes | code | la mine |
| `sources[].nom` | texte | | le nom long | `"GDELT (presse mondiale)"` | code (table fixe) | sous le titre de chaque preuve, à la place du nom court |
| `sources[].court` | texte | `GDELT`, `Google Trends`, `YouTube` | le nom court ; fait le lien avec `preuves[].source` | `"GDELT"` | code | l'étiquette de la veine |
| `sources[].forme` | texte | `sphere`, `cube`, `cone` (l'écran connaît aussi `boite`, `journal`, `piece`) | la forme des données de cette source dans l'usine | `"sphere"` | code (table fixe) | la forme des données qui sortent de la veine |
| `sources[].pourquoi` | texte | | pourquoi cette forme | `"le globe : la presse du monde entier"` | code | non affiché |
| `sources[].regle` | texte | | comment la source est obtenue | `"données publiques (BigQuery et API)"` | code | non affiché |
| `sources[].volumeJour` | entier | 1 ou plus | volume moyen lu par jour sur la période (volume de la source / `period_days`) ; 1 000 si inconnu | `15` | code | combien de données sortent de chaque veine dans l'animation |
| `chiffres` | objet | | les mêmes chiffres, bruts | voir les lignes suivantes | code | non lu par l'écran |
| `chiffres.donneesLues` | entier | | données comptées en tout jusqu'à novembre 2026 (`run_stats.signals_read`) ; le nom de la clé n'a pas changé | `361553` | code | non lu |
| `chiffres.commentaires` | entier | | commentaires YouTube comptés jusqu'à novembre 2026 (`run_stats.comments`) | `330884` | code | non lu |
| `chiffres.articles` | entier | | articles de presse comptés par GDELT jusqu'à novembre 2026 (`run_stats.articles`) | `28059` | code | non lu |
| `chiffres.tendancesJugees` | entier | | tendances jugées | `10` | code | non lu |
| `chiffres.produitsNotes` | entier | | produits notés | `9` | code | non lu |
| `chiffres.verdicts` | objet | | nombre de verdicts de chaque sorte | voir les lignes suivantes | code | non lu |
| `chiffres.verdicts.durable` | entier | | tendances durables | `4` | code | non lu |
| `chiffres.verdicts.a-confirmer` | entier | | tendances à confirmer | `1` | code | non lu |
| `chiffres.verdicts.buzz` | entier | | buzz | `5` | code | non lu |

---

## 10. `sorties/run_stats.json`

**Ce que c'est** : les volumes du lancement, pour « Les coulisses ». **Qui l'écrit** : le chef d'orchestre `run.py`, à
l'étape 5 : il compte les fichiers de `data/` (fonction `export.count_inputs()`), puis ajoute ce que les briques ont
fait pendant le lancement (`articles_read`, `modules`) et les comptes du croisement et des produits. **Depuis le 02/12
au soir, les comptes s'arrêtent au dernier mois complet** (`REFERENCE_MONTH` de `contract.py`, novembre 2026) : les
lignes de décembre 2026, mois partiel que les courbes ne lisent pas, ne sont plus comptées. **Commande** : le pipeline
complet. **Qui le lit** : l'export, qui en tire `coulisses.json`. Non affiché directement. Exemples : relance de
16 h 51.

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `signals_read` | entier | | données comptées en tout jusqu'à novembre 2026 : semaines Google Trends + articles GDELT + commentaires YouTube | `361553` | code | « 361 553 données comptées » (étape 1) |
| `comments` | entier | | tous les commentaires des vidéos YouTube retenues (fichiers bruts de `data/youtube_raw/`, ou l'échantillon jugé quand les fichiers bruts manquent), jusqu'à novembre 2026 ; pas seulement ceux jugés par l'IA | `330884` | code | non affiché (`chiffres.commentaires`, non lu) ; sert à `volumeJour` |
| `comments_judged` | entier | commentaires | les commentaires que l'IA locale a vraiment jugés : lignes des fichiers de `data/youtube_jugements/` jusqu'à novembre 2026 (jugés en amont par qwen3:8b, carnet de Jae-heun). 4 de ces lignes n'ont pas de jugement utilisable : les signaux YouTube en comptent 877 (somme des `n`, section 12.4) | `881` | code | étape 2 (« 881 commentaires et … lus par l’IA ») |
| `articles` | entier | | articles qui citent les produits, comptés par GDELT dans BigQuery (pas des articles lus un par un), jusqu'à novembre 2026 | `28059` | code | non affiché (`chiffres.articles`, non lu) ; sert à `volumeJour` |
| `articles_read` | entier | articles | articles GDELT lus et qui parlent vraiment du produit, tirés des statistiques de la brique « contenu GDELT » (`modules.gdelt_content.totals.on_topic`) ; 0 quand cette étape n'a pas tourné (`--sans-reseau`) | `30` (contenu lu depuis le cache) | code | étape 2 (« … et 30 articles lus par l’IA ») |
| `source_volumes` | objet | | le volume de chaque source | voir les lignes suivantes | code | sert à `volumeJour` |
| `source_volumes.google_trends` | entier | semaines | lignes des exports Google Trends jusqu'à novembre 2026, semaines partielles exclues (10 tendances × 261 semaines) | `2610` | code | via `volumeJour` |
| `source_volumes.gdelt` | entier | articles | comme `articles` | `28059` | code | via `volumeJour` |
| `source_volumes.youtube` | entier | commentaires | comme `comments` | `330884` | code | via `volumeJour` |
| `period_days` | entier | jours | durée couverte : de la première semaine Google Trends au 28/11/2026 | `1826` | code | via `volumeJour` |
| `trends_judged` | entier | | tendances jugées | `10` | code | « 10 tendances jugées » (étape 3) |
| `products_scored` | entier | | produits notés | `9` | code | « 9 produits notés » (étape 4) |
| `verdicts` | objet | | nombre de verdicts de chaque sorte | voir les lignes suivantes | code | via `chiffres.verdicts`, non lu |
| `verdicts.durable` | entier | | | `4` | code | non affiché |
| `verdicts.a-confirmer` | entier | | | `1` | code | non affiché |
| `verdicts.buzz` | entier | | | `5` | code | non affiché |
| `modules` | objet `{ <brique> : objet }` | | les statistiques de lancement de chaque brique de signaux qui en donne (sa fonction `run_stats()`), rangées par nom de brique. Aujourd'hui seule la brique « contenu GDELT » en donne (voir [`contenu-gdelt.md`](contenu-gdelt.md)) ; `{}` quand elle n'a pas tourné (`--sans-reseau`) | voir les lignes suivantes (`{}` dans le calcul de 16 h 24) | code | non affiché |
| `modules.gdelt_content.computed_at` | texte | `AAAA-MM-JJTHH:MM:SS` | l'heure du calcul de la brique | `"2026-12-02T16:46:50"` | code | non affiché |
| `modules.gdelt_content.model` | texte | | le modèle local qui juge les articles | `"qwen3:8b"` | code | non affiché |
| `modules.gdelt_content.window.start`, `modules.gdelt_content.window.end` | texte | `AAAA-MM-JJ` | la fenêtre de 3 mois des articles | `"2026-09-01"`, `"2026-11-30"` | code | non affiché |
| `modules.gdelt_content.totals` | objet | articles | les comptes des 10 tendances additionnés : `listed`, `picked`, `robots_disallowed`, `fetched`, `http_error`, `empty_or_paywall`, `read`, `duplicate`, `off_topic`, `judged`, `judge_error`, `on_topic`, `plus`, `zero`, `minus` (même sens qu'en section 12.5) ; `totals.on_topic` devient `articles_read` | `{"listed": 283, "read": 79, "on_topic": 30, "plus": 17, "zero": 9, "minus": 4, …}` | code | via `articles_read` (étape 2) |
| `modules.gdelt_content.per_trend.<tendance>` | objet | | les mêmes comptes pour une tendance, plus `value`, `confidence` et `rule` de son signal | `{"on_topic": 17, …, "value": 1, "confidence": 0.685, "rule": "adoption"}` (matcha) | code | non affiché |

---

## 11. `sorties/evaluation/evaluation.json` et `verdicts/<date>.json`

**Ce que c'est** : l'évaluation honnête du croisement, après coup (novembre 2026) et rejouée à 4 dates passées
(2024-06, 2024-12, 2025-06, 2025-12). Chaque verdict est comparé à l'hypothèse de l'équipe (`expected` : 5 durables,
5 buzz). **Qui l'écrit** : la brique évaluation (`ia/pipeline/evaluate.py`), qui relance toutes les sources, les
prévisions et le croisement à chaque date. **Commande** : `../.venv/bin/python -m pipeline.evaluate` (option
`--skip gdelt_content` pour laisser de côté le contenu des articles). Elle écrit aussi `evaluation.md`, le résumé en
français. **Qui le lit** : l'équipe, pour le taux de réussite. Non affiché à l'écran. À dire honnêtement : les règles des
sources ont été réglées sur ces mêmes 10 cas, la réussite est flatteuse.

Dans les chemins : `<date>` vaut `apres-coup`, `2024-06`, `2024-12`, `2025-06` ou `2025-12` ; `<brique>` vaut
`google_trends`, `gdelt_curve`, `youtube_curve`, `youtube_comments` ou `gdelt_content` ; `<source>` est une des 6
sources ; `<seuil>` vaut `"0.15"`, `"0.25"` ou `"0.35"` ; `<tendance>` est un identifiant de tendance.

**Le bloc de comptage** revient à plusieurs endroits. Il compte les 10 tendances :

| Clé du bloc | Type | Sens | Exemple réel (croisement après coup) |
|---|---|---|---|
| `n` | entier | nombre de tendances | `10` |
| `correct` | entier | justes : la direction (+1 ou -1) est celle attendue | `9` |
| `wrong` | entier | fausses : la direction est l'inverse | `0` |
| `abstained` | entier | sans avis : 0, « à confirmer » ou absent | `1` |
| `accuracy_decided` | décimal ou `null` | justes / (justes + fausses) ; `null` s'il n'y a aucun cas tranché | `1.0` |
| `share_correct` | décimal | justes / n | `0.9` |
| `abstention_rate` | décimal | sans avis / n | `0.1` |

| Clé | Type | Valeurs, plage, unité | Sens | Exemple réel | Écrit par | À l'écran |
|---|---|---|---|---|---|---|
| `date` | texte | `AAAA-MM-JJ` | jour de l'évaluation | `"2026-12-02"` | code | non affiché |
| `modules` | objet | | l'état de chaque brique de signaux au chargement | | code | non affiché |
| `modules.<brique>.status` | texte | `ok`, `missing`, `import_error`, `skipped` | la brique a-t-elle pu être chargée | `"ok"` | code | non affiché |
| `forecasts_module` | objet | | l'état de la brique prévisions | | code | non affiché |
| `forecasts_module.status` | texte | `ok`, `missing`, `import_error` | | `"ok"` | code | non affiché |
| `sensitivity_thresholds` | liste de décimaux | | les seuils essayés pour voir la sensibilité | `[0.15, 0.25, 0.35]` | code | non affiché |
| `threshold` | décimal | | le seuil du contrat (inchangé) | `0.25` | code | non affiché |
| `not_replayable` | liste de textes | | les briques qui ne se rejouent pas dans le passé | `["gdelt_content"]` | code | non affiché |
| `online` | vrai/faux | | vrai si le contenu GDELT a pu lire Internet ; sinon, son cache seulement | `false` | code | non affiché |
| `runs` | objet | | ce qui a tourné, à chaque date | | code | non affiché |
| `runs.<date>.<brique>.status` | texte | `ok`, `crashed` | la brique a-t-elle tourné | `"ok"` | code | non affiché |
| `runs.<date>.<brique>.signals` | entier | | signaux rendus | `10` (20 pour `youtube_comments`) | code | non affiché |
| `runs.<date>.<brique>.seconds` | décimal | secondes | durée | `0.1` | code | non affiché |
| `runs.<date>.<brique>.sources` | liste de textes | | les sources rendues par la brique | `["youtube_negative", "youtube_vocabulary"]` | code | non affiché |
| `runs.<date>.<brique>.cutoff_mismatch` | entier | | signaux qui ne portent pas la bonne date de décision (0 attendu) | `0` | code | non affiché |
| `runs.<date>.<brique>.with_confidence` | entier | | signaux de confiance > 0 | `2` (`gdelt_content` après coup) | code | non affiché |
| `runs.<date>.<brique>.mode` | texte | `normal`, `cache` | `cache` : lu depuis le cache, sans réseau ni modèle | `"cache"` | code | non affiché |
| `forecast_runs` | objet | | les prévisions, à chaque date | | code | non affiché |
| `forecast_runs.<date>.status` | texte | `ok`, `crashed`, `absent` | | `"ok"` | code | non affiché |
| `forecast_runs.<date>.forecasts` | entier | | prévisions rendues | `10` | code | non affiché |
| `forecast_runs.<date>.seconds` | décimal | secondes | | `2.4` | code | non affiché |
| `forecast_runs.<date>.fast` | vrai/faux | | mode rapide (sans calibrage de la zone), utilisé pour les dates passées | `false` | code | non affiché |
| `cutoffs` | objet | | les résultats, à chaque date | | code | non affiché |
| `cutoffs.<date>.cutoff` | texte ou `null` | `AAAA-MM` | la date de décision ; `null` après coup | `"2024-06"` | code | non affiché |
| `cutoffs.<date>.title` | texte | | le titre lisible | `"après coup (2026-11)"` | code | non affiché |
| `cutoffs.<date>.signals` | entier | | signaux calculés à cette date | `60` | code | non affiché |
| `cutoffs.<date>.cross` | objet | bloc de comptage | la réussite du croisement | `{"correct": 9, "wrong": 0, "abstained": 1, …}` | code | non affiché |
| `cutoffs.<date>.sources` | objet | | chaque source prise seule | | code | non affiché |
| `cutoffs.<date>.sources.<source>` | objet | bloc de comptage, plus `signals` et `present` | la réussite de cette source seule | | code | non affiché |
| `cutoffs.<date>.sources.<source>.signals` | entier | | signaux de cette source | `10` | code | non affiché |
| `cutoffs.<date>.sources.<source>.present` | entier | | signaux de confiance > 0 | `2` (`gdelt_content` après coup) | code | non affiché |
| `cutoffs.<date>.trends` | liste de 10 objets | | le détail tendance par tendance | | code | non affiché |
| `cutoffs.<date>.trends[].trend` | texte | | la tendance | `"hojicha"` | source | non affiché |
| `cutoffs.<date>.trends[].name` | texte | | son nom | `"Hojicha"` | source | non affiché |
| `cutoffs.<date>.trends[].expected` | texte | `durable`, `buzz` | l'hypothèse de l'équipe (lue seulement ici, jamais par le calcul) | `"durable"` | source (`TRENDS`) | non affiché |
| `cutoffs.<date>.trends[].verdict` | texte | `durable`, `a-confirmer`, `buzz` | le verdict à cette date | `"durable"` | code | non affiché |
| `cutoffs.<date>.trends[].score` | décimal | -1 à +1 | | `0.5531` | code | non affiché |
| `cutoffs.<date>.trends[].confidence` | décimal | 0 à 1 | | `0.9763` | code | non affiché |
| `cutoffs.<date>.trends[].coverage` | décimal | 0 à 1 | | `1.0` | code | non affiché |
| `cutoffs.<date>.trends[].phase` | texte | les 4 phases | | `"croissance"` | code | non affiché |
| `cutoffs.<date>.trends[].outcome` | texte | `correct`, `wrong`, `abstention` | juste, faux, ou sans avis (« à confirmer ») | `"correct"` | code | non affiché |
| `cutoffs.<date>.trends[].values` | objet `{ <source> : entier ou null }` | -1, 0, +1 ; `null` si la source n'a rien envoyé | la valeur de chaque source | `{"google_trends": 1, "youtube_curve": -1, …}` | code | non affiché |
| `cutoffs.<date>.trends[].confidences` | objet `{ <source> : décimal ou null }` | 0 à 1 | la confiance de chaque source | `{"gdelt_content": 0.8, …}` | code | non affiché |
| `cutoffs.<date>.trends[].rules` | objet `{ <source> : texte ou null }` | | la règle de chaque source | `{"youtube_curve": "retombee", …}` | code | non affiché |
| `cutoffs.<date>.trends[].what_would_change` | liste de textes | | comme dans un verdict | `"Le verdict tient sans chacune des sources : …"` | code | non affiché |
| `cutoffs.<date>.ablation` | objet | | le croisement refait sans chaque source, tour à tour | | code | non affiché |
| `cutoffs.<date>.ablation.<source>` | objet | bloc de comptage, plus les clés suivantes | la réussite sans cette source | | code | non affiché |
| `cutoffs.<date>.ablation.<source>.delta_correct` | entier | | justes en plus (ou en moins) par rapport au croisement complet | `-5` (sans Google, après coup) | code | non affiché |
| `cutoffs.<date>.ablation.<source>.delta_wrong` | entier | | fausses en plus (ou en moins) | `0` | code | non affiché |
| `cutoffs.<date>.ablation.<source>.changed` | objet `{ <tendance> : texte }` | `"avant -> après"` | les verdicts qui changent | `{"yuzu": "durable -> a-confirmer", …}` | code | non affiché |
| `cutoffs.<date>.sensitivity` | objet | | le croisement refait avec chaque seuil | | code | non affiché |
| `cutoffs.<date>.sensitivity.<seuil>` | objet | bloc de comptage, plus `verdicts` | la réussite avec ce seuil | | code | non affiché |
| `cutoffs.<date>.sensitivity.<seuil>.verdicts` | objet `{ <tendance> : texte }` | les 3 verdicts | le verdict de chaque tendance avec ce seuil | `{"hot_honey": "a-confirmer", …}` | code | non affiché |

**Les fichiers `sorties/evaluation/verdicts/<date>.json`** (`apres-coup.json`, `2024-06.json`, `2024-12.json`,
`2025-06.json`, `2025-12.json`) ont exactement le format de `verdicts.json` (section 5) : une liste de 10 verdicts,
calculés à cette date. Trois différences à connaître :

- `cutoff` (du verdict et de chaque signal) vaut la date de décision, par exemple `"2024-06"` ;
- le contenu des articles GDELT ne se rejoue pas : à une date passée, son signal a la règle `non_rejouable`, la valeur
  0, la confiance 0 et des `measures` vides (`{}`) ;
- dans `apres-coup.json`, le contenu GDELT est lu depuis son cache : il parle pour matcha et hojicha (règle `adoption`)
  et dit `pas_encore_lu` pour les 8 autres. Les verdicts après coup de l'évaluation ne sont donc **pas** ceux de
  `cross/verdicts.json` (hojicha : score 0,553 et confiance 0,98 ici, contre 0,353 et 0,72 dans le calcul du jour).

---

## 12. Les mesures de chaque source (`measures`)

Les clés de `measures` changent d'une source à l'autre. Elles sont toutes **calculées par le code** et **aucune n'est
affichée** à l'écran. Elles servent à vérifier un signal et à l'évaluation. Les exemples sont ceux de la hojicha
(sauf mention). Pour chaque source : ses règles (`rule`), la valeur qu'elles donnent, et la formule de sa confiance.

### 12.1 `google_trends` : la courbe des recherches Google (règles de Valentin, version 7)

Règles : `croissance` (+1 : dernière année au moins 2 fois la première, au moins 80 % de la meilleure année, et
niveau gardé d'au moins 25 %) ;
`fort` (+1 : le niveau gardé est d'au moins 50 % du sommet) ; `milieu` (+1 ou -1 : niveau gardé entre 25 et 50 %,
+1 si au moins 68 % des mois sont au-dessus de 40 % du sommet) ; `faible` (-1 : niveau gardé sous 25 %) ;
`retombee` (-1 : forte montée, mais la dernière année garde moins de 80 % de la meilleure) ; `declin` (-1 : la
dernière année vaut au plus la moitié de la première) ; `absolu` (-1 : la période ne dépasse jamais 25 sur 100) ;
`eclair` (0 : sommet de moins de 6 mois après une montée éclair ; décision d'équipe du 02/12, « à confirmer » plutôt
que buzz) ; `rejetee` et `pas_de_donnees` (0, confiance 0). **Confiance** : la part des 20 copies bruitées de la
courbe (± 8 % par mois) qui gardent le même verdict, de 0 à 1.

| Clé | Type | Plage, unité | Sens | Exemple réel |
|---|---|---|---|---|
| `sommet` | décimal | 0 à 100, échelle de la tendance | le plus haut niveau de la courbe mensuelle lissée sur 3 mois, dans les 60 derniers mois | `91.9` |
| `sommet_mois` | texte | `AAAA-MM` | le mois de ce sommet | `"2026-10"` |
| `actuel` | décimal | 0 à 1, part du sommet | moyenne des 3 derniers mois / sommet | `0.992` |
| `evolution` | décimal ou `null` | rapport | moyenne des 12 derniers mois / moyenne des 12 premiers ; `null` si la première année vaut 0 | `5.45` |
| `tenue` | décimal | 0 à 1 | dernière année / meilleure année (par blocs de 12 mois) | `1.0` |
| `garde` | décimal | 0 à 1, part du sommet | le niveau gardé : `actuel`, ou pour une courbe saisonnière le plus haut des 12 derniers mois / sommet | `0.992` |
| `saisonnier` | vrai/faux | | vrai si la courbe se répète d'une année sur l'autre (ressemblance d'au moins 0,5) | `false` |
| `regle` | texte | les règles ci-dessus | la même chose que `rule` | `"croissance"` |
| `verdict_valentin` | texte | `durable`, `buzz` | le verdict brut de Valentin, avant la décision d'équipe sur « éclair » | `"durable"` |
| `mois` | entier | 60 au plus | les mois analysés | `60` |
| `motifs` | liste de textes | seulement pour une courbe `rejetee` (alors seules `regle`, `motifs` et `mois` sont là) | pourquoi la courbe est écartée | `"0 mois au-dessus de 0, il en faut au moins 12 : volume trop faible"` (lunchly, `2024-06.json`) |

### 12.2 `gdelt_curve` : le nombre d'articles de presse (règles de Jae-heun)

Les comparaisons se font en **part de la presse** : articles qui citent le produit pour 10 millions d'articles suivis
par GDELT ce mois-là (décision d'équipe du 02/12, car le total suivi par GDELT varie de 4,7 à 13 millions par mois).
Les seuils de volume restent en nombre brut d'articles. Règles, dans l'ordre (la première qui dit oui gagne) :
`trop_peu` (0, confiance 0 : au plus 9 articles dans un mois et des articles moins de 9 mois sur 12) ; `croissance`
(+1 : les 6 derniers mois au moins 1,5 fois les 12 d'avant, et au moins 5 articles par mois) ; `croissance_longue`
(+1 : les 12 derniers mois au moins 1,5 fois les 12 premiers) ; `installee` (+1 : des articles au moins 9 mois sur 12,
pas de chute de moitié, pas de vieux pic 10 fois plus haut) ; `retombee` (-1 : un mois au moins 5 fois au-dessus de la
normale) ; `incertain` (0) ; `historique_court` (0, confiance 0 : moins de 18 mois) ; `pas_de_donnees` (0, confiance 0,
mesures vides : le yuzu n'a pas de données GDELT). Attention : dans `rule_figures.code`, Jae-heun note 1 tendance,
**0 buzz** et **-1 « on ne peut pas savoir »** ; la valeur du contrat est +1, **-1** et **0**. **Confiance** = force
de la règle (1 ; 0,9 croissance longue ; 0,8 installée ; 1 retombée ; 0,5 incertain ; 0 sinon) × min(1, articles lus
/ 120).

| Clé | Type | Plage, unité | Sens | Exemple réel |
|---|---|---|---|---|
| `variant` | texte | toujours `"share"` | la variante qui décide : la part de la presse | `"share"` |
| `first_month` | texte | `AAAA-MM` | premier mois lu | `"2022-01"` |
| `last_month` | texte | `AAAA-MM` | dernier mois lu (novembre 2026, ou la date de décision) | `"2026-11"` |
| `months` | entier | | nombre de mois lus | `59` |
| `total_articles` | entier | articles | total des articles qui citent le produit sur la période | `144` |
| `monthly_articles` | objet `{ AAAA-MM : entier }` | articles | articles par mois | `{"2026-09": 11, "2026-10": 2, "2026-11": 3}` |
| `monthly_share_per_10m` | objet `{ AAAA-MM : décimal }` | articles pour 10 millions | part de la presse, par mois | `{"2026-09": 13.389, …}` |
| `peak_month` | texte ou `null` | `AAAA-MM` | le mois où la part de la presse est la plus forte | `"2026-05"` |
| `peak_articles` | entier | articles | articles ce mois-là | `19` |
| `peak_month_raw` | texte ou `null` | `AAAA-MM` | le mois au plus grand nombre brut d'articles | `"2026-05"` |
| `peak_articles_raw` | entier | articles | ce plus grand nombre | `19` |
| `rule_figures` | objet | | les chiffres regardés par les règles (certaines clés manquent quand la règle s'arrête tôt) | voir les lignes suivantes |
| `rule_figures.months` | entier | | mois lus | `59` |
| `rule_figures.now` | décimal | part pour 10 millions | « maintenant » : médiane des 6 derniers mois | `6.9742` |
| `rule_figures.before` | décimal | part pour 10 millions | « avant » : médiane des 12 mois d'avant | `3.8645` |
| `rule_figures.typical` | décimal | part pour 10 millions | la normale : médiane de toute la période | `0.912` |
| `rule_figures.peak` | décimal | part pour 10 millions | le plus haut mois | `20.6103` |
| `rule_figures.now_count` | décimal | articles par mois | médiane brute des 6 derniers mois | `6.0` |
| `rule_figures.peak_count` | décimal | articles | le plus grand nombre brut dans un mois | `19.0` |
| `rule_figures.active_share` | décimal | 0 à 1 | part des 12 derniers mois avec au moins un article | `1.0` |
| `rule_figures.growth` | décimal | rapport | (maintenant + 1) / (avant + 1) | `1.6393` |
| `rule_figures.spike` | décimal | rapport | (plus haut mois + 1) / (normale + 1) | `11.3025` |
| `rule_figures.peak_vs_now` | décimal | rapport | (plus haut mois + 1) / (maintenant + 1) | `2.71` |
| `rule_figures.first_year` | décimal | part pour 10 millions | médiane des 12 premiers mois | `0.0` |
| `rule_figures.last_12` | décimal | part pour 10 millions | médiane des 12 derniers mois | `8.7688` |
| `rule_figures.last_12_count` | décimal | articles par mois | médiane brute des 12 derniers mois | `8.0` |
| `rule_figures.long_growth` | décimal | rapport | (12 derniers mois + 1) / (12 premiers + 1) | `9.7688` |
| `rule_figures.code` | entier | 1, 0, -1 | le code de Jae-heun (voir l'attention ci-dessus) | `1` |
| `rule_figures.rule` | texte | | la règle | `"croissance"` |
| `raw_variant` | objet | | la même décision en nombre brut d'articles, comme Jae-heun la faisait, gardée pour comparer | voir les lignes suivantes |
| `raw_variant.value` | entier | -1, 0, +1 | la valeur qu'aurait donnée le nombre brut | `1` |
| `raw_variant.rule` | texte | | la règle qu'aurait donnée le nombre brut | `"croissance_longue"` |
| `raw_variant.rule_figures` | objet | | mêmes clés que `rule_figures` (`raw_variant.rule_figures.months` … `raw_variant.rule_figures.rule`), mais `now`, `before`, `typical`, `peak`, `first_year` et `last_12` y sont en nombre d'articles | `{"now": 6.0, "before": 4.0, …}` |
| `growth` | décimal (3 décimales) | rapport | copie arrondie de `rule_figures.growth` | `1.639` |
| `spike` | décimal (3 décimales) | rapport | copie arrondie de `rule_figures.spike` | `11.303` |
| `long_growth` | décimal (3 décimales) | rapport | copie arrondie de `rule_figures.long_growth` | `9.769` |

### 12.3 `youtube_curve` : le nombre de commentaires YouTube (règles de Jae-heun)

Les commentaires viennent de 3 à 5 vidéos choisies à la main par produit : une seule vidéo virale fait un pic. Règles :
`trop_peu` (0, confiance 0 : jamais 100 commentaires dans un mois) ; `croissance` (+1 : les 6 derniers mois au moins
1,5 fois les 12 d'avant, et au moins 50 par mois) ; `retombee` (-1 : un mois au moins 5 fois au-dessus de la normale) ;
`incertain` (0) ; `historique_court` et `pas_de_donnees` (0, confiance 0). Même attention sur `rule_figures.code`
qu'en 12.2. **Confiance** = 0,8 × force de la règle (1, ou 0,5 pour incertain) × min(1, mois avec commentaires / 18)
× min(1, commentaires / 1 000).

| Clé | Type | Plage, unité | Sens | Exemple réel |
|---|---|---|---|---|
| `first_month` | texte | `AAAA-MM` | premier mois avec des commentaires | `"2022-04"` |
| `last_month` | texte | `AAAA-MM` | dernier mois lu | `"2026-11"` |
| `months` | entier | | mois lus (mois sans commentaire compris) | `56` |
| `months_with_comments` | entier | | mois qui ont au moins un commentaire | `22` |
| `total_comments` | entier | commentaires | total lu | `682` |
| `monthly_comments` | objet `{ AAAA-MM : entier }` | commentaires | commentaires par mois | `{"2026-09": 8, "2026-10": 4, "2026-11": 342}` |
| `peak_month` | texte | `AAAA-MM` | le mois le plus fort | `"2026-11"` |
| `peak_comments` | entier | commentaires | ce mois-là | `342` |
| `rule_figures` | objet | | les chiffres regardés par les règles | voir les lignes suivantes |
| `rule_figures.months` | entier | | mois lus | `56` |
| `rule_figures.now` | décimal | commentaires par mois | médiane des 6 derniers mois | `6.0` |
| `rule_figures.before` | décimal | commentaires par mois | médiane des 12 mois d'avant | `1.5` |
| `rule_figures.typical` | décimal | commentaires par mois | médiane de toute la période | `0.0` |
| `rule_figures.peak` | décimal | commentaires | le mois le plus fort | `342.0` |
| `rule_figures.growth` | décimal | rapport | (maintenant + 1) / (avant + 1) | `2.8` |
| `rule_figures.spike` | décimal | rapport | (plus haut mois + 1) / (normale + 1) | `343.0` |
| `rule_figures.code` | entier | 1, 0, -1 | le code de Jae-heun | `0` |
| `rule_figures.rule` | texte | | la règle | `"retombee"` |
| `growth` | décimal (3 décimales) | rapport | copie arrondie | `2.8` |
| `spike` | décimal (3 décimales) | rapport | copie arrondie | `343.0` |

### 12.4 `youtube_vocabulary` et `youtube_negative` : ce que disent les commentaires

Chaque commentaire a été jugé **en amont** par l'IA locale qwen3:8b (carnet de Jae-heun) : verdict 1 (habitude,
rachat, recette) ou 0 (buzz), et ressenti (positif, neutre, négatif). Le pipeline ne relance pas l'IA : il compte.
Sous 30 commentaires jugés, les deux signaux disent `trop_peu` (ou `pas_de_donnees`), valeur 0, confiance 0, et seules
les clés communes `n`, `n_unusable`, `first_date`, `visible_until`, `min_comments` et `file` sont là.

- **Vocabulaire** : `vocabulaire_durable` (+1 : au moins 3 % des commentaires parlent d'habitude, de rachat ou de
  recette) ; `vocabulaire_buzz` (-1 : 1,5 % ou moins) ; `vocabulaire_entre_deux` (0). **Confiance** = 0,7 ×
  min(1, racine carrée de (n / 150)) × min(1, marge / 3).
- **Ressenti négatif** : `tres_negatif` (-1 : au moins 35 % de commentaires négatifs) ; `peu_negatif` (+1 : 15 % ou
  moins) ; `negatif_moyen` (0). **Confiance** = 0,6 × min(1, racine carrée de (n / 150)) × min(1, marge / 10).

| Clé | Source(s) | Type | Plage, unité | Sens | Exemple réel |
|---|---|---|---|---|---|
| `n` | les deux | entier | commentaires | commentaires jugés et utilisables | `116` |
| `n_unusable` | les deux | entier | commentaires | lignes sans jugement utilisable (vide, hors sujet, date illisible) | `2` |
| `first_date` | les deux | texte ou `null` | `AAAA-MM-JJ` | date du plus ancien commentaire ; `null` s'il n'y en a aucun | `"2022-04-19"` |
| `last_date` | les deux | texte | `AAAA-MM-JJ` | date du plus récent | `"2026-11-27"` |
| `visible_until` | les deux | texte | `AAAA-MM` | dernier mois lu (novembre 2026, ou la date de décision) | `"2026-11"` |
| `min_comments` | les deux | entier | | le minimum pour conclure (30) | `30` |
| `file` | les deux | texte | | le fichier lu dans `data/youtube_jugements/` | `"hojicha_yt_comments_verdicts.csv"` |
| `n_trend` | vocabulaire | entier | commentaires | commentaires jugés « habitude, rachat, recette » | `6` |
| `share_trend` | vocabulaire | décimal | 0 à 1 | `n_trend` / `n` | `0.0517` |
| `n_negative` | ressenti | entier | commentaires | commentaires négatifs | `8` |
| `share_negative` | ressenti | décimal | 0 à 1 | `n_negative` / `n` | `0.069` |
| `threshold_durable` | les deux | décimal | 0 à 1 | seuil de +1 : 0,03 (vocabulaire, part au moins égale) ou 0,15 (ressenti, part au plus égale) | `0.03` |
| `threshold_buzz` | les deux | décimal | 0 à 1 | seuil de -1 : 0,015 (vocabulaire, au plus) ou 0,35 (ressenti, au moins) | `0.015` |
| `margin_comments` | les deux | entier | commentaires | combien de commentaires devraient être jugés autrement pour que la valeur change ; 1 ou 2 = signal fragile | `3` (vocabulaire), `10` (ressenti) |
| `confidence_cap` | les deux | décimal | 0 à 1 | la confiance la plus haute que ce signal peut atteindre | `0.7` (vocabulaire), `0.6` (ressenti) |

### 12.5 `gdelt_content` : ce que disent les articles de presse (en ligne)

Pour chaque tendance, la brique liste les articles en anglais des 3 derniers mois (API GDELT, 75 au plus), en lit 20
au plus (3 au plus par site), puis l'IA locale qwen3:8b juge chaque article qui parle vraiment du produit : adoption
durable (+1), effet de mode (-1) ou rien sur la durée (0), avec une citation que le code vérifie mot pour mot. Règles :
`adoption` (+1 : `balance` d'au moins 0,3) ; `effet_de_mode` (-1 : `balance` de -0,3 ou moins) ; `partage` (0) ;
`trop_peu` (0, confiance 0 : moins de 3 articles qui se prononcent) ; `pas_de_donnees` (0, confiance 0 : rien de
listé ou rien de lisible) ; `pas_encore_lu` (0, confiance 0 : cache incomplet) ; `non_rejouable` (0, confiance 0 : date
passée, mesures vides) ; `modele_absent` (0, confiance 0 : le modèle n'a pas répondu). **Confiance** =
min(1, articles qui se prononcent / 10) × min(1, |balance| + 0,3).

**Absentes de `signals.json` et `verdicts.json` le 02/12** (étape non lancée) ; les exemples viennent de
`evaluation/verdicts/apres-coup.json`, tendance matcha, lue depuis le cache.

| Clé | Type | Plage, unité | Sens | Exemple réel |
|---|---|---|---|---|
| `query` | texte | | la requête envoyée à l'API GDELT | `"matcha sourcelang:english"` |
| `window_start` | texte | `AAAA-MM-JJ` | début de la fenêtre de 3 mois | `"2026-09-01"` |
| `window_end` | texte | `AAAA-MM-JJ` | fin de la fenêtre | `"2026-11-30"` |
| `window_fr` | texte | | la fenêtre en mots | `"de septembre à novembre 2026"` |
| `listed` | entier | articles | articles trouvés par GDELT (75 au plus) | `75` |
| `picked` | entier | articles | articles choisis pour être lus (20 au plus) | `20` |
| `robots_disallowed` | entier | articles | pages que le site interdit de lire | `0` |
| `fetched` | entier | articles | pages demandées (`picked` - `robots_disallowed`) | `20` |
| `http_error` | entier | articles | pages en erreur | `0` |
| `empty_or_paywall` | entier | articles | pages vides ou payantes | `0` |
| `read` | entier | articles | pages lues (gardées, hors sujet ou doublons) | `20` |
| `duplicate` | entier | articles | la même histoire déjà lue sur un autre site | `2` |
| `off_topic_regex` | entier | articles | le texte ne cite pas la tendance | `1` |
| `not_fetched` | entier | articles | pages pas encore dans le cache | `0` |
| `sent_to_model` | entier | articles | articles envoyés à l'IA | `17` |
| `judged` | entier | articles | articles jugés par l'IA | `17` |
| `judge_error` | entier | articles | articles dont les deux réponses de l'IA ont été refusées | `0` |
| `off_topic_model` | entier | articles | articles que l'IA juge hors sujet | `0` |
| `off_topic` | entier | articles | hors sujet en tout | `1` |
| `on_topic` | entier | articles | articles qui parlent vraiment du produit | `17` |
| `ok` | entier | articles | la même chose que `on_topic` | `17` |
| `plus` | entier | articles | jugés « adoption durable » (+1) | `9` |
| `zero` | entier | articles | jugés « rien sur la durée » (0) | `4` |
| `minus` | entier | articles | jugés « effet de mode » (-1) | `4` |
| `informative` | entier | articles | `plus` + `minus` (absente pour `pas_encore_lu`) | `13` |
| `balance` | décimal ou `null` | -1 à +1 | (`plus` - `minus`) / `informative` ; `null` sous 3 articles qui se prononcent (absente pour `pas_encore_lu`) | `0.385` |
| `offline` | vrai/faux | | vrai si tout a été lu depuis le cache | `true` |
| `listing_cached` | vrai/faux | seulement `pas_encore_lu` | la liste GDELT est-elle en cache | `true` (hot honey) |
| `pages_missing` | entier | seulement `pas_encore_lu` | pages pas encore lues | `0` (hot honey) |
| `judgments_missing` | entier | seulement `pas_encore_lu` | jugements de l'IA qui manquent | `5` (hot honey) |

---

## 13. Correspondance pipeline vers écran

| Pipeline (anglais) | Écran (français) | Transformation |
|---|---|---|
| `verdict.trend` | `tendance.id` | `_` devient `-` |
| `verdict.name` | `tendance.nom` | une ligne |
| (table de l'export) | `tendance.embleme`, `tendance.couleur` | choix fixes par tendance |
| `verdict.verdict` | `tendance.verdict` | tel quel |
| `verdict.confidence` | `tendance.confiance` | arrondi à 2 décimales |
| `verdict.phase` | `tendance.phase` | tel quel |
| `verdict.score` | `tendance.score` | arrondi à 3 décimales |
| `verdict.why[]` | `tendance.pourquoi[]` | une ligne par source |
| `why[].source` | `pourquoi[].source` | tel quel |
| `why[].label` | `pourquoi[].libelle` | une ligne |
| `why[].family` | `pourquoi[].famille` | tel quel |
| `why[].value` | `pourquoi[].valeur` | tel quel |
| `why[].weight` | `pourquoi[].poids` | 3 décimales |
| `why[].effective_weight` | `pourquoi[].poidsEffectif` | 3 décimales |
| `why[].confidence` | `pourquoi[].confiance` | 2 décimales |
| `why[].reason` | `pourquoi[].raison` | une ligne |
| `verdict.what_would_change` | `tendance.ceQuiFeraitChanger` | une ligne par phrase |
| `verdict.evidence[]` | `tendance.preuves[]` et `produit.preuves[]` | la même liste dans les deux |
| `evidence[].title` | `preuves[].titre` | une ligne |
| `evidence[].source` | `preuves[].source` | tel quel |
| `evidence[].date` | `preuves[].date` | ramenée au jour `AAAA-MM-JJ` |
| `evidence[].reliability` | `preuves[].fiabilite` | entier de 0 à 100 |
| `evidence[].status` | `preuves[].statut` | tel quel |
| `evidence[].url` | `preuves[].lien` | seulement http ou https ; clé absente sinon |
| `evidence[].excerpt` | `preuves[].extrait` | 280 caractères au plus ; clé absente si vide |
| `verdict.curve` | `tendance.courbe` et `produit.courbe` | 1 décimale ; `null` si pas 12 mois mesurés et 6 prévus |
| `curve.months` | `courbe.mois` | tel quel |
| `curve.measured` | `courbe.mesure` | 1 décimale |
| `curve.forecast` | `courbe.prevu` | 1 décimale |
| `curve.low` | `courbe.bas` | 1 décimale |
| `curve.high` | `courbe.haut` | 1 décimale |
| `why[].confidence` > 0 | `tendance.sources` | les noms courts des sources qui ont parlé |
| `verdict.momentum` | `produit.elan` | 2 décimales |
| `verdict.coverage`, `growth_yoy`, `signals`, `cutoff` | (rien) | non exportés |
| `product.id` | `produit.id` | `_` devient `-` |
| `idea.name` | `produit.nom` | une ligne |
| `idea.lab` | `produit.labo` | tel quel |
| `idea.sub_category` | `produit.sousCategorie` | tel quel |
| (rang dans le labo) | `produit.emplacement` | calculé par l'export |
| `idea.trend` | `produit.tendances` | une liste d'un identifiant, avec des tirets |
| `idea.flavors[]` | `produit.aromes[]` | |
| `flavors[].name` | `aromes[].nom` | une ligne |
| `flavors[].code` | `aromes[].code` | `AR-NOUV-0000` si `null` |
| `flavors[].color` | `aromes[].couleur` | gris `#D9D2C5` si la couleur est invalide |
| `flavors[].in_catalogue` | `aromes[].catalogue` | vrai seulement s'il y a aussi un code |
| `idea.ingredients` | `produit.ingredients` | une ligne chacun |
| `idea.differentiation` | `produit.differenciation` | une ligne |
| (rien) | `produit.concurrence` | toujours `[]` |
| `product.criteria` | `produit.criteres` | entiers de 0 à 100 |
| `idea.lead_time` | `produit.delai` | tel quel |
| `idea.actions` | `produit.actions` | une ligne chacune |
| `idea.written_by_ai` | `produit.redigeParIA` | tel quel |
| `product.criteria_notes` | `produit.notesCriteres` | une ligne chacune |
| `product.score` | (`scoreOpportunite`, recalculé par l'écran) | non exporté |
| `idea.fallback` | (rien) | non exporté |
| `run_stats.signals_read` | `coulisses.chiffres.donneesLues`, `etapes[0].chiffre` | « 361 553 données comptées » |
| `run_stats.comments`, `run_stats.articles` | `coulisses.chiffres.commentaires`, `.articles` | tels quels |
| `run_stats.comments_judged`, `run_stats.articles_read` | `etapes[1].chiffre` | « 881 commentaires et 30 articles lus par l’IA » ; « N signaux rangés » si les deux sont nuls |
| `run_stats.trends_judged` | `coulisses.chiffres.tendancesJugees`, `etapes[2].chiffre` | |
| `run_stats.products_scored` | `coulisses.chiffres.produitsNotes`, `etapes[3].chiffre` | |
| `run_stats.source_volumes`, `run_stats.period_days` | `coulisses.sources[].volumeJour` | volume / jours, au moins 1 |
| verdicts comptés par l'export | `coulisses.chiffres.verdicts` | mêmes nombres que `run_stats.verdicts` |

---

## 14. Points d'attention sur les fichiers du 02/12

- ~~**`run_info.json` ne décrit pas `products.json`**~~ : dans le calcul de 16 h 24, il venait d'un lancement plus
  ancien sur les verdicts d'essai (7 produits, 16 h 03). *Corrigé le 02/12 au soir : chaque calcul complet le réécrit
  (relance de 16 h 51 : 9 produits, dont 3 de repli).*
- **Le contenu des articles GDELT manque** : la couverture vaut au plus 0,75 et la confiance des verdicts reste sous
  0,75. Les verdicts de l'évaluation après coup, eux, l'incluent pour matcha et hojicha : leurs scores diffèrent de ceux
  de l'écran. *La relance de 16 h 51 le lit depuis son cache (30 articles qui parlent du produit).*
- **Des prévisions au-dessus de 100** (hojicha jusqu'à 151,7, matcha 125,1, hot honey 129,5) : c'est voulu (un record
  possible), mais l'écran coupe son dessin à 100.
- ~~**« Retenu » ne veut pas dire « va dans le sens du verdict »**~~ : la courbe YouTube du Grimace shake vaut +1 et sa
  preuve était « Retenu », alors que le verdict est buzz. *Corrigé le 02/12 au soir : dans un verdict, « Retenu » veut
  dire « soutient ce verdict » ; cette preuve y est « À confirmer » (elle reste « Retenu » dans `signals.json`).*
- ~~**Des phrases à reprendre**~~ : « le verdict deviendrait « à confirmer » » (le mot « à » en double) ; les raisons
  de Google Trends écrivaient « 5.4 fois » et « 100% ». *Corrigé le 02/12 au soir : « Sans …, le verdict deviendrait
  « à confirmer ». » ; les raisons de Google Trends écrivent « 5,4 fois » et « 100 % » et commencent par une
  majuscule. Restent en minuscule les raisons d'une courbe écartée (« courbe écartée : … ») et d'une tendance sans
  données Google Trends.*
- **Des preuves anciennes** : des commentaires YouTube de 2020 à 2022 servent de preuves pour des verdicts de 2026
  (yuzu, hojicha).
- **Yuzu** : verdict « durable » mais phase « déclin » et élan -0,22 ; la phase vient des prévisions et ne dépend pas du
  verdict. Sa couverture n'est que de 0,5 (pas de données GDELT).
- **Les chiffres des coulisses** : « 28 066 articles » sont des articles comptés par GDELT, pas lus un par un ;
  « 331 054 commentaires » sont tous les commentaires des vidéos retenues (877 seulement ont été jugés par l'IA), et
  comprennent ceux de décembre 2026 que les courbes ne lisent pas. *Corrigé le 02/12 au soir : les comptes s'arrêtent à
  novembre 2026 (28 059 articles, 330 884 commentaires), l'étape 1 dit « données comptées » et l'étape 2 montre ce que
  l'IA a vraiment lu (« 881 commentaires et 30 articles lus par l’IA »).*
- **Exportées mais pas encore affichées** : `phase`, `pourquoi`, `ceQuiFeraitChanger`, `score` et `sources` d'une
  tendance, `extrait` d'une preuve, `ingredients` d'un produit, `pourquoi` et `regle` d'une source, et tout `chiffres`.

*Page écrite le 02/12/2026 d'après le code du pipeline et de l'écran et les fichiers du calcul du 02/12/2026 ; mise à
jour le 02/12 au soir pour les changements du code de l'après-midi (sections 4, 5, 6, 9, 10, 13 et 14).*
