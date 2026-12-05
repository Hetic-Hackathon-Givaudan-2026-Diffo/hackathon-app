import * as THREE from 'three';
import {
  LABOS,
  PRODUITS,
  type Emplacement,
  type IdEtage,
  type IdLabo,
  type IdLaboPresent,
} from '../donnees/fictives';

// Le plan de l'usine : une seule source pour les positions et les cadrages de caméra.
// Une chaîne de production, comme chez Givaudan : la récolte dans la mer des signaux, le monte-charge,
// la tour de tri (ses étages rétrécissent en descendant), puis la rue des labos au rez-de-chaussée :
// un labo du présent par catégorie de produits (pâtisserie, boissons, glaces et produits laitiers) et le labo du futur.

export type V3 = [number, number, number];
export const H_ETAGE = 4.5; // un étage de labo : les murs montent jusqu'au plancher du dessus
export const TOUR_Z = -6.6;

export type IdEtageTri = Exclude<IdEtage, 'mine'>;
// Retours des Products (02/12) : les trois étages ont la même taille, la tour est un bloc droit, elle commence au rez-de-chaussée
// (les Juges au niveau des labos) et chaque étage a la hauteur d'un étage de labo.
// La tour est pivotée de 90° (elle s'ouvre vers la droite) : ses points sont écrits dans son repère d'origine,
// face à la caméra, et tournés autour de son axe (disposition.ts, monde ; RepereTour.tsx pour le décor).
export const LARGEUR_TOUR = 9.5;
export const PROFONDEUR_TOUR = 4.0;
export const Y_ETAGE_LABO = 4.5;
export const ETAGES_TRI: {
  id: IdEtageTri;
  y: number;
  largeur: number;
  profondeur: number;
}[] = [
  {
    id: 'sentinelles',
    y: 2 * Y_ETAGE_LABO,
    largeur: LARGEUR_TOUR,
    profondeur: PROFONDEUR_TOUR,
  },
  {
    id: 'garde-fous',
    y: Y_ETAGE_LABO,
    largeur: LARGEUR_TOUR,
    profondeur: PROFONDEUR_TOUR,
  },
  { id: 'juges', y: 0, largeur: LARGEUR_TOUR, profondeur: PROFONDEUR_TOUR },
];
export const etageTri = (id: IdEtageTri) =>
  ETAGES_TRI.find((e) => e.id === id)!;

