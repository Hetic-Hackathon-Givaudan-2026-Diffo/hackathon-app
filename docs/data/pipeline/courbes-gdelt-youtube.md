# Courbes GDELT et YouTube

Brique du pipeline G18 (contrat, section 8). Elle regarde deux courbes d'attention et en tire, pour chacune des
10 tendances, un avis simple : **+1** (signe de tendance durable), **-1** (signe de buzz) ou **0** (on ne peut pas
savoir).

- **Auteur d'origine des règles et des données : Jae-heun Lee** (Data). Ses notebooks sont copiés dans
  `docs/data/pipeline/sources-equipe/jaeheun/` : `gdelt_articles_analysis.code.txt` et `yt_comment_curve_analysis.code.txt`.
- Reprise dans le pipeline le 02/12/2026 : les règles sont recopiées à l'identique ; un seul changement, décidé en
  équipe, sur la courbe de presse (la « part de la presse », plus bas).
- Fichiers : `ia/pipeline/signals/gdelt_curve.py`, `ia/pipeline/signals/youtube_curve.py`, leurs tests
  `ia/tests/test_gdelt_curve.py` et `ia/tests/test_youtube_curve.py`, et cette page.

## Ce que mesure chaque courbe

| Courbe | Ce qu'on compte, chaque mois | D'où ça vient | Poids dans le verdict |
|---|---|---|---|
| Presse mondiale (GDELT) | les articles de presse qui citent le produit dans leur titre ou leur adresse | GDELT, une base qui recense la presse du monde entier, interrogée par Jae-heun avec Google BigQuery, depuis janvier 2022 (`data/gdelt/gdelt_raw.csv`) | 0,20 |
| Commentaires YouTube | les commentaires laissés sous 3 à 5 vidéos par produit | l'API YouTube, collecte de Jae-heun (`data/youtube_raw/`) | 0,05 |

Les deux courbes vont dans la famille « attention » : elles disent combien on parle du produit, pas ce qu'on en dit.

Les données vont jusqu'à fin novembre 2026. **Décembre 2026 n'est jamais lu** : le mois n'est pas fini, il aurait
l'air d'une chute (Jae-heun retire lui aussi le mois en cours).

Yuzu n'a pas de données GDELT (il n'était pas dans la requête de Jae-heun) : la courbe de presse répond « pas de
données GDELT pour ce produit », avec une valeur et une confiance à 0.

## La courbe de presse (GDELT) : les règles de Jae-heun

Le « niveau normal » d'une période, c'est la **médiane** : la valeur du milieu quand on range les mois du plus petit au
plus grand. Un seul mois énorme ne la fausse pas, contrairement à la moyenne.

