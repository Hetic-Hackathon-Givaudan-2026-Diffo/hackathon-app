# TrendLab

Un outil qui dit au marketing de Givaudan si une tendance alimentaire est durable ou un simple buzz, pourquoi, et quels produits lancer. Projet du groupe G18 « Road to CDI », Givaudan AI Innovation Challenge.

**Lien public : https://trendlab-g18.onrender.com** (le service s'endort après 15 minutes sans visite : la première ouverture peut prendre une minute).

## Ce que fait l'application

- **L'usine des tendances** (la racine du site) : chaque segment est un labo, et les meilleures opportunités sont classées par score en bas de l'écran.
- **La fiche d'un produit** : le verdict (durable, à confirmer ou buzz), ses raisons, un score sur 100, la courbe de la tendance, les preuves et les actions proposées.

Les versions 2D et 3D de test sont archivées hors du dépôt (dernier état : commit 4274813 de develop).

## Ce qui est réel, ce qui est simulé

Les tendances, leurs verdicts, leurs raisons et leurs courbes viennent de données réelles (Google Trends, la presse mondiale GDELT, des commentaires YouTube), traitées par le pipeline de la Data. Le catalogue d'arômes est simulé, et les produits sont proposés par une IA à partir de ce catalogue. Tout texte rédigé par une IA porte la mention « Rédigé par une IA ».

Les règles du pipeline ont été réglées sur les 10 tendances qui servent aussi à l'évaluation : la réussite affichée est donc flatteuse.

## Architecture

- **La Data calcule à l'avance, en local** : le pipeline (`ia/pipeline/`) lit les sources et juge les textes avec un modèle local. Les réponses de l'IA sont figées dans `cache/opportunities/`.
- **Le front lit des fichiers JSON** : les résultats sont exportés dans `web/src/donnees/pipeline/` ([ADR 0007](docs/adr/0007-donnees-reelles.md)).
- **En production** : une seule image Docker sur Render (l'API et le front), et la base PostgreSQL sur Neon (ADR 0006).
- **Aucune IA ne tourne en ligne.**

Le code : l'API en Node.js 24, TypeScript et Express (`api/`), le front en React, Vite et React Three Fiber (`web/`), PostgreSQL 17, et le service Data en Python (`ia/`).

## Lancer en local

### La démo, avec Docker seulement

Il suffit de **Docker** (Docker Desktop, ou Docker Engine avec Compose 2.24 ou plus).

```bash
git clone https://github.com/Hetic-Hackathon-Givaudan-2026-Diffo/hackathon-app.git
cd hackathon-app
docker compose up
```

Ouvrez **http://localhost:5173** quand le service `web` est prêt (`docker compose ps` l'affiche `healthy`). La première fois, comptez quelques minutes : Docker télécharge les images et installe les dépendances.

| Service | Rôle                                                  | Adresse               |
| ------- | ----------------------------------------------------- | --------------------- |
| `db`    | PostgreSQL, avec le schéma et les données simulées    | interne               |
| `ia`    | le service Data (FastAPI)                             | http://localhost:8000 |
| `deps`  | installe les dépendances Node une fois, puis s'arrête | aucune                |
| `api`   | l'API, une fois la base prête                         | http://localhost:3000 |
| `web`   | le front, une fois l'API prête                        | http://localhost:5173 |

- **Arrêter** : `Ctrl+C`, ou `docker compose down` depuis un autre terminal.
- **Repartir d'une base vide** : `docker compose down`, supprimez `db/data/`, puis `docker compose up`.
- **Configuration de l'API** : les valeurs de `api/.env.example`, remplacées par celles de `api/.env` s'il existe. Aucun fichier `.env` n'est nécessaire.
- **Ports** : 3000, 5173 et 8000 doivent être libres. Ne lancez pas `npm run dev` dans le dev container en même temps que la démo.

### Pour développer, dans le dev container

Prérequis : **Docker**, **VS Code** avec l'extension **Dev Containers**, et **Git** configuré avec votre nom et votre e-mail. Vous n'installez ni Node ni PostgreSQL sur votre ordinateur.

> **Sous Windows** : activez le moteur **WSL 2** dans Docker Desktop, et travaillez **dans WSL** (terminal Ubuntu), jamais dans `C:\`. Sinon la base de données refuse souvent de démarrer.

1. Clonez le dépôt : `git clone https://github.com/Hetic-Hackathon-Givaudan-2026-Diffo/hackathon-app.git`, puis `code hackathon-app`.
2. Dans VS Code : `F1`, puis **Dev Containers: Reopen in Container**. Les dépendances et `api/.env` sont créés automatiquement.
3. Dans le terminal de VS Code : `npm run dev`, puis ouvrez **http://localhost:5173** : l'usine des tendances s'affiche.

| Commande                              | Rôle                                            |
| ------------------------------------- | ----------------------------------------------- |
| `npm run dev`                         | lance l'API (port 3000) et le front (port 5173) |
| `npm run lint`                        | cherche les erreurs dans le code                |
| `npm run format`                      | met le code en forme                            |
| `npm run build`                       | vérifie que tout compile                        |
| `psql postgres://app:app@db:5432/app` | ouvre la base de données (`\q` pour quitter)    |

**Relancer le pipeline Data** : voir [`docs/data/pipeline/`](docs/data/pipeline/).

Ne commitez jamais une clé d'API : les secrets vont dans `api/.env`, qui n'est jamais envoyé sur GitHub.

### En cas de problème

| Symptôme                    | Solution                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------- |
| Le conteneur ne démarre pas | `F1`, puis **Dev Containers: Show Container Log**, puis **Rebuild Container**       |
| La page ne répond pas       | dans VS Code, l'onglet **Ports** doit afficher 3000 et 5173                         |
| Repartir d'une base propre  | `F1`, **Reopen Folder Locally**, supprimez `db/data/`, puis **Reopen in Container** |

## Contribuer

On ne pousse jamais directement sur `main` ni sur `develop` : GitHub le refuse. Partez de `develop` à jour, créez une branche `feature/` par ticket, commitez depuis le conteneur (un contrôle automatique refuse le commit en cas d'erreur), puis ouvrez une pull request vers `develop`. Elle ne peut être fusionnée que si la vérification **`qualite`** est verte.

## Documentation

- [`AGENTS.md`](AGENTS.md) : les règles du projet.
- [`docs/adr/`](docs/adr/) : les décisions, de 0001 à 0009.
- [`docs/data/`](docs/data/) : les sources de données et le pipeline.
- [`openapi.yaml`](openapi.yaml) : le contrat de l'API.