// La rue des labos (test du 01/12) : un labo par segment, de la tour vers la gauche, dans l'ordre du filtre des Products.
// Chaque salle mesure 7,2 de large, un couloir de 0,4 entre deux. Le labo du futur n'est plus construit (retours des Products) ;
// sa position reste déclarée pour les pièces de la v2 qui la nomment.
// Retour des Products (02/12) : les labos sur deux étages, 4 au rez-de-chaussée et 3 au-dessus (dans l'ordre du filtre),
// collés à la tour, à sa gauche, à la profondeur de la tour. Le premier étage est au niveau des Garde-fous.
export const PAS_LABO = 7.2; // retour des Products (02/12) : les salles se touchent, sans couloir
export const LABOS_RDC = 4;
// Retour des Products (02/12) : l'avant des labos (le bord du sol, z local 2,4) est aligné sur le bout avant de la tour pivotée.
export const Z_LABOS = TOUR_Z + LARGEUR_TOUR / 2 - 2.4;
const X_COLONNE_0 = -PROFONDEUR_TOUR / 2 - 3.6; // collé à la tour (02/12) : les tuyaux passent par l'intérieur de la tour
export const X_LABO = Object.fromEntries(
  LABOS.map((l, i) => [l.id, X_COLONNE_0 - (i % LABOS_RDC) * PAS_LABO]),
) as Record<IdLaboPresent, number>;
export const Y_LABO = Object.fromEntries(
  LABOS.map((l, i) => [l.id, i < LABOS_RDC ? 0 : Y_ETAGE_LABO]),
) as Record<IdLaboPresent, number>;
export const auRdc = (id: IdLaboPresent) => Y_LABO[id] === 0;
export const X_MIN_LABOS = Math.min(...Object.values(X_LABO));
export const LABO_FUTUR_X = 4;
// La mine pivotée, au fond, dans le prolongement de la tour (retours des Products, 02/12 ; disposition.ts, mondeMine) :
// le centre de sa galerie, derrière le monte-charge.
export const MINE_X = 0.5;
export const MINE_Z = TOUR_Z - LARGEUR_TOUR / 2 - 3.85 - 4.8 - 0.35;
// L'emprise de l'usine, en trois blocs (les labos, la tour avec le monte-charge et la benne, la mine) : la vue d'ensemble
// pivote autour d'elle et la cadre au plus juste (retour des Products, 02/12). Une seule boîte englobante comptait du vide.
type Boite = {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
};
export const USINE: Boite[] = [
  {
    x0: X_MIN_LABOS - 3.6,
    x1: -PROFONDEUR_TOUR / 2,
    y0: -0.3,
    y1: 2 * Y_ETAGE_LABO + 0.6,
    z0: Z_LABOS - 3.4,
    z1: Z_LABOS + 2.6,
  },
  {
    x0: -3.6,
    x1: 2.8,
    y0: -0.3,
    y1: 2 * Y_ETAGE_LABO + H_ETAGE,
    z0: TOUR_Z - LARGEUR_TOUR / 2 - 3.4,
    z1: TOUR_Z + LARGEUR_TOUR / 2 + 2.1,
  },
  {
    x0: MINE_X - 5.8,
    x1: MINE_X + 2.6,
    y0: -0.3,
    y1: 4.4,
    z0: MINE_Z - 5.7,
    z1: MINE_Z + 5.2,
  },
];
// 03/12 : boîtes recalées sur l'emprise réelle du bâtiment dessiné (mesurée dans la scène) : la mine et l'avant de la tour
// dépassaient d'une à deux unités, et l'usine sortait de l'écran sous certains angles.
// L'enseigne « Trend Lab » (retours des Products, 02/12) : debout au sol, à l'écart à gauche des labos, dans le sens de la tour.
// Deux mots parallèles sur deux plans : « TREND » plus loin de l'usine, « LAB » décalé devant, plus près (comme « Freshly cut »).
const TAILLE_ENSEIGNE = 4;
const ANGLE_ENSEIGNE = Math.PI / 2; // le sens de la tour : lue de biais depuis la vue par défaut (azimut 42°)
// Dans le repère des mots (x : sens de lecture, z : vers l'usine), mesuré sur Anton : « TREND » fait 3,8 tailles de long, « LAB » 2,3, espaces compris.
export const ENSEIGNE = {
  x: X_MIN_LABOS - 3.6 - 15,
  z: Z_LABOS - 4,
  angle: ANGLE_ENSEIGNE,
  taille: TAILLE_ENSEIGNE,
  epaisseur: 0.7,
  espace: 0.16 * TAILLE_ENSEIGNE, // entre deux lettres (retour des Products, 02/12 : elles se touchaient)
  lab: [4.2 * TAILLE_ENSEIGNE, 0, 1.1 * TAILLE_ENSEIGNE] as V3, // le départ de « LAB » par rapport à celui de « TREND »
};
export const BENNE: V3 = [-2.6, -0.33, -13.7]; // derrière la tour, au pied des sorties des rejets

export type Lieu =
  | 'ensemble'
  | IdEtage
  | 'benne'
  | IdLaboPresent
  | 'futur'
  | 'metiers'
  | 'emblemes';
export const estLaboPresent = (l: string): l is IdLaboPresent => l in X_LABO;

export const LIEUX: { id: Lieu; titre: string; groupe?: string }[] = [
  { id: 'ensemble', titre: "Vue d'ensemble" },
  { id: 'mine', titre: 'La mine des données', groupe: 'La récolte' },
  { id: 'sentinelles', titre: 'Les Sentinelles', groupe: 'Centre de tri' },
  { id: 'garde-fous', titre: 'Les Garde-fous', groupe: 'Centre de tri' },
  { id: 'juges', titre: 'Les Juges', groupe: 'Centre de tri' },
  { id: 'benne', titre: 'La benne', groupe: 'Centre de tri' },
  ...LABOS.map((l) => ({
    id: l.id as Lieu,
    titre: l.titre,
    groupe: 'Les segments',
  })),
];

