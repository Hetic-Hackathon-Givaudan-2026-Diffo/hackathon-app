# Commentaires YouTube : vocabulaire et ressenti négatif

Brique du pipeline G18, écrite le 02/12/2026. Code : `ia/pipeline/signals/youtube_comments.py`.
Tests : `ia/tests/test_youtube_comments.py`. Référence : `docs/data/pipeline/contrat.md`.

## En bref

Pour chaque tendance, la brique lit les commentaires YouTube déjà jugés par l'IA de Jae-heun et rend **deux signaux**,
tous deux de la famille « contenu » (ce que disent les gens) :

| Signal | Ce qu'il mesure | Poids dans le verdict |
|---|---|---|
| Vocabulaire (`youtube_vocabulary`) | la part des commentaires qui décrivent une **habitude**, une **recette** ou un **rachat** | 0,12 |
| Ressenti négatif (`youtube_negative`) | la part des commentaires **négatifs** (dégoût, déception, « surcoté », « plus jamais ») | 0,08 |

Chaque signal vaut **+1** (signe de tendance durable), **0** (on ne conclut pas) ou **−1** (signe de buzz), avec une
confiance de 0 à 1, une phrase qui explique le chiffre, et 2 ou 3 vraies citations de commentaires.

## D'où viennent les jugements

Tout le travail de fond est celui de **Jae-heun** (son carnet `yt_sentimental_aspect_analysis`, copié dans
`docs/data/pipeline/sources-equipe/jaeheun/`) :

1. Il a récupéré les commentaires de vidéos YouTube **choisies à la main**, un fichier par produit.
2. Il a tiré **au hasard 340 commentaires** par produit (tirage fixe, toujours le même).
3. L'IA locale **qwen3:8b** a lu chaque commentaire, **un par un**, avec une consigne détaillée, et a rendu :
   le sujet (le produit ou autre chose), un **verdict** (1 tendance, 0 buzz) et un **ressenti** (positif, neutre, négatif).
4. Les commentaires **hors sujet** (sur le créateur, la musique, un mème sans rapport…) ont été retirés. Il reste
   **54 à 147 commentaires par produit**.

Ses règles pour le verdict, dans l'ordre (la première qui s'applique décide) :

- **Règle A, saisonnier ou limité** : buzz, même si la personne adore (été, Noël, édition limitée, « ils l'ont arrêté »).
- **Règle B, adoption durable** : tendance, dès qu'il y a une habitude (« tous les matins »), un rachat (« j'en achète chaque
  semaine »), un savoir-faire (recette, dosage, astuce), une préférence précise, l'usage dans d'autres plats, des
  bienfaits bien expliqués, des racines (« ma grand-mère en faisait »), un produit devenu courant.
- **Règle C, engouement passager** : buzz, pour un premier essai, simple curiosité (« je veux goûter »), viral, « surcoté »,
  mème, défi, polémique.
- **Règle D, par défaut** : buzz. Une réaction simple (« ça a l'air bon », « beurk », « j'adore ») ne suffit pas. Il
  faut une **preuve** d'usage durable pour dire tendance.

Le ressenti est jugé à part. La consigne de Jae-heun le dit en toutes lettres : **le ressenti ne décide pas du
verdict** (« j'en achète depuis 3 ans mais la nouvelle recette est moins bonne » = tendance, ressenti négatif).

**On reprend ses jugements tels quels** (`data/youtube_jugements/`) : on ne relance pas l'IA. Quatre lignes sont
écartées parce qu'elles n'ont pas de jugement utilisable : 2 pour le hojicha et 1 pour le smash burger, jugées hors
sujet mais restées dans le fichier, et 1 pour le crookie, où l'IA n'a pas répondu.

## Signal 1 : le vocabulaire

**Ce qu'on mesure** : la part des commentaires jugés « tendance » (habitude, recette, rachat).

**Pourquoi on ne vote pas à la majorité** : à cause de la règle D, toutes les réactions simples comptent comme buzz.
Résultat : même pour les vraies tendances, moins de 10 % des commentaires décrivent un usage. Si l'on prenait la
majorité, tout serait « buzz ». On compare donc la part à deux seuils :

| Part des commentaires « habitude ou recette » | Valeur |
|---|---|
| au moins 3 % (3 commentaires sur 100) | **+1**, signe de tendance durable |
| entre 1,5 % et 3 % | **0**, on ne conclut pas |
| au plus 1,5 % (par exemple 1 commentaire sur 80) | **−1**, signe de buzz |

Pourquoi ces seuils : pour un produit buzz, presque personne ne parle d'habitude ou de recette (0 ou 1 commentaire
sur 100). Pour parler de tendance durable, on demande au moins 3 commentaires sur 100 qui décrivent un vrai usage.
Entre les deux, la différence tient à un ou deux commentaires : on ne tranche pas.

