import * as THREE from 'three';
import { LABOS, SOURCES, type IdLaboPresent } from '../donnees/fictives';
import {
  BANC_FUTUR,
  BANC_LARGEUR,
  BENNE,
  etageTri,
  LABO_FUTUR_X,
  TOUR_Z,
  X_LABO,
  X_MIN_LABOS,
} from '../batiment/plan';

// Où se trouve chaque maillon de la chaîne. Les décors et la simulation lisent les mêmes points.
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const SOL = -0.33; // dessus du socle de la maquette
export const SOL_DEHORS = -0.6; // le terrain autour de l'île
export const S = etageTri('sentinelles');
export const G = etageTri('garde-fous');
export const J = etageTri('juges');

// ---- La récolte : la mine des données (v2, retours de l'équipe du 13/11) ----
// « Tout devrait sortir d'une seule source, sinon on sent que la donnée vient de nulle part » : la mer des signaux
// surchargeait l'écran et n'allait pas avec l'esprit tycoon. Une seule entrée visible, la mine, vue en coupe comme
// une maquette. Au fond de la galerie, une veine par source ouverte : ses données ont la forme de la source (on garde
// le code des formes). Un Mineur par veine pioche, pose la donnée dans un wagonnet ; les rails sortent de la mine par
// la gauche et vont au monte-charge. La galerie des réseaux sociaux est condamnée.
export const MINE = {
  x0: 10.4,
  x1: 20.0,
  zFond: -8.9,
  zAvant: -4.4,
  hauteur: 2.9,
};
export const Z_VEINE = MINE.zFond + 0.06; // la face des veines
export const Z_MINEUR = MINE.zFond + 0.62; // où le Mineur pioche, face à sa veine
export const Z_RAIL = -7.25;
export const Z_ABORD_RAIL = Z_RAIL - 0.5; // où il pose la donnée dans le wagonnet
// Les veines se répartissent sur la largeur de la galerie (de 11,4 à 17,9) : 1,3 entre deux pour six sources (données
// inventées), plus d'écart quand il y en a moins (données du pipeline : trois sources).
const PAS_VEINE = SOURCES.length > 1 ? 6.5 / (SOURCES.length - 1) : 0;
export const VEINES: {
  source: string;
  court: string;
  x: number;
  poids: number;
}[] = SOURCES.map((s, i) => ({
  source: s.nom,
  court: s.court,
  x: 11.4 + i * PAS_VEINE,
  poids: s.volumeJour,
}));
export const GALERIE_CONDAMNEE = { x: 19.2, largeur: 0.9 };
// Les rails : le long des veines, vers la gauche, par le portail, jusqu'au bac du monte-charge.
export const Y_RAIL = SOL + 0.04;
export const PORTAIL = { x: MINE.x0, z: Z_RAIL };
export const RAILS = [
  v(18.9, Y_RAIL, Z_RAIL),
  v(MINE.x0 - 0.2, Y_RAIL, Z_RAIL),
  v(9.0, Y_RAIL, TOUR_Z + 1.4),
  v(7.95, Y_RAIL, TOUR_Z + 1.4),
];
// L'île de l'usine : la tour et ses abords, la rue des labos qui s'étire à gauche, et le plateau de la mine à droite.
// v2 : l'île s'avance aussi jusqu'au parvis des rayons, de l'autre côté du trottoir.
export const ILES = [
  { x0: -10.2, x1: 10.2, z0: -10.9, z1: 6.7 },
  { x0: X_MIN_LABOS - 4.2, x1: 10.2, z0: -3.7, z1: 6.7 },
  { x0: 9.8, x1: 21.2, z0: -12.2, z1: -2.6 },
];

// ---- Le monte-charge ----
export const BAC_MC = v(7.4, SOL + 0.06, TOUR_Z + 1.4);
export const ABORD_BAC_MC: [number, number] = [8.15, TOUR_Z + 1.75];
export const MC = { x: 6.5, z: TOUR_Z + 0.5, haut: S.y + 1.4 };
export const BAC_S = v(4.35, S.y + 0.02, TOUR_Z - 0.55);
export const CHEMIN_MC = [
  BAC_MC,
  v(MC.x, SOL + 0.4, MC.z),
  v(MC.x, MC.haut, MC.z),
  v(BAC_S.x, MC.haut, BAC_S.z),
  v(BAC_S.x, S.y + 0.35, BAC_S.z),
];

