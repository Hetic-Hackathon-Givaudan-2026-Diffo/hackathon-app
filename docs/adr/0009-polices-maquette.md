# 0009. Ajouter Barlow et Inter pour la maquette de l'interface

- Statut : proposée
- Date : 2026-12-03
- Décideurs : l'équipe G18
- Complète : ADR 0005 (« deux polices sous licence OFL ») et la règle des polices d'AGENTS.md

## Contexte

L'ADR 0005 a ajouté deux polices sous licence OFL, installées par npm : Atkinson Hyperlegible Next pour le texte et Familjen Grotesk pour les titres. AGENTS.md n'en autorise aucune autre, sauf Anton pour la seule enseigne 3D.

La maquette Figma de Flora du 3 décembre, reprise par le dépôt de l'interface (PR #2), dessine l'étagère de l'interface combinée avec d'autres polices : Barlow Semi Condensed et Barlow Condensed pour les titres et les étiquettes, Inter pour les onglets et les pastilles. Les trois sont sous licence OFL et publiées par @fontsource.

## Options

1. Ajouter les trois polices, seulement là où la maquette les demande (l'étagère), en gardant Atkinson et Familjen partout ailleurs.
2. Refuser la maquette sur ce point : l'étagère reste en Atkinson et Familjen, et l'écran s'écarte de la maquette validée.
3. Passer toute l'interface en Barlow et Inter : l'écran suit la maquette, mais tout le reste de l'interface et la version /v2-2d/ sont à revoir, la veille de la démo.

## Décision

Nous choisissons l'option 1. Dépendances ajoutées au workspace web, en version fixe 5.3.0 comme les deux autres : @fontsource/barlow-condensed (500, 700), @fontsource/barlow-semi-condensed (700) et @fontsource/inter (400, 500, 600). Chaque règle CSS qui les nomme garde `var(--titre)` ou `var(--texte)` en repli.

## Conséquences

- Positives : l'étagère suit la maquette ; les polices restent servies par le site (aucun appel à un service de polices) et sous licence OFL.
- Négatives, à accepter : cinq polices au lieu de deux, soit un téléchargement plus lourd au premier affichage ; deux familles de titres coexistent dans l'interface.
- À revoir si : la maquette passe toute l'interface en Barlow et Inter (Atkinson et Familjen pourraient alors disparaître) ; le poids des polices ralentit le premier affichage.