On compare « maintenant » (les 6 derniers mois) et « avant » (les 12 mois d'avant). On pose les questions **dans
l'ordre** et on s'arrête au premier « oui » :

1. **Presque aucun article, et pas régulier ?** Jamais 10 articles dans un mois, et des articles moins de 9 mois sur
   12 : **0**, trop peu pour juger (règle `trop_peu`).
2. **Ça monte en ce moment ?** Le niveau des 6 derniers mois vaut au moins 1,5 fois celui des 12 mois d'avant, avec au
   moins 5 articles par mois : **+1** (`croissance`).
3. **Ça a grandi depuis le début ?** Le niveau des 12 derniers mois vaut au moins 1,5 fois celui des 12 premiers mois
   (2022), avec au moins 5 articles par mois : **+1** (`croissance_longue`).
4. **C'est installé ?** Des articles au moins 9 mois sur 12, un niveau qui n'a pas fondu de plus de moitié, et pas de
   vieux pic 10 fois plus haut qu'aujourd'hui (sinon, les articles d'aujourd'hui ne sont que les restes d'un buzz) :
   **+1** (`installee`).
5. **Il y a eu un gros pic ?** Un mois au moins 5 fois plus haut que le niveau normal de toute la courbe : **-1**,
   buzz (`retombee`).
6. **Sinon** : **0**, rien de net (`incertain`).

Il faut au moins 18 mois de données pour comparer ; sinon : **0** (`historique_court`).

Les réglages sont ceux de Jae-heun, inchangés :

| Réglage | Valeur | En clair |
|---|---|---|
| `MIN_VOLUME` | 5 | 5 articles par mois, c'est déjà un vrai signal (la presse parle peu de ces produits) |
| `TREND_GROWTH` | 1,5 | pour dire « ça monte », il faut au moins +50 % |
| `SPIKE_RATIO` | 5 | pour dire « buzz », il faut un mois 5 fois au-dessus de la normale |
| `ACTIVE_SHARE` | 0,75 | pour dire « installé », il faut des articles 9 mois sur 12 |
| `MAX_PEAK_VS_NOW` | 10 | un vieux pic 10 fois plus haut qu'aujourd'hui : ce qui reste n'est qu'une traîne de buzz |

Correspondance avec les notes de Jae-heun : son 1 (tendance) devient +1, son 0 (buzz) devient -1, son -1 (on ne peut
pas savoir) devient 0.

### Le changement de l'équipe : la part de la presse

Le nombre d'articles que GDELT suit change beaucoup d'un mois à l'autre : 8,4 millions par mois en 2022, 11,8 millions
en 2023, 9 millions en 2026, et seulement 4,7 millions en juin 2025 (un trou dans la collecte de GDELT). Un produit peut
donc « monter » ou « baisser » en nombre d'articles sans que la presse en parle plus ou moins.

Décision de l'équipe : pour comparer des niveaux (ça monte, ça fond, il y a eu un pic), on prend la **part de la
presse** : les articles qui citent le produit divisés par tous les articles suivis par GDELT ce mois-là (exprimée en
articles pour 10 millions). Les seuils de volume restent en **nombre brut** d'articles : « au moins 5 articles par
mois », « au moins 10 une fois », « des articles 9 mois sur 12 ». Une part forte calculée sur 2 articles ne prouve rien.

Effet du changement :

- **Après coup et aux 4 dates de décision, aucun verdict ne change** entre la part de la presse et le nombre brut. Seule
  la règle qui répond change deux fois, avec la même valeur : le hojicha aujourd'hui (`croissance` au lieu de
  `croissance_longue`) et le smash burger en juin 2025 (même chose).
- **En rejouant tous les mois de juin 2023 à novembre 2026** (42 dates, 9 produits : 378 cas), 10 cas changent de
  valeur :
  - 6 cas sont un seul épisode : le matcha de septembre 2023 à février 2024. GDELT a élargi ses sources au printemps
    2023 (de 8 à 12 millions d'articles par mois) ; le matcha garde le même nombre d'articles, donc sa part baisse de
    plus de moitié. Avec la part, la règle dit « rien de net » puis « buzz » ; avec le nombre brut, « installé ».
  - le Prime en novembre 2023 et en mars 2025, et le crookie en janvier 2025 : la part dit « buzz », le nombre brut
    disait « tendance ».
  - le Prime en octobre 2026 : la part dit « tendance » (une hausse de 1,50 fois, pile sur le seuil, parce que GDELT
    suivait moins d'articles en 2026), le nombre brut disait « buzz ».
  - Face à l'hypothèse de l'équipe (`expected`), la part a raison dans 3 cas, le nombre brut dans 7 (dont les 6 du
    matcha).
- **On garde la part de la presse**, comme décidé : elle corrige les trous de collecte (juin 2025), que le nombre brut
  lit comme une chute. Mais elle prend un élargissement des sources de GDELT pour une baisse d'intérêt (matcha fin
  2023). Piste pour l'équipe, non faite : diviser par le volume de GDELT lissé sur 12 mois plutôt que par celui du mois.
- Pour la transparence, chaque signal garde aussi l'avis en nombre brut (`measures.raw_variant`) ; quand les deux
  diffèrent, une phrase le dit dans les raisons.

## La courbe des commentaires YouTube : les règles de Jae-heun

On compte les commentaires par mois, depuis le premier mois où il y en a, en mettant 0 pour les mois sans
commentaire. Mêmes périodes que la presse (6 derniers mois contre les 12 d'avant), mêmes médianes. Dans l'ordre :

1. Moins de 18 mois entre le premier commentaire et le dernier mois lu : **0** (`historique_court`).
2. **Jamais 100 commentaires dans un mois** : **0**, trop peu pour juger (`trop_peu`).
3. **Ça monte** : le niveau des 6 derniers mois vaut au moins 1,5 fois celui des 12 mois d'avant, avec au moins 50
   commentaires par mois : **+1** (`croissance`).
4. **Un gros pic** : un mois au moins 5 fois au-dessus du niveau normal, sans hausse durable : **-1**, buzz
   (`retombee`).
5. Sinon : **0**, rien de net (`incertain`).

Réglages de Jae-heun, inchangés : 6 et 12 mois, hausse de 1,5 fois, pic de 5 fois, 50 commentaires par mois.

**Prudence** : les commentaires viennent de 3 à 5 vidéos par produit, choisies à la main par Jae-heun parmi les 10
vidéos en anglais les plus commentées. Une seule vidéo virale fait un énorme pic (68 271 commentaires en juillet 2023
pour le Grimace shake, 11 088 en juin 2026 pour le smash burger). Et les dates des commentaires suivent la sortie des
vidéos : une vidéo publiée en 2026 ne dit rien de 2024. Chaque signal YouTube le rappelle dans ses raisons, et sa
confiance ne dépasse jamais 0,8.

## Ce que rend la brique

Pour chaque tendance et chaque courbe, un signal (contrat, section 3) :

- `value` : +1, -1 ou 0, et `rule` : le nom de la règle qui a répondu (voir plus haut).
- `reasons` : une phrase en français avec les chiffres, par exemple « La presse en parle bien plus qu'au début : 395
  articles par mois sur les 12 derniers mois contre 209 en 2022 (part de la presse multipliée par 1,9). »
- `confidence`, de 0 à 1, calculée ainsi :
  - **Presse** : force de la règle × min(1, articles lus / 120). Forces : `croissance` 1 ; `croissance_longue` 0,9 ;
    `installee` 0,8 ; `retombee` 1 ; `incertain` 0,5 ; `trop_peu` et `historique_court` 0. 120 articles lus depuis
    janvier 2022, c'est environ 2 par mois : en dessous, la confiance baisse (le Lunchly, 76 articles en tout, est à
    0,63).
  - **YouTube** : 0,8 × force de la règle × min(1, mois avec commentaires / 18) × min(1, commentaires lus / 1 000).
    Mêmes forces (`croissance` et `retombee` 1, `incertain` 0,5, sinon 0).
  - La confiance vaut 0 quand la valeur est 0 faute de données (`trop_peu`, `historique_court`, pas de données).
- `months_since_peak` : le nombre de mois entre le mois le plus fort et le dernier mois lu. Pour la presse, le mois le
  plus fort est celui où la part de la presse est la plus haute. Le croisement compte deux fois moins une courbe dont
  le sommet a moins de 12 mois.
- `measures` : les chiffres de la courbe : articles (ou commentaires) mois par mois, part de la presse mois par mois
  (pour 10 millions d'articles), mois le plus fort, hausse récente (`growth`), hausse depuis 2022 (`long_growth`),
  hauteur du pic (`spike`), tous les chiffres vus par les règles (`rule_figures`) et, pour la presse, l'avis en
  nombre brut (`raw_variant`).
- une preuve (`evidence`) : pour la presse, un titre chiffré (« Matcha : 4 985 articles de presse sur les 12 derniers
  mois, plus forte part de la presse en février 2023 (838 articles) ») avec un lien vers la courbe de GDELT (l'API
  DOC 2.0, mode « volume brut », sur 5 ans). Ce lien compte les articles à sa façon (recherche dans tout le texte),
  pas exactement comme la requête de Jae-heun (titre ou adresse), et montre toujours les 5 dernières années, même pour
  une date de décision passée. Pour YouTube, un titre chiffré, sans lien.

## Résultats

### Après coup (données jusqu'à novembre 2026)

| Tendance | Hypothèse de l'équipe | Presse (GDELT) | Commentaires YouTube |
|---|---|---|---|
| Matcha | durable | +1 : 395 articles par mois contre 209 en 2022 | +1 : 1 914 commentaires par mois contre 861 |
| Hojicha | durable | +1 : 6 articles par mois contre 4 l'année d'avant | -1 : un pic de 342 commentaires en novembre 2026 |
| Hot honey | durable | +1 : 23 articles par mois contre 4 en 2022 | +1 : 3 557 par mois contre 585 |
| Smash burger | durable | +1 : 28 articles par mois contre 5 en 2022 | +1 : 2 286 par mois contre 94 |
| Yuzu | durable | 0 : pas de données GDELT | 0 : au plus 51 commentaires dans un mois |
| Prime | buzz | -1 : pic de 662 articles en janvier 2023, 11 par mois aujourd'hui | -1 : pic de 3 549 en janvier 2022 |
| Grimace shake | buzz | -1 : pic de 186 articles en août 2024, presque plus rien | +1 : les commentaires remontent en 2026 (800 par mois contre 484) |
| Crookie | buzz | -1 : pic de 98 articles en avril 2024 | -1 : pic de 8 790 en mars 2024 |
| Lunchly | buzz | -1 : pic de 37 articles en octobre 2024, plus rien depuis | -1 : pic de 16 304 en octobre 2024 |
| Chamoy pickle | buzz | 0 : au plus 4 articles dans un mois | -1 : pic de 7 043 en juillet 2023 |

La courbe de presse retrouve exactement les résultats publiés par Jae-heun (4 tendances, 4 buzz, chamoy pickle
« on ne peut pas savoir », pas de yuzu). Face à l'hypothèse de l'équipe : presse 8 justes, 0 fausse, 2 sans avis ;
YouTube 7 justes, 2 fausses (hojicha, Grimace shake), 1 sans avis.

**Attention, ce succès est flatteur** : Jae-heun a réglé ses règles en regardant ces mêmes 10 cas. Un taux de réussite
mesuré sur les cas qui ont servi à régler les règles ne dit pas ce qu'elles feraient sur une nouvelle tendance.

### Au moment de décider (rejeu)

Chaque date de décision ne lit que les mois jusqu'à elle, incluse.

Presse (GDELT), part de la presse :

| Tendance | 2024-06 | 2024-12 | 2025-06 | 2025-12 | Après coup |
|---|---|---|---|---|---|
| Matcha | +1 | +1 | +1 | +1 | +1 |
| Hojicha | 0 | 0 | 0 | +1 | +1 |
| Hot honey | +1 | +1 | +1 | +1 | +1 |
| Smash burger | +1 | +1 | +1 | +1 | +1 |
| Yuzu | 0 | 0 | 0 | 0 | 0 |
| Prime | +1 | +1 | -1 | -1 | -1 |
| Grimace shake | -1 | +1 | -1 | -1 | -1 |
| Crookie | +1 | +1 | -1 | -1 | -1 |
| Lunchly | 0 | -1 | -1 | -1 | -1 |
| Chamoy pickle | 0 | 0 | 0 | 0 | 0 |
| Justes / fausses / sans avis | 4 / 2 / 4 | 4 / 3 / 3 | 7 / 0 / 3 | 8 / 0 / 2 | 8 / 0 / 2 |

Le nombre brut donne exactement les mêmes valeurs à ces 5 dates.

Commentaires YouTube :

| Tendance | 2024-06 | 2024-12 | 2025-06 | 2025-12 | Après coup |
|---|---|---|---|---|---|
| Matcha | 0 | 0 | 0 | +1 | +1 |
| Hojicha | -1 | -1 | -1 | -1 | -1 |
| Hot honey | 0 | 0 | 0 | 0 | +1 |
| Smash burger | +1 | -1 | -1 | -1 | +1 |
| Yuzu | 0 | 0 | 0 | 0 | 0 |
| Prime | -1 | -1 | -1 | -1 | -1 |
| Grimace shake | 0 | -1 | -1 | -1 | +1 |
| Crookie | 0 | -1 | -1 | -1 | -1 |
| Lunchly | 0 | 0 | 0 | 0 | -1 |
| Chamoy pickle | -1 | -1 | -1 | -1 | -1 |
| Justes / fausses / sans avis | 3 / 1 / 6 | 4 / 2 / 4 | 4 / 2 / 4 | 5 / 2 / 3 | 7 / 2 / 1 |

Ce qu'on retient :

- **Pendant un buzz, la courbe de presse monte** : le Prime en 2024 et le crookie en 2024 sont lus comme des tendances
  (le Prime de 2024 reste au-dessus de son niveau de 2022, le crookie vient de faire son pic). Le Grimace shake de
  décembre 2024 aussi : son deuxième pic (août 2024) relève le niveau des 6 derniers mois. Ces avis se corrigent six
  mois à un an plus tard. Le croisement compte deux fois moins une courbe dont le sommet a moins de 12 mois : cela
  aide pour le crookie (sommet 2 mois avant juin 2024), pas pour le Prime (17 mois).
- La courbe YouTube manque souvent d'historique aux dates passées (les vidéos choisies sont récentes) et confond une
  tendance avec un buzz dès qu'une vidéo virale fait un pic (smash burger de décembre 2024 à décembre 2025).

## Limites

- **Règles réglées sur les mêmes 10 cas** : la réussite après coup est flatteuse (voir plus haut).
- **La presse réagit lentement** : un produit peut buzzer sur les réseaux des mois avant les journalistes. Et un article
  ne dit pas si on en parle en bien ou en mal (un scandale fait aussi des articles).
- **Peu d'articles** pour certains produits : le chamoy pickle n'a jamais dépassé 4 articles par mois, et le niveau
  normal du hojicha ne dépasse 5 articles par mois qu'en 2026.
- **Le volume suivi par GDELT bouge** : la part de la presse corrige les trous de collecte mais lit un élargissement des
  sources comme une baisse d'intérêt (matcha fin 2023).
- **Vidéos YouTube choisies à la main**, peu nombreuses, en anglais : une vidéo virale fait un pic, et les dates
  suivent la sortie des vidéos. Pour une date de décision passée, on ne voit que les commentaires de vidéos choisies
  fin 2026, en sachant ce qui s'est passé après (et sans les commentaires supprimés depuis) : le rejeu YouTube voit en
  partie l'avenir. C'est pourquoi cette courbe pèse 0,05 et sa confiance ne dépasse pas 0,8.
- Pas de données GDELT pour le yuzu.

## Lancer et vérifier

Depuis `ia/` :

```
../.venv/bin/python -m pipeline.signals.gdelt_curve                    # après coup
../.venv/bin/python -m pipeline.signals.gdelt_curve 2024-06 2025-12    # à des dates de décision
../.venv/bin/python -m pipeline.signals.youtube_curve 2024-06
../.venv/bin/python -m pytest tests/test_gdelt_curve.py tests/test_youtube_curve.py
```

Les tests vérifient, depuis le contrat : un signal par tendance, des valeurs dans {-1, 0, 1}, une confiance entre 0 et
1, la famille « attention », des raisons en français avec un chiffre, la preuve, le yuzu sans données GDELT, et
qu'**une donnée postérieure à la date de décision ne change rien** (copie modifiée des données dans un dossier
temporaire). Ils vérifient aussi que les règles sont celles de Jae-heun (copie mot pour mot de son code, comparée sur
les vraies courbes) et que la décision de presse se prend bien sur la part de la presse.
