# 0007. Afficher les résultats du pipeline Data à la place des données fictives

- Statut : acceptée, en partie remplacée par [0008](0008-api-donnees-pipeline.md) (les résultats sont aussi chargés en base et servis par l'API)
- Date : 2026-12-02
- Décideurs : l'équipe G18
- Complète : ADR 0004 (le contexte « données fictives uniquement ») et ADR 0005 (les données intégrées au front)

## Contexte

Jusqu'ici, l'interface combinée affichait des données inventées (web/src/donnees/fictives.ts). La Data a livré un pipeline (ia/pipeline/) qui lit des sources réelles (Google Trends, la presse mondiale GDELT, des commentaires YouTube), rend un verdict par tendance (durable, à confirmer ou buzz) avec ses raisons, sa confiance et sa courbe, puis propose et note des produits. La démo a lieu le 3 décembre.

## Options

1. Exporter les résultats du pipeline en JSON dans web/src/donnees/pipeline/, lus par le front : aucun changement d'architecture, faisable avant la démo.
2. Charger les résultats en base et les servir par l'API : conforme à l'architecture en couches, mais trop long avant la démo.
3. Garder les données fictives : aucun risque, mais la démo ne montre pas la méthode sur des cas réels.

## Décision

Nous choisissons l'option 1. Le pipeline tourne en local, à l'avance ; ses réponses d'IA sont figées dans cache/opportunities/ (versionné) ; ses sorties (sorties/) sont régénérées et non versionnées. Aucun modèle ne tourne en ligne.

## Conséquences

- Positives : la démo montre de vrais verdicts, avec leurs sources et leurs raisons ; le résultat est reproductible.
- Négatives, à accepter : le catalogue d'arômes et les produits restent simulés ou proposés par l'IA ; les règles ont été réglées sur les 10 tendances qui servent aussi à l'évaluation, la réussite affichée est donc flatteuse ; les commentaires YouTube sont des textes écrits par des personnes, conservés sans auteur.
- À revoir si : les résultats sont servis par l'API (option 2) ; de nouvelles tendances permettent une évaluation honnête.
