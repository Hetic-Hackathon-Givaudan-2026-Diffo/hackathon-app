# Signal Google Trends (courbe des recherches)

Brique « Courbes Google Trends et prévisions », partie 1 sur 2 (la partie 2 est `previsions.md`).

**En une phrase** : pour chaque tendance, on lit la courbe des recherches Google des cinq dernières années et on applique
les règles de Valentin pour dire si elle a la forme d'une tendance durable (+1), d'un buzz (−1), ou s'il faut attendre (0).

**Auteurs** : les règles sont de **Valentin** (Data, règles version 7, fichier `courbes.py`). Les exports Google Trends
viennent de la branche 93 de l'équipe (**Valentin** et **Jae-heun**). Le code de Valentin est copié tel quel dans
`ia/pipeline/courbes.py` le 02/12/2026 (seule une mention d'auteur a été ajoutée en tête) ; la traduction en signal du
pipeline est dans `ia/pipeline/signals/google_trends.py`.

## 1. D'où viennent les données

- Un fichier par tendance : `data/google_trends/<tendance>.csv`, export hebdomadaire au format `semaine;valeur;partiel`,
  de fin novembre 2021 à fin novembre 2026, monde entier.
- La valeur va de 0 à 100 : 100 est la semaine la plus recherchée **de ce produit** sur la période exportée. On compare
  donc des formes de courbes, jamais des niveaux entre deux produits.
- Les semaines marquées `partiel` (pas encore finies au moment de l'export) sont ignorées.
- Sans date de décision, on lit jusqu'à **novembre 2026** (`REFERENCE_MONTH`, le dernier mois complet). Avec une date de
  décision (par exemple `2024-06`), on ne lit que les mois jusqu'à celui-là inclus : la suite n'est jamais lue.
- Une semaine compte dans le mois de son premier jour (comme dans le code de Valentin) : la dernière semaine d'un mois peut
  donc déborder de quelques jours sur le mois suivant.

**Exports faits à la main.** Les fichiers ont été téléchargés à la main sur le site Google Trends (un terme par fichier,
monde, 5 ans). Pour les rafraîchir : refaire l'export sur https://trends.google.com (5 dernières années, monde), garder le
format `semaine;valeur;partiel` et remplacer le fichier du même nom. Le terme exact tapé dans Google Trends n'est pas
enregistré avec les données : le lien de preuve est construit à partir du nom du fichier (`prime_drink.csv` donne la
recherche « prime drink »).

## 2. Les règles de Valentin, en mots simples

**Préparation.** Les semaines sont regroupées en mois (moyenne). Un mois vide est comblé à partir de ses voisins. Les
mesures se font sur une courbe adoucie (moyenne sur 3 mois) et sur les 60 derniers mois au plus.

**Courbe écartée** (pas de verdict) si l'une de ces conditions est vraie :

- moins de 24 mois de données ;
- plus de 20 % des mois ont dû être comblés ;
- moins de 12 mois au-dessus de 0 (trop peu de recherches).

**Les règles, dans l'ordre** (la première qui s'applique donne le verdict) :

| Règle | Ce qu'elle regarde | Verdict de Valentin |
|---|---|---|
| `absolu` | la courbe ne dépasse jamais 25 sur 100 alors que l'export dépasse la fenêtre d'au moins 6 mois : le vrai sommet est plus ancien | buzz |
| `eclair` | le sommet date de moins de 6 mois, et 12 mois avant le sommet le niveau était sous 30 % du sommet : montée éclair | buzz |
| `croissance` | la dernière année est au moins 2 fois plus haute que la première, le niveau gardé est d'au moins 25 % du sommet, et la dernière année tient à au moins 80 % de la meilleure année | durable |
| `retombee` | la dernière année est au moins 2 fois plus haute que la première, mais ne garde pas 80 % de la meilleure année : la montée est retombée | buzz |
| `declin` | la dernière année est au plus la moitié de la première | buzz |
| `fort` | sinon, le niveau gardé est d'au moins 50 % du sommet | durable |
| `faible` | sinon, le niveau gardé est sous 25 % du sommet | buzz |
| `milieu` | entre 25 % et 50 % : durable si au moins 68 % des mois sont au-dessus de 40 % du sommet (baisse lente), buzz sinon (retombée rapide) | durable ou buzz |

Le **niveau gardé** est la moyenne des 3 derniers mois rapportée au sommet. Pour un produit **saisonnier** (la courbe
d'une année ressemble à celle de l'année d'avant, ressemblance d'au moins 0,5), on prend plutôt le pic de l'année écoulée
rapporté au sommet, pour ne pas confondre un creux de saison avec une chute.

**Fiabilité.** On refait le classement sur 20 copies de la courbe légèrement brouillées (chaque mois bougé d'environ 8 %).
La fiabilité est la part des 20 copies qui gardent le même verdict. Elle devient la `confidence` du signal.

## 3. Ce que rend la brique

Un signal par tendance (contrat, section 3) :

| Champ | Contenu |
|---|---|
| `value` | +1 si Valentin dit durable ; −1 s'il dit buzz ; **0 si la règle est `eclair`** (voir la section 4) ; 0 si la courbe est écartée ou absente |
| `confidence` | la fiabilité de Valentin (de 0 à 1) ; 0 si la courbe est écartée ou absente |
| `rule` | le nom de la règle de Valentin (`croissance`, `retombee`, `eclair`…), `rejetee` pour une courbe écartée |
| `reasons` | les phrases de Valentin, telles qu'il les a écrites (au moins deux, avec des chiffres) ; pour une courbe écartée, les motifs du rejet |
| `measures` | `sommet` (sommet de la courbe adoucie, sur 100), `sommet_mois`, `actuel` (3 derniers mois / sommet), `evolution` (dernière année / première année ; vide si la première année est à 0), `tenue` (dernière année / meilleure année), `garde` (niveau gardé), `saisonnier`, `regle`, plus `verdict_valentin` (son verdict brut) et `mois` (mois analysés) |
| `months_since_peak` | mois écoulés depuis le sommet (sert au croisement : une courbe dont le sommet a moins de 12 mois pèse moitié moins) |
| `evidence` | une preuve : une ligne en français avec un chiffre, source « Google Trends », date = dernier jour du dernier mois lu, lien vers la courbe sur Google Trends (5 ans), fiabilité sur 100, statut « Retenu » si la valeur n'est pas 0, « À confirmer » sinon |

## 4. Le changement de la règle « éclair », et pourquoi

Chez Valentin, une montée éclair toute récente est classée **buzz**. Dans le pipeline, elle vaut **0, « à confirmer »**
(décision d'équipe du 02/12/2026).

Pourquoi : un sommet de moins de 6 mois ne dit pas encore si le produit va tenir ou retomber. Le texte de Valentin le dit
déjà lui-même : « trop tôt pour parler d'installation : à confirmer dans les prochains mois ». Le pipeline suit donc ce que
dit sa phrase plutôt que son étiquette.

Ce changement est fait dans la traduction en signal (`signals/google_trends.py`, fonction `to_value`), pas dans
`courbes.py` : le code de Valentin reste intact, et son verdict brut reste lisible dans `measures.verdict_valentin`.

Sur nos 10 cas, il ne joue qu'une fois : le crookie en juin 2024 (sommet en avril 2024). Valentin aurait dit buzz, ce qui
s'est révélé juste ; le pipeline dit « à confirmer ». C'est le prix de la prudence, et il faut le savoir.

## 5. Résultats après coup (données jusqu'à novembre 2026)

| Tendance | Hypothèse | Valeur | Règle | Fiabilité | Mois depuis le sommet |
|---|---|---|---|---|---|
| Matcha | durable | +1 | croissance | 1,00 | 3 |
| Hojicha | durable | +1 | croissance | 1,00 | 1 |
| Hot honey | durable | +1 | croissance | 1,00 | 6 |
| Smash burger | durable | +1 | croissance | 1,00 | 5 |
| Yuzu | durable | +1 | fort | 1,00 | 41 |
| Prime | buzz | −1 | declin | 1,00 | 44 |
| Grimace shake | buzz | −1 | retombee | 1,00 | 40 |
| Crookie | buzz | −1 | retombee | 1,00 | 31 |
| Lunchly | buzz | −1 | retombee | 1,00 | 25 |
| Chamoy pickle | buzz | −1 | declin | 1,00 | 34 |

**10 sur 10 conformes à l'hypothèse**, comme dans le test de Valentin (`docs/data/pipeline/sources-equipe/valentin/gtrends-verdicts.csv`).
**Attention : cette réussite est flatteuse.** Les règles de Valentin ont été réglées en regardant ces mêmes courbes ; le
vrai test est la section suivante.

## 6. Résultats au moment de décider (rejeu)

On coupe chaque courbe à une date passée, comme si on décidait ce jour-là sans voir la suite. Les résultats sont identiques
au rejeu de Valentin (`docs/data/pipeline/sources-equipe/valentin/rejeu_dates.py`).

| Tendance (hypothèse) | déc. 2023 | juin 2024 | déc. 2024 | juin 2025 | déc. 2025 |
|---|---|---|---|---|---|
| Matcha (durable) | +1 fort | +1 fort | +1 fort | +1 croissance | +1 croissance |
| Hojicha (durable) | +1 fort | +1 fort | +1 croissance | +1 croissance | +1 croissance |
| Hot honey (durable) | +1 fort | +1 fort | +1 fort | +1 croissance | +1 croissance |
| Smash burger (durable) | +1 fort | +1 croissance | +1 croissance | +1 croissance | +1 croissance |
| Yuzu (durable) | +1 fort | +1 fort | +1 fort | +1 fort | +1 fort |
| Prime (buzz) | **+1 croissance (faux, 9 mois après le sommet)** | −1 milieu | −1 faible | −1 faible | −1 faible |
| Grimace shake (buzz) | 0 écartée | −1 faible | −1 retombee | −1 retombee | −1 retombee |
| Crookie (buzz) | 0 écartée | 0 éclair | **+1 croissance (faux, 8 mois après le sommet)** | **+1 croissance (faux, 14 mois après)** | −1 retombee |
| Lunchly (buzz) | 0 écartée | 0 écartée | 0 écartée | 0 écartée | −1 retombee |
| Chamoy pickle (buzz) | **+1 fort (faux)** | **+1 croissance (faux, 5 mois après le sommet)** | −1 faible | −1 faible | −1 faible |
| **Bilan** | 5 justes, 3 à confirmer, 2 faux | 7 justes, 2 à confirmer, 1 faux | 8 justes, 1 à confirmer, 1 faux | 8 justes, 1 à confirmer, 1 faux | 10 justes |

La fiabilité vaut 1,00 partout, sauf le crookie en décembre 2024 (0,95) et les courbes écartées (0). Les courbes écartées
le sont faute de recherches (moins de 12 mois au-dessus de 0) : le Lunchly n'apparaît dans les recherches qu'en septembre
2024, le Grimace shake en juin 2023.

**Le point faible connu** : dans les 12 mois environ qui suivent un sommet, un buzz peut encore avoir l'air durable (Prime
fin 2023, chamoy pickle mi-2024, crookie fin 2024). Sa dernière année est encore haute par rapport à la première, et la
chute n'a pas eu le temps de peser. Le croisement en tient compte en divisant par deux le poids d'une courbe dont le sommet
a moins de 12 mois (contrat, section 4) ; mais les vraies tendances, souvent à leur sommet, sont freinées de la même façon.
Aucune durable n'a été classée buzz, à aucune date.

## 7. Limites

- **Réglé sur les mêmes cas** : la réussite après coup (10 sur 10) est flatteuse ; seuls les résultats au moment de décider
  disent quelque chose, et 10 cas restent peu.
- **Une trace du futur dans l'échelle** : Google fixe le 100 sur toute la période exportée (2021 à 2026). Même coupée à une
  date passée, la courbe est mesurée avec l'échelle d'aujourd'hui. Par exemple, le crookie était déjà recherché en 2022 et
  2023, mais son 100 est le pic d'avril 2024 : avant, ses semaines valent 0, 1 ou 2, et sa courbe est écartée en décembre
  2023 faute de mois au-dessus de 0. Un vrai rejeu demanderait des exports faits à chaque date.
- **Le flou après un sommet** (section 6).
- **La fiabilité** mesure si le verdict résiste à un petit bruit, pas s'il est juste : elle vaut 1,00 même pour les verdicts
  faux.
- **Exports manuels** : à refaire à la main, un terme par fichier ; le terme exact n'est pas enregistré.
- **La règle `absolu`** ne s'applique jamais avec ces exports : ils font 61 mois, il en faudrait au moins 66.
- **Le mois et la semaine** : une semaine est rangée dans le mois de son premier jour, elle peut déborder de quelques jours.

## 8. Lancer et vérifier

Depuis `ia/` :

```
../.venv/bin/python -m pipeline.signals.google_trends              # signaux à fin novembre 2026
../.venv/bin/python -m pipeline.signals.google_trends --cutoff 2024-06
../.venv/bin/python -m pipeline.signals.google_trends --replay     # tableau aux cinq dates de décision
../.venv/bin/python -m pipeline.courbes ../data/google_trends      # l'outil de Valentin, tel quel
../.venv/bin/python -m pytest tests/test_google_trends.py
```

Les tests vérifient, à partir du contrat : un signal par tendance, une valeur parmi −1, 0, +1, une confiance entre 0 et 1,
la famille « attention », des raisons en français avec un chiffre, sans tiret cadratin ni emoji ; un signal même sans
données ; la règle « éclair » à 0 ; et qu'avec une date de décision, changer toutes les semaines d'après ne change rien.
