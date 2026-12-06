# Rétrospective : la collaboration

- Équipe : G18 « Road to CDI »
- Auteurs : Erica Diffo Dedzo
- Période : du 09/11/2026 au 04/12/2026

## Le contexte

Nous étions sept : deux Products, trois Data et moi, seule en Tech.

Je suis en alternance. Une partie du projet est tombée pendant ma période en entreprise.

Au départ, le plan était un prototype avec des données simulées. À la fin, l'outil affiche les vraies tendances calculées par la Data.

Un nouveau membre nous a rejoints en cours de projet. Il a fallu l'aider à comprendre le sujet et à s'intégrer.

## La chronologie

- **13/11** : première présentation, 4 minutes pour toute l'équipe. Le prototype tournait sur des données simulées.
- **29/11** : je découvre les consignes de la semaine 2 en rentrant de l'entreprise. Je fais l'état du dépôt.
- **30/11** : je choisis l'hébergement (Render). Je ferme l'ancien backlog avec le label `won't`, pour garder la trace de ce qu'on ne fait pas.
- **01/12** : test utilisateur. L'interface combinée est retenue (ADR 0005). La base gratuite de Render expire en 30 jours : je passe sur Neon. Les Products écrivent les user stories (#63 à #90).
- **02/12** : j'intègre l'interface retenue au test et je la mets en ligne. Les vraies données de la Data arrivent dans l'interface (#98, ADR 0007). J'ajoute le survol de la courbe et l'indicateur du cache (#100).
- **03/12** : démo devant l'enseignant. À midi, je découvre que l'oral de la Data note une API accessible de l'extérieur. Je charge les données en base au démarrage (#105, ADR 0008). J'intègre les retours des Products sur l'interface (#107, puis un correctif #110).
- **03/12, soir** : la Data ajoute les routes `/api/trends` (#113).
- **04/12** : oral de l'équipe.

## Avec la Data/IA

**Ce qui a marché**

- On s'est mis d'accord sur un contrat : le pipeline produit des fichiers JSON, l'interface les lit. Chacun avançait sans casser le travail de l'autre (ADR 0007).
- Quand quelqu'un bloquait, un autre venait aider.

**Les difficultés**

- Je comprenais mal leur pipeline au début. J'ai dû poser beaucoup de questions pour expliquer le score et le verdict.
- Le 03/12 à midi seulement, j'ai vu que leur grille notait l'API sur 5 points. C'était tard.

**Ce que j'ai fait**

- Le 02/12, je leur ai envoyé le schéma de données utilisé par l'interface, pour ne rien casser.
- Le 03/12, j'ai créé les tables et le chargement des données au démarrage (#105).

**Le résultat**

- Les vraies tendances sont en ligne. La Data a pu écrire ses routes sur une base déjà remplie (#113).

## Avec le Product

**La vision** : un outil que Camille comprend sans aide. C'est le test utilisateur du 01/12 qui a tranché pour l'interface combinée.

**Les priorités** : les user stories des Products, avec leurs critères d'acceptation, dans GitHub Projects. Dans les PR, j'écrivais « Lié à » et jamais « Closes » : ce sont les Products qui ferment une story, après vérification.

**Les arbitrages**

- Le 02/12, je n'ai pas restructuré le front avant la démo. Trop risqué la veille.
- Le 03/12, j'ai fait passer l'API de la Data avant les nouvelles maquettes. L'oral de la Data était le lendemain.

**Les désaccords et leur issue**

- On a eu du mal à s'aligner, surtout la première semaine : chacun avait ses objectifs de fin de journée.
- La deuxième semaine, nos objectifs communs passaient en premier en fin de journée. Ça a mieux marché.

## Mes décisions de tech-lead

**Celles qui ont marché**

- Proposer à la Data un schéma de données (02/12) : les tables, leurs relations et le format attendu par l'interface. Il a servi de base aux tables chargées en production (#105).
- Render et Neon plutôt que la base Render, qui aurait expiré avant le 31/12 (ADR 0006).
- Le front lit les JSON plutôt que l'API la veille de la démo. L'API existe, mais la brancher risquait de tout casser (ADR 0007).
- Charger la base au démarrage sur Render, parce que le réseau de l'école bloque le port 5432 (ADR 0008).
- Demander à Claude Code de me demander avant chaque commande, et ne jamais le laisser fusionner.

**Celles que je regrette**

- J'ai intégré des changements d'interface le jour même de leur arrivée (03/12). Ça a créé un bug visible seulement en production, au survol des labos.
- Je n'ai pas protégé la branche develop. Une PR a été fusionnée sans relecture (#113).
- J'ai découvert les consignes de la semaine 2 tard (29/11). J'aurais dû les lire avant ma période en entreprise.

## La prochaine fois

1. Protéger develop et main sur GitHub : une relecture obligatoire avant chaque fusion.
2. Chaque matin, écrire les objectifs du jour de chaque rôle dans un seul fil partagé.
3. Geler l'interface 24 heures avant une démo : après ça, seulement des correctifs.
