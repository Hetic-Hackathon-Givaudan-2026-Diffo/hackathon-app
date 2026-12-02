# Prévisions (phase, courbe, élan)

Brique « Courbes Google Trends et prévisions », partie 2 sur 2 (la partie 1 est `google-trends.md`).

**En une phrase** : pour chaque tendance, on lit la courbe hebdomadaire des recherches Google, on la range dans une des
familles d'Ayoub, on en tire sa phase de vie, et on prolonge la courbe de 6 mois avec une zone de confiance.

**Auteurs** : la méthode est d'**Ayoub** (`analyse.py`, dossier `hackathon-gdelt`, copie dans
`docs/data/pipeline/sources-equipe/ayoub/`). La règle « éclair » utilisée pour la phase d'émergence est de **Valentin**. La reprise dans le
pipeline (`ia/pipeline/forecasts.py`) date du 02/12/2026.

## 1. D'où viennent les données

Les mêmes exports que le signal Google Trends : `data/google_trends/<tendance>.csv`, une valeur de 0 à 100 par semaine,
de fin novembre 2021 à fin novembre 2026 (voir `google-trends.md`, section 1). Les semaines `partiel` sont ignorées. Sans
date de décision, on lit jusqu'à novembre 2026 ; avec une date de décision, jusqu'à ce mois inclus, jamais au-delà.

## 2. La méthode d'Ayoub, en mots simples

**Le classement en 5 familles.** Trois chiffres :

- le **pic** comparé au niveau habituel (la valeur médiane de la courbe) ;
- le **niveau actuel** (moyenne des 12 dernières semaines) comparé au pic (pris sur 4 semaines) ;
- l'**évolution sur un an** : moyenne des 52 dernières semaines comparée aux 52 d'avant (on ajoute 1 aux deux pour ne pas
  diviser par 0).