// Un cadrage : le point regardé, la direction d'où l'on regarde, et la distance (à la mesure du lieu).
const VUE_ETAGE: V3 = [1, 0.75, 0.35]; // la tour s'ouvre vers la droite : on la regarde de ce côté
const VUE_LABO: V3 = [0.42, 0.56, 0.8];
const VUE_RAYON: V3 = [0.15, 0.55, 1]; // un produit ouvert depuis son rayon : on le regarde de face, un peu d'en haut
// La vue d'ensemble (retours des Products : « vue fixe en isométrie ») cadre toute la rue des labos, la tour et la mine.
const CENTRE_X = (X_MIN_LABOS - 4 + 4) / 2;
const CADRAGES: Record<Lieu, { cible: V3; direction: V3; distance: number }> = {
  ensemble: {
    cible: [CENTRE_X, 2.2, -4],
    direction: [0.15, 0.62, 0.92],
    distance: 112,
  },
  mine: {
    cible: [MINE_X, 0.6, MINE_Z],
    direction: [1, 0.95, 0.08],
    distance: 21,
  },
  sentinelles: { cible: [0, 9.4, TOUR_Z], direction: VUE_ETAGE, distance: 20 },
  'garde-fous': {
    cible: [0, 4.9, TOUR_Z],
    direction: VUE_ETAGE,
    distance: 17.5,
  },
  juges: { cible: [-0.4, 1.4, TOUR_Z], direction: VUE_ETAGE, distance: 15 },
  benne: {
    cible: [BENNE[0], 0.6, BENNE[2]],
    direction: [0.35, 0.6, 1],
    distance: 9,
  },
  // v2 : le cadrage d'un labo prend aussi son rayon, de l'autre côté du trottoir.
  ...(Object.fromEntries(
    LABOS.map((l) => [
      l.id,
      {
        cible: [X_LABO[l.id] - 0.2, 0.6 + Y_LABO[l.id], 2.0 + Z_LABOS] as V3,
        direction: VUE_LABO,
        distance: 19,
      },
    ]),
  ) as Record<IdLaboPresent, { cible: V3; direction: V3; distance: number }>),
  futur: {
    cible: [LABO_FUTUR_X + 0.6, 0.5, 2.2],
    direction: [-0.42, 0.56, 0.8],
    distance: 15.5,
  },
  metiers: { cible: [-90, 0.85, 0], direction: [0, 0.15, 1], distance: 11 },
  emblemes: { cible: [-130, 3.6, 0], direction: [0, 0.12, 1], distance: 17.5 },
};

// Les trois emplacements d'un labo du présent, en coordonnées locales au labo : un grand établi devant, deux au fond.
// Les chimistes travaillent derrière l'établi, face à la caméra ; chacun a son chemin jusqu'au plateau des preuves,
// jusqu'à l'étagère du catalogue (le dernier point est l'endroit où il tend le bras), et jusqu'à la porte de la salle.
export const EMPLACEMENTS: Record<
  Emplacement,
  {
    x: number;
    z: number;
    largeur: number;
    chemin: [number, number][];
    etagere: [number, number][];
    porte: [number, number][];
  }
> = {
  // Devant : l'étagère murale de gauche (Salle.tsx), par le bout gauche de l'établi ; un second chimiste au même établi
  // prend ses arômes au porte-tubes, sur place (il passerait à travers le premier).
  devant: {
    x: -1.0,
    z: 1.0,
    largeur: 2.5,
    chemin: [[1.9, -0.45]],
    etagere: [
      [-2.8, 0.05],
      [-2.8, 0.7],
    ],
    porte: [
      [1.9, -0.45],
      [2.0, 2.1],
    ],
  },
  'fond-gauche': {
    x: -2.0,
    z: -1.5,
    largeur: 1.7,
    chemin: [
      [-0.8, -2.45],
      [-0.8, -0.6],
      [1.8, -0.6],
    ],
    etagere: [[-0.9, -2.45]],
    porte: [
      [-0.8, -2.45],
      [-0.8, -0.6],
      [2.0, -0.6],
      [2.0, 2.1],
    ],
  },
  'fond-droite': {
    x: 0.4,
    z: -1.5,
    largeur: 1.7,
    chemin: [
      [1.8, -2.45],
      [1.8, -1.2],
    ],
    etagere: [[-0.05, -2.45]],
    porte: [
      [1.8, -2.45],
      [1.8, -0.6],
      [2.0, 2.1],
    ],
  },
};

