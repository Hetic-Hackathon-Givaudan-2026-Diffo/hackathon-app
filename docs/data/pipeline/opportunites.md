# Les opportunités (pipeline 2)

Brique du pipeline G18, contrat section 6. Elle part des tendances jugées par le croisement (durable, à confirmer,
buzz) et en tire des **produits à proposer aux clients**, chacun noté sur 100. Ce sont les produits de l'étagère et
de la fiche produit de l'écran.

Auteur d'origine : les quatre critères et leurs poids viennent du prototype TrendLab de Flora (Product) ; le
catalogue, la proposition par l'IA et les formules ont été écrits par Claude le 02/12/2026, à la demande de
Juan-Salvador.

## En bref

1. Pour chaque tendance, on regarde le verdict : **durable** donne 2 produits, **à confirmer** 1, **buzz** aucun.
2. L'IA locale (qwen3:8b) **écrit** chaque produit : nom, labo, sous-catégorie, arômes, 4 ingrédients, ce qui le
   distingue, 3 actions, délai. Le code vérifie chaque champ.
3. Le code **calcule** la note : 4 critères sur 100, puis le score. L'IA ne donne jamais un chiffre.

```
tendances jugées (sorties/cross/verdicts.json)
   -> pour chaque tendance : un extrait du catalogue, la consigne, l'IA propose, le code vérifie
   -> le code note chaque produit (4 critères, score)
   -> sorties/opportunities/products.json (du meilleur score au moins bon)
```

Lancer (depuis `ia/`) : `../.venv/bin/python -m pipeline.opportunities`. Si `sorties/cross/verdicts.json` n'existe
pas encore, la brique prend des **tendances d'essai** (`pipeline/opportunities/fixtures.py` : hojicha, hot honey et
matcha durables, yuzu à confirmer, crookie buzz), aux chiffres écrits à la main d'après les premiers résultats de
l'équipe. Le fichier `sorties/opportunities/run_info.json` dit d'où venaient les tendances.

## Le catalogue d'arômes (simulé)

`data/catalogue_aromes.json` : **80 arômes**, marqué `"simule": true`. Noms d'arômes réels (fruits, agrumes, fleurs,
épices, thés, produits laitiers, notes sucrées, fruits à coque, salé, viandes), mais **codes, couleurs et labos
inventés**. Ce n'est pas le catalogue de Givaudan, que nous n'avons pas.

Pourquoi un catalogue fictif : le critère « potentiel Givaudan » et l'étiquette « Sur étagère » ou « Nouvel arôme »
ont besoin de savoir si un arôme existe déjà. Sans catalogue, on ne pourrait rien dire.