// ---- Les Sentinelles : six bureaux, et une boucle à sens unique ----
// Avant le 13/11, elles allaient et venaient dans la même allée, vers le bac puis vers la chute, et se rentraient dedans
// près du bac. Maintenant, elles tournent dans un seul sens : du bureau, elles traversent l'allée du retour et prennent
// l'allée de l'aller, le long du mur (vers la droite) ; en passant, elles lancent leur cagette dans la chute, puis prennent
// trois données au bac ; elles rentrent par l'allée du retour, juste derrière les bureaux, sans rien traverser.
// On ne traverse qu'en partant, depuis son bureau, quand les deux allées sont libres ; dans une allée, on attend la personne
// devant soi : jamais de face-à-face.
export const BUREAUX_S = [-4.9, -3.5, -2.1, -0.7, 0.7, 2.1]; // x des bureaux ; on travaille derrière, face à la caméra
export const BUREAU_S_Z = TOUR_Z + 1.05;
export const POSTE_S_Z = TOUR_Z + 0.2;
export const Z_RETOUR_S = TOUR_Z - 0.6;
export const Z_ALLER_S = TOUR_Z - 1.35;
export const CHUTE_SG = { x: 3.6, z: TOUR_Z + 0.5 };
export const LANCER_S: [number, number] = [2.9, Z_ALLER_S]; // d'ici, la cagette est lancée dans la chute, par-dessus l'allée du retour
export const ABORD_BAC_S: [number, number] = [3.6, Z_ALLER_S]; // au coin arrière gauche du bac
export const SORTIE_BAC_S: [number, number] = [3.45, Z_RETOUR_S]; // au bord gauche du bac, le début de l'allée du retour

// ---- Les Garde-fous : cinq stations le long du tapis ----
export const TAPIS = { x0: 3.6, x1: -3.4, z: TOUR_Z + 0.5, y: G.y + 0.42 };
export const STATIONS_G = [2.6, 1.3, 0.0, -1.3, -2.6];
export const POSTE_G_Z = TOUR_Z - 0.35;
export const GOUTTIERE = {
  x0: -3.9,
  x1: 3.95,
  z: TOUR_Z - 1.45,
  y: G.y + 0.45,
};
// La chute vers les Juges tombe dans le coin arrière gauche de leur étage, hors de leur anneau.
export const CHUTE_GJ = { x: -3.3, z: TOUR_Z - 0.85 };

// ---- La benne ----
export const BOUCHE_BENNE = v(BENNE[0], 1.45, BENNE[2]);
export const PILE_BENNE = v(BENNE[0], 0.12, BENNE[2]);
const courbe = (a: THREE.Vector3, b: THREE.Vector3, levee: number) => {
  const c = a.clone().lerp(b, 0.5);
  c.y += levee;
  return new THREE.QuadraticBezierCurve3(a, c, b);
};
export const TUYAU_REJET = courbe(
  v(GOUTTIERE.x1, GOUTTIERE.y, GOUTTIERE.z),
  BOUCHE_BENNE.clone(),
  0.6,
);

// ---- Les Juges : quatre postes derrière une longue tribune, et un anneau à sens unique autour d'elle ----
// Avant le 13/11, ils se croisaient tous derrière la tribune (l'entrée à gauche, les sorties aux deux bouts).
// Maintenant, ils tournent dans un seul sens, comme les aiguilles d'une montre vues du dessus : l'entrée au coin arrière
// gauche, l'allée du fond vers la droite (chacun s'arrête à son poste, juste devant), la sortie buzz au coin arrière droit,
// le côté droit vers l'avant (sortie du futur), l'allée de devant vers la gauche, le côté gauche vers le fond (sortie du présent).
export const ANNEAU_J = {
  xG: -2.55,
  xD: 2.6,
  zFond: TOUR_Z - 0.95,
  zAvant: TOUR_Z + 1.3,
};
export const ENTREE_J = v(CHUTE_GJ.x, J.y + 0.02, CHUTE_GJ.z);
export const ABORD_ENTREE_J: [number, number] = [ANNEAU_J.xG, ANNEAU_J.zFond];
export const POSTES_J: [number, number][] = [
  [-1.65, TOUR_Z - 0.15],
  [-0.55, TOUR_Z - 0.15],
  [0.55, TOUR_Z - 0.15],
  [1.65, TOUR_Z - 0.15],
];
export const TRIBUNE = { x: 0, largeur: 4.4, z: TOUR_Z + 0.5 };
export const SORTIES_J = {
  present: {
    bouche: v(-3.3, J.y + 0.55, TOUR_Z + 1.3),
    abord: [ANNEAU_J.xG, TOUR_Z + 0.85] as [number, number],
  },
  futur: {
    bouche: v(3.3, J.y + 0.55, TOUR_Z + 1.3),
    abord: [ANNEAU_J.xD, TOUR_Z + 0.85] as [number, number],
  },
  buzz: {
    bouche: v(3.3, J.y + 0.4, TOUR_Z - 1.1),
    abord: [ANNEAU_J.xD, ANNEAU_J.zFond] as [number, number],
  },
};

// ---- Les labos : la réception (l'entonnoir) et le plateau où l'on vient chercher les paquets ----
export const receptionPresent = (l: IdLaboPresent) =>
  v(X_LABO[l] + 2.7, 1.75, -2.4);
export const plateauPresent = (l: IdLaboPresent) =>
  v(X_LABO[l] + 3.05, 0.04, -1.2);
