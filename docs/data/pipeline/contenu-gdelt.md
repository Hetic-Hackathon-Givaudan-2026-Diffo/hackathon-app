# Contenu GDELT : ce que dit vraiment la presse

Brique du pipeline G18 (contrat, section 8). Les autres sources comptent **combien** on parle d'un produit ; celle-ci
lit **ce que disent** les articles de presse. Pour chacune des 10 tendances, elle rend un avis simple : **+1** (la
presse décrit une adoption durable), **-1** (elle décrit un effet de mode) ou **0** (à confirmer, ou pas assez
d'articles qui se prononcent).

- Source `gdelt_content`, famille « content » (ce que disent les gens), poids 0,25 dans le verdict (le plus gros
  poids des sources de contenu).
- **C'est la seule brique qui va sur Internet** : l'API de GDELT, les pages des articles et leur fichier `robots.txt`.
- **Auteur d'origine des règles de jugement : Jae-heun Lee** (Data). Ses règles pour les commentaires YouTube
  (`docs/data/pipeline/sources-equipe/jaeheun/yt_sentimental_aspect_analysis.code.txt`, le prompt `VERDICT_PROMPT`) sont
  adaptées ici à un article de presse, avec une différence décidée en équipe (règle D, plus bas).
- Écrite le 02/12/2026. Fichiers : `ia/pipeline/sources/articles.py` (liste et lecture des pages),
  `ia/pipeline/signals/gdelt_content.py` (jugement et calcul du signal), `ia/pipeline/prompts/judge_article.md`
  (la consigne donnée à l'IA), le test `ia/tests/test_gdelt_content.py`, et cette page. Tout ce qui est téléchargé
  est gardé dans `cache/gdelt_content/`.
- **Interdit** : le fichier `gdelt_articles.json` du dépôt personnel de Jae-heun est simulé (sites inventés). Il n'est
  jamais lu : seules les vraies réponses de GDELT comptent.

## La chaîne, étape par étape

```
GDELT (liste d'articles) -> tri (20 par produit) -> robots.txt -> lecture de la page -> l'IA juge -> le signal
```

### 1. La liste de GDELT

GDELT est une base qui recense la presse du monde entier, en continu. Son API « DOC 2.0 » donne la liste des
articles qui contiennent des mots donnés. Pour chaque produit, on demande :

| Réglage | Valeur | En clair |
|---|---|---|
| mots cherchés | le champ `gdelt_query` de la tendance (ex. `"hot honey"`), plus `sourcelang:english` | presse en anglais seulement |
| période | du 1er septembre au 30 novembre 2026 | les 3 derniers mois complets ; l'API ne remonte pas plus loin |
| nombre | 75 articles au plus | |
| ordre | `hybridrel` | les plus pertinents, en tenant compte de la date |

GDELT demande une requête toutes les 5 secondes et bloque durement ceux qui vont plus vite. On espace nos requêtes
d'au moins 20 secondes ; quand GDELT répond « Please limit requests » au lieu de la liste, on attend de plus en plus
longtemps (45 s, 1 min 30, 3 min, 6 min, 12 min) avant de réessayer, 6 fois au plus. Chaque réponse est gardée :
relancer le calcul ne redemande rien.

### 2. Le tri : 20 articles par produit

Dans la liste, on garde au plus 20 articles : pas deux fois le même titre (on ignore le nom du site en fin de titre,
« | ALT 104.5 » par exemple), pas deux fois la même page servie par deux sites, **au plus 3 par site** (pour qu'un
seul journal ne pèse pas trop ; les sous-sites d'un même groupe comptent pour un seul site : les dizaines de radios
locales d'iHeart, par exemple, qui publient la même émission), en anglais d'abord, dans l'ordre de GDELT.

### 3. La lecture des pages, poliment

Pour chaque article :

1. **On lit d'abord le `robots.txt` du site** (le fichier où un site dit ce que les robots peuvent lire). Si la page y
   est interdite, on ne la lit pas et on la compte « refusée par le site ». Si le `robots.txt` ne répond pas (panne du
   site), on ne lit pas non plus, par prudence. Si le site met une « réserve de fouille de textes » dans sa page
   (balise `tdm-reservation`), on ne la lit pas non plus.
2. **On se présente** : notre robot s'appelle `G18-veille-etudiante/0.1 (projet etudiant HETIC)`.
3. **On ne presse aucun site** : au plus une requête par seconde sur un même site, et plus lentement si son
   `robots.txt` le demande (`Crawl-delay`) ; 15 secondes au plus pour répondre.
4. **On garde le texte, pas la page** : l'outil trafilatura extrait le texte principal de l'article, son titre et sa
   date. On ne garde que ce texte (20 000 caractères au plus), jamais la page entière.

Chaque page lue finit dans une seule case :

| Case | Sens |
|---|---|
| lue et utile | texte lu, et le produit y est vraiment le sujet |
| refusée par le site | interdite par le `robots.txt` ou par une réserve de fouille de textes |
| erreur d'accès | le site a répondu par une erreur (403 interdit, 404 introuvable, 451…) ou n'a pas répondu à temps |
| vide ou payante | moins de 400 caractères de texte : page vide, simple chapeau, ou article réservé aux abonnés |
| copie | le même article qu'une page déjà lue pour ce produit, repris par un site du même groupe sous un autre titre : il ne compte qu'une fois |
| hors sujet | le nom du produit n'est pas dans le texte, ou l'IA juge que l'article n'en parle qu'en passant |

### 4. Le juge : l'IA lit l'article

Le modèle local `qwen3:8b` (le même que Jae-heun) lit chaque article qui cite le produit. Pour un article long, on
ne lui envoie qu'environ 6 000 caractères, pris autour des paragraphes qui citent le produit. Il répond en 4 champs :

- **sujet** (`on_topic`) : l'article parle-t-il vraiment du produit ? Non s'il n'est cité qu'en passant, dans une
  liste, ou si c'est un homonyme (« prime » comme dans « prime minister », par exemple). Dans ce cas, la valeur est 0.
- **valeur** : +1, 0 ou -1, selon les règles ci-dessous, appliquées **dans l'ordre** (la première qui marche décide).
- **citation** : une phrase **recopiée mot pour mot** de l'article (280 caractères au plus) qui justifie la valeur.
- **raison** : une phrase courte en français, pour Camille.

Les règles, reprises de Jae-heun et adaptées à la presse :

| Règle | Ce que dit l'article | Valeur |
|---|---|---|
| A. Saison ou édition limitée | un produit de saison, une édition limitée, une collaboration, lié à un seul événement ou à un seul lancement | **-1** |
| B. Adoption durable | vendu en grande surface ou à la carte des chaînes, plusieurs marques lancent des produits, ventes ou marché en hausse sur plusieurs années, nouvelles catégories, « produit de base », « là pour durer » avec des preuves | **+1** |
| C. Effet de mode | viral, porté par TikTok, rupture de stock, « drop », mode passagère, « qu'est devenu… », retombé, polémique sans vrai usage | **-1** |
| D. Rien sur la durée | l'article parle du produit mais ne dit rien de sa durée (une recette, une critique, une simple nouvelle) | **0** |

**La règle D est une décision de l'équipe, différente de Jae-heun** : pour les commentaires YouTube, Jae-heun classe
par défaut un commentaire sans indice en « buzz ». Pour la presse, un article qui ne dit rien de la durée ne compte
ni pour ni contre : il vaut 0.

Deux précisions données à l'IA : un produit de saison cité comme **un exemple parmi plusieurs signes d'adoption**
ne suffit pas pour la règle A ; et un produit « parti de TikTok » mais **aujourd'hui vendu partout** relève de la
règle B, pas de la règle C.

**La citation est vérifiée par le code** : on cherche la phrase dans le texte de l'article (en ignorant les espaces,
les majuscules et la forme des guillemets). Une citation inventée ou trop longue est refusée ; on redemande alors une
fois en rappelant la consigne. Si l'IA échoue encore, l'article n'est pas compté (« jugement impossible »).

Les réponses de l'IA sont gardées : le modèle n'est pas reproductible d'une fois sur l'autre, donc la première
réponse valide est celle qu'on garde, et une relance redonne exactement les mêmes avis.

### 5. Le calcul du signal

Parmi les articles qui parlent vraiment du produit :

- on compte ceux qui **se prononcent** : `informatifs = nombre de +1 + nombre de -1` (les 0 ne comptent pas) ;
- **moins de 3 articles informatifs** : valeur **0**, confiance 0 (règle `trop_peu`) : on ne juge pas sur deux
  articles ;
- sinon, l'**équilibre** = (nombre de +1 - nombre de -1) / informatifs, de -1 à +1 :
  - équilibre ≥ 0,3 : **+1** (règle `adoption`) ;
  - équilibre ≤ -0,3 : **-1** (règle `effet_de_mode`) ;
  - entre les deux : **0** (règle `partage`, la presse est partagée).

**La confiance** (de 0 à 1) grandit avec le nombre d'articles informatifs et avec la netteté de l'équilibre :

```
confiance = min(1 ; informatifs / 10) x min(1 ; |équilibre| + 0,3)
```

Il faut 10 articles informatifs pour la confiance pleine sur la quantité ; un équilibre de 0,7 ou plus est jugé net.
Exemple : 9 articles « durable » et 2 « mode » : équilibre = 7 / 11 = 0,64 ; confiance = 1 x 0,94 = 0,94. Sous 3
articles informatifs, ou si rien n'a pu être lu, la confiance vaut 0.

**Les preuves** (jusqu'à 4 par produit) sont de vrais articles : leur titre, « GDELT », la date où GDELT les a vus, le
lien, et la citation vérifiée. Statut « Retenu » quand l'article va dans le sens de la valeur ; quand la valeur est
0, on montre les deux camps avec le statut « À confirmer ». Leur **fiabilité** (de 0 à 100) suit une règle simple :
40 au départ, +20 si le produit est dans le titre, +15 s'il est dans la citation, +15 si l'article a été lu en entier
(au moins 1 500 caractères), +10 si la date de la page tombe dans les 3 mois.

**Pas de rejeu** : l'API ne donne que les 3 derniers mois. Quand on demande le calcul « à une date passée »
(`cutoff`), la brique répond 0 avec une confiance 0 et la raison « les articles ne sont lisibles que sur les 3
derniers mois : pas de rejeu » (règle `non_rejouable`).

## Réglages

| Réglage (dans le code) | Valeur | En clair |
|---|---|---|
| `MAX_RECORDS` | 75 | articles demandés à GDELT par produit |
| `PICK_PER_TREND` | 20 | articles lus par produit |
| `MAX_PER_DOMAIN` | 3 | articles au plus par site |
| `API_SPACING_S` | 20 s | écart minimal entre deux requêtes à GDELT |
| `HOST_MIN_INTERVAL_S` | 1 s | écart minimal entre deux requêtes à un même site |
| `MIN_TEXT_CHARS` | 400 | en dessous, la page est « vide ou payante » |
| `MODEL_CHARS` | 6 000 | caractères de l'article envoyés à l'IA |
| `MIN_INFORMATIVE` | 3 | articles informatifs nécessaires pour se prononcer |
| `BALANCE_THRESHOLD` | 0,3 | équilibre nécessaire pour +1 ou -1 |

## Pour relancer

Depuis le dossier `ia/` :

- tout le calcul (liste, lecture, jugement, tableau final) : `../.venv/bin/python -m pipeline.signals.gdelt_content`
  (ou pour quelques produits : `... gdelt_content matcha yuzu`) ;
- seulement la liste et la lecture, sans l'IA : `../.venv/bin/python -m pipeline.sources.articles` ;
- **sans réseau ni IA, avec le cache seulement** : `../.venv/bin/python -m pipeline.signals.gdelt_content --offline`
  (dans le code : `compute_signals(trends, offline=True)`). C'est le mode du calcul de bout en bout tant que toutes les
  tendances n'ont pas été lues : une tendance dont la liste, les pages et les avis de l'IA sont tous dans le cache est
  calculée normalement ; les autres rendent un signal vide (valeur 0, confiance 0, règle `pas_encore_lu`, raison
  « articles pas encore lus pour cette tendance ») ;
- les tests (sans réseau ni IA) : `../.venv/bin/python -m pytest tests/test_gdelt_content.py`.

Grâce au cache, une relance ne redemande rien à GDELT ni aux sites ni à l'IA : elle est immédiate. Les chiffres de la
dernière exécution sont dans `cache/gdelt_content/run/run_stats.json` (pour « Les coulisses » : fonction
`run_stats()`), et le détail article par article (avis, citation, raison) dans `cache/gdelt_content/run/details.json`.
Le modèle local doit tourner (Ollama, `qwen3:8b`) ; s'il n'est pas prêt, la brique l'attend jusqu'à une heure (un
essai toutes les 2 minutes), puis rend des signaux vides avec la raison « le modèle local n'a pas répondu ».

## Résultats (calcul du 02/12/2026)

RESULTS_PLACEHOLDER

## Note juridique : a-t-on le droit de lire ces articles ?

Nous ne sommes pas juristes : cette note résume notre lecture des textes.

- **La fouille de textes est permise par la loi européenne**, sauf refus du site. La directive (UE) 2019/790 du
  17 avril 2019 sur le droit d'auteur dans le marché unique numérique (article 4) autorise quiconque à copier et
  analyser automatiquement des contenus **auxquels il a accédé de manière licite** (fouille de textes et de données),
  **sauf si le titulaire des droits s'y est opposé** de manière appropriée, par exemple par un procédé lisible par
  une machine pour les contenus en ligne (le `robots.txt` en est un). En France, cette exception est l'article
  L122-5-3 du Code de la propriété intellectuelle (ordonnance du 24 novembre 2021).
- **Ce qu'on fait pour la respecter** : on ne lit que des pages publiques, sans compte ni contournement de mur
  payant ; on lit le `robots.txt` avant chaque site et on respecte ses refus et ses délais ; on respecte aussi la
  réserve de fouille de textes (`tdm-reservation`) ; un site dont le `robots.txt` ne répond pas n'est pas lu ; notre
  robot dit qui il est.
- **Ce qu'on garde** : le texte extrait reste dans le cache local (`cache/`, jamais envoyé sur GitHub) le temps de
  l'analyse ; il pourra être effacé après le challenge (dossier `cache/gdelt_content/pages/`).
- **Ce qu'on montre** : jamais un article entier. À l'écran, seulement une **courte citation** (280 caractères au
  plus), toujours avec le titre, le nom du site et le lien vers l'article (droit de courte citation, article L122-5 du
  même code).
- GDELT est une base ouverte ; on la cite comme source (« GDELT ») sur chaque preuve.

## Limites

- **3 mois seulement** : l'API ne remonte pas plus loin. La brique ne dit rien du passé et ne peut pas être rejouée
  à une date ancienne ; pour l'histoire longue, voir la courbe GDELT de Jae-heun (`docs/data/pipeline/courbes-gdelt-youtube.md`).
- **Presse en anglais seulement** : la presse japonaise, coréenne ou mexicaine (hojicha, yuzu, chamoy) n'est pas lue.
- **20 articles par produit, pas tous lisibles** : une partie des sites refuse les robots, demande un abonnement ou
  répond par une erreur ; le tableau des résultats donne ces taux.
- **Un modèle de 8 milliards de paramètres** : il se trompe parfois. Erreurs vues en relisant les 17 avis du matcha :
  l'ouverture d'un seul restaurant et un guide de cadeaux jugés « adoption durable » ; deux articles qui racontent la
  même histoire (une jeune femme qui boit trop de matcha) jugés l'un « effet de mode », l'autre « rien sur la durée ».
  La consigne a été corrigée deux fois après relecture (la citation est choisie avant la valeur, et une valeur doit
  s'appuyer sur une phrase de l'article) ; les erreurs restantes sont minoritaires et ne renversent pas le résultat du
  matcha (9 avis « durable » contre 4 « mode »). Les citations vérifiées permettent de contrôler chaque avis à la main
  (fichier `cache/gdelt_content/run/details.json`).
- **GDELT limite fortement les requêtes** : le 02/12, il a répondu « Please limit requests » pendant 3 à 25 minutes
  après presque chaque requête, alors que nos requêtes étaient espacées de plus de 20 secondes. Lire les 10 tendances
  prend donc au moins une heure ; une tendance pour laquelle GDELT n'a jamais répondu reste « pas encore lue » et est
  redemandée au calcul suivant (rien n'est gardé en cas d'échec).
- **Le modèle n'est pas reproductible** d'une fois sur l'autre : les réponses sont figées dans le cache. Changer la
  consigne ou le modèle donne de nouveaux avis.
- **Les règles ont été écrites en connaissant les 10 cas** : la réussite sur ces mêmes cas est flatteuse (contrat,
  section 9).
- **Le `robots.txt` lu pour notre robot** : on applique les règles prévues pour « tous les robots » (ou pour le
  nôtre). Certains sites refusent en plus des robots d'IA précis (ceux qui entraînent des modèles) ; nous n'entraînons
  aucun modèle, nous ne lisons donc que les règles générales.
- La période se termine fin novembre ; l'API ne garde pas les articles plus vieux que 3 mois environ : relancer le
  calcul plus tard (sans le cache) donnerait d'autres articles.