| Champ | Sens |
|---|---|
| `code` | `AR-XXX-0000` : XXX = la famille (AGR agrumes, FRU fruits, FLE fleurs et plantes, EPI épices et piments, THE thés et cafés, LAI produits laitiers, SUC notes sucrées, COQ fruits à coque et graines, UMA salé et umami, VIA viandes et poissons), numéro inventé |
| `name` | le nom de l'arôme, en français |
| `family` | la famille, en clair |
| `color` | une couleur pastel (ni vert ni orange vifs, réservés aux verdicts à l'écran) |
| `labs` | les labos qui utilisent déjà cet arôme (ids de `contract.LABS`) |
| `in_catalogue` | toujours vrai dans ce fichier |

Arômes par labo : Boissons 38, Sucré 36, Produits laitiers et fromages 30, Salé et culinaire 30, Snacks 24,
Compléments et nutraceutiques 14, Alimentation animale 11 (un arôme peut servir à plusieurs labos).

**Des manques voulus** : le matcha, le zeste de yuzu, le miel et les piments existent ; le **hojicha** et un mélange
**miel pimenté** n'existent pas. Un produit qui en a besoin demande donc un **nouvel arôme** (code vide), comme le
prévoit le contrat.

Pour garder la consigne courte, l'IA ne voit pas tout le catalogue : `catalogue.py` choisit **au plus 40 arômes**
(60 au maximum) par tendance, seulement des arômes liés à la tendance : un mot-clé dans le nom (3 points, par exemple
« miel » ou « piment » pour le hot honey) et une famille proche (1 point). D'abord les 3 meilleurs de chaque labo, puis
les autres, du plus proche au moins proche. Les mots-clés et familles de chaque tendance sont écrits à la main dans
`TREND_HINTS` (une tendance inconnue prend les mots de son nom).

## Ce que fait l'IA, et ce qu'elle ne fait pas

L'IA **écrit des mots** ; le code **calcule les chiffres** et **vérifie tout**.

| L'IA fait | L'IA ne fait pas |
|---|---|
| propose un produit réaliste : nom, labo, sous-catégorie, 2 ou 3 arômes, 4 ingrédients, ce qui le distingue, 3 actions, délai | donner une note, un score, un pourcentage |
| choisit les arômes dans l'extrait du catalogue, ou demande un nouvel arôme | inventer un code d'arôme (le code le refuse) |
| écrit en français | décider combien de produits par tendance (c'est le verdict) |

Ce que reçoit l'IA (un appel par produit) : le nom de la tendance, son verdict, sa phase, 2 ou 3 raisons tirées de
« Pourquoi ce verdict », les 7 labos et leurs sous-catégories, les délais permis, l'extrait du catalogue (avec les
labos qui utilisent déjà chaque arôme), si l'arôme de la tendance existe au catalogue, les **labos conseillés** et
les produits déjà proposés pour cette tendance (pour que le suivant soit différent). Les **3 labos conseillés** sont
calculés par le code : ce sont les labos qui utilisent déjà le plus les arômes liés à la tendance (pour le hot honey,
Salé et culinaire, Snacks puis Sucré, où sont les piments et le miel). L'IA choisit le labo **parmi ces 3** : sans
cette limite, elle mettait le hot honey dans un yaourt ou un thé glacé.

La consigne (`pipeline/prompts/propose_products.md`, en anglais) demande :

- un produit qu'un fabricant pourrait mettre en rayon, avec un format clair (boisson, yaourt, biscuit, sauce...),
  là où la tendance est la plus crédible aujourd'hui, dans un des labos conseillés (une tendance salée ou piquante va
  vers le salé, les sauces ou les snacks, pas vers les yaourts ni les thés) ;
- l'arôme de la tendance en premier, puis des arômes qui vont avec, pris de préférence parmi ceux du labo choisi ;
  jamais deux thés, deux cafés ou deux chocolats (le code le vérifie aussi) ; un nom qui correspond aux arômes ;
- 4 vrais ingrédients de la recette, écrits comme sur une étiquette, dont au moins un qui nomme la tendance,
  jamais le produit lui-même ;
- une phrase de différence avec les produits habituels du rayon, sans chiffre, sans marque, sans allégation santé ;
- 3 actions pour l'équipe, dans l'ordre : qualifier, faire le brief, préparer un échantillon ou un test ;
- un délai réaliste : un nouvel arôme demande au moins 6 à 12 mois ;
- un produit grand public pour une tendance durable, un petit essai pour une tendance à confirmer ;
- du français simple et correct, sans tiret cadratin, sans emoji.

La consigne ne cite **aucun exemple lié à nos tendances** : le modèle recopie les exemples qu'on lui donne (avec un
exemple de chips, il proposait des chips pour toutes les tendances ; avec « miel et piment » cité pour le hot honey,
il mettait du miel et du piment partout). Ce qui est propre à une tendance passe par le message de la tendance
(pour le hot honey : « miel + piment », que le code tire de ses mots-clés), et la ligne « mots de la tendance »
dit quels mots doivent se lire dans un ingrédient et dans le nom ou les arômes (« hojicha » ; pour le hot honey,
« hot honey », « miel pimenté » ou « miel » + « piment »).

**Ce que le code vérifie** avant d'accepter une réponse :

