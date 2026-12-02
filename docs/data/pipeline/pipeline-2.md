# Pipeline 2 G18 : des tendances jugées aux produits affichés à l'écran

Le pipeline 1 juge chaque tendance (`durable`, `a-confirmer` ou `buzz`). Le **pipeline 2** part de ces verdicts et :

1. **propose des produits** aux clients B2B pour chaque tendance durable (2 produits) ou à confirmer (1 produit) ; les buzz n'en donnent pas. Les propositions sont rédigées par une IA locale (qwen3:8b), à partir d'un catalogue d'arômes fictif ;
2. **note chaque produit** sur 100, critère par critère, par le code (jamais par l'IA) ;
3. **écrit les données de l'écran** (la combinée) : trois fichiers JSON au format exact de ses types.

Le contrat qui fixe tous les formats et toutes les règles : `docs/data/pipeline/contrat.md` (sections 6 et 7). Le dictionnaire de chaque clé des JSON : `docs/data/pipeline/sorties-json.md`.

---

## 1. Le flux, de bout en bout

```
 ENTRÉES                                   PIPELINE 2                                         SORTIES
 ───────────────────────────────────────   ────────────────────────────────────────────────   ─────────────────────────────────
 sorties/cross/verdicts.json  ─────────▶  1. PROPOSER  (qwen3:8b, local)                       sorties/opportunities/products.json
   (le résultat du pipeline 1)              tendance + raisons + catalogue → idées de produits   sorties/opportunities/run_info.json
 data/catalogue_aromes.json  ──────────▶    contrôlées par le code, réparées ou refusées
   (80 arômes, simulé)                       → 2 essais, sinon une piste de repli
                                           2. NOTER  (le code)
                                             4 critères sur 100 → score                   ──▶  sorties/front/tendances.json
                                           3. EXPORTER  (le code)                              sorties/front/produits.json
                                             types de l'écran, replis écartés              ──▶  sorties/front/coulisses.json
                                                                                                  │  --vers-ecran
                                                                                                  ▼
                                                                         <écran>/src/donnees/pipeline/*.json
```

---

## 2. Installer

Python 3.11 ou plus (testé en 3.13 et 3.14), depuis la racine du dépôt :

```bash
python3 -m venv .venv
.venv/bin/pip install -r ia/requirements-dev.txt
```

**L'IA locale n'est pas obligatoire pour rejouer les produits livrés** : les propositions acceptées sont figées dans `cache/opportunities/final/`. Pour en proposer de nouvelles (autres tendances, autres verdicts), il faut **Ollama** avec **qwen3:8b** (`ollama pull qwen3:8b`, 5 Go, local et gratuit).

---

## 3. Exécuter

Depuis le dossier `ia/` :

| Je veux… | Commande | Durée |
|---|---|---|
| proposer et noter les produits (lit `sorties/cross/verdicts.json`) | `../.venv/bin/python -m pipeline.opportunities` | quelques secondes si tout est figé ; 30 à 60 s par produit nouveau |
| écrire les trois JSON de l'écran | `../.venv/bin/python -m pipeline.export` | 1 s |
| les écrire et les copier dans l'écran (`web/src/donnees/pipeline/`) | `../.venv/bin/python -m pipeline.export --vers-ecran` | 1 s |
| tout, du pipeline 1 à l'écran | `../.venv/bin/python -m pipeline.run --sans-reseau --vers-ecran` | de quelques secondes à quelques minutes |
| les tests | `../.venv/bin/python -m pytest -q tests/test_opportunities.py tests/test_export.py` | environ 2 s |

Le contenu des articles GDELT (textes de presse de tiers) n'est pas livré dans les zips. Sans lui, le matcha et le hojicha perdent un signal : leurs verdicts restent durables mais changent de score et de confiance, si bien que l'IA propose de nouveaux produits pour eux (il faut alors Ollama). Les produits livrés dans `sorties/` sont ceux du calcul complet, avec ce contenu.

Par défaut, la copie va dans le dossier `web/` de ce dépôt ; `--ecran <dossier>` en indique un autre (section 7).

Lancé seul, `pipeline.export` ne connaît pas le nombre d'articles GDELT lus (il vient de l'étape en ligne) : `coulisses.json` dit alors « 881 commentaires lus par l'IA » au lieu de « 881 commentaires et 30 articles ». Le fichier livré vient du calcul complet.

