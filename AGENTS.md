# AGENTS.md

API Express et front Vite en TypeScript, avec une usine en 3D (React Three Fiber), PostgreSQL 17, et le service Data en Python dans `ia/`, le tout dans un dev container.

## Lancer (dans le dev container)

- `npm run dev` : API sur le port 3000, front sur le port 5173. Pages : `/` (version principale, aussi servie en `/combinee/` pour les anciens liens), `/combinee/presentoir/`.
- Les versions 2D et 3D de test sont archivées hors du dépôt (dernier état : commit 4274813 de develop).
- `curl -s localhost:3000/api/health` répond `"status":"ok"`.
- Avant de finir : `npm run lint && npm run format:check && npm run build`, comme la CI `qualite`.

## Règles

- `openapi.yaml` d'abord, le code ensuite. Aucune route hors contrat.
- Routes de l'API : `api/src/`. Proxy `/api` : `web/vite.config.ts`.
- `web/src/` : `combinee/` (version principale), `commun/` (pièces partagées), `donnees/` (`pipeline/` : résultats du pipeline Data, exportés en JSON ; `fictives.ts` : catalogue d'arômes simulé), `batiment/`, `chaine/`, `labo/` et `personnages/` (l'usine 3D).
- Code en anglais, textes de l'interface en français. Exception : le front de l'interface combinée garde ses noms en français (ADR 0005). Tout nouveau fichier est en anglais.
- `patches/` contient un correctif de drei appliqué à l'installation : ne pas le supprimer, et le revérifier si drei change de version.
- `db/init/` n'est joué qu'au premier démarrage : supprimer `db/data/` pour le rejouer.
- En production, l'API n'appelle jamais de modèle : elle relit les réponses pré-calculées par la Data.
- Toute erreur de l'API suit le schéma `Erreur` de `openapi.yaml`.
- Une branche `feature/` par ticket, pull request vers `develop` avec `Closes #N`.
- L'IA peut aider à écrire du code ou de la documentation. L'auteur de la pull request en reste responsable, et la ligne `Co-Authored-By` est conservée.

## Qualité

- Les tendances viennent de données réelles (Google Trends, GDELT, YouTube), traitées à l'avance par le pipeline de la Data (ia/pipeline/). Le catalogue d'arômes est simulé. Chaque écran le dit.
- Un verdict (durable, à confirmer ou buzz) est affiché en texte, avec au moins une raison.
- Tout texte produit par l'IA porte la mention « Rédigé par une IA ».
- Polices : Atkinson Hyperlegible Next et Familjen Grotesk, installées par npm ; Barlow Condensed, Barlow Semi Condensed et Inter, installées par npm, pour la seule étagère de la maquette (ADR 0009). Exception : Anton (licence OFL), dans `web/src/assets/`, sert uniquement à l'enseigne 3D. Aucune autre.
- Interface : ni emoji, ni tiret cadratin.

## Décisions

Lis `docs/adr/` avant d'ajouter une dépendance. Pour changer une décision acceptée, propose un nouvel ADR et arrête-toi.

## Interdit

- `git commit --no-verify` et `eslint-disable`.
- `npm install` hors du conteneur.
- Une clé dans le code : les secrets vont dans `api/.env`.
- Publier le site ailleurs que sur l'hébergement décidé par l'équipe.
