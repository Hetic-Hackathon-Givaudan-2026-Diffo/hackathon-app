import * as THREE from 'three';
import { LABOS, SOURCES, type IdLaboPresent } from '../donnees/fictives';
import {
  auRdc,
  BANC_FUTUR,
  BANC_LARGEUR,
  BENNE,
  etageTri,
  LABO_FUTUR_X,
  MINE_X,
  MINE_Z,
  TOUR_Z,
  X_LABO,
  X_MIN_LABOS,
  Y_ETAGE_LABO,
  Y_LABO,
  Z_LABOS,
} from '../batiment/plan';

// Où se trouve chaque maillon de la chaîne. Les décors et la simulation lisent les mêmes points.
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const SOL = -0.33; // dessus du socle de la maquette
export const SOL_DEHORS = -0.6; // le terrain autour de l'île
export const S = etageTri('sentinelles');
export const G = etageTri('garde-fous');
export const J = etageTri('juges');

// La tour pivotée de 90° (retours des Products, 02/12 : elle s'ouvre vers la droite). Ses points sont écrits dans son repère
// d'origine (face à la caméra, centrée en x = 0, z = TOUR_Z) ; monde() les tourne autour de son axe.
// Le décor de la tour est dessiné dans ce repère, dans un groupe tourné (RepereTour.tsx) ; la simulation passe par monde().
export const ROT_TOUR = Math.PI / 2;
export const mondeXZ = (x: number, z: number): [number, number] => [
  z - TOUR_Z,
  TOUR_Z - x,
];
export const monde = (p: THREE.Vector3) => v(p.z - TOUR_Z, p.y, TOUR_Z - p.x);
export const versTour = (p: THREE.Vector3): [number, number] => [
  TOUR_Z - p.z,
  p.x + TOUR_Z,
];
const FACE_GAUCHE = -J.profondeur / 2; // la face de la tour tournée vers les labos (x monde)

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
export const Y_RAIL = SOL + 0.04;
export const PORTAIL = { x: MINE.x0, z: Z_RAIL };
export const RAIL_DEPART_X = MINE.x1 - 1.1; // le bout des rails, au fond de la galerie (repère de la mine)
// La mine pivotée (retours des Products, 02/12) : au fond, dans le prolongement de la tour, ouverte vers la droite comme elle,
// le portail des rails tourné vers la tour. Ses points sont écrits dans son repère d'origine (ouverte face à la caméra,
// portail à gauche) ; mondeMine() les tourne de 90°, comme monde() pour la tour (décor : Mine.tsx).
const CENTRE_MINE = {
  x: (MINE.x0 + MINE.x1) / 2,
  z: (MINE.zFond + MINE.zAvant) / 2,
};
export const mondeMineXZ = (x: number, z: number): [number, number] => [
  MINE_X + (z - CENTRE_MINE.z),
  MINE_Z - (x - CENTRE_MINE.x),
];
export const mondeMine = (p: THREE.Vector3) => {
  const [x, z] = mondeMineXZ(p.x, p.z);
  return v(x, p.y, z);
};
export const angleMine = (a: number) => a + Math.PI / 2;
export const REPERE_MINE = {
  position: [MINE_X, 0, MINE_Z] as const,
  centre: CENTRE_MINE,
};
// L'île de l'usine : la tour et ses abords, la rue des labos qui s'étire à gauche, et le plateau de la mine à droite.
// v2 : l'île s'avance aussi jusqu'au parvis des rayons, de l'autre côté du trottoir.
// 02/12 : la tour pivotée déborde devant et derrière les labos ; le monte-charge et la benne sont derrière elle.
export const ILES = [
  { x0: -4.2, x1: 3.4, z0: -15.0, z1: -1.2 },
  { x0: X_MIN_LABOS - 4.2, x1: 3.4, z0: -3.9 + Z_LABOS, z1: 4.4 + Z_LABOS },
  { x0: MINE_X - 5.0, x1: MINE_X + 3.0, z0: MINE_Z - 5.6, z1: -14.6 },
];