**La confiance** (au plus 0,7) = 0,7 × facteur « taille » × facteur « marge » :

- **taille** : racine carrée de (commentaires lus ÷ 150), au plus 1. Avec 54 commentaires, 0,6 ; avec 147, 0,99.
- **marge** : combien de commentaires il faudrait juger autrement pour que la valeur change, divisé par 3, au plus 1.
  Pourquoi 3 : autour de 3 %, sur 100 commentaires, le seul hasard du tirage fait varier le compte d'environ
  1,7 commentaire ; on demande deux fois ce flou pour une marge pleine.

Exemple : le matcha a 2 commentaires « habitude » sur 54 (3,7 %). Il suffirait d'**un seul** commentaire jugé
autrement pour tomber sous 3 % : confiance = 0,7 × 0,6 × 1/3 = **0,14**. La phrase à l'écran le dit (« Signal
fragile : il suffirait qu'un seul commentaire soit jugé autrement pour que la valeur change »).

Pourquoi 0,7 au plus : le juge est une IA qui se trompe (voir les limites), et les vidéos ont été choisies à la main.

## Signal 2 : le ressenti négatif

**Ce qu'on mesure** : la part des commentaires dont le ressenti est négatif.

| Part des commentaires négatifs | Valeur |
|---|---|
| au moins 35 % | **−1**, signe de buzz (dégoût, déception, « pas à la hauteur ») |
| entre 15 % et 35 % | **0**, on ne conclut pas |
| au plus 15 % | **+1**, léger signe de tendance durable |

Pourquoi : un buzz attire beaucoup de rejet (Lunchly et son fromage moisi, le Grimace shake et son mème) ; un produit
installé est rarement descendu. Beaucoup de produits sont entre les deux : on ne conclut pas.

**La confiance** (au plus 0,6) : même calcul que pour le vocabulaire, mais la marge est divisée par 10 : autour de
35 %, sur 100 commentaires, le hasard fait varier le compte d'environ 5 commentaires.

**Pourquoi un signal séparé, et un petit poids (0,08)** : la consigne de Jae-heun dit que **le ressenti ne décide pas
du verdict**. Une vraie tendance peut être critiquée (« trop cher », « la nouvelle recette est moins bonne »), un buzz
peut être adoré. Le ressenti est donc un indice faible, qu'on garde à part pour qu'il ne brouille pas le vocabulaire.

## Date de décision

- Avec une date de décision (`cutoff` au format `AAAA-MM`), la brique ne lit **que les commentaires datés jusqu'à ce
  mois inclus**. Rien de plus tard n'est lu, pas même compté (un test le vérifie en ajoutant de faux commentaires
  après la date). Sans date, elle lit jusqu'au dernier mois complet des données (novembre 2026).
- **Moins de 30 commentaires jugés** : valeur 0 et confiance **0**, avec la phrase « Seulement 13 commentaires
  YouTube jugés jusqu'à décembre 2025 : il en faut au moins 30 pour conclure. » La confiance est à 0 (et pas
  seulement basse) parce que le contrat donne 0 à une source qui ne peut rien dire : ainsi elle ne compte pas dans
  la couverture du verdict.

## Les preuves (citations)

Chaque signal montre 2 ou 3 **vraies citations**, recopiées mot pour mot (280 caractères au plus, coupées en fin de
phrase si besoin), avec la date du commentaire. Il n'y a pas de pseudo dans les données ; on n'a pas de lien vers le
commentaire.

