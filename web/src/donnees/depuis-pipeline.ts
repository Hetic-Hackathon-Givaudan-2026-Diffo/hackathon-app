// Les données du pipeline G18 (dépôt de travail g18-pipeline, brique « export et écran ») : trois JSON écrits par
// `python -m pipeline.export --vers-ecran`, déjà au format des types de fictives.ts. L'écran n'appelle aucune API
// (ADR 0005 de l'équipe) : les fichiers sont lus à la construction du site, comme les données inventées.
// - pipeline/tendances.json : des Tendance, avec le détail du verdict (pourquoi, ce qui le ferait changer, preuves, courbe) ;
// - pipeline/produits.json : des produits « bruts » (sans les champs calculés par fini(), qui est appliqué dans fictives.ts) ;
// - pipeline/coulisses.json : les vrais chiffres des quatre étapes, les sources (une veine de la mine chacune) et l'origine
//   des données (« pipeline » : le vrai calcul ; « essai » : les jeux d'essai du pipeline, en attendant le calcul final).
// Ce module n'importe que des types de fictives.ts : aucune boucle d'import à l'exécution.
import type { Brut, EtapeTraitement, Source, Tendance } from './fictives';
import tendancesBrutes from './pipeline/tendances.json';
import produitsBruts from './pipeline/produits.json';
import coulissesBrutes from './pipeline/coulisses.json';

export interface CoulissesPipeline {
  origine: 'pipeline' | 'essai';
  mention: string; // la ligne discrète de la fiche produit : ce qui est réel, ce qui est simulé
  etapes: EtapeTraitement[];
  sources: Source[];
}

const tendances = tendancesBrutes as unknown as Tendance[];
const coulisses = coulissesBrutes as unknown as CoulissesPipeline;
const connues = new Set(tendances.map((t) => t.id));
// Un produit dont une tendance manque ferait planter la fiche (tendance() lève une erreur) : il est écarté, avec un avertissement.
const bruts = (produitsBruts as unknown as Brut[]).filter((p) => {
  const ok =
    p.tendances.length > 0 &&
    p.tendances.every((id) => connues.has(id)) &&
    p.criteres.length === 4;
  if (!ok)
    console.warn(
      `Produit du pipeline écarté (tendance inconnue ou critères incomplets) : ${p.id}`,
    );
  return ok;
});

export const PIPELINE = {
  tendances,
  bruts,
  sources: coulisses.sources,
  etapes: coulisses.etapes,
  origine: coulisses.origine,
  mention: coulisses.mention,
};