- le labo est l'un des labos conseillés, la sous-catégorie est un thème de ce labo ;
- la sous-catégorie va avec le produit, dans les deux sens : un produit rangé en « Yaourts » parle de yaourt dans son
  nom ou ses ingrédients, et un produit qui s'appelle « Yaourt... » est rangé en « Yaourts » (de même pour les chips,
  biscuits, sauces, sodas, crèmes glacées, croquettes...) ;
- chaque code d'arôme existe au catalogue (un code vide = nouvel arôme ; un « nouvel arôme » qui porte le nom exact
  d'un arôme du catalogue est remplacé par celui-ci) ; jamais deux thés ou cafés, ni deux chocolats ; chaque arôme du
  catalogue se retrouve dans le nom ou les ingrédients (un produit qui annonce la menthe mais liste du thym est refusé) ;
- le produit porte bien la tendance : un nouvel arôme, ou le nom de la tendance dans le nom du produit ou de ses arômes
  (pour le hot honey, un miel **et** un piment), et un de ses ingrédients la nomme ;
- exactement 4 ingrédients et 3 actions, sans doublon ; le délai est l'un des 4 permis, et pas « 1 à 2 mois » ni
  « 3 à 6 mois » s'il faut un nouvel arôme ; le nom fait au plus 40 caractères ;
- pas de tiret cadratin ni demi-cadratin, pas d'emoji, pas de mots anglais courants (« the », « with »...), pas
  d'identifiant interne de labo (« labo-sucre ») dans un texte ;
- le second produit d'une tendance n'a ni le même nom, ni le même labo et la même sous-catégorie que le premier.

Le modèle ne peut choisir que parmi les labos conseillés et leurs sous-catégories : sa réponse suit un schéma qui ne
lui laisse pas d'autre choix (sans cela, il rangeait un yaourt dans le labo Sucré).

**Deux produits d'une même tendance vont dans deux labos différents** : pour le second, le labo du premier est retiré
des labos conseillés (le modèle ne peut pas le choisir), et le suivant dans le classement entre dans les 3.

**Deux essais, puis un repli** : le modèle est réglé au plus stable (température 0), donc lui reposer la même question
donne la même réponse. Le second essai lui montre donc sa réponse refusée et la raison du refus (« la sous-catégorie
n'est pas un thème de ce labo »...), pour qu'il la corrige. Si la réponse est refusée deux fois (ou si le modèle ne
répond pas), le code construit une **piste de repli** : nom « Piste Hojicha (laitiers) », dans le premier labo
conseillé encore libre ; l'arôme de la tendance en premier (celui du catalogue s'il existe, sinon un arôme à
développer, et alors un délai de 6 à 12 mois), puis l'arôme le plus proche du labo dans une autre famille ;
ingrédients de base du labo ; actions de qualification. Elle porte `fallback: true` et `written_by_ai: false` : elle
n'est pas écrite par l'IA, et elle dit qu'elle est à préciser par l'équipe. Elle est notée comme les autres.

## La note : quatre critères calculés par le code

Chaque critère va de 0 à 100 (borné), et ne baisse jamais quand ce qu'il mesure s'améliore (monotone). Chaque produit
porte une phrase par critère qui explique son chiffre (`criteria_notes`). Les poids sont ceux de l'écran.

**Score = arrondi de (0,30 × dynamique + 0,20 × diversité + 0,25 × crédibilité + 0,25 × potentiel)**, arrondi
comme l'écran (à l'entier le plus proche, 0,5 vers le haut).

### 1. Dynamique des signaux (30 %)

Les prévisions donnent l'**élan** (de −1 à +1) et la **croissance sur un an** (`growth_yoy` : 1,0 = stable,
1,36 = +36 %).

- élan borné : m = élan, ramené entre −1 et +1 ;
- croissance : g = (croissance sur un an − 1) / 0,5, ramenée entre −1 et +1 (+50 % en un an compte en plein) ;
- bonus de phase : émergence +5, croissance +10, maturité 0, déclin −15.

