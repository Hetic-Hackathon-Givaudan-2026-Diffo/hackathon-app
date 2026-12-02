# Le croisement : de six signaux à un verdict

Le croisement est le cœur du pipeline 1. Pour chaque tendance, il lit l'avis des six sources et rend un verdict
parmi trois : **durable**, **à confirmer** ou **buzz**, avec une confiance, la liste « Pourquoi ce verdict », ce qui
ferait changer le verdict et jusqu'à six preuves.

- Auteur d'origine : **Valentin (Data)**, avec son score pondéré sur quatre sources
  (`docs/data/pipeline/sources-equipe/valentin/scoring.py`). L'équipe l'a adapté le 02/12 (contrat, section 4) ; les poids
  (version 1.1) ont été validés par Valentin le 02/12/2026.
- Code : `ia/pipeline/cross.py` (le calcul), `ia/pipeline/evaluate.py` (l'évaluation), `ia/tests/test_cross.py` (les
  tests). Réglages : `ia/pipeline/contract.py`.
- Résultats détaillés : `sorties/evaluation/evaluation.md` (et `evaluation.json`, `verdicts/`).

## 1. Ce que le croisement reçoit

Chaque source rend, pour chaque tendance, un **avis** :

- **+1** : signe de tendance durable ;
- **0** : on ne peut pas conclure (ou pas de données) ;
- **−1** : signe de buzz ;

et une **confiance** de 0 à 1 (la solidité de cet avis : quantité et fiabilité des données). Une confiance de 0 veut
dire « la source n'a rien pu dire ».

Les six sources forment deux familles :

| Source | Famille | Ce qu'elle regarde | Poids |
|---|---|---|---|
| Recherches Google (courbe) | attention | la courbe Google Trends sur 5 ans | 0,30 |
| Presse mondiale (nombre d'articles) | attention | le nombre d'articles GDELT par mois | 0,20 |
| Commentaires YouTube (nombre) | attention | le nombre de commentaires par mois | 0,05 |
| Presse mondiale (ce que disent les articles) | contenu | ce que racontent les articles récents | 0,25 |
| Commentaires YouTube (vocabulaire) | contenu | les commentaires qui parlent d'habitude, de recette, de rachat | 0,12 |
| Commentaires YouTube (ressenti négatif) | contenu | la part de commentaires négatifs | 0,08 |

- **Attention** : combien on en parle (les courbes).
- **Contenu** : ce que les gens en disent.

D'où viennent les poids : Valentin avait 4 sources (Google 0,30, GDELT 0,30, courbe YouTube 0,20, commentaires
YouTube 0,20). Avec six signaux, l'équipe a réparti les poids en version 1.1 (YouTube garde 25 % au total), et
Valentin les a validés le 02/12/2026. Ils sont choisis à la main, pas appris : 10 cas ne suffisent pas pour apprendre
des poids sans tricher.

## 2. Le calcul, étape par étape

**Étape 1, le poids effectif.** Chaque avis pèse : poids de la source × confiance de l'avis × facteur de pic.
Le facteur de pic vaut **0,5** pour une courbe (famille attention) dont le sommet date de **moins de 12 mois**, sinon 1.
Pourquoi : au sommet d'une courbe, un buzz ressemble à une tendance ; on ne sait pas encore s'il va retomber. On
écoute donc moins une courbe qui vient de culminer.

**Étape 2, le score.** Score = somme des (poids effectif × avis), divisée par la somme de **tous** les poids (1).
Il va de −1 (buzz franc) à +1 (durable franc). Une source absente, ou qui ne sait pas, **garde sa place au
dénominateur** : elle « ne sait pas », donc moins on en sait, plus le score se rapproche de 0. C'est l'idée de
Valentin (dans son code, une source absente comptait pour 0,5 sur une échelle de 0 à 1, ce qui revient au même).

**Étape 3, la couverture.** La part du poids total des sources qui ont dit quelque chose (confiance plus grande que 0).
Exemple : sans le contenu des articles (0,25), la couverture est au plus 0,75.

**Étape 4, l'accord.** Parmi les sources qui ont tranché (+1 ou −1), la part de leur poids effectif qui va dans le
sens du score. Toutes d'accord : 1. Si aucune n'a tranché : 1.