export const abordPlateauPresent = (l: IdLaboPresent): [number, number] => [
  X_LABO[l] + 2.62,
  -1.2,
];
export const RECEPTION_FUTUR = v(LABO_FUTUR_X - 3.05, 1.75, -2.0);
export const PLATEAU_FUTUR = v(LABO_FUTUR_X - 3.05, 0.04, -1.2);
export const ABORD_PLATEAU_FUTUR: [number, number] = [
  LABO_FUTUR_X - 2.65,
  -1.2,
];

// Le labo le plus proche de la tour reçoit son tuyau direct (test du 01/12 : le premier segment, les boissons) ;
export const PREMIER_LABO: IdLaboPresent = LABOS[0].id;
// La distribution vers les labos :
// les autres sont servis par une conduite qui longe le haut des murs du fond, avec une descente par labo.
export const Y_CONDUITE = 3.7;
export const Z_CONDUITE = -3.6;
const DEPART_CONDUITE = v(-3.5, Y_CONDUITE, Z_CONDUITE);
export const TUYAU_VERS_CONDUITE = courbe(
  SORTIES_J.present.bouche.clone(),
  DEPART_CONDUITE.clone(),
  0.4,
);
export const descente = (l: IdLaboPresent) => {
  const r = receptionPresent(l);
  return new THREE.CatmullRomCurve3([
    v(r.x, Y_CONDUITE, Z_CONDUITE),
    v(r.x, Y_CONDUITE - 0.6, Z_CONDUITE + 0.5),
    v(r.x, 2.3, r.z - 0.15),
    r.clone(),
  ]);
};
const LABOS_DESSERVIS = (Object.keys(X_LABO) as IdLaboPresent[]).filter(
  (l) => l !== PREMIER_LABO,
);
const xMin = Math.min(...LABOS_DESSERVIS.map((l) => receptionPresent(l).x));
export const CONDUITE = new THREE.LineCurve3(
  DEPART_CONDUITE.clone(),
  v(xMin, Y_CONDUITE, Z_CONDUITE),
);
export const TUYAU_PATISSERIE = courbe(
  SORTIES_J.present.bouche.clone(),
  receptionPresent(PREMIER_LABO),
  2.4,
);

// Le trajet complet d'une preuve, de la bouche des Juges jusqu'au plateau de son labo.
export function trajetVersLabo(l: IdLaboPresent): THREE.Vector3[] {
  const r = receptionPresent(l);
  const fin = [v(r.x, 0.9, r.z), plateauPresent(l).clone().setY(0.2)];
  if (l === PREMIER_LABO)
    return [...echantillons(TUYAU_PATISSERIE, 20), ...fin];
  return [
    ...echantillons(TUYAU_VERS_CONDUITE, 12),
    v(r.x, Y_CONDUITE, Z_CONDUITE),
    ...echantillons(descente(l), 10).slice(1),
    ...fin,
  ];
}
function echantillons(c: THREE.Curve<THREE.Vector3>, n: number) {
  return Array.from({ length: n + 1 }, (_, i) => c.getPoint(i / n));
}

export const TUYAU_FUTUR = courbe(
  SORTIES_J.futur.bouche.clone(),
  RECEPTION_FUTUR.clone(),
  2.4,
);
// La salle d'attente du futur : une dérivation du tuyau dépose les preuves des tendances en attente au bout du banc des
// dossiers ; les chimistes n'ont plus à traverser la file pour aller au plateau (finitions du 13/11).
// Elle quitte le tuyau du futur au sommet de sa courbe, derrière le mur du fond, puis longe le haut du mur du fond et celui
// de droite (en arrière-plan de la caméra), et descend au bout droit du banc.
export const BANC_ATTENTE = v(
  LABO_FUTUR_X + BANC_FUTUR[0] + BANC_LARGEUR / 2 - 0.2,
  0.32,
  BANC_FUTUR[2],
);
export const DERIVATION_FUTUR = 0.5; // où la dérivation quitte le tuyau du futur (de 0 à 1)
export const TUYAU_ATTENTE = new THREE.CatmullRomCurve3(
  [
    TUYAU_FUTUR.getPoint(DERIVATION_FUTUR),
    v(LABO_FUTUR_X + 2.95, 3.05, -2.8),
    v(LABO_FUTUR_X + 3.1, 2.85, 0.9),
    v(BANC_ATTENTE.x + 0.08, 1.25, BANC_ATTENTE.z),
  ],
  false,
  'centripetal',
);
export function trajetVersBanc(depart: THREE.Vector3[]): THREE.Vector3[] {
  const n = 18;
  const amont = Array.from({ length: n + 1 }, (_, i) =>
    TUYAU_FUTUR.getPoint((i / n) * DERIVATION_FUTUR),
  );
  return [
    ...depart,
    ...amont.slice(1),
    ...echantillons(TUYAU_ATTENTE, 14).slice(1),
    BANC_ATTENTE.clone().setY(0.45),
  ];
}
export const TUYAU_BUZZ = courbe(
  SORTIES_J.buzz.bouche.clone(),
  BOUCHE_BENNE.clone(),
  0.3,
);