| Famille (libellé d'Ayoub) | Condition, dans l'ordre |
|---|---|
| Buzz retombé | pic au moins 8 fois au-dessus du niveau habituel, et niveau actuel sous 30 % du pic |
| Tendance montante | sinon, évolution sur un an d'au moins +25 % |
| Tendance forte, croissance qui ralentit | sinon, au moins +5 % |
| Tendance stable | sinon, au moins −8 % |
| Tendance installée qui s’essouffle | sinon (baisse de plus de 8 %) |

**La saison.** Ayoub calcule un profil moyen par semaine de l'année (par exemple, plus de recherches en été). Il ne s'en
sert que si ce profil explique bien la courbe (force d'au moins 0,4) et si ce n'est pas un buzz.

**La prévision à 6 mois.** Un modèle de lissage exponentiel (ETS) prolonge la courbe, sur le logarithme des valeurs (pour
qu'elle ne passe jamais sous 0). Deux versions sont essayées, « niveau sans tendance » et « tendance qui s'amortit » ; on
garde la meilleure selon un critère qui équilibre la justesse et la simplicité (AIC). Le modèle simule ensuite 2 000 avenirs
possibles en rejouant ses erreurs passées. La graine du hasard est fixée (42) : le résultat est le même à chaque lancement.

**Le réglage de la zone.** Ayoub fait 13 essais sur le passé (toutes les 6 semaines sur les 18 derniers mois) : si les vraies
valeurs sortent trop souvent de la zone à 80 %, la zone est élargie d'autant (facteur au moins égal à 1).

**Le test affiché.** On cache les 26 dernières semaines au modèle, on les prévoit, et on compare : l'**erreur moyenne** (en
points sur 100) et la **couverture** (part des vraies valeurs tombées dans la zone à 80 % ; idéalement autour de 0,8).

**Ce qui n'est pas repris** : la projection à 5 ans (un scénario, pas une prévision), le rapport PDF, les fiches et la page
HTML.

## 3. Ce que le pipeline ajoute

**La phase** (contrat, section 5) :

| Famille d'Ayoub | Phase |
|---|---|
| Tendance montante | croissance |
| Tendance forte, croissance qui ralentit | maturité |
| Tendance stable | maturité |
| Tendance installée qui s’essouffle | déclin |
| Buzz retombé | déclin |

Puis la phase devient **émergence**, quelle que soit la famille, dans deux cas :

- **sortie de zéro récente** : le premier mois dont la moyenne atteint 10 % du mois le plus haut date de moins de 12 mois
  avant le dernier mois lu ;
- **règle « éclair » de Valentin** : son classement de la même courbe, coupée au même mois, aboutit à la règle `eclair`
  (sommet de moins de 6 mois après une montée depuis moins de 30 % du sommet).

Le libellé (`label`) reste toujours celui d'Ayoub : la phase dit l'âge de la tendance, le libellé dit la forme de la courbe.

**La courbe** (`curve`) :

- `months` : les 12 derniers mois complets (`AAAA-MM`) ;
- `measured` : la moyenne des semaines de chaque mois, de 0 à 100 (l'échelle propre au produit) ;
- `forecast`, `low`, `high` : les 6 mois suivants. Pour chaque mois, on fait la moyenne, sur les semaines qui commencent
  dans ce mois, de la médiane, du 10e et du 90e centile hebdomadaires d'Ayoub. **Approximation** : la moyenne de centiles
  hebdomadaires donne une zone un peu plus large que la vraie zone de la moyenne du mois. La zone est donc prudente. Avec
  26 semaines de prévision, le 6e mois a au moins 3 semaines.
- Une prévision peut dépasser 100 : cela veut dire un nouveau record (100 est le record passé du produit).

**L'élan** (`momentum`, `elan` à l'écran) : le logarithme en base 2 de l'évolution sur un an d'Ayoub, borné entre −1 et +1.
Un doublement en un an donne +1, une division par deux donne −1, une courbe stable donne 0. Exemple : le hojicha gagne 36 %
en un an, son élan est de +0,44. `growth_yoy` est l'évolution elle-même (1,36 pour +36 %), arrondie comme chez Ayoub.

**Le test** (`backtest`) : `{"mae": erreur moyenne, "coverage80": couverture}`, le test d'Ayoub sur les 26 dernières semaines.

**Le mode rapide** (`fast=True`) : saute le réglage de la zone (facteur 1). Il sert aux rejeux à plusieurs dates. Il ne
change ni la phase, ni le libellé, ni l'élan, ni la prévision médiane, ni l'erreur du test : seulement la largeur de la
zone et la couverture.

**Deux garde-fous pour les dates passées.** Sur une courbe coupée juste après un saut depuis zéro, la méthode s'emballe :
le facteur d'élargissement montait à plus de 2 700 (Grimace shake en décembre 2023) et la zone à l'infini. Le pipeline
plafonne donc le facteur à 3 et toute prévision au double de la plus haute semaine déjà vue. Sur l'export complet, ces deux
garde-fous ne changent rien aux résultats d'Ayoub (son plus grand facteur est 1,31).

**Les cas sans prévision** : pas de fichier, moins de 2 ans de semaines, ou une courbe toujours à 0 (le Lunchly avant son
lancement). La phase est alors « émergence », le libellé le dit (« Aucune recherche mesurable »…), la courbe est vide et le
test vaut `null`.

## 4. Résultats (données jusqu'à novembre 2026)

| Tendance | Phase | Libellé d'Ayoub | Évolution sur un an | Élan | Erreur du test | Couverture |
|---|---|---|---|---|---|---|
| Matcha | maturité | Tendance forte, croissance qui ralentit | +14 % | +0,19 | 12,8 | 0,81 |
| Hojicha | croissance | Tendance montante | +36 % | +0,44 | 14,4 | 0,73 |
| Hot honey | croissance | Tendance montante | +39 % | +0,47 | 17,9 | 0,62 |
| Smash burger | maturité | Tendance forte, croissance qui ralentit | +16 % | +0,21 | 12,6 | 0,38 |
| Yuzu | déclin | Tendance installée qui s’essouffle | −14 % | −0,22 | 6,5 | 1,00 |
| Prime | déclin | Buzz retombé | −4 % | −0,06 | 3,4 | 1,00 |
| Grimace shake | déclin | Buzz retombé | −24 % | −0,40 | 0,3 | 1,00 |
| Crookie | déclin | Buzz retombé | −29 % | −0,49 | 1,6 | 1,00 |
| Lunchly | déclin | Buzz retombé | −53 % | −1,00 | 0,6 | 0,73 |
| Chamoy pickle | déclin | Buzz retombé | −30 % | −0,52 | 1,0 | 1,00 |

**Conforme à Ayoub** : les 10 classements et tous les chiffres de son fichier `classement_sortie.csv` (date du pic, pic
sur habituel, évolution, niveau actuel, prévision à 6 mois et ses bornes, erreur et couverture du test) sont retrouvés à
l'identique. Aucune tendance n'est en émergence en novembre 2026.

## 5. Au moment de décider (rejeu)

Phase (et libellé d'Ayoub quand il éclaire la phase), calculée sans voir la suite :

| Tendance | déc. 2023 | juin 2024 | déc. 2024 | juin 2025 | déc. 2025 |
|---|---|---|---|---|---|
| Matcha | croissance | maturité | croissance | croissance | croissance |
| Hojicha | maturité | croissance | croissance | croissance | croissance |
| Hot honey | croissance | croissance | croissance | croissance | croissance |
| Smash burger | croissance | croissance | croissance | croissance | croissance |
| Yuzu | croissance | maturité | maturité | déclin | déclin |
| Prime | croissance | déclin | déclin | déclin | déclin (buzz retombé) |
| Grimace shake | émergence (buzz retombé) | déclin (buzz retombé) | déclin | déclin | déclin |
| Crookie | maturité (stable) | émergence (montante) | émergence (buzz retombé) | maturité (stable) | déclin (buzz retombé) |
| Lunchly | émergence (aucune recherche) | émergence (aucune recherche) | émergence (montante) | émergence (buzz retombé) | déclin (buzz retombé) |
| Chamoy pickle | croissance | maturité (stable) | déclin (buzz retombé) | déclin | déclin |

Comme pour le signal Google Trends, un buzz peut avoir l'air d'une tendance tant que son pic est récent (Prime fin 2023,
chamoy pickle fin 2023). La phase « émergence » repère bien les nouveaux venus (Grimace shake fin 2023, crookie en 2024,
Lunchly en 2024 et 2025).

## 6. Limites

- **Une seule source** : la courbe Google Trends ; la phase ne dit rien du contenu (ce que disent les gens).
- **Échelle propre à chaque produit**, fixée par Google sur toute la période exportée : même coupée à une date passée, la
  courbe garde une trace du futur (voir `google-trends.md`, section 7).
- **Le test est un peu flatteur** : comme chez Ayoub, le profil de saison est calculé sur toute la courbe, y compris les 6
  mois cachés au test.
- **La zone est parfois trop étroite** : pour le smash burger, seules 38 % des vraies valeurs tombent dans la zone à 80 %.
- **Juste après un saut depuis zéro**, le modèle sur le logarithme prévoit mal (les garde-fous évitent l'infini, pas
  l'erreur) : en décembre 2023, le test du Grimace shake se trompe de 191 points en moyenne.
- **Phase et libellé peuvent sembler se contredire** : « émergence » avec « Buzz retombé » (Grimace shake en décembre 2023)
  veut dire un produit apparu il y a moins d'un an et déjà retombé.
- **Élan d'un nouveau venu** : comparé à une année à 0, il vaut +1 par construction (Lunchly en juin 2025).
- **La courbe mensuelle de prévision** est une approximation (section 3).

## 7. Lancer et vérifier

Depuis `ia/` (environ 4 secondes pour les 10 tendances, moins d'une seconde en mode rapide) :

```
../.venv/bin/python -m pipeline.forecasts                     # à fin novembre 2026
../.venv/bin/python -m pipeline.forecasts --cutoff 2024-06 --fast
../.venv/bin/python -m pytest tests/test_forecasts.py
```

Les tests vérifient, à partir du contrat : une prévision par tendance, une phase parmi les quatre, la correspondance entre
famille et phase, 12 mois mesurés de 0 à 100 puis 6 mois prévus, bas ≤ prévision ≤ haut, un élan entre −1 et +1, le même
résultat à chaque lancement ; qu'avec une date de décision, changer les semaines d'après ne change rien ; et que les
classements et les tests sont ceux du fichier d'Ayoub.
