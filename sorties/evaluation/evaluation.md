# Évaluation du croisement (pipeline 1)

Produit par `python -m pipeline.evaluate` le 2026-12-02. Les chiffres viennent du rejeu réel des briques présentes ce jour-là (liste ci-dessous).

**À lire avant les chiffres.** Le résultat attendu de chaque tendance (5 durables, 5 buzz) est une hypothèse d'évaluation : le croisement ne la lit jamais. Mais les règles des sources (Valentin, Jae-heun) ont été réglées en regardant ces mêmes 10 cas : la réussite, surtout après coup, est donc flatteuse. Seul un test sur des tendances nouvelles dirait la vraie réussite.

Lecture : « juste / faux / sans avis ». Une source « sans avis » a rendu 0 (ou rien) ; un verdict « sans avis » est « à confirmer ». La réussite se calcule sur les cas tranchés (justes divisés par justes plus faux).

## Ce qui a tourné

| Brique | État | Remarque |
|---|---|---|
| `google_trends` | a tourné | après coup : un avis pour 10 tendance(s) sur 10 |
| `gdelt_curve` | a tourné | après coup : un avis pour 8 tendance(s) sur 10 |
| `youtube_curve` | a tourné | après coup : un avis pour 9 tendance(s) sur 10 |
| `youtube_comments` | a tourné | après coup : 20 avis sur 20 (deux sources) |
| `gdelt_content` | a tourné | après coup (lu depuis son cache, sans réseau ni modèle) : un avis pour 1 tendance(s) sur 10 ; ne se rejoue pas à une date passée (rend 0, confiance 0) |
| `forecasts` | a tourné | phase et courbe seulement, sans effet sur le verdict |

## Résumé

| Date de décision | Verdicts justes / faux / à confirmer | Réussite sur les cas tranchés | Part à confirmer |
|---|---|---|---|
| après coup (2026-11) | 9 / 0 / 1 | 100 % | 10 % |
| au 2024-06 | 3 / 0 / 7 | 100 % | 70 % |
| au 2024-12 | 3 / 0 / 7 | 100 % | 70 % |
| au 2025-06 | 5 / 0 / 5 | 100 % | 50 % |
| au 2025-12 | 9 / 0 / 1 | 100 % | 10 % |

## Chaque source seule

Juste / faux / sans avis, puis la réussite sur les cas tranchés.