**Dynamique = 50 + 25 × m + 15 × g + bonus**, ramenée entre 0 et 100. Le maximum (100) est atteint par une tendance
en croissance, élan +1, +50 % en un an ou plus.

### 2. Diversité des sources (20 %)

On prend les sources **qui ont des données** (confiance > 0) dans « Pourquoi ce verdict ». Une source « va dans le
sens » d'un produit quand sa valeur est +1 (signe de tendance durable) : c'est le sens du verdict pour une tendance
durable, et c'est le pari du produit pour une tendance à confirmer (pour un buzz, ce serait −1, mais un buzz ne donne
pas de produit).

- part = sources qui vont dans le sens / sources qui ont des données (0 s'il n'y en a aucune) ;
- bonus de familles = 15 si au moins une source de chaque famille (courbes et contenus) va dans le sens, sinon 0.

**Diversité = 85 × part + bonus de familles**, ramenée entre 0 et 100.

### 3. Crédibilité des signaux (25 %)

C'est la **confiance du verdict** du croisement : accord entre les sources multiplié par la couverture (la part du
poids des sources qui ont des données).

**Crédibilité = 100 × confiance**, ramenée entre 0 et 100, **multipliée par 0,6 si la tendance n'est que « à confirmer »** (correction du 02/12 : sur le premier passage réel, un produit au miel pimenté sortait n° 1 alors que la tendance hot honey restait à confirmer ; ses sources s'accordaient, mais le verdict, lui, n'était pas tranché).

### 4. Potentiel Givaudan (25 %)

On regarde les arômes du produit :

- part au catalogue = arômes déjà au catalogue / nombre d'arômes ;
- part du labo = arômes au catalogue **et** déjà utilisés par le labo du produit / nombre d'arômes.

**Potentiel = 30 + 50 × part au catalogue + 20 × part du labo**, entre 30 (que des arômes à développer) et 100 (que
des arômes du catalogue, tous déjà utilisés par ce labo). Passer un arôme de « à développer » à « au catalogue » ne
fait jamais baisser la note.

### Un exemple

Tendance d'essai **hojicha** (durable, croissance, élan +0,36, +36 % sur un an, confiance 92 %, 4 sources sur 6 vont
dans le sens, dans les deux familles). Produit : « Latte glacé au hojicha », labo Produits laitiers et fromages, avec
un nouvel arôme hojicha et le caramel au beurre salé (au catalogue, déjà utilisé par ce labo).

| Critère | Calcul | Note |
|---|---|---|
| Dynamique | 50 + 25 × 0,36 + 15 × 0,72 + 10 = 79,8 | 80 |
| Diversité | 85 × 4/6 + 15 = 71,7 | 72 |
| Crédibilité | 100 × 0,917 = 91,7 | 92 |
| Potentiel | 30 + 50 × 1/2 + 20 × 1/2 = 65 | 65 |
| **Score** | 0,30 × 80 + 0,20 × 72 + 0,25 × 92 + 0,25 × 65 = 77,65 | **78** |