**Étape 5, la confiance du verdict.** Confiance = accord × couverture (idée de Valentin). Elle est haute quand
beaucoup de sources ont parlé et qu'elles disent la même chose. Ce n'est pas une probabilité.

**Étape 6, le verdict** (section suivante).

## 3. La règle des trois verdicts

| Verdict | Conditions (toutes nécessaires) |
|---|---|
| **durable** | score ≥ 0,25 ; au moins un avis +1 dans **chacune des deux familles** ; couverture ≥ 0,4 |
| **buzz** | score ≤ −0,25 ; couverture ≥ 0,4 |
| **à confirmer** | tous les autres cas |

- Le seuil 0,25 évite de trancher sur un score tiède.
- La couverture minimale 0,4 évite de trancher quand trop de sources se taisent.
- **Deux familles pour dire durable** : une courbe qui monte ne suffit pas (un buzz monte aussi). Il faut aussi que les
  gens en parlent comme d'une habitude (vocabulaire, ressenti, contenu des articles). Dire « durable » engage
  Givaudan à investir : la règle est plus exigeante que pour « buzz ».
- « À confirmer » n'est pas un échec : c'est le système qui dit « je ne sais pas encore ».

Valentin avait deux verdicts (durable ou buzz) ; l'équipe a ajouté « à confirmer » pour ne pas forcer un avis
quand les sources se contredisent ou se taisent.

## 4. Un exemple réel : Prime, après coup (novembre 2026)

Pourquoi ce verdict (`sorties/evaluation/verdicts/apres-coup.json`) :

