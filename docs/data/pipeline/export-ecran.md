# Export et écran

Cette brique fait le pont entre le pipeline et l'écran de l'équipe (la « combinée »). Elle prend ce que le pipeline a
calculé (les tendances jugées, les produits notés) et l'écrit dans trois fichiers JSON, **déjà au format que l'écran
attend**. L'écran ne demande rien à une API : il lit ces fichiers, comme il lisait ses données inventées
(ADR 0005 de l'équipe).

Référence : `docs/data/pipeline/contrat.md`, section 7. Code : `ia/pipeline/export.py`. Tests : `ia/tests/test_export.py`.

## En deux commandes

Depuis le dossier `ia/` :

```bash
../.venv/bin/python -m pipeline.export                 # écrit sorties/front/ (tendances.json, produits.json, coulisses.json)
../.venv/bin/python -m pipeline.export --vers-ecran    # et les copie dans web/src/donnees/pipeline/
```

- Si `sorties/cross/verdicts.json` (brique « croisement ») et `sorties/opportunities/products.json` (brique
  « opportunités ») existent, ce sont eux qui sont exportés : c'est le **vrai calcul** (origine « pipeline »).
- Sinon, la commande prend les **jeux d'essai** de `ia/tests/fixtures/` (origine « essai ») et le dit dans son message.
  `--fixtures` force les jeux d'essai.
- `--ecran <dossier>` indique un autre emplacement de l'écran (par défaut : le dossier `web/` de ce dépôt). La copie ne fait que remplacer les trois fichiers ; elle ne committe rien.
- Le chef d'orchestre peut aussi appeler la fonction directement :
  `export(verdicts, products, stats) -> {"tendances": chemin, "produits": chemin, "coulisses": chemin}`.

## D'où viennent les données

| Ce qui est exporté | Vient de |
|---|---|
| Verdict, confiance, score, « Pourquoi ce verdict », « Ce qui ferait changer le verdict », preuves | brique « croisement » (`TrendVerdict`) |
| Phase, courbe (12 mois mesurés, 6 mois prévus), élan | brique « prévisions » d'Ayoub, reprises par le croisement |
| Produits, arômes, critères et leurs notes | brique « opportunités » (`ScoredProduct`), catalogue d'arômes simulé |
| Emblème et couleur de chaque tendance, forme de chaque source | cette brique (tables ci-dessous) |
| Les chiffres des « coulisses » | le dictionnaire `stats` donné par le chef d'orchestre ; en ligne de commande, comptés dans `data/` |

## Les trois fichiers (le contrat entre le pipeline et l'écran)

Les noms des champs sont ceux des types de l'écran (`src/donnees/fictives.ts`). Les champs marqués « en plus » n'existent
pas dans les données inventées ; l'écran les déclare comme facultatifs.

### `tendances.json` : une liste de tendances

| Champ | Contenu |
|---|---|
| `id` | l'identifiant de la tendance, avec des tirets : `hot_honey` devient `hot-honey` |
| `nom` | le nom affiché (« Hot honey ») |
| `embleme` | le petit objet qui représente la tendance (voir « Les emblèmes ») |
| `couleur` | la couleur pastel de la tendance (cagettes, bécher), loin du vert du verdict et de l'orange du buzz |
| `verdict` | `durable`, `a-confirmer` ou `buzz` |
| `confiance` | de 0 à 1 |
| `phase` | `emergence`, `croissance`, `maturite` ou `declin` |
| `pourquoi` (en plus) | une ligne par source : `source`, `libelle`, `famille`, `valeur` (+1, 0, −1), `poids`, `poidsEffectif`, `confiance`, `raison` |
| `ceQuiFeraitChanger` (en plus) | des phrases : « Sans Google Trends, le verdict deviendrait « à confirmer ». » |
| `preuves` (en plus) | jusqu'à 6 preuves : `titre`, `source`, `date` (AAAA-MM-JJ), `fiabilite` (sur 100), `statut` (« Retenu » ou « À confirmer »), et quand ils existent `lien` (une adresse http ou https) et `extrait` (une citation de 280 caractères au plus) |
| `courbe` (en plus) | `mois` (12 mois AAAA-MM), `mesure` (12 valeurs de 0 à 100), `prevu`, `bas`, `haut` (6 valeurs : la prévision et sa zone à 80 %) ; `null` s'il n'y a pas de courbe |
| `sources` (en plus) | les sources qui ont dit quelque chose de la tendance : « GDELT », « Google Trends », « YouTube » |
| `score` (en plus) | le score du croisement, de −1 (buzz) à +1 (durable) |

### `produits.json` : une liste de produits

C'est le format « brut » de l'écran : l'écran calcule lui-même le score sur 100 à partir des 4 critères (fonction `fini`).

| Champ | Contenu |
|---|---|
| `id`, `nom` | l'identifiant (avec des tirets) et le nom du produit |
| `labo` | un des 7 labos de l'écran (`labo-boissons`, `labo-laitiers`, `labo-sucre`, `labo-sale`, `labo-snacks`, `labo-complements`, `labo-animal`) |
| `sousCategorie` | un des thèmes de ce labo (liste dans `contract.py`, `LABS`) |
| `emplacement` | l'établi dans le labo 3D : `devant` pour le meilleur score du labo, puis `fond-gauche`, `fond-droite` |
| `tendances` | les identifiants des tendances qui portent le produit (toujours présents dans `tendances.json`) |
| `aromes` | `code`, `nom`, `couleur`, `catalogue` (vrai si l'arôme est déjà au catalogue simulé) |
| `ingredients`, `differenciation`, `actions`, `delai` | les textes de la fiche, écrits par l'IA locale |
| `concurrence` | toujours vide : l'équipe a décidé de ne plus montrer la concurrence |
| `criteres` | 4 notes sur 100, dans l'ordre de l'écran : dynamique, diversité, crédibilité, potentiel Givaudan |
| `elan` | l'élan de la tendance, de −1 à +1 |
| `preuves` | les preuves de la tendance (avec leurs liens) |
| `courbe` (en plus) | la courbe de la tendance (même forme que plus haut) |
| `redigeParIA` (en plus) | vrai quand les textes viennent de l'IA |
| `notesCriteres` (en plus) | une phrase par critère qui dit comment la note a été calculée |

### `coulisses.json` : les quatre étapes et les sources

| Champ | Contenu |
|---|---|
| `origine` | `pipeline` (le vrai calcul) ou `essai` (les jeux d'essai) |
| `mention` | la ligne discrète de la fiche produit : ce qui est réel, ce qui est simulé |
| `etapes` | les 4 étapes de « Les coulisses » : `numero`, `nom` (« Les signaux », « Le tri », « L’analyse », « Le score »), `phrase`, `chiffre` (le vrai chiffre : données lues, commentaires et articles, tendances jugées, produits notés) |
| `sources` | les sources utilisées, une veine de la mine chacune : `nom`, `court`, `forme`, `pourquoi`, `regle`, `volumeJour` |
| `chiffres` | les mêmes chiffres, bruts : `donneesLues`, `commentaires`, `articles`, `tendancesJugees`, `produitsNotes`, et le nombre de verdicts de chaque sorte |

Les chiffres des étapes se lisent dans `stats`, avec ces clés (toutes facultatives) :
`signals_read` (données lues en tout), `comments` (commentaires YouTube), `articles` (articles de presse comptés par
GDELT), `trends_judged` (sinon le nombre de verdicts), `products_scored` (sinon le nombre de produits),
`source_volumes` (`{"google_trends": …, "gdelt": …, "youtube": …}`) et `period_days`. Sans ces clés, l'étape dit ce
qu'elle sait (« 3 sources ouvertes »). En ligne de commande, les volumes sont comptés dans `data/` : semaines de Google
Trends, articles de GDELT, commentaires YouTube (le fichier brut s'il est là, sinon l'échantillon jugé).

## Les règles de la brique

- **Les emblèmes** (aucune famille ne dessine un burger ni un cookie : une forme ronde aplatie les remplace) :

  | Tendance | Emblème | Couleur de la tendance |
  |---|---|---|
  | Matcha | feuilles vertes | vert pâle |
  | Hojicha | tasse crème, thé brun | beige |
  | Hot honey | pot ambré, couvercle rouge | miel pâle |
  | Smash burger | rond aplati brun (le pain) | pêche |
  | Yuzu | fruit rond jaune avec sa feuille | jaune pâle |
  | Prime | bouteille bleue | bleu pâle |
  | Grimace shake | tasse violette | mauve pâle |
  | Crookie | rond aplati doré, granuleux (le cookie) | beige rosé |
  | Lunchly | pot jaune, couvercle bleu (la boîte repas) | saumon pâle |
  | Chamoy pickle | fruit rond vert allongé (le cornichon) | rose pâle |

  Une tendance hors de cette liste reçoit l'emblème de repli de l'écran et une couleur pastel de réserve.
- **Les formes des sources** dans la mine : GDELT garde la sphère (le globe) et Google Trends le cône (la flèche qui
  monte), comme dans les données inventées ; YouTube prend le cube (l'écran des vidéos), une forme libre (la « boîte »
  sert déjà aux fioles d'arômes que portent les chimistes).
- **Les emplacements** : dans chaque labo, les produits sont rangés par score ; le premier va devant. Un labo 3D n'a que
  trois établis : au-delà, l'écran garde les trois premiers dans le labo, et tous restent sur l'étagère du bas.
- **Un produit qui ferait planter l'écran n'est pas exporté**, avec un avertissement : tendance non jugée, labo inconnu,
  sous-catégorie qui n'est pas un thème du labo, pas exactement 4 critères.
- **Les liens** : seules les adresses http et https passent. Les dates sont ramenées au jour (AAAA-MM-JJ).
- **Les textes** passent sur une seule ligne, sans tiret cadratin. Un arôme à développer (sans code au catalogue)
  reçoit un code de remplacement stable, `AR-NOUV-` suivi de 4 chiffres.
- Avant d'écrire, la brique vérifie que le résultat colle aux types de l'écran ; sinon elle s'arrête avec l'erreur.

## Comment l'écran les lit

Dans `web/` (reporté le 02/12 depuis la branche `feature/donnees-pipeline` du dépôt `g18-trendlab-ui`) :

- `web/src/donnees/pipeline/` contient les trois fichiers.
- `web/src/donnees/depuis-pipeline.ts` les lit. `web/src/donnees/fictives.ts` garde tous les types, les 7 labos, les 4 critères
  et les calculs ; ses exports `TENDANCES`, `PRODUITS` (passés par `fini`), `SOURCES` et `ETAPES_TRAITEMENT` prennent
  maintenant les données du pipeline. Rien d'autre dans l'écran n'a besoin de savoir d'où viennent les données.
- La fiche produit : une preuve qui a un lien s'ouvre dans un nouvel onglet (petite flèche) ; la courbe est celle de la
  tendance (12 mois mesurés, 6 mois prévus avec la zone basse et haute) ; « La concurrence » disparaît quand elle est
  vide ; une ligne en bas dit « Tendances : données réelles (Google Trends, GDELT, YouTube). Produit et catalogue
  d’arômes simulés. Textes rédigés par une IA. » Tant que l'origine est « essai », elle dit « données d’essai du
  pipeline, pas encore le calcul final ».
- La scène tient avec moins de produits et des labos vides : un labo sans produit reste grisé et son étagère dit
  « Aucune opportunité dans ce labo pour l’instant. ».

**Revenir aux données inventées**, pour comparer : ajouter `?donnees=fictives` à l'adresse
(par exemple `http://localhost:5180/?donnees=fictives`). Les 21 produits et 24 tendances du test du 01/12 reviennent,
avec leur concurrence et sans la ligne « réel ou simulé ».

**Mettre à jour l'écran** après un nouveau calcul : `python -m pipeline.export --vers-ecran`, puis `npm run build`.
(Le script `npm run controle` du dépôt `g18-trendlab-ui` n'existe pas dans `hackathon-app`.)

## Plus tard : l'API (#94)

L'écran de l'équipe n'appelle pas d'API aujourd'hui. Le jour où le ticket #94 la met en place, rien n'est à refaire :

- les trois fichiers peuvent **remplir la base telle quelle** : une table (ou collection) par fichier, une ligne par
  tendance et par produit, les listes (preuves, pourquoi, courbe) en colonnes JSON ;
- l'API peut **servir les mêmes documents sans les transformer** : `GET /tendances`, `GET /produits`,
  `GET /coulisses` rendent exactement le contenu de `tendances.json`, `produits.json` et `coulisses.json` ;
- côté écran, seul `src/donnees/depuis-pipeline.ts` change : il lit les réponses de l'API au lieu d'importer les
  fichiers. Les types et le reste de l'écran restent les mêmes.

## Les limites

- **Les fichiers de l'écran sont pour l'instant les jeux d'essai.** Ils mélangent du réel (les courbes Google Trends des
  12 derniers mois, le nombre d'articles GDELT, des commentaires YouTube cités, les volumes de `data/`) et de l'inventé
  (les valeurs des signaux, les prévisions, les produits). Les verdicts y sont recalculés avec les règles de la
  section 4 du contrat, mais ce ne sont pas ceux du croisement. La ligne de la fiche le dit ; relancer l'export dès que
  le croisement et les opportunités ont tourné.
- Les liens des jeux d'essai mènent à la recherche Google Trends et à la liste d'articles GDELT du terme, pas à des
  articles précis.
- `volumeJour` est le volume moyen lu par jour sur la période ; l'écran ne s'en sert que pour le poids des veines de la
  mine (YouTube pèse beaucoup plus que Google Trends).
- L'écran arrondit le score d'un produit à sa façon : sur un « ,5 » exact, il peut différer d'un point du `score` de la
  brique « opportunités ».
- Les clés de `stats` ne sont pas fixées par le contrat : elles sont décrites ici, à confirmer avec le chef d'orchestre.

## Auteur

Brique écrite le 02/12/2026 par Claude (agent) pour Juan-Salvador (Product), d'après le contrat du pipeline et les
types de l'écran de Flora et Juan-Salvador. Les emblèmes, les couleurs et les formes des sources sont des choix de la
brique, à valider par Product.
