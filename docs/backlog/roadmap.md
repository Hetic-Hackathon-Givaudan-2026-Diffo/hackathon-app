# Roadmap

On repart de zéro : 6 tickets, dans l'ordre. Un ticket commence quand le précédent a livré, sauf mention contraire.

```
1. Données ─► 2. Veille ─► 3. Barème ─► 4. Score vers le front ─► 5. Rédaction ─► 6. Démo
```

| #   | Ticket              | Ce qu'on obtient                           | IA ?                                       |
| --- | ------------------- | ------------------------------------------ | ------------------------------------------ |
| 1   | Données             | les courbes des tendances, dans un fichier | non                                        |
| 2   | Veille              | des signaux triés et jugés                 | seulement pour la pertinence, et plus tard |
| 3   | Barème              | un score sur 100 par tendance              | non                                        |
| 4   | Score vers le front | le score et les signaux à l'écran          | non                                        |
| 5   | Rédaction           | une recommandation écrite par produit      | oui                                        |
| 6   | Démo                | un parcours prêt à présenter               | non                                        |

---

## 1. Données

Récupérer les courbes mensuelles des tendances depuis GDELT, Google Trends et Open Food Facts, en partant de `ia/pipeline/echantillon.py`.

Deux endroits :

- **Échantillon de test** : quelques tendances, dans `docs/data/echantillon.csv`.
- **Données réelles** : en local seulement, jamais commitées. Fichiers bruts dans `ia/data/`, données propres dans PostgreSQL avec `simulated = false`.

Tâches :

1. Ajouter les 8 tendances de `cas.md` à `TENDANCES`.
2. GDELT : télécharger les 5 nouvelles avec `telecharger-gdelt`.
3. Google Trends : 2 exports à la main (4 tendances + « cheesecake » chacun).
4. Google Trends : adapter la lecture à 2 fichiers.
5. Open Food Facts : essayer la recherche sur « oat milk ».
6. Open Food Facts : compter les produits ajoutés par mois, rapportés au total.
7. Ajouter `ia/data/` au `.gitignore` et une table `releves` pour les courbes réelles.
8. Lancer `construire`, citer les sources et leurs licences dans `echantillon.md`.

- [ ] Les trois sources sont dans l'échantillon
- [ ] Les données réelles sont en base, et rien de réel n'est commité

## 2. Veille

La Sentinelle collecte les sources (GDELT, Wikipédia, RSS, Open Food Facts). Le garde-fou écarte les mauvais signaux (doublon, sans source, publicité, hors sujet). Les juges donnent un verdict à ceux qui restent (fraîcheur, fiabilité, pertinence).

On commence avec des règles simples. Le modèle ne vient qu'ensuite, pour la pertinence, si les mots-clés ne suffisent pas.

- [ ] Chaque signal a un titre, une source et une date
- [ ] Chaque signal a un verdict (Retenu, À confirmer, Écarté) et une raison
- [ ] Réponse en moins de 10 s

## 3. Barème

Écrire les règles des notes sur 100 dans `ia/config/bareme.yaml`, en code, sans IA, et les appliquer aux données et aux signaux jugés.

- Dynamique : durée, ampleur, une montée progressive vaut plus qu'un pic soudain.
- Diversité : nombre de sources différentes.
- Crédibilité : verdicts des juges, mots utilisés.
- Mise en rayon : Open Food Facts.
- Potentiel Givaudan.

- [ ] `bareme.yaml` existe et chaque critère donne une note sur 100 avec une phrase
- [ ] Le script sort le score de chaque tendance, classée durable ou buzz avec au moins une raison

## 4. Score vers le front

Déclarer les routes dans `openapi.yaml`, enregistrer les scores et les signaux en base, et les afficher dans les écrans existants.

- [ ] La liste des produits classés par score s'affiche
- [ ] La page d'un produit montre son score, ses critères, sa courbe et ses signaux
- [ ] Chaque écran affiche « Données simulées »

## 5. Rédaction

Le modèle rédige la recommandation d'un produit à partir de sa fiche (score, critères, signaux). Pas de RAG : la fiche tient dans le prompt. Le score et le palier ne viennent jamais du modèle.

- [ ] Chaque produit a une recommandation écrite, marquée « Rédigé par une IA »
- [ ] Au-delà de 10 s, l'écran affiche un message de secours

## 6. Démo

Préparer le parcours de présentation, de la liste des produits jusqu'à la recommandation.

- [ ] Le parcours marche de bout en bout, modèle allumé puis éteint
- [ ] Les sources et leurs licences sont citées