| Source | Avis | Poids | Poids effectif | Confiance | Raison (extrait de la première phrase de la source) |
|---|---|---|---|---|---|
| Recherches Google (courbe) | −1 | 0,30 | 0,30 | 1,00 | moyenne de la dernière année 6 sur 100, contre 14 la première année : perte de 56% |
| Presse mondiale (nombre d'articles) | −1 | 0,20 | 0,20 | 1,00 | Un gros pic puis la retombée : 662 articles en janvier 2023, contre 12 par mois d'habitude |
| Commentaires YouTube (nombre) | −1 | 0,05 | 0,04 | 0,80 | Un pic de commentaires sans hausse durable : 3 549 en janvier 2022, contre 3 par mois d'habitude |
| Presse mondiale (ce que disent les articles) | 0 | 0,25 | 0 | 0 | pas de signal |
| Commentaires YouTube (vocabulaire) | +1 | 0,12 | 0,017 | 0,14 | 3,7 % des commentaires décrivent une habitude, une recette ou un rachat (2 sur 54 commentaires lus) |
| Commentaires YouTube (ressenti négatif) | 0 | 0,08 | 0,006 | 0,07 | 31,5 % des commentaires sont négatifs (17 sur 54) : on ne conclut pas |

Les sommets des trois courbes datent de plus de 12 mois (44, 46 et 58 mois) : pas de facteur de pic.

- **Score** = (−0,30 − 0,20 − 0,04 + 0,017 + 0) ÷ 1 = **−0,52**.
- **Couverture** = 0,30 + 0,20 + 0,05 + 0,12 + 0,08 = **0,75** (le contenu des articles manque).
- **Accord** = 0,54 ÷ (0,54 + 0,017) = 0,97 : seul le vocabulaire YouTube, très peu sûr de lui (2 commentaires sur 54),
  va contre.
- **Confiance** = 0,97 × 0,75 = **0,73**.
- **Verdict** : score ≤ −0,25 et couverture ≥ 0,4 : **buzz**.
- **Ce qui ferait changer le verdict** : « Sans Recherches Google (courbe), le verdict passerait à à confirmer. »
  (sans elle, le score tombe à −0,22, au-dessus du seuil de −0,25).

Deux autres cas parlants, au même moment :

- **Hot honey** : trois courbes à +1, score +0,26, mais aucun avis +1 dans la famille contenu (les commentaires
  YouTube ne concluent pas, le contenu des articles manque) : **à confirmer**. C'est la règle des deux familles qui
  joue.
- **Hojicha** : les courbes Google et GDELT ont leur sommet il y a 1 et 6 mois : leurs poids effectifs sont divisés
  par deux (0,15 au lieu de 0,30, et 0,10 au lieu de 0,20). Le verdict reste **durable** (score +0,35), mais il ne
  tient qu'à Google : « Sans Recherches Google (courbe), le verdict passerait à à confirmer. »

## 5. Ce qui ferait changer le verdict

C'est le test de robustesse de Valentin (« retirer une source ») repris pour l'écran. On retire chaque source à son
tour et on refait le calcul :

- si le verdict change, une phrase : « Sans *source*, le verdict passerait à *verdict*. » ;
- si aucune source seule ne le fait changer : « Le verdict tient sans chacune des sources : en retirer une seule,
  quelle qu'elle soit, ne le change pas. »

Une source retirée devient **absente** : elle garde son poids au dénominateur, comme une source qui n'a pas de
données (étape 2). C'est ce que dirait vraiment le système s'il n'avait pas cette source. Valentin, lui, retirait
aussi le poids de la source ; le contrat ne tranche pas, nous avons choisi la version cohérente avec l'étape 2.

## 6. Les preuves

Jusqu'à **6** preuves par tendance :

1. d'abord **une par source présente** (qui a dit quelque chose et qui a au moins une preuve) ;
2. puis on complète avec les sources qui vont **dans le sens du verdict** (+1 pour durable, −1 pour buzz, le sens du
   score pour à confirmer), la plus lourde d'abord ;
3. à l'intérieur d'une source, la preuve la plus fiable d'abord.

L'ordre affiché suit le même classement : les sources d'accord avec le verdict d'abord, les sources contraires en
dernier. Une source qui ne sait pas (confiance 0) ne donne pas de preuve ; une même preuve n'apparaît qu'une fois.

## 7. Phase, courbe, élan

Ils sont repris tels quels des prévisions d'Ayoub (`docs/data/pipeline/previsions.md`). Si une tendance n'a pas de prévision :
phase « émergence » quand le verdict est « à confirmer », sinon « maturité » ; pas de courbe ; élan 0 ; évolution
sur un an 1,0 (stable). Ces champs n'ont aucun effet sur le verdict.

## 8. Les résultats

Évaluation du 02/12/2026, lancée sur les briques présentes ce jour-là. **Le contenu des articles GDELT n'était pas
encore prêt** : son poids (0,25) est resté au dénominateur partout, ce qui rend le croisement plus prudent.

**Attention : la réussite est flatteuse.** Les règles de Valentin et de Jae-heun ont été réglées en regardant ces
mêmes 10 tendances. Et le résultat attendu (5 durables, 5 buzz) est une hypothèse de l'équipe, que le croisement ne
lit jamais : seule l'évaluation la compare aux verdicts.

| Date de décision | Justes / faux / à confirmer | Réussite sur les cas tranchés | Part à confirmer |
|---|---|---|---|
| après coup (novembre 2026) | 9 / 0 / 1 | 100 % | 10 % |
| juin 2024 | 3 / 0 / 7 | 100 % | 70 % |
| décembre 2024 | 3 / 0 / 7 | 100 % | 70 % |
| juin 2025 | 5 / 0 / 5 | 100 % | 50 % |
| décembre 2025 | 9 / 0 / 1 | 100 % | 10 % |

Ce qu'on en retient :

- **Le croisement ne se trompe jamais, mais il s'abstient souvent au début.** Aucun verdict faux, à aucune date. En
  juin 2024, il dit « à confirmer » pour 7 tendances sur 10 : Lunchly n'existait pas encore, Crookie et Chamoy pickle
  étaient à leur sommet ou juste après (leur courbe Google ne disait pas encore buzz), la courbe GDELT de Prime disait
  encore +1, et la famille contenu ne concluait pas pour Matcha et Hot honey (score assez haut, mais aucun +1 côté
  contenu). Hojicha restait juste sous le seuil (+0,21).
- **Les sources seules se trompent, le croisement corrige.** Au 2024-06, la courbe GDELT seule a 2 faux sur 6 cas
  tranchés, la courbe YouTube 1 sur 4, Google 1 sur 8 ; le croisement, lui, n'en a aucun.
- **Hot honey reste « à confirmer » à toutes les dates** : ses courbes montent, mais les commentaires YouTube ne
  concluent pas et le contenu des articles manque. C'est le seul « à confirmer » après coup.

## 9. Ce que montre l'ablation (chaque source retirée tour à tour)

| Source retirée | Justes après coup (sur 10) | Effet |
|---|---|---|
| Recherches Google (courbe) | 2 au lieu de 9 | la colonne vertébrale : sans elle, presque tout devient « à confirmer » |
| Commentaires YouTube (vocabulaire) | 6 au lieu de 9 | seule source de contenu qui dit souvent +1 : sans elle, la règle des deux familles bloque les durables |
| Presse mondiale (nombre d'articles) | 7 au lieu de 9 | deuxième courbe : elle aide Matcha et Smash burger à passer le seuil |
| Commentaires YouTube (nombre) | 9 | ne change rien (poids 0,05) |
| Commentaires YouTube (ressenti négatif) | 9 | ne change rien après coup (un seul cas au 2025-12 : Hojicha) |
| Presse mondiale (ce que disent les articles) | 9 | absente de cette évaluation |

Aucune source retirée n'a créé de verdict faux : retirer une source rend le plus souvent le système plus prudent.
Dans quelques cas, retirer une source qui allait contre fait trancher, toujours dans le bon sens (Prime devient buzz
sans la courbe GDELT en juin et décembre 2024 ; Crookie devient buzz sans Google en juin 2025). Le détail par date
est dans `sorties/evaluation/evaluation.md`.

**Sensibilité au seuil** (pour information, le seuil reste 0,25) : à 0,15, le croisement tranche un peu plus tôt
(4 à 6 justes en 2024-2025, toujours 0 faux) ; à 0,35, il s'abstient beaucoup plus (1 juste en 2024). 0,25 est un
compromis raisonnable sur ces 10 cas, sans que ce soit une preuve.

## 10. Limites

- **10 cas seulement**, ceux qui ont servi à régler les sources : la réussite est flatteuse. Seul un test sur des
  tendances nouvelles dirait la vraie réussite.
- **Le résultat attendu est une hypothèse** de l'équipe, pas une vérité mesurée.
- **Le contenu des articles GDELT ne se rejoue pas** à une date passée (on ne sait pas ce que disaient les articles
  à cette date) : il rend 0 avec une confiance 0, son poids reste au dénominateur, et le croisement s'abstient plus
  souvent au rejeu. C'est voulu.
- **Les vidéos YouTube ont été choisies à la main en 2026**, en connaissant la suite : même coupés à une date, les
  commentaires gardent un peu de ce regard après coup.
- **Les poids et les seuils sont choisis à la main**, pas appris.
- **La confiance n'est pas une probabilité** : c'est « combien de sources ont parlé » × « sont-elles d'accord ».

## 11. Réglages (dans `ia/pipeline/contract.py`)

| Réglage | Valeur | Rôle |
|---|---|---|
| `WEIGHTS` | voir le tableau des sources | poids nominaux, version 1.1 |
| `THRESHOLD` | 0,25 | score minimal (en valeur absolue) pour trancher |
| `MIN_COVERAGE` | 0,4 | couverture minimale pour trancher |
| `RECENT_PEAK_MONTHS` | 12 | une courbe dont le sommet est plus récent pèse moins... |
| `PEAK_FACTOR` | 0,5 | ... de ce facteur |

## 12. Choix de lecture (là où le contrat ne dit rien)

- « Un avis +1 » (règle des deux familles) veut dire +1 **avec une confiance plus grande que 0** : une confiance 0
  veut dire que la source n'a rien pu dire.
- « Sans une source » (ce qui ferait changer le verdict, ablation) : la source devient absente et garde son poids
  au dénominateur.
- Si le score vaut exactement 0, aucune source n'a « son signe » : l'accord vaut 0 dès qu'une source a tranché.
- Si une source envoie deux avis pour la même tendance (cela ne devrait pas arriver), on garde le plus confiant et on
  le signale dans le journal.
- Les comparaisons aux seuils tolèrent les erreurs d'arrondi des ordinateurs ; les chiffres sont arrondis à 4
  décimales à la sortie.

## 13. Lancer

Depuis `ia/` :

```
../.venv/bin/python -m pytest tests/test_cross.py        # les tests
../.venv/bin/python -m pipeline.evaluate                 # l'évaluation complète (toutes les dates)
../.venv/bin/python -m pipeline.evaluate --skip gdelt_content   # sans l'étape en ligne
```

Le croisement lui-même est appelé par le chef d'orchestre (`python -m pipeline.run`), qui écrit
`sorties/cross/verdicts.json`. `cross.write_verdicts()` et `cross.load_verdicts()` écrivent et relisent ce fichier.