Repères vérifiés par les tests : une tendance durable qui monte, bien couverte, avec des arômes du catalogue, tombe
autour de 70 à 85 ; une tendance à confirmer, autour de 45 à 65 (yuzu d'essai avec deux agrumes du catalogue : 62).

## Ce que la brique produit

`sorties/opportunities/products.json` : une liste de `ScoredProduct` (`contract.py`), du meilleur score au moins
bon :

- `id` : identifiant tiré du nom, sans accents ni petits mots (« Latte glacé au hojicha » donne
  `latte-glace-hojicha`), rendu unique ;
- `idea` : le produit (`ProductIdea`) avec ses arômes (`Flavor` : nom, code, au catalogue ou non, couleur) ;
- `criteria` : les 4 notes dans l'ordre de l'écran ; `score` ; `criteria_notes` : une phrase par critère.

La brique « export et écran » en tire les produits de l'écran.

## Réglages

Tous dans le code, en tête de fichier : `scorer.py` (coefficients des 4 formules), `catalogue.py` (taille de
l'extrait, mots-clés par tendance), `proposer.py` (longueurs permises, piste de repli). Les poids des critères et le
nombre de produits par verdict sont dans `contract.py` (`CRITERIA`, `PRODUCTS_PER_VERDICT`).

## Limites

- **Catalogue fictif** : les noms d'arômes sont réels, le reste est inventé. Le « potentiel Givaudan » dit seulement
  si les arômes sont dans ce catalogue d'essai, pas ce que Givaudan sait vraiment faire.
- **Les produits sont simulés** : ce sont des idées écrites par une IA à partir de tendances réelles, pas des produits
  testés. À l'écran, tout texte écrit par l'IA porte la mention **« Rédigé par une IA »** (contrat section 7), et la
  piste de repli n'est pas écrite par l'IA.
- **Le modèle n'est pas reproductible** d'une fois sur l'autre (même réglé au plus stable) : la première réponse
  valide est **figée dans le cache** (`cache/opportunities/propose/`). Relancer donne les mêmes produits ; pour en
  obtenir d'autres, vider ce dossier (ou changer la consigne).
- **Le modèle peut se tromper sur le goût** : le code vérifie la forme (codes, labos, nombres, délais), pas que les
  associations d'arômes soient bonnes. Un produit doit être relu par l'équipe avant d'être montré comme une piste.
- **Les notes dépendent des tendances jugées** : tant que le croisement n'a pas écrit `sorties/cross/verdicts.json`,
  la brique tourne sur des tendances d'essai aux chiffres écrits à la main. Un chiffre manquant dans un verdict
  (élan ou croissance absents) compte comme neutre (élan 0, croissance stable, confiance 0) : il ne gonfle jamais une
  note.
- **Le modèle reste un petit modèle** (8 milliards de paramètres) : sur les tendances d'essai, ses phrases de
  différence sont souvent banales (« Les yaourts restent classiques : ... ») et ses actions se ressemblent d'un produit
  à l'autre. Les contrôles du code écartent les erreurs de forme et les incohérences les plus nettes ; le goût et le
  style restent à relire.
- Les seuils des formules (50, 25, 15, bonus de phase, 85 et 15, 30, 50 et 20) sont des choix raisonnés, pas appris sur
  des données : ils sont réglés pour que les repères ci-dessus tiennent, et peuvent être revus avec Data.

## Tests

`ia/tests/test_opportunities.py` (lancer depuis `ia/` : `../.venv/bin/python -m pytest tests/test_opportunities.py`),
l'IA y est remplacée par de fausses réponses :

- le catalogue : environ 80 arômes, codes au bon format, 7 labos couverts, couleurs pastel, hojicha et miel pimenté
  absents ; l'extrait ne garde que des arômes liés à la tendance ;
- les réponses de l'IA : une bonne réponse donne un produit valide ; 19 sortes de mauvaises réponses sont refusées
  (dont un produit qui ne porte pas la tendance, deux thés dans un produit, une boisson lactée rangée en yaourt,
  un yaourt rangé en desserts,
  un arôme absent de la recette, un identifiant de labo dans une action, un hot honey sans piment, un hot honey en
  yaourt) ; la consigne cite les labos conseillés, et le schéma de réponse
  n'offre que leurs sous-catégories ;
- les essais : le second produit d'une tendance ne peut pas reprendre le labo du premier ; le second essai montre à
  l'IA sa réponse refusée et la raison ;
- le repli : une réponse invalide deux fois donne une piste de repli (et rien n'est mis en cache) ; un modèle arrêté
  aussi ;
- les notes : chaque critère reste entre 0 et 100, même pour des entrées extrêmes ; le score est la somme pondérée ;
  plus de confiance ne baisse jamais la crédibilité ; plus d'arômes au catalogue ne baisse jamais le potentiel ;
  la dynamique et la diversité sont monotones ; les repères de score tiennent ;
- le lancement : 2 produits par tendance durable, 1 par tendance à confirmer, 0 par buzz ; identifiants uniques ;
  produits triés par score.
