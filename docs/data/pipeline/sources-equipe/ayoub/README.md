# Hackathon Givaudan : buzz ou tendance ?

Le projet utilise désormais **uniquement les 10 fichiers Google Trends** (yuzu, smash burger, Prime, matcha, Lunchly, hot honey, hojicha, Grimace shake, crookie, chamoy pickle). Les anciennes données GDELT et l'ancien notebook sont rangés dans `_archive/` (rien n'a été supprimé).

## Structure
| Chemin | Contenu |
|---|---|
| `data/raw/google_trends/` | les 10 CSV hebdomadaires (`semaine;valeur;partiel`), nov. 2021 à nov. 2026 |
| `analyse_tendances.ipynb` | notebook principal : relance l'analyse et affiche les résultats |
| `analyse/analyse.py` | le code complet (classement, prévision 6 mois, projection 5 ans, page HTML) |
| `analyse/template.html` | gabarit de la page interactive |
| `outputs/tableau_de_bord.html` | **la page à montrer au jury** (autonome, fonctionne hors ligne) |
| `outputs/rapport_tendances.pdf` | rapport PDF pour les équipes produit, régénéré à chaque exécution (textes et chiffres calculés, rien en dur) |
| `outputs/fiches_produits/` | une fiche PDF par produit (classement et pourquoi, 4 graphiques, prévisions, test, recommandation), régénérée à chaque exécution |
| `analyse/rapport.py` | le code qui fabrique le rapport global et les fiches |
| `outputs/classement.csv` | classement buzz / tendance + chiffres clés |
| `outputs/previsions_6_mois.csv` | 26 semaines, médiane + zones 50 % et 80 % |
| `outputs/projections_5_ans.csv` | 60 mois, médiane + zones 50 % et 80 % |
| `_archive/` | ancien projet GDELT, conservé pour mémoire |

## Relancer
```
pip install pandas numpy statsmodels reportlab matplotlib
python analyse/analyse.py
```
Résultats reproductibles (graine aléatoire fixée).

## Méthode (résumé)
- **Classement** : buzz = pic au moins 8 fois au-dessus du niveau habituel et niveau actuel < 30 % du pic ; sinon tendance, selon l'évolution sur 12 mois.
- **6 mois** : lissage exponentiel (ETS) sur le logarithme, saisonnalité annuelle quand elle est nette (matcha, hot honey, smash burger), 2 000 simulations, testé en cachant les 6 derniers mois.
- **5 ans** : 5 000 scénarios où la croissance actuelle s'essouffle chaque année. Un scénario, pas une prédiction.
- Chaque série Google Trends a sa propre échelle (100 = record du produit) : on compare des formes, pas des niveaux.
