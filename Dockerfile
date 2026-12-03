# Image de production : l'API et le front construit dans une seule image
# (architecture A), pour un hébergeur comme Render. Aucun secret ici :
# DATABASE_URL et PORT viennent de l'environnement de l'hébergeur.
# Le dev container et compose.yaml n'utilisent pas ce fichier.

# Étape 1 : construction, avec les outils de dev (TypeScript, Vite)
FROM node:24-trixie-slim AS build
WORKDIR /app
# Pas de hooks git : le dépôt n'est pas dans l'image
ENV HUSKY=0
# Les manifestes d'abord : la couche npm ci reste en cache tant qu'ils ne changent pas
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
# Le correctif de drei, appliqué par le postinstall (patch-package)
COPY patches patches
RUN npm ci
COPY api api
COPY web web
RUN npm run build

# Étape 2 : exécution, avec les seules dépendances de production et le code compilé
FROM node:24-trixie-slim
WORKDIR /app
ENV NODE_ENV=production
# L'API sert le front construit depuis ce dossier
ENV STATIC_DIR=/app/web/dist
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
# --ignore-scripts : ni husky (prepare de la racine) ni script d'installation
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/api/dist api/dist
COPY --from=build /app/web/dist web/dist
# Les migrations et les résultats du pipeline (le contrat avec la Data), lus au démarrage (ADR 0008)
COPY db/migrations db/migrations
COPY web/src/donnees/pipeline web/src/donnees/pipeline
ENV MIGRATIONS_DIR=/app/db/migrations
ENV PIPELINE_DIR=/app/web/src/donnees/pipeline
USER node
# Migrations, puis chargement du pipeline, puis le serveur. « ; » et non « && » : si une étape
# échoue, le serveur démarre quand même (santé et front disponibles) et l'erreur reste dans les logs.
CMD ["sh", "-c", "node api/dist/scripts/migrate.js; node api/dist/scripts/loadPipeline.js; exec node api/dist/index.js"]