// La rue des labos : un trottoir devant les salles, au niveau de leur sol, avec deux voies à sens unique
// (vers la gauche, près des salles ; vers la droite, côté rue). On y passe pour aller d'un labo à l'autre (l'invitation)
// et, au labo du futur, pour aller de la salle d'attente au plateau sans traverser la file des chimistes qui attendent.
export const TROTTOIR = {
  x0: X_MIN_LABOS - 3.7,
  x1: X_COLONNE_0 + 3.8,
  z0: 2.42 + Z_LABOS,
  z1: 4.15 + Z_LABOS,
};
export const VOIE_GAUCHE_Z = 2.9 + Z_LABOS;
export const VOIE_DROITE_Z = 3.65 + Z_LABOS;
export const PORTE_Z = 2.1 + Z_LABOS; // le seuil d'une salle, juste avant le trottoir
export const produit = (id: string) => PRODUITS.find((p) => p.id === id)!;
export const posteProduit = (id: string): V3 => {
  const p = produit(id);
  const e = EMPLACEMENTS[p.emplacement];
  return [X_LABO[p.labo] + e.x, 0.9 + Y_LABO[p.labo], e.z - 0.3 + Z_LABOS];
};

// Les rayons (v2, retours de l'équipe du 13/11) : un par labo, de l'autre côté du trottoir, face à la caméra.
// Les produits à valider y sont posés, un emplacement par produit : c'est là qu'on les voit et qu'on clique.
// Assez bas pour ne rien cacher du labo derrière lui.
export const RAYON_Z = 5.4 + Z_LABOS;
export const RAYON = { largeur: 5.6, profondeur: 0.8 };
export const xLabo = (id: IdLabo) =>
  id === 'futur' ? LABO_FUTUR_X : X_LABO[id];
export function sectionRayon(labo: IdLabo, k: number, n: number): V3 {
  return [
    xLabo(labo) + (k - (n - 1) / 2) * (RAYON.largeur / n),
    0.75 + (labo === 'futur' ? 0 : Y_LABO[labo]),
    RAYON_Z,
  ];
}
export const sectionProduit = (id: string): V3 => {
  const p = produit(id);
  const freres = PRODUITS.filter((x) => x.labo === p.labo);
  return sectionRayon(p.labo, freres.indexOf(p), freres.length);
};
// Le parvis des rayons, entre le trottoir et le bord de l'île.
export const PARVIS = { z0: 4.3, z1: 6.5 };

// Le labo du futur, en coordonnées locales au labo : quatre postes en deux rangées à gauche (près du plateau),
// une allée au milieu, et la salle d'attente devant, à droite. v2 : les chimistes en attente de travail se tiennent
// derrière un banc où sont posés, face à la caméra, les dossiers des tendances qui attendent votre décision.
export const ATTENTE_FUTUR: V3[] = [
  [0.75, 0, 1.68],
  [1.45, 0, 1.64],
  [2.15, 0, 1.68],
  [2.85, 0, 1.64],
];
export const DERRIERE_ATTENTE = 1.28; // le passage derrière la file d'attente, vers l'allée du milieu (z local)
export const POSTES_FUTUR: V3[] = [
  [-1.25, 0, -1.5],
  [1.15, 0, -1.5],
  [-1.25, 0, 0.7],
  [1.15, 0, 0.7],
];
export const ALLEE_FUTUR = -0.05; // l'allée entre les deux colonnes de postes (x local)
export const COLONNE_FUTUR = -2.8; // le passage à gauche des postes, vers le plateau (x local)