| Valeur du signal | Citations montrées | Statut |
|---|---|---|
| Vocabulaire +1 | des commentaires jugés « habitude ou recette » | Retenu |
| Vocabulaire −1 | des commentaires de passage (curiosité, premier essai, « ça a l'air bon ») | Retenu |
| Ressenti −1 | des commentaires négatifs | Retenu |
| Ressenti +1 | des commentaires positifs, de préférence ceux qui décrivent un usage | Retenu |
| 0 | un exemple de chaque côté | À confirmer |

Le choix se fait **sans hasard** (même résultat à chaque lancement) : d'abord les commentaires qui contiennent les
mots typiques de la règle (« every day », « recipe », « tried », « gross »…), puis ceux qui nomment le produit, sur
une seule ligne, courts, puis les plus récents. On **écarte** les commentaires avec un lien ou une @mention, les
grossièretés et les propos violents, les commentaires de moins de 3 mots et ceux écrits dans un alphabet non latin.
La fiabilité affichée vaut la confiance du signal × 100.

## Les résultats

### Après coup (toutes les données, jusqu'à novembre 2026)

| Tendance | Attendu | Commentaires lus | « Habitude ou recette » | Vocabulaire | Confiance | Négatifs | Ressenti | Confiance |
|---|---|---|---|---|---|---|---|---|
| Matcha | durable | 54 | 3,7 % | +1 | 0,14 | 25,9 % | 0 | 0,18 |
| Hojicha | durable | 116 | 5,2 % | +1 | 0,62 | 6,9 % | +1 | 0,53 |
| Hot honey | durable | 102 | 2,9 % | 0 | 0,19 | 18,6 % | 0 | 0,20 |
| Smash burger | durable | 93 | 8,6 % | +1 | 0,55 | 22,6 % | 0 | 0,38 |
| Yuzu | durable | 70 | 7,1 % | +1 | 0,48 | 4,3 % | +1 | 0,33 |
| Prime | buzz | 54 | 3,7 % | **+1 (faux)** | 0,14 | 31,5 % | 0 | 0,07 |
| Grimace shake | buzz | 80 | 1,3 % | −1 | 0,17 | 50 % | −1 | 0,44 |
| Crookie | buzz | 94 | 1,1 % | −1 | 0,18 | 38,3 % | −1 | 0,19 |
| Lunchly | buzz | 147 | 1,4 % | −1 | 0,23 | 46,9 % | −1 | 0,59 |
| Chamoy pickle | buzz | 67 | 0 % | −1 | 0,31 | 23,9 % | 0 | 0,24 |

- **Vocabulaire** : 8 justes, 1 sans conclusion (hot honey), 1 faux (Prime).
- **Ressenti négatif** : 5 justes, 5 sans conclusion, aucun faux.

« Attendu » est l'hypothèse de l'équipe (`expected` dans le contrat) : aucun calcul ne la lit, elle ne sert qu'à cette
comparaison. Ce taux de réussite est **flatteur** : voir les limites.

### Au moment de décider (rejeu)

Valeurs « vocabulaire / ressenti » à chaque date de décision ; « peu » = moins de 30 commentaires avant cette date.

| Tendance | Attendu | juin 2024 | déc. 2024 | juin 2025 | déc. 2025 | après coup |
|---|---|---|---|---|---|---|
| Matcha | durable | peu (9) | peu (14) | peu (19) | +1 / 0 | +1 / 0 |
| Hojicha | durable | +1 / +1 | +1 / +1 | +1 / +1 | +1 / +1 | +1 / +1 |
| Hot honey | durable | aucun | aucun | peu (2) | peu (13) | 0 / 0 |
| Smash burger | durable | +1 / 0 | +1 / 0 | +1 / 0 | +1 / 0 | +1 / 0 |
| Yuzu | durable | +1 / +1 | +1 / +1 | +1 / +1 | +1 / +1 | +1 / +1 |
| Prime | buzz | +1 / 0 | +1 / 0 | +1 / 0 | +1 / 0 | +1 / 0 |
| Grimace shake | buzz | −1 / −1 | −1 / −1 | −1 / −1 | −1 / −1 | −1 / −1 |
| Crookie | buzz | −1 / −1 | −1 / −1 | −1 / −1 | −1 / −1 | −1 / −1 |
| Lunchly | buzz | aucun | 0 / −1 | 0 / −1 | −1 / −1 | −1 / −1 |
| Chamoy pickle | buzz | −1 / 0 | −1 / 0 | −1 / 0 | −1 / 0 | −1 / 0 |

- Vocabulaire : 6 justes, 3 sans conclusion, 1 faux (Prime) en juin 2024, décembre 2024 et juin 2025 ; 8, 1 et 1
  en décembre 2025.
- Ressenti : 4 justes et 6 sans conclusion en juin 2024 ; 5 et 5 ensuite ; jamais faux.
- Lunchly en décembre 2024 et juin 2025 : 2 commentaires « habitude » sur 127 puis 133, un peu plus de 1,5 %, donc 0.

## Ce qu'il faut savoir (limites)

1. **De tout petits nombres.** 54 à 147 commentaires par produit. Entre les deux seuils du vocabulaire, l'écart est
   de 1 ou 2 commentaires sur 100. Pour 6 produits sur 10, **un seul** commentaire jugé autrement changerait la
   valeur du vocabulaire (2 pour le chamoy pickle). La confiance le reflète : elle dépasse 0,5 pour le hojicha et le smash burger seulement.
2. **Le juge se trompe, et ses erreurs ont la taille du signal.** Plusieurs commentaires jugés « habitude » n'en sont
   pas : pour Prime, « I drink one sip everyday and this guy » (une blague sur le créateur) ; pour le matcha,
   « Soon everything will be made of Matcha » ; pour le crookie, « I'll continue the trend of the cookie jar ».
   Quand le signal tient à 2 commentaires, une erreur du juge suffit à le retourner.
3. **Prime est mal classé** (+1 au lieu de −1) : 2 commentaires « habitude » sur 54 (3,7 %), tous deux douteux. Le
   ressenti ne rattrape pas l'erreur : 31,5 % de négatifs, juste sous le seuil de 35 %.
4. **Le hot honey reste à 0** : 3 commentaires « habitude » sur 102 (2,9 %), juste sous 3 %. Baisser le seuil à
   2,5 % le ferait passer à +1, mais ce serait régler le seuil sur le cas qu'on regarde : on ne l'a pas fait.
5. **Seuils réglés sur les mêmes 10 cas.** Les seuils ont été choisis en regardant ces 10 produits (mesure de
   Juan-Salvador du 02/12). La réussite après coup est donc flatteuse : il faudrait la vérifier sur d'autres produits.
6. **Des vidéos choisies à la main**, en 2026, en sachant ce que chaque produit est devenu. Les commentaires disent ce
   que disent ces vidéos (beaucoup de mèmes pour le Grimace shake, de recettes pour le smash burger).
7. **Le rejeu ne prouve pas grand-chose ici.** Les commentaires sont surtout anciens (52 des 54 commentaires sur Prime
   datent de juin 2024 ou avant) : les valeurs changent peu d'une date à l'autre parce que ce sont les mêmes vidéos, pas
   parce que la source prévoit bien. Pour les produits récents (matcha à partir de 2024, Lunchly à partir de
   septembre 2024, hot honey à partir de juin 2025), la source ne dit rien aux premières dates.
8. **Un échantillon.** Jae-heun a fait juger 340 commentaires tirés au hasard par produit, pas tous ; on ne peut
   pas en juger d'autres sans relancer l'IA, ce que cette brique ne fait pas.
9. Les commentaires sont surtout en anglais ; les citations restent dans leur langue d'origine.

## Réglages

Tous en haut de `youtube_comments.py` :

| Réglage | Valeur | Sens |
|---|---|---|
| `MIN_COMMENTS` | 30 | en dessous, le signal ne dit rien |
| `FULL_SAMPLE` | 150 | commentaires lus pour un facteur « taille » plein |
| `VOCAB_DURABLE_MIN` / `VOCAB_BUZZ_MAX` | 3 % / 1,5 % | seuils du vocabulaire |
| `VOCAB_CAP` / `VOCAB_FULL_MARGIN` | 0,7 / 3 commentaires | confiance maximale, marge pleine |
| `NEG_BUZZ_MIN` / `NEG_DURABLE_MAX` | 35 % / 15 % | seuils du ressenti négatif |
| `NEG_CAP` / `NEG_FULL_MARGIN` | 0,6 / 10 commentaires | confiance maximale, marge pleine |

## Lancer

Depuis `ia/` :

- le tableau des deux signaux, sans date puis aux quatre dates du contrat :
  `../.venv/bin/python -m pipeline.signals.youtube_comments --all` (ou `--cutoff 2025-06` pour une seule date) ;
- les tests : `../.venv/bin/python -m pytest tests/test_youtube_comments.py`.

La brique n'écrit aucun fichier : le pipeline appelle `compute_signals(tendances, cutoff)`.

## Auteurs

- **Jae-heun Lee** (Data) : la collecte des commentaires, la consigne de l'IA et les jugements par qwen3:8b.
- **Juan-Salvador Alcorta** (Product) : la mesure des parts sur les 10 produits (02/12/2026) et le cadrage des deux
  signaux.
- Brique écrite par Claude le 02/12/2026, à partir du contrat du pipeline.
