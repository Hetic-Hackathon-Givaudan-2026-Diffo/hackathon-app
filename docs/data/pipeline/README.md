# Pipeline Data G18 : des sources réelles aux produits affichés à l'écran

Le pipeline calcule **à l'avance** ce que l'écran affiche : il n'est pas une route de l'API (`AGENTS.md` : « En
production, l'API n'appelle jamais de modèle : elle relit les réponses pré-calculées par la Data »). Il réunit deux
parties, qui partagent le même code (`ia/pipeline/`), les mêmes données (`data/`) et les mêmes sorties (`sorties/`) :
le pipeline 2 lit directement ce que le pipeline 1 écrit.

```
 data/ (Google Trends, GDELT, YouTube)
        │
        ▼
 PIPELINE 1 : signaux → prévisions → croisement ──▶ sorties/cross/verdicts.json
        │                                                    │
        ▼                                                    ▼
 PIPELINE 2 : opportunités (produits notés) → export ──▶ sorties/opportunities/products.json
              (data/catalogue_aromes.json)                sorties/front/{tendances,produits,coulisses}.json
                                                                     │ --vers-ecran
                                                                     ▼
                                                          web/src/donnees/pipeline/*.json  (lus par l'écran)
```

| Page | Contenu |
|---|---|
| [`pipeline-1.md`](pipeline-1.md) | pipeline 1 : des sources au verdict (signaux, prévisions, croisement, évaluation) |
| [`pipeline-2.md`](pipeline-2.md) | pipeline 2 : des verdicts aux produits et aux données de l'écran |
| [`contrat.md`](contrat.md) | le contrat commun : formats et règles (fait foi) |
| [`sorties-json.md`](sorties-json.md) | le dictionnaire des JSON envoyés à l'écran |
| [`export-ecran.md`](export-ecran.md) | comment l'écran lit ces JSON |
| [`sources-equipe/`](sources-equipe/README.md) | le code d'origine de chacun (Ayoub, Jae-heun, Valentin), pour référence |

## Installer

Depuis la racine du dépôt (Python 3.11 ou plus ; le service `ia/` tourne en 3.13) :

```bash
python3 -m venv .venv
.venv/bin/pip install -r ia/requirements-dev.txt
```

`ia/requirements-dev.txt` contient les dépendances du service FastAPI et celles du pipeline (pandas, numpy,
statsmodels, requests, trafilatura). L'image Docker du service `ia` ne contient que `main.py` et
`requirements.txt` : elle ne fait pas tourner le pipeline.

## Exécuter (depuis `ia/`)

| Je veux… | Commande |
|---|---|
| tout, des sources à l'écran, sans réseau | `../.venv/bin/python -m pipeline.run --sans-reseau --vers-ecran` |
| le pipeline 1 seul | `../.venv/bin/python -m pipeline.run --sans-reseau --jusqua-croisement` |
| le pipeline 2 seul (relit `sorties/cross/verdicts.json`) | `../.venv/bin/python -m pipeline.opportunities` puis `../.venv/bin/python -m pipeline.export --vers-ecran` |
| tous les tests du dossier `ia/` (service et pipeline) | `../.venv/bin/python -m pytest -q tests` |

`--vers-ecran` copie les trois JSON dans `web/src/donnees/pipeline/`. L'écran les lit par
`web/src/donnees/depuis-pipeline.ts` ; les anciennes données inventées reviennent avec `?donnees=fictives`.

**Attention** : relancer le pipeline 1 réécrit `sorties/cross/verdicts.json`. Le fichier livré vient du calcul
complet, avec le contenu des articles GDELT (textes de presse de tiers, non versionnés). Sans lui, le matcha et le
hojicha changent de score, et le pipeline 2 redemande alors de nouveaux produits à l'IA locale (Ollama + qwen3:8b).
Le produit matcha figé n'est pas non plus dans `cache/opportunities/final/` : sans Ollama, le matcha retombe en
pistes de repli, qui ne sont jamais affichées.

## Où est quoi

| Dossier | Contenu | Pipeline |
|---|---|---|
| `ia/pipeline/` | `contract.py`, `common.py`, `local_ai.py`, `run.py` (communs) | communs |
| `ia/pipeline/signals/`, `sources/`, `courbes.py`, `forecasts.py`, `cross.py`, `evaluate.py` | signaux, prévisions, croisement | 1 |
| `ia/pipeline/opportunities/`, `export.py` | produits proposés et notés, export vers l'écran | 2 |
| `ia/pipeline/prompts/` | `judge_article.md` (1), `propose_products.md` (2) | 1 et 2 |
| `ia/tests/` | tests du service (`test_main.py`) et du pipeline (`fixtures/` sert au pipeline 2) | 1 et 2 |
| `data/` | `google_trends/`, `gdelt/`, `youtube_raw/`, `youtube_jugements/` (1) ; `catalogue_aromes.json` (2, simulé) | 1 et 2 |
| `cache/opportunities/final/` | les propositions de produits acceptées, figées (le reste de `cache/` n'est pas versionné) | 2 |
| `sorties/cross/`, `sorties/evaluation/` | verdicts, signaux, évaluation | 1 |
| `sorties/opportunities/`, `sorties/front/`, `sorties/run_stats.json` | produits notés, JSON de l'écran | 2 |
| `web/src/donnees/pipeline/` | la copie des JSON de `sorties/front/` que lit l'écran | 2 |