| Source | après coup (2026-11) | au 2024-06 | au 2024-12 | au 2025-06 | au 2025-12 |
|---|---|---|---|---|---|
| Recherches Google (courbe) | 10 / 0 / 0 (100 %) | 7 / 1 / 2 (88 %) | 8 / 1 / 1 (89 %) | 8 / 1 / 1 (89 %) | 10 / 0 / 0 (100 %) |
| Presse mondiale (nombre d'articles) | 8 / 0 / 2 (100 %) | 4 / 2 / 4 (67 %) | 4 / 3 / 3 (57 %) | 7 / 0 / 3 (100 %) | 8 / 0 / 2 (100 %) |
| Commentaires YouTube (nombre) | 7 / 2 / 1 (78 %) | 3 / 1 / 6 (75 %) | 4 / 2 / 4 (67 %) | 4 / 2 / 4 (67 %) | 5 / 2 / 3 (71 %) |
| Presse mondiale (ce que disent les articles) | 1 / 0 / 9 (100 %) | 0 / 0 / 10 (n.d.) | 0 / 0 / 10 (n.d.) | 0 / 0 / 10 (n.d.) | 0 / 0 / 10 (n.d.) |
| Commentaires YouTube (vocabulaire) | 8 / 1 / 1 (89 %) | 6 / 1 / 3 (86 %) | 6 / 1 / 3 (86 %) | 6 / 1 / 3 (86 %) | 8 / 1 / 1 (89 %) |
| Commentaires YouTube (ressenti négatif) | 5 / 0 / 5 (100 %) | 4 / 0 / 6 (100 %) | 5 / 0 / 5 (100 %) | 5 / 0 / 5 (100 %) | 5 / 0 / 5 (100 %) |
| **Croisement** | 9 / 0 / 1 (100 %) | 3 / 0 / 7 (100 %) | 3 / 0 / 7 (100 %) | 5 / 0 / 5 (100 %) | 9 / 0 / 1 (100 %) |

## Tendance par tendance

### après coup (2026-11)

| Tendance | Attendu | Google | GDELT courbe | YT courbe | GDELT articles | YT vocab. | YT négatif | Verdict | Score | Confiance | Couverture | Résultat |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Matcha | durable | +1 | +1 | +1 | +1 | +1 | 0 | durable | +0,54 | 1,00 | 1,00 | juste |
| Hojicha | durable | +1 | +1 | -1 | 0 | +1 | +1 | durable | +0,35 | 0,72 | 0,75 | juste |
| Hot honey | durable | +1 | +1 | +1 | 0 | 0 | 0 | à confirmer | +0,26 | 0,75 | 0,75 | à confirmer |
| Smash burger | durable | +1 | +1 | +1 | 0 | +1 | 0 | durable | +0,42 | 0,75 | 0,75 | juste |
| Yuzu | durable | +1 | 0 | 0 | 0 | +1 | +1 | durable | +0,38 | 0,50 | 0,50 | juste |
| Prime | buzz | -1 | -1 | -1 | 0 | +1 | 0 | buzz | -0,52 | 0,73 | 0,75 | juste |
| Grimace shake | buzz | -1 | -1 | +1 | 0 | -1 | -1 | buzz | -0,52 | 0,70 | 0,75 | juste |
| Crookie | buzz | -1 | -1 | -1 | 0 | -1 | -1 | buzz | -0,58 | 0,75 | 0,75 | juste |
| Lunchly | buzz | -1 | -1 | -1 | 0 | -1 | -1 | buzz | -0,54 | 0,75 | 0,75 | juste |
| Chamoy pickle | buzz | -1 | 0 | -1 | 0 | -1 | 0 | buzz | -0,38 | 0,55 | 0,55 | juste |

### au 2024-06

| Tendance | Attendu | Google | GDELT courbe | YT courbe | GDELT articles | YT vocab. | YT négatif | Verdict | Score | Confiance | Couverture | Résultat |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Matcha | durable | +1 | +1 | 0 | 0 | 0 | 0 | à confirmer | +0,31 | 0,50 | 0,50 | à confirmer |
| Hojicha | durable | +1 | 0 | -1 | 0 | +1 | +1 | à confirmer | +0,21 | 0,54 | 0,55 | à confirmer |
| Hot honey | durable | +1 | +1 | 0 | 0 | 0 | 0 | à confirmer | +0,24 | 0,50 | 0,50 | à confirmer |
| Smash burger | durable | +1 | +1 | +1 | 0 | +1 | 0 | durable | +0,31 | 0,75 | 0,75 | juste |
| Yuzu | durable | +1 | 0 | 0 | 0 | +1 | +1 | durable | +0,37 | 0,50 | 0,50 | juste |
| Prime | buzz | -1 | +1 | -1 | 0 | +1 | 0 | à confirmer | -0,14 | 0,47 | 0,75 | à confirmer |
| Grimace shake | buzz | -1 | -1 | 0 | 0 | -1 | -1 | buzz | -0,30 | 0,70 | 0,70 | juste |
| Crookie | buzz | 0 | +1 | 0 | 0 | -1 | -1 | à confirmer | +0,08 | 0,56 | 0,70 | à confirmer |
| Lunchly | buzz | 0 | 0 | 0 | 0 | 0 | 0 | à confirmer | +0,00 | 0,00 | 0,00 | à confirmer |
| Chamoy pickle | buzz | +1 | 0 | -1 | 0 | -1 | 0 | à confirmer | +0,11 | 0,44 | 0,55 | à confirmer |

### au 2024-12

| Tendance | Attendu | Google | GDELT courbe | YT courbe | GDELT articles | YT vocab. | YT négatif | Verdict | Score | Confiance | Couverture | Résultat |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Matcha | durable | +1 | +1 | 0 | 0 | 0 | 0 | à confirmer | +0,31 | 0,50 | 0,50 | à confirmer |
| Hojicha | durable | +1 | 0 | -1 | 0 | +1 | +1 | à confirmer | +0,21 | 0,54 | 0,55 | à confirmer |
| Hot honey | durable | +1 | +1 | 0 | 0 | 0 | 0 | à confirmer | +0,25 | 0,50 | 0,50 | à confirmer |
| Smash burger | durable | +1 | +1 | -1 | 0 | +1 | 0 | durable | +0,26 | 0,66 | 0,75 | juste |
| Yuzu | durable | +1 | 0 | 0 | 0 | +1 | +1 | durable | +0,37 | 0,50 | 0,50 | juste |
| Prime | buzz | -1 | +1 | -1 | 0 | +1 | 0 | à confirmer | -0,14 | 0,47 | 0,75 | à confirmer |
| Grimace shake | buzz | -1 | +1 | -1 | 0 | -1 | -1 | buzz | -0,29 | 0,60 | 0,75 | juste |
| Crookie | buzz | +1 | +1 | -1 | 0 | -1 | -1 | à confirmer | +0,15 | 0,56 | 0,75 | à confirmer |
| Lunchly | buzz | 0 | -1 | 0 | 0 | 0 | -1 | à confirmer | -0,10 | 0,40 | 0,40 | à confirmer |
| Chamoy pickle | buzz | -1 | 0 | -1 | 0 | -1 | 0 | à confirmer | -0,21 | 0,55 | 0,55 | à confirmer |

### au 2025-06

| Tendance | Attendu | Google | GDELT courbe | YT courbe | GDELT articles | YT vocab. | YT négatif | Verdict | Score | Confiance | Couverture | Résultat |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Matcha | durable | +1 | +1 | 0 | 0 | 0 | 0 | à confirmer | +0,31 | 0,50 | 0,50 | à confirmer |
| Hojicha | durable | +1 | 0 | -1 | 0 | +1 | +1 | à confirmer | +0,22 | 0,54 | 0,55 | à confirmer |
| Hot honey | durable | +1 | +1 | 0 | 0 | 0 | 0 | à confirmer | +0,25 | 0,50 | 0,50 | à confirmer |
| Smash burger | durable | +1 | +1 | -1 | 0 | +1 | 0 | durable | +0,27 | 0,66 | 0,75 | juste |
| Yuzu | durable | +1 | 0 | 0 | 0 | +1 | +1 | durable | +0,37 | 0,50 | 0,50 | juste |
| Prime | buzz | -1 | -1 | -1 | 0 | +1 | 0 | buzz | -0,52 | 0,73 | 0,75 | juste |
| Grimace shake | buzz | -1 | -1 | -1 | 0 | -1 | -1 | buzz | -0,49 | 0,75 | 0,75 | juste |
| Crookie | buzz | +1 | -1 | -1 | 0 | -1 | -1 | à confirmer | +0,00 | 0,38 | 0,75 | à confirmer |
| Lunchly | buzz | 0 | -1 | 0 | 0 | 0 | -1 | à confirmer | -0,10 | 0,40 | 0,40 | à confirmer |
| Chamoy pickle | buzz | -1 | 0 | -1 | 0 | -1 | 0 | buzz | -0,36 | 0,55 | 0,55 | juste |

### au 2025-12

| Tendance | Attendu | Google | GDELT courbe | YT courbe | GDELT articles | YT vocab. | YT négatif | Verdict | Score | Confiance | Couverture | Résultat |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Matcha | durable | +1 | +1 | +1 | 0 | +1 | 0 | durable | +0,38 | 0,75 | 0,75 | juste |
| Hojicha | durable | +1 | +1 | -1 | 0 | +1 | +1 | durable | +0,25 | 0,73 | 0,75 | juste |
| Hot honey | durable | +1 | +1 | 0 | 0 | 0 | 0 | à confirmer | +0,33 | 0,50 | 0,50 | à confirmer |
| Smash burger | durable | +1 | +1 | -1 | 0 | +1 | 0 | durable | +0,26 | 0,66 | 0,75 | juste |
| Yuzu | durable | +1 | 0 | 0 | 0 | +1 | +1 | durable | +0,38 | 0,50 | 0,50 | juste |
| Prime | buzz | -1 | -1 | -1 | 0 | +1 | 0 | buzz | -0,52 | 0,73 | 0,75 | juste |
| Grimace shake | buzz | -1 | -1 | -1 | 0 | -1 | -1 | buzz | -0,59 | 0,75 | 0,75 | juste |
| Crookie | buzz | -1 | -1 | -1 | 0 | -1 | -1 | buzz | -0,58 | 0,75 | 0,75 | juste |
| Lunchly | buzz | -1 | -1 | 0 | 0 | -1 | -1 | buzz | -0,50 | 0,70 | 0,70 | juste |
| Chamoy pickle | buzz | -1 | 0 | -1 | 0 | -1 | 0 | buzz | -0,36 | 0,55 | 0,55 | juste |

## Ablation : chaque source retirée tour à tour

La source retirée devient absente (elle garde son poids au dénominateur, comme une source qui ne sait pas). Case : verdicts justes / faux / à confirmer, et l'écart de verdicts justes par rapport au croisement complet.

| Source retirée | après coup (2026-11) | au 2024-06 | au 2024-12 | au 2025-06 | au 2025-12 |
|---|---|---|---|---|---|
| Recherches Google (courbe) | 3 / 0 / 7 (-6) | 0 / 0 / 10 (-3) | 0 / 0 / 10 (-3) | 1 / 0 / 9 (-4) | 2 / 0 / 8 (-7) |
| Presse mondiale (nombre d'articles) | 8 / 0 / 2 (-1) | 2 / 0 / 8 (-1) | 3 / 0 / 7 (=) | 4 / 0 / 6 (-1) | 6 / 0 / 4 (-3) |
| Commentaires YouTube (nombre) | 9 / 0 / 1 (=) | 3 / 0 / 7 (=) | 3 / 0 / 7 (=) | 5 / 0 / 5 (=) | 9 / 0 / 1 (=) |
| Presse mondiale (ce que disent les articles) | 9 / 0 / 1 (=) | 3 / 0 / 7 (=) | 3 / 0 / 7 (=) | 5 / 0 / 5 (=) | 9 / 0 / 1 (=) |
| Commentaires YouTube (vocabulaire) | 7 / 0 / 3 (-2) | 1 / 0 / 9 (-2) | 1 / 0 / 9 (-2) | 3 / 0 / 7 (-2) | 5 / 0 / 5 (-4) |
| Commentaires YouTube (ressenti négatif) | 9 / 0 / 1 (=) | 3 / 0 / 7 (=) | 3 / 0 / 7 (=) | 5 / 0 / 5 (=) | 8 / 0 / 2 (-1) |

Verdicts qui changent :

- après coup (2026-11), sans Recherches Google (courbe) : Hojicha, Yuzu de « durable » à « à confirmer » ; Prime, Grimace shake, Lunchly, Chamoy pickle de « buzz » à « à confirmer ».
- après coup (2026-11), sans Presse mondiale (nombre d'articles) : Smash burger de « durable » à « à confirmer ».
- après coup (2026-11), sans Commentaires YouTube (vocabulaire) : Smash burger, Yuzu de « durable » à « à confirmer ».
- au 2024-06, sans Recherches Google (courbe) : Smash burger, Yuzu de « durable » à « à confirmer » ; Grimace shake de « buzz » à « à confirmer ».
- au 2024-06, sans Presse mondiale (nombre d'articles) : Smash burger de « durable » à « à confirmer » ; Prime de « à confirmer » à « buzz » ; Grimace shake de « buzz » à « à confirmer ».
- au 2024-06, sans Commentaires YouTube (vocabulaire) : Smash burger, Yuzu de « durable » à « à confirmer ».
- au 2024-12, sans Recherches Google (courbe) : Smash burger, Yuzu de « durable » à « à confirmer » ; Grimace shake de « buzz » à « à confirmer ».
- au 2024-12, sans Presse mondiale (nombre d'articles) : Smash burger de « durable » à « à confirmer » ; Prime de « à confirmer » à « buzz ».
- au 2024-12, sans Commentaires YouTube (vocabulaire) : Smash burger, Yuzu de « durable » à « à confirmer ».
- au 2025-06, sans Recherches Google (courbe) : Smash burger, Yuzu de « durable » à « à confirmer » ; Prime, Grimace shake, Chamoy pickle de « buzz » à « à confirmer » ; Crookie de « à confirmer » à « buzz ».
- au 2025-06, sans Presse mondiale (nombre d'articles) : Smash burger de « durable » à « à confirmer ».
- au 2025-06, sans Commentaires YouTube (vocabulaire) : Smash burger, Yuzu de « durable » à « à confirmer ».
- au 2025-12, sans Recherches Google (courbe) : Matcha, Hojicha, Smash burger, Yuzu de « durable » à « à confirmer » ; Prime, Lunchly, Chamoy pickle de « buzz » à « à confirmer ».
- au 2025-12, sans Presse mondiale (nombre d'articles) : Matcha, Hojicha, Smash burger de « durable » à « à confirmer ».
- au 2025-12, sans Commentaires YouTube (vocabulaire) : Matcha, Hojicha, Smash burger, Yuzu de « durable » à « à confirmer ».
- au 2025-12, sans Commentaires YouTube (ressenti négatif) : Hojicha de « durable » à « à confirmer ».

## Sensibilité au seuil (pour information)

Le seuil du contrat reste 0,25. Case : justes / faux / à confirmer.

| Seuil | après coup (2026-11) | au 2024-06 | au 2024-12 | au 2025-06 | au 2025-12 |
|---|---|---|---|---|---|
| 0,15 | 9 / 0 / 1 | 4 / 0 / 6 | 5 / 0 / 5 | 6 / 0 / 4 | 9 / 0 / 1 |
| 0,25 | 9 / 0 / 1 | 3 / 0 / 7 | 3 / 0 / 7 | 5 / 0 / 5 | 9 / 0 / 1 |
| 0,35 | 9 / 0 / 1 | 1 / 0 / 9 | 1 / 0 / 9 | 4 / 0 / 6 | 7 / 0 / 3 |

## Limites

- 10 cas seulement, et ce sont ceux qui ont servi à régler les règles des sources : la réussite est flatteuse.
- Le contenu des articles GDELT ne se rejoue pas à une date passée : à chaque date de décision, la source rend 0 avec une confiance 0. Son poids (0,25) reste au dénominateur : les scores du rejeu sont plus proches de 0 et le croisement s'abstient plus souvent. C'est voulu (on ne sait pas ce que disaient les articles à cette date).
- Le résultat attendu est une hypothèse de l'équipe, pas une vérité mesurée.
- Une date de décision ne coupe que les données que chaque source sait dater ; les commentaires YouTube ont été choisis à la main en 2026 (les vidéos retenues le sont en connaissant la suite).

- `gdelt_content` n'avait lu, au moment de l'évaluation, que 1 tendance(s) sur 10 (son cache) : pour les autres, il compte comme une source absente. Relancer l'évaluation quand son cache est complet.