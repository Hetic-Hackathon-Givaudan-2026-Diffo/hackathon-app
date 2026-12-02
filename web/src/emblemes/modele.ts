// Le modèle de la fiche d'emblème (emblemes.md) : la liste fermée des familles et les bornes de leurs réglages.
// Une seule source pour trois usages : le type des fiches, la vérification d'une fiche, et la consigne donnée à l'IA.
// Lu par l'application (Vite) et par le script outils/fiche-embleme.mjs (Node, qui retire les types sans compiler) :
// ni import, ni syntaxe propre à TypeScript hors des types.

export type Reglage =
  | { sorte: 'couleur'; dit: string }
  | { sorte: 'nombre'; min: number; max: number; entier?: boolean; dit: string }
  | { sorte: 'oui-non'; dit: string };

export interface Famille {
  pour: string; // ce que la famille sait dessiner : guide le choix de l'IA
  reglages: Record<string, Reglage>;
  exemple: Record<string, string | number | boolean>; // une fiche juste, montrée à l'IA et dessinée sur le présentoir
}

const couleur = (dit: string): Reglage => ({ sorte: 'couleur', dit });
const nombre = (
  min: number,
  max: number,
  dit: string,
  entier = false,
): Reglage => ({ sorte: 'nombre', min, max, entier, dit });
const ouiNon = (dit: string): Reglage => ({ sorte: 'oui-non', dit });

export const FAMILLES: Record<string, Famille> = {
  'fruit-rond': {
    pour: 'fruits et légumes entiers, ronds : agrumes, litchi, fruit de la passion, ube, gingembre, grenade, pêche',
    reglages: {
      couleur: couleur('la peau'),
      picots: nombre(0, 1, 'peau lisse (0) à granuleuse ou piquante (1)'),
      feuille: ouiNon('une feuille sur le dessus'),
      aplati: nombre(0.6, 1.25, 'moins de 1 : aplati ; plus de 1 : allongé'),
    },
    exemple: {
      type: 'fruit-rond',
      couleur: '#E8C33A',
      picots: 0.35,
      feuille: true,
      aplati: 0.92,
    },
  },
  fleur: {
    pour: 'fleurs : hibiscus, fleur de sureau, rose, fleur d’oranger, lavande, camomille',
    reglages: {
      couleur: couleur('les pétales'),
      coeur: couleur('le cœur'),
      petales: nombre(4, 8, 'le nombre de pétales', true),
    },
    exemple: {
      type: 'fleur',
      couleur: '#B8324A',
      coeur: '#F1D27A',
      petales: 5,
    },
  },
  feuilles: {
    pour: 'herbes et feuilles : pandan, menthe, basilic, thé vert, sauge',
    reglages: {
      couleur: couleur('les feuilles'),
      nombre: nombre(3, 7, 'le nombre de feuilles', true),
    },
    exemple: { type: 'feuilles', couleur: '#4F8A3C', nombre: 5 },
  },
  pot: {
    pour: 'produits en pot : skyr, yaourt, miso, caramel, pâte à tartiner, confiture, beurre de cacahuète',
    reglages: {
      couleur: couleur('le pot, à la couleur du produit'),
      couvercle: couleur('le couvercle'),
    },
    exemple: { type: 'pot', couleur: '#B07A3E', couvercle: '#6B4E37' },
  },
  tasse: {
    pour: 'boissons servies en tasse : café, thé, chocolat chaud, latte',
    reglages: {
      couleur: couleur('la tasse'),
      dessus: couleur('la boisson ou sa mousse, vue du dessus'),
    },
    exemple: { type: 'tasse', couleur: '#8A5A3C', dessus: '#E9D8BF' },
  },
  bonbon: {
    pour: 'confiseries : bonbons, guimauves, dragées, sucettes',
    reglages: { couleur: couleur('le bonbon'), rayure: couleur('les rayures') },
    exemple: { type: 'bonbon', couleur: '#E86A9A', rayure: '#7FC8E8' },
  },
  graine: {
    pour: 'grains, fèves et gousses courtes : café en grain, fève de cacao, cardamome, pois',
    reglages: {
      couleur: couleur('le grain'),
      allonge: nombre(1, 2.2, '1 : rond ; 2,2 : très allongé'),
      fente: ouiNon('un sillon au milieu, comme le grain de café'),
    },
    exemple: { type: 'graine', couleur: '#6B4226', allonge: 1.35, fente: true },
  },
  coque: {
    pour: 'fruits à coque : amande, noisette, noix, noix de pécan, noix de cajou',
    reglages: {
      couleur: couleur('la coque'),
      pointe: ouiNon('pointue comme l’amande, sinon ronde'),
      chapeau: ouiNon('une collerette à la base, comme la noisette'),
    },
    exemple: {
      type: 'coque',
      couleur: '#B9875A',
      pointe: true,
      chapeau: false,
    },
  },
  bouteille: {
    pour: 'boissons en bouteille : kombucha, limonade, soda, sirop, jus, boisson végétale',
    reglages: {
      liquide: couleur('la boisson'),
      etiquette: couleur('l’étiquette'),
      bouchon: couleur('le bouchon'),
    },
    exemple: {
      type: 'bouteille',
      liquide: '#C98A3C',
      etiquette: '#F4EEE4',
      bouchon: '#3A3633',
    },
  },
  baies: {
    pour: 'petits fruits : framboise, myrtille, groseille, raisin, cassis, mûre',
    reglages: {
      couleur: couleur('les fruits'),
      nombre: nombre(3, 9, 'le nombre de fruits', true),
      grappe: ouiNon('en grappe sur une tige, sinon en petit tas'),
    },
    exemple: { type: 'baies', couleur: '#4A5FA8', nombre: 7, grappe: false },
  },
  baton: {
    pour: 'bâtons, gousses longues et tiges : cannelle, vanille, réglisse, citronnelle',
    reglages: {
      couleur: couleur('le bâton'),
      nombre: nombre(1, 3, 'le nombre de bâtons', true),
      roule: ouiNon('roulé sur lui-même, comme la cannelle'),
    },
    exemple: { type: 'baton', couleur: '#9C5B32', nombre: 2, roule: true },
  },
  tranche: {
    pour: 'fruits coupés en rondelle : citron, orange, pamplemousse, kiwi, citron vert',
    reglages: {
      chair: couleur('la chair'),
      ecorce: couleur('l’écorce'),
      quartiers: nombre(6, 12, 'le nombre de quartiers', true),
    },
    exemple: {
      type: 'tranche',
      chair: '#F2D45C',
      ecorce: '#E8B830',
      quartiers: 8,
    },
  },
};

// Ce que le code sait dessiner : une famille et ses réglages, un fichier 3D, ou rien (le repli).
export type SpecEmbleme =
  | { type: 'fichier'; nom: string }
  | {
      type: 'fruit-rond';
      couleur: string;
      picots?: number;
      feuille?: boolean;
      aplati?: number;
    }
  | { type: 'fleur'; couleur: string; coeur?: string; petales?: number }
  | { type: 'feuilles'; couleur: string; nombre?: number }
  | { type: 'pot'; couleur: string; couvercle?: string }
  | { type: 'tasse'; couleur: string; dessus?: string }
  | { type: 'bonbon'; couleur: string; rayure?: string }
  | { type: 'graine'; couleur: string; allonge?: number; fente?: boolean }
  | { type: 'coque'; couleur: string; pointe?: boolean; chapeau?: boolean }
  | { type: 'bouteille'; liquide: string; etiquette?: string; bouchon?: string }
  | { type: 'baies'; couleur: string; nombre?: number; grappe?: boolean }
  | { type: 'baton'; couleur: string; nombre?: number; roule?: boolean }
  | { type: 'tranche'; chair: string; ecorce: string; quartiers?: number }
  | { type: 'aucun' };

// La vérification : une fiche hors modèle est refusée, avec sa raison ; la tendance prend alors le repli.
// Les couleurs sont obligatoires, les autres réglages facultatifs (le dessin a ses valeurs par défaut).
export function verifierFiche(
  brut: unknown,
): { fiche: SpecEmbleme } | { raison: string } {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut))
    return { raison: 'pas un objet JSON' };
  const o = brut as Record<string, unknown>;
  const type = o.type;
  if (typeof type !== 'string' || !(type in FAMILLES))
    return { raison: `famille inconnue : ${String(type)}` };
  const reglages = FAMILLES[type].reglages;
  for (const cle of Object.keys(o))
    if (cle !== 'type' && !(cle in reglages))
      return { raison: `réglage inconnu pour ${type} : ${cle}` };
  for (const [cle, r] of Object.entries(reglages)) {
    const v = o[cle];
    if (v === undefined) {
      if (r.sorte === 'couleur')
        return { raison: `couleur manquante : ${cle}` };
      continue;
    }
    if (
      r.sorte === 'couleur' &&
      !(typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v))
    )
      return { raison: `couleur illisible pour ${cle} : ${String(v)}` };
    if (r.sorte === 'oui-non' && typeof v !== 'boolean')
      return { raison: `${cle} doit être true ou false` };
    if (r.sorte === 'nombre') {
      if (typeof v !== 'number' || !Number.isFinite(v))
        return { raison: `${cle} doit être un nombre` };
      if (v < r.min || v > r.max)
        return {
          raison: `${cle} hors bornes (${v}, attendu de ${r.min} à ${r.max})`,
        };
      if (r.entier && !Number.isInteger(v))
        return { raison: `${cle} doit être un nombre entier` };
    }
  }
  return { fiche: o as unknown as SpecEmbleme };
}

// Lire la réponse de l'IA : le premier objet JSON du texte (une IA ajoute parfois des mots autour).
export function lireReponse(texte: string): unknown {
  const debut = texte.indexOf('{');
  const fin = texte.lastIndexOf('}');
  if (debut < 0 || fin <= debut) return null;
  try {
    return JSON.parse(texte.slice(debut, fin + 1));
  } catch {
    return null;
  }
}

// La consigne, écrite depuis le modèle : la changer, c'est changer le modèle.
export function consigne(nom: string, ingredients: string[]): string {
  const familles = Object.entries(FAMILLES)
    .map(([id, f]) => {
      const r = Object.entries(f.reglages)
        .map(([cle, x]) =>
          x.sorte === 'couleur'
            ? `${cle} (couleur #RRGGBB : ${x.dit})`
            : x.sorte === 'oui-non'
              ? `${cle} (true ou false : ${x.dit})`
              : `${cle} (${x.entier ? 'nombre entier' : 'nombre'} de ${x.min} à ${x.max} : ${x.dit})`,
        )
        .join(' ; ');
      return `- ${id}, pour les ${f.pour}. Réglages : ${r}. Exemple : ${JSON.stringify(f.exemple)}`;
    })
    .join('\n');
  return [
    'Tu remplis la fiche d’emblème d’une tendance alimentaire. L’emblème est un petit objet posé sur la tête d’un personnage ;',
    'il doit faire reconnaître la tendance d’un coup d’œil, par sa forme d’abord, puis par sa couleur.',
    'Choisis une seule famille dans la liste, celle dont la forme rappelle le mieux l’ingrédient principal, puis ses réglages, dans les bornes.',
    'Les couleurs sont celles de l’ingrédient réel, plutôt douces. N’ajoute aucun réglage qui n’est pas dans la liste.',
    'Réponds uniquement par un objet JSON, sans texte autour.',
    '',
    'Familles :',
    familles,
    '',
    `Tendance : ${nom}`,
    `Ingrédients : ${ingredients.join(', ')}`,
  ].join('\n');
}
