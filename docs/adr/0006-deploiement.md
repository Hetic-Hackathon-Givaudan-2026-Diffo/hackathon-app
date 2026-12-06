# 0006. Déployer l'API et le front sur Render, et la base sur Neon

- Statut : acceptée
- Date : 2026-11-30
- Décideurs : l'équipe G18

## Contexte

Le projet doit avoir un lien public avant la mise en ligne du 2 décembre, et rester en ligne jusqu'au 31 décembre. Il tient en une image Docker (l'API Express, qui sert aussi le front) et une base PostgreSQL 17.

- Le budget est de 0 €, sans carte bancaire.
- Aucun secret dans l'image : la configuration passe par les variables d'environnement de l'hébergeur.
- L'IA ne tourne pas en ligne : ses réponses sont en cache.
- Une seule personne en Tech s'occupe du déploiement.

Les critères ont été écrits avant de comparer les hébergeurs :

1. Coût de 0 €, sans carte bancaire.
2. Image Docker acceptée telle quelle.
3. Base qui tient jusqu'au 31 décembre.
4. Région en Europe.
5. Déploiement automatique depuis `main`.
6. Disponibilité.

## Options

Éliminées d'office :

- Koyeb, Fly.io et Google Cloud Run : une carte bancaire est exigée (critère 1).
- Railway : 1 $ de crédit seulement (critère 1).
- La base gratuite de Render : elle expire au bout de 30 jours (critère 3).

Comparées :

1. Option A, Render (API et front dans l'image) et Neon (base) : un seul service à déployer.
2. Option B, Vercel (front), Render (API) et Neon (base) : le front sort de l'image, ce qui fait deux déploiements à tenir.
3. Option C, Azure for Students : l'image et la base chez un seul fournisseur.

| Critère (sur 10)                         | A : Render + Neon       | B : Vercel + Render + Neon                   | C : Azure for Students                    |
| ---------------------------------------- | ----------------------- | -------------------------------------------- | ----------------------------------------- |
| 1. 0 € sans carte bancaire               | 10                      | 10                                           | 6 (crédit limité, vérification étudiante) |
| 2. Image Docker acceptée telle quelle    | 10                      | 6 (front hors de l'image, deux déploiements) | 9                                         |
| 3. Base qui tient jusqu'au 31/12         | 9                       | 9                                            | 6 (si le crédit s'épuise, tout s'arrête)  |
| 4. Région en Europe                      | 9                       | 9                                            | 9                                         |
| 5. Déploiement automatique depuis `main` | 9                       | 10                                           | 6 (à configurer soi-même)                 |
| 6. Disponibilité                         | 5 (veille après 15 min) | 6 (le front ne dort pas, l'API si)           | 9                                         |
| **Total (sur 60)**                       | **52**                  | **50**                                       | **45**                                    |

## Décision

Nous choisissons l'option A, qui obtient la meilleure note.

- Un Web Service Render gratuit, « trendlab-g18 », à Francfort : il construit l'image depuis la branche `main`, se déploie automatiquement et vérifie sa santé sur `/api/health`.
- Une base Neon PostgreSQL 17, à Francfort.
- Les deux sont reliés par `DATABASE_URL` (avec `sslmode=require`), dans les variables d'environnement de Render.
- L'IA ne tourne pas en ligne : les réponses sont pré-calculées et versionnées dans le dépôt (ADR [0007](0007-donnees-reelles.md) et [0008](0008-api-donnees-pipeline.md)).

Lien public : https://trendlab-g18.onrender.com

## Conséquences

- Positives : 0 € et aucune carte bancaire ; une seule image à déployer, à chaque fusion sur `main` ; aucun secret dans le dépôt ni dans l'image.
- Négatives, à accepter : le service se met en veille après 15 minutes sans visite, et le réveil prend environ 1 minute ; 512 Mo de mémoire ; le morceau 3D du front pèse environ 858 ko.
- À revoir si : le site doit rester en ligne après le 31 décembre ; un budget permet une offre sans mise en veille.