---

## 4. Les entrées

| Fichier | Format | D'où il vient |
|---|---|---|
| `sorties/cross/verdicts.json` | une liste de verdicts (`TrendVerdict`) : `trend`, `name`, `verdict`, `score`, `confidence`, `coverage`, `phase`, `momentum`, `growth_yoy`, `why[]`, `what_would_change[]`, `evidence[]`, `curve`, `signals[]` | le pipeline 1 (son schéma complet est dans [`pipeline-1.md`](pipeline-1.md) et dans `docs/data/pipeline/sorties-json.md`) ; une copie du dernier calcul est livrée |
| `data/catalogue_aromes.json` | `{"simule": true, "note": "…", "aromes": [{"code": "AR-SUC-1004", "name": "Vanille de Madagascar", "family": "…", "color": "#F1E5C6", "labs": ["labo-laitiers", "…"], "in_catalogue": true}, …]}` | inventé pour le prototype : noms d'arômes réels, codes et couleurs inventés ; hojicha et miel pimenté volontairement absents |

---

## 5. Comment un produit est fait

**Proposer (l'IA)**. Pour une tendance, l'IA reçoit son nom, son verdict, sa phase, 2 ou 3 raisons tirées des données, un extrait du catalogue (au plus 40 arômes liés à la tendance) et les 3 labos qui utilisent le plus ces arômes. Elle rend un produit en JSON : nom, labo, sous-catégorie, arômes, 4 ingrédients, ce qui le distingue, 3 actions, délai.

**Contrôler (le code)**. La réponse est vérifiée : labo et sous-catégorie permis, codes d'arômes du catalogue, le nom va avec la sous-catégorie, la tendance est portée par le produit, pas deux thés ou deux chocolats, pas de tiret cadratin ni d'emoji. Deux défauts sont **réparés** plutôt que refusés : un identifiant de labo écrit dans un texte (« labo-laitiers » devient « labo Produits laitiers et fromages ») et un arôme cité qui n'apparaît pas dans la recette (il est retiré, si les autres portent encore la tendance). Une réponse refusée donne un second essai, qui montre à l'IA son erreur ; après deux refus, le code construit une **piste de repli**.

**Figer**. Une proposition acceptée est gardée dans `cache/opportunities/final/`, avec tout ce dont elle dépend : mêmes verdicts, mêmes produits, IA allumée ou non. Une piste de repli n'est jamais figée : le calcul suivant redemande à l'IA.

**Noter (le code, jamais l'IA)**. Quatre critères sur 100, dans l'ordre et avec les poids de l'écran :

| Critère | Poids | Calcul |
|---|---:|---|
| Dynamique des signaux | 30 % | 50 + 25 × élan + 15 × croissance + bonus de phase (croissance +10, émergence +5, maturité 0, déclin −15) |
| Diversité des sources | 20 % | 85 × part des sources qui vont dans le sens du verdict + 15 si les deux familles y vont |
| Crédibilité des signaux | 25 % | 100 × confiance du verdict, × 0,6 si la tendance est seulement à confirmer |
| Potentiel Givaudan | 25 % | 30 + 50 × part des arômes déjà au catalogue + 20 × part des arômes déjà utilisés par le labo |

Score = somme pondérée, arrondie comme à l'écran. Le détail et un exemple chiffré : `docs/data/pipeline/opportunites.md`.

**Exporter**. Les pistes de repli ne partent jamais vers l'écran : ce sont des emplacements vides, pas des opportunités. La concurrence n'est pas affichée (liste vide). Les textes de l'IA portent `redigeParIA: true`.

---

## 6. Les sorties et leurs schémas

### Un produit noté (`sorties/opportunities/products.json`, liste de `ScoredProduct`)

```json
{
  "id": "lait-hojicha",
  "idea": {
    "trend": "hojicha", "name": "Lait à la hojicha", "lab": "labo-laitiers", "sub_category": "Boissons lactées",
    "flavors": [
      { "name": "Hojicha torréfié", "code": null, "in_catalogue": false, "color": "#D6E4F0" },
      { "name": "Vanille de Madagascar", "code": "AR-SUC-1004", "in_catalogue": true, "color": "#F1E5C6" }
    ],
    "ingredients": ["Lait entier", "Poudre de hojicha", "Beurre", "Vanille de Madagascar"],
    "differentiation": "Les laits à la vanille restent classiques : ce lait apporte une touche de torréfaction et de douceur unique.",
    "actions": ["Vérifier la disponibilité des fournisseurs de poudre de hojicha", "…", "…"],
    "lead_time": "6 à 12 mois",
    "written_by_ai": true,             // rédigé par qwen3:8b
    "fallback": false                  // true = piste de repli construite par le code (jamais affichée)
  },
  "criteria": [82, 86, 98, 65],        // dynamique, diversité, crédibilité, potentiel (sur 100)
  "score": 83,                         // somme pondérée
  "criteria_notes": ["L'intérêt est en hausse de 36 % sur un an, avec un élan de +0,44, …", "…", "…", "…"]
}
```

`run_info.json` dit d'où venaient les verdicts, si l'IA était allumée, combien de produits et de replis.

### Les trois fichiers de l'écran (`sorties/front/`, clés françaises, types de `src/donnees/fictives.ts`)

**`produits.json`** : un produit au format `Brut` de l'écran (l'écran calcule lui-même le score, la composition et l'étape) :

```json
{
  "id": "lait-hojicha", "nom": "Lait à la hojicha", "labo": "labo-laitiers", "sousCategorie": "Boissons lactées",
  "emplacement": "fond-gauche",        // devant | fond-gauche | fond-droite : sa place dans le labo 3D
  "tendances": ["hojicha"],
  "aromes": [{ "code": "AR-NOUV-5592", "nom": "Hojicha torréfié", "couleur": "#D6E4F0", "catalogue": false }, "…"],
  "ingredients": ["…"], "differenciation": "…", "concurrence": [],
  "criteres": [82, 86, 98, 65], "elan": 0.44, "delai": "6 à 12 mois",
  "preuves": [{
    "titre": "JENKI launches autumn menu with three new matcha and hojicha drinks across its London bars",
    "source": "GDELT", "date": "2026-10-19", "fiabilite": 100, "statut": "Retenu",
    "lien": "https://www.theupcoming.co.uk/2026/10/19/jenki-launches-autumn-menu-…",
    "extrait": "Hojicha in particular has become more common on menus in recent years, …"
  }, "…"],
  "actions": ["…"],
  "courbe": { "mois": ["2025-12", "…"], "mesure": [69.5, "…"], "prevu": [95.9, "…"], "bas": [84.5, "…"], "haut": [110.4, "…"] },
  "redigeParIA": true,
  "notesCriteres": ["…", "…", "…", "…"]
}
```

**`tendances.json`** : une tendance au format `Tendance` de l'écran, plus ce qui sert à « Pourquoi ce verdict » :

```json
{
  "id": "hojicha", "nom": "Hojicha",
  "embleme": { "type": "tasse", "couleur": "#EFE4D4", "dessus": "#8B5A36" },   // l'objet 3D de la tendance
  "couleur": "#E3CDB5",
  "verdict": "durable",                // durable | a-confirmer | buzz
  "confiance": 0.98, "phase": "croissance", "score": 0.553,
  "pourquoi": [{ "source": "google_trends", "libelle": "Recherches Google (courbe)", "famille": "attention",
                 "valeur": 1, "poids": 0.3, "poidsEffectif": 0.15, "confiance": 1.0,
                 "raison": "Moyenne de la dernière année 82 sur 100, contre 15 la première année : 5,4 fois plus haut" }, "… 6 lignes"],
  "ceQuiFeraitChanger": ["Le verdict tient sans chacune des sources : en retirer une seule, quelle qu'elle soit, ne le change pas."],
  "preuves": ["… même format que dans produits.json"],
  "courbe": { "…": "même format" },
  "sources": ["GDELT", "Google Trends", "YouTube"]
}
```

**`coulisses.json`** : les vrais chiffres du menu « Les coulisses » et les veines de la mine 3D :

```json
{
  "origine": "pipeline",
  "mention": "Tendances : données réelles (GDELT, Google Trends, YouTube). Produit et catalogue d’arômes simulés.",
  "etapes": [
    { "numero": 1, "nom": "Les signaux", "phrase": "On lit la presse mondiale (GDELT), les recherches Google et les commentaires YouTube.", "chiffre": "361 553 données comptées" },
    { "numero": 2, "nom": "Le tri", "phrase": "…", "chiffre": "881 commentaires et 30 articles lus par l’IA" },
    { "numero": 3, "nom": "L’analyse", "phrase": "…", "chiffre": "10 tendances jugées" },
    { "numero": 4, "nom": "Le score", "phrase": "…", "chiffre": "8 produits notés" }
  ],
  "sources": [{ "nom": "GDELT (presse mondiale)", "court": "GDELT", "forme": "sphere", "pourquoi": "…", "regle": "…", "volumeJour": 15 }, "…"],
  "chiffres": { "…": "les mêmes nombres, bruts" }
}
```

Chaque clé, son type, ses valeurs et l'endroit où l'écran l'affiche : `docs/data/pipeline/sorties-json.md`.

---

## 7. L'écran de l'équipe (`web/`)

L'écran ne lit pas l'API : ses données sont dans `web/src/donnees/` (ADR 0005). Le branchement sur les données du pipeline est fait (02/12) dans 12 fichiers de `web/src/`, reportés depuis la combinée du groupe et fusionnés avec les changements de l'équipe (`AppCombinee.tsx` et `scene/Labos.tsx` avaient évolué entre-temps) :

- `donnees/depuis-pipeline.ts` (nouveau) lit les trois JSON de `donnees/pipeline/` ; `fictives.ts` passe par lui, sans toucher aux types, aux labos ni aux critères ; les anciennes données reviennent avec `?donnees=fictives` ;
- la fiche produit ouvre le lien de chaque preuve dans un nouvel onglet, montre la vraie courbe (12 mois mesurés et 6 prévus avec leur marge), masque la concurrence vide et porte une ligne « réel ou simulé » ;
- la scène tient avec moins de produits et des labos vides (trois établis au plus par labo) ; la mine a une veine par source réelle.

**Mettre à jour l'écran** après un nouveau calcul : `python -m pipeline.export --vers-ecran` (depuis `ia/`), puis `npm run build`.

**Pour l'API (#94)** : les mêmes JSON peuvent remplir la base et être servis tels quels ; l'API ne fait que relire (« elle relit les réponses pré-calculées par la Data »).

---

## 8. Les résultats au 02/12/2026

| Score | Produit | Labo | Tendance |
|---:|---|---|---|
| 85 | Yaourt nature au matcha | Produits laitiers et fromages | Matcha (durable) |
| 83 | Lait à la hojicha (nouvel arôme) | Produits laitiers et fromages | Hojicha (durable) |
| 80 | Tisane de hojicha aux noisettes (nouvel arôme) | Boissons | Hojicha (durable) |
| 78 | Burger Smash au bœuf grillé | Salé et culinaire | Smash burger (durable) |
| 78 | Snack bœuf smash bio | Snacks | Smash burger (durable) |
| 72 | Snack de patate douce au miel pimenté | Snacks | Hot honey (à confirmer) |
| 65 | Thé vert à la pêche et yuzu | Boissons | Yuzu (durable, en déclin) |
| 63 | Yaourt aux pétales de yuzu | Produits laitiers et fromages | Yuzu (durable, en déclin) |

Le second produit du matcha est resté une piste de repli (l'IA n'a pas donné de réponse valide en deux essais) : il n'est pas affiché. 8 produits à l'écran.

---

## 9. Limites et points à relire

- **Le catalogue est fictif** : ce n'est pas celui de Givaudan ; l'écran le dit.
- **L'IA locale (8B) écrit des textes moyens** : phrases de différence banales, actions qui se ressemblent, quelques maladresses à relire avant le jury (« Snack bœuf smash bio », « laboratoire de bœuf grillé », « Burger Smash » en plats préparés). Les produits sont des pistes à valider par l'équipe, pas des recommandations finales.
- **L'IA n'est pas reproductible** d'un passage à l'autre : c'est pourquoi les réponses acceptées sont figées.
- **La concurrence** n'est pas couverte (Open Food Facts n'est pas branché) : elle n'est pas affichée.
- **Les critères** reprennent les poids provisoires du prototype TrendLab de l'équipe (30, 20, 25, 25).
