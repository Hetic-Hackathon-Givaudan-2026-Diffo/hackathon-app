# 0005. Adopter l'interface combinée (2D et 3D) retenue au test utilisateur

- Statut : acceptée, complétée par [0009](0009-polices-maquette.md) (trois polices de plus pour l'étagère de la maquette)
- Date : 2026-12-02
- Décideurs : l'équipe G18

## Contexte

Le test utilisateur du 1er décembre a comparé trois interfaces sur les mêmes données fictives : la 2D (les tubes), la 3D seule et une version combinée. L'équipe retient la version combinée. Elle utilise déjà les versions du dépôt (React 19.3, Vite 8.3, TypeScript 6.0, Node 24). La démo a lieu le 3 décembre.

## Options

1. Reprendre l'interface combinée du test dans web/, à la place des écrans actuels : elle est déjà testée. Le code est en français, et les données sont dans le front.
2. Garder les écrans actuels et y ajouter des éléments 3D : l'architecture en couches est conservée, mais tout est à refaire en un jour.
3. Garder deux fronts séparés : deux applications à déployer et à maintenir.

## Décision

Nous choisissons l'option 1. Dépendances ajoutées : three 0.169, @react-three/fiber 9.8, @react-three/drei 10.7, deux polices sous licence OFL (@fontsource), et patch-package pour un correctif de drei (étiquettes Html sous React 19).

## Conséquences

- Positives : l'interface testée par les utilisateurs part en ligne ; la page /v2-2d/ sert de repli si la 3D est trop lente.
- Négatives, à accepter : le code du front est en français, par exception ; les données sont dans web/src/donnees/ et le front n'appelle pas encore l'API ; les anciens écrans (Distillerie, lecture d'un tube) restent dans l'historique git.
- À revoir si : le front lit ses données par l'API (prochaine étape) ; le correctif de drei devient inutile après une mise à jour de drei.