// ---- Le monte-charge (repère de la tour : il se dresse derrière elle) ----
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
].map(monde);
export const BAC_MC_MONDE = monde(BAC_MC);
export const BAC_S_MONDE = monde(BAC_S);
// Les rails : le long des veines, vers la gauche, par le portail, puis entre la tour et la mine jusqu'au bac du monte-charge.
const SORTIE_MINE = mondeMine(v(MINE.x0 - 0.2, Y_RAIL, Z_RAIL));
export const RAILS = [
  mondeMine(v(RAIL_DEPART_X, Y_RAIL, Z_RAIL)),
  SORTIE_MINE,
  v(SORTIE_MINE.x, Y_RAIL, BAC_MC_MONDE.z),
  v(BAC_MC_MONDE.x - 0.55, Y_RAIL, BAC_MC_MONDE.z),
];

// ---- Les Sentinelles : six bureaux, et une boucle à sens unique ----
// Avant le 13/11, elles allaient et venaient dans la même allée, vers le bac puis vers la chute, et se rentraient dedans
// près du bac. Maintenant, elles tournent dans un seul sens : du bureau, elles traversent l'allée du retour et prennent
// l'allée de l'aller, le long du mur (vers la droite) ; en passant, elles lancent leur cagette dans la chute, puis prennent
// trois données au bac ; elles rentrent par l'allée du retour, juste derrière les bureaux, sans rien traverser.
// On ne traverse qu'en partant, depuis son bureau, quand les deux allées sont libres ; dans une allée, on attend la personne
// devant soi : jamais de face-à-face.
export const BUREAUX_S = [-3.9, -2.65, -1.4, -0.15, 1.1, 2.35]; // resserrés pour l'étage de 9,5 (02/12) // x des bureaux ; on travaille derrière, face à la caméra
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
  monde(v(GOUTTIERE.x1, GOUTTIERE.y, GOUTTIERE.z)),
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
export const ENTREE_J_MONDE = monde(ENTREE_J);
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
    bouche: v(-(J.largeur / 2 - 0.45), J.y + 0.55, TOUR_Z + 1.3),
    abord: [ANNEAU_J.xG, TOUR_Z + 0.85] as [number, number],
  },
  futur: {
    bouche: v(J.largeur / 2 - 0.45, J.y + 0.55, TOUR_Z + 1.3),
    abord: [ANNEAU_J.xD, TOUR_Z + 0.85] as [number, number],
  },
  buzz: {
    bouche: v(J.largeur / 2 - 0.45, J.y + 0.4, TOUR_Z - 1.1),
    abord: [ANNEAU_J.xD, ANNEAU_J.zFond] as [number, number],
  },
};

// ---- Les labos : la réception (l'entonnoir) et le plateau où l'on vient chercher les paquets ----
export const receptionPresent = (l: IdLaboPresent) =>
  v(X_LABO[l] + 2.7, 1.75 + Y_LABO[l], -2.4 + Z_LABOS);
export const plateauPresent = (l: IdLaboPresent) =>
  v(X_LABO[l] + 3.05, 0.04 + Y_LABO[l], -1.2 + Z_LABOS);
