# 0008. Charger les résultats du pipeline en base et les servir par l'API

- Statut : acceptée
- Date : 2026-12-03
- Décideurs : l'équipe G18
- Revient sur : ADR 0007 (l'option 2, écartée avant la démo du 3 décembre)

## Contexte

Le front lit les résultats du pipeline Data dans trois fichiers JSON (`web/src/donnees/pipeline/` : 10 tendances, 8 produits, les coulisses), intégrés au site à la construction (ADR 0007). L'ADR 0007 a écarté leur chargement en base parce qu'il était trop long avant la démo, et prévoyait de revoir ce choix ensuite.

- En production, une seule image Docker tourne sur Render (l'API Express et le front), avec PostgreSQL sur Neon (ADR 0006). Le service Python `ia/` n'y est pas déployé, et aucun modèle ne tourne en ligne.
- `db/init/` n'est joué qu'au premier démarrage du conteneur PostgreSQL local : il ne sert à rien sur Neon. La base de production a besoin de migrations appliquées par l'application.
- Les trois JSON restent le contrat avec la Data : ni leur forme ni `ia/` ne changent.
- Le score d'opportunité se calcule à partir des quatre critères d'un produit, avec des poids fixes (`score()` de `web/src/donnees/fictives.ts`).

## Options

1. Garder les JSON dans le front (ADR 0007) : rien à faire, mais aucune API pour d'autres écrans ou d'autres équipes, et la base de production reste vide.
2. Charger les JSON en base au démarrage de l'API, puis les servir par des routes Express : une seule image, rien de plus à héberger. Le démarrage s'allonge un peu, et les données existent en deux endroits (les JSON, la base).
3. Servir les résultats par le service Python `ia/` : la Data garde la main, mais il faut déployer et maintenir un second service en production, et l'API Express l'appellerait de toute façon.
4. Un job de chargement séparé, lancé à la main ou par la CI : le démarrage reste court, mais c'est une étape de plus à ne pas oublier à chaque nouveau calcul.

## Décision

Nous choisissons l'option 2.

- Les migrations (`db/migrations/`) sont appliquées par l'API au démarrage, dans l'ordre, chacune dans une transaction, et suivies dans une table `schema_migrations`.
- Le chargement lit les trois JSON copiés dans l'image. Il calcule un hash SHA-256 de leur contenu : si ce hash est déjà chargé, il ne fait rien. Sinon, il remplace toutes les données en une seule transaction ; en cas d'erreur, la base garde l'ancien chargement.
- Si la migration ou le chargement échoue, le serveur démarre quand même : la santé et le front restent disponibles, et l'erreur est dans les logs.
- Le schéma est en troisième forme normale (tendances, signaux, produits, arômes, preuves, points de courbe, et les liens N-N entre eux). Les coulisses forment une ligne par chargement (`pipeline_runs`).
- Le score d'opportunité n'est pas stocké : l'API le calcule à chaque réponse avec la même règle que le front. Une seule source pour les critères, aucun score périmé possible.

## Conséquences

- Positives : les résultats sont lisibles par une API documentée dans `openapi.yaml` ; un nouveau calcul de la Data se déploie en remplaçant les JSON, sans script à lancer ; le chargement est rejouable et ne double rien.
- Négatives, à accepter : les données existent en deux endroits tant que le front lit encore ses JSON ; un nouveau calcul n'est chargé qu'au prochain démarrage ; le premier démarrage après un nouveau calcul est un peu plus long ; la règle du score existe en deux exemplaires (front et API) et doit rester identique.
- À revoir si : le front lit ses données par l'API (les JSON du front pourront alors disparaître) ; le chargement devient trop long pour le démarrage ; la Data publie ses résultats autrement que par ces trois fichiers.