export function placeFutur(i: number, accepte: boolean): V3 {
  if (accepte) {
    const p = POSTES_FUTUR[i % POSTES_FUTUR.length];
    return [p[0], 0, p[2] - 0.85];
  }
  return ATTENTE_FUTUR[i % ATTENTE_FUTUR.length];
}
// Le chimiste invité se tient à côté de son hôte, au même établi, du côté de l'allée du milieu, par où il arrive.
export const placeInvite = (i: number): V3 => {
  const p = placeFutur(i, true);
  return [p[0] + (p[0] < 0 ? 0.8 : -0.8), 0, p[2]];
};
// L'étagère du labo du futur (la salle est en miroir : l'étagère va de -2,4 à 1,2). Le chemin d'un chimiste accepté
// depuis son poste ; le dernier point est l'endroit où il tend le bras.
export function etagereFutur(i: number): [number, number][] {
  const p = placeFutur(i, true);
  if (p[2] < -1) return [[p[0] < 0 ? -2.15 : 0.75, -2.45]]; // la rangée du fond travaille déjà sous l'étagère
  return [
    [ALLEE_FUTUR, p[2]],
    [ALLEE_FUTUR, -2.45],
  ];
}
// Le chemin d'un chimiste accepté jusqu'au plateau du futur (passage de gauche), sans passer à travers un autre poste :
// la colonne de gauche y va tout droit ; celle de droite descend l'allée du milieu, longe le devant des établis
// (le banc commence plus à droite) et remonte le passage de gauche. Le dernier point est l'abord du plateau.
export function versPlateauFutur(i: number): [number, number][] {
  const p = placeFutur(i, true);
  const abord: [number, number] = [-2.65, -1.2];
  if (p[0] < 0) return [[COLONNE_FUTUR + 0.2, p[2]], abord];
  return [
    [ALLEE_FUTUR, p[2]],
    [ALLEE_FUTUR, 1.65],
    [COLONNE_FUTUR, 1.65],
    [COLONNE_FUTUR, -0.15],
    abord,
  ];
}
// Le banc des dossiers, devant la file : les preuves des tendances en attente arrivent par un tuyau au bout du banc.
export const BANC_FUTUR: V3 = [1.9, 0.15, 2.18];
export const BANC_LARGEUR = 2.9;
// Le dossier d'une tendance en attente, sur le banc, devant le chimiste qui le tient.
export const dossierSurBanc = (i: number): V3 => [
  ATTENTE_FUTUR[i % ATTENTE_FUTUR.length][0],
  0.3,
  BANC_FUTUR[2] - 0.02,
];

// Sans sujet : le lieu entier. Avec un sujet (un poste, un chimiste) : la caméra plonge sur lui.
// Le décalage qui garde le sujet hors du menu et du panneau se calcule à l'écran (App.tsx, Realisateur).
// Dans les labos, on plonge de plus haut : sinon les chimistes du premier rang bouchent la vue du fond.
const PLONGEE: V3 = [0.35, 1.0, 0.7];

export function cadrage(lieu: Lieu, sujet?: V3, surRayon = false): number[] {
  const c = CADRAGES[lieu];
  const t = new THREE.Vector3(...(sujet ?? c.cible));
  const distance = sujet ? (surRayon ? 11 : 7) : c.distance;
  const direction =
    sujet && (estLaboPresent(lieu) || lieu === 'futur')
      ? surRayon
        ? VUE_RAYON
        : PLONGEE
      : c.direction;
  const p = t
    .clone()
    .addScaledVector(new THREE.Vector3(...direction).normalize(), distance);
  return [p.x, p.y, p.z, t.x, t.y, t.z];
}

// « Suivre un signal » : la caméra regarde la donnée suivie depuis la direction du lieu où elle se trouve.
export const directionVue = (lieu: Lieu): V3 => CADRAGES[lieu].direction;
export const distanceSuivi = (lieu: Lieu) =>
  lieu === 'mine' ? 8.5 : lieu === 'juges' ? 10 : lieu === 'benne' ? 8 : 7.5;
// Où viser par rapport à la donnée : un peu dessous, pour qu'elle passe au-dessus du récit ; chez les Juges, au-dessus,
// pour voir aussi le mur des dossiers où la preuve est versée.
export const viseeSuivi = (lieu: Lieu) => (lieu === 'juges' ? 0.7 : -0.45);

// La place prise à l'écran par l'interface, en pixels : le menu à gauche, le panneau à droite.
// v2 : le volet de gauche réunit la navigation et la liste de ce que le système a trouvé (330 de large, marges comprises).
export const ZONE_MENU = 362;
export const ZONE_PANNEAU = 472;