export const abordPlateauPresent = (l: IdLaboPresent): [number, number] => [
  X_LABO[l] + 2.62,
  -1.2 + Z_LABOS,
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
// 03/12 (retour des Products) : la conduite passe À L'INTÉRIEUR des labos, sous le plafond, devant le mur du fond (face avant
// à -2,94) ; avant, elle courait derrière lui (-3,6), hors de la vue.
export const Z_CONDUITE = -2.62 + Z_LABOS;
// Elle part dans le jour entre la tour et les labos ; les labos de l'étage ont la leur, un étage plus haut (une montée).
const DEPART_CONDUITE = v(FACE_GAUCHE - 0.3, Y_CONDUITE, Z_CONDUITE);
const DEPART_HAUT = v(DEPART_CONDUITE.x, Y_CONDUITE + Y_ETAGE_LABO, Z_CONDUITE);
// Les labos sont collés à la tour (02/12) : depuis la bouche du présent, le tuyau monte sous le plafond des Juges,
// longe leur mur du fond par l'intérieur, puis le traverse vers le labo ou vers la conduite, derrière les labos.
const BOUCHE_PRESENT = monde(SORTIES_J.present.bouche);
const LE_LONG_DU_MUR = FACE_GAUCHE + 0.45;
const SORTIE_INTERIEURE = [
  BOUCHE_PRESENT,
  v(BOUCHE_PRESENT.x, 3.3, BOUCHE_PRESENT.z),
  v(LE_LONG_DU_MUR, 3.9, BOUCHE_PRESENT.z - 0.2),
];
const tuyau = (points: THREE.Vector3[]) =>
  new THREE.CatmullRomCurve3(
    points.map((p) => p.clone()),
    false,
    'centripetal',
  );
export const TUYAU_VERS_CONDUITE = tuyau([
  ...SORTIE_INTERIEURE,
  v(LE_LONG_DU_MUR, 3.9, Z_CONDUITE + 0.3),
  DEPART_CONDUITE,
]);
export const descente = (l: IdLaboPresent) => {
  const r = receptionPresent(l);
  const y = Y_CONDUITE + Y_LABO[l];
  return new THREE.CatmullRomCurve3([
    v(r.x, y, Z_CONDUITE),
    v(r.x, y - 0.6, Z_CONDUITE + 0.12),
    v(r.x, r.y + 0.55, r.z - 0.1),
    r.clone(),
  ]);
};
export const LABOS_DESSERVIS = (Object.keys(X_LABO) as IdLaboPresent[]).filter(
  (l) => l !== PREMIER_LABO,
);
const xMin = (ls: IdLaboPresent[]) =>
  Math.min(...ls.map((l) => receptionPresent(l).x));
const DESSERVIS_RDC = LABOS_DESSERVIS.filter(auRdc);
const DESSERVIS_HAUT = LABOS_DESSERVIS.filter((l) => !auRdc(l));
export const CONDUITE = new THREE.LineCurve3(
  DEPART_CONDUITE.clone(),
  v(xMin(DESSERVIS_RDC), Y_CONDUITE, Z_CONDUITE),
);
export const MONTEE = new THREE.LineCurve3(
  DEPART_CONDUITE.clone(),
  DEPART_HAUT.clone(),
);
export const CONDUITE_HAUT = new THREE.LineCurve3(
  DEPART_HAUT.clone(),
  v(xMin(DESSERVIS_HAUT), DEPART_HAUT.y, Z_CONDUITE),
);
const R1 = receptionPresent(PREMIER_LABO);
export const TUYAU_PATISSERIE = tuyau([
  ...SORTIE_INTERIEURE,
  v(LE_LONG_DU_MUR, 3.9, R1.z),
  v(R1.x, R1.y + 0.9, R1.z),
  R1,
]);

// Le trajet complet d'une preuve, de la bouche des Juges jusqu'au plateau de son labo.
export function trajetVersLabo(l: IdLaboPresent): THREE.Vector3[] {
  const r = receptionPresent(l);
  const fin = [
    v(r.x, 0.9 + Y_LABO[l], r.z),
    plateauPresent(l)
      .clone()
      .setY(0.2 + Y_LABO[l]),
  ];
  if (l === PREMIER_LABO)
    return [...echantillons(TUYAU_PATISSERIE, 20), ...fin];
  const montee = auRdc(l) ? [] : [DEPART_HAUT.clone()];
  return [
    ...echantillons(TUYAU_VERS_CONDUITE, 12),
    ...montee,
    v(r.x, Y_CONDUITE + Y_LABO[l], Z_CONDUITE),
    ...echantillons(descente(l), 10).slice(1),
    ...fin,
  ];
}
function echantillons(c: THREE.Curve<THREE.Vector3>, n: number) {
  return Array.from({ length: n + 1 }, (_, i) => c.getPoint(i / n));
}

export const TUYAU_FUTUR = courbe(
  monde(SORTIES_J.futur.bouche),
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
  monde(SORTIES_J.buzz.bouche),
  BOUCHE_BENNE.clone(),
  0.3,
);
