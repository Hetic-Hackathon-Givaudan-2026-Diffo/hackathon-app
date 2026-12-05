// Ce que les trois versions disent d'une opportunité, calculé une seule fois à partir des données fictives :
// le palier du score, la recommandation, la courbe (12 mois mesurés, 6 prévus), les dates en clair.
// Les paliers et les phrases reprennent le prototype TrendLab de l'équipe (75, 60, 45).
import {
  CRITERES,
  etiquette,
  LABOS,
  MOT_ETIQUETTE,
  PRODUITS,
  tendance,
  type IdLaboPresent,
  type Produit,
} from './fictives';

export interface Palier {
  mot: string;
  reco: string;
  ton: 'fort' | 'moyen' | 'faible';
}
export function palier(score: number): Palier {
  if (score >= 75)
    return {
      mot: 'Opportunité forte',
      reco: 'À développer en priorité',
      ton: 'fort',
    };
  if (score >= 60)
    return {
      mot: 'À qualifier',
      reco: 'À qualifier avant de développer',
      ton: 'moyen',
    };
  if (score >= 45)
    return { mot: 'À surveiller', reco: 'À surveiller', ton: 'faible' };
  return {
    mot: 'Signal faible',
    reco: 'Ne pas investir pour l’instant',
    ton: 'faible',
  };
}

// La couleur du liquide des tubes (2D), par palier (les Products, 01/12) : vert à 75 et plus, ambre de 60 à 74,
// neutre en dessous de 60 (« À surveiller », « Signal faible » : pas encore une tendance sur laquelle miser).
// L'ambre reste distinct de l'orange du verdict buzz (#C9651E).
export const COULEUR_PALIER: Record<Palier['ton'], string> = {
  fort: '#2F9E6E',
  moyen: '#D9962B',
  faible: '#C8C8C8',
};
export const LEGENDE_PALIERS: {
  ton: Palier['ton'];
  seuil: string;
  mot: string;
}[] = [
  { ton: 'fort', seuil: '75 et plus', mot: 'opportunité forte' },
  { ton: 'moyen', seuil: '60 à 74', mot: 'à qualifier avant de développer' },
  {
    ton: 'faible',
    seuil: 'moins de 60',
    mot: 'pas encore une tendance, à surveiller',
  },
];

// La recommandation en une phrase, en haut de chaque fiche (retour du test, 30/11 : « la recommandation devrait être plus haute »).
export function recommandation(p: Produit): string {
  const seg = LABOS.find((l) => l.id === p.labo)!.court;
  const e = etiquette(p);
  if (p.scoreOpportunite >= 75) {
    return e === 'etagere'
      ? `Ses arômes sont déjà au catalogue : proposer la formule aux clients ${seg} dès cette semaine.`
      : `Le signal est solide : lancer le développement de l’arôme manquant, puis un brief pour les clients ${seg}.`;
  }
  if (p.scoreOpportunite >= 60)
    return 'Le potentiel est réel, mais le signal reste à consolider avant d’ouvrir un brief.';
  if (p.scoreOpportunite >= 45)
    return 'Le signal ne justifie pas encore d’investissement : relire le score chaque mois.';
  return 'Le signal est trop faible pour l’instant.';
}

// Classement : du meilleur score au plus faible, à égalité par ordre alphabétique.
export const CLASSEMENT: Produit[] = [...PRODUITS].sort(
  (a, b) =>
    b.scoreOpportunite - a.scoreOpportunite || a.nom.localeCompare(b.nom, 'fr'),
);
export const rang = (p: Produit) => CLASSEMENT.indexOf(p) + 1;
export const produitsDu = (labo: IdLaboPresent) =>
  CLASSEMENT.filter((p) => p.labo === labo);
export const fortsDu = (labo: IdLaboPresent) =>
  produitsDu(labo).filter((p) => p.scoreOpportunite >= 75).length;

// Les tendances qui portent un produit, avec leur verdict.
export const tendancesDe = (p: Produit) => p.tendances.map(tendance);

// Le point fort et le point faible du score.
export function forces(p: Produit) {
  let fort = 0;
  let faible = 0;
  p.criteres.forEach((v, i) => {
    if (v > p.criteres[fort]) fort = i;
    if (v < p.criteres[faible]) faible = i;
  });
  return { fort: CRITERES[fort].nom, faible: CRITERES[faible].nom };
}

// Une date AAAA-MM-JJ en clair : « 18 nov. 2026 ».
export const dateClaire = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

// La recherche (retours des Products) : par produit ou par arôme, sans tenir compte des accents ni de la casse.
export const sansAccent = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function cherche(q: string): Produit[] {
  const t = sansAccent(q.trim());
  if (!t) return CLASSEMENT;
  return CLASSEMENT.filter((p) =>
    sansAccent(
      [
        p.nom,
        p.sousCategorie,
        ...p.aromes.map((a) => a.nom),
        ...p.tendances.map((id) => tendance(id).nom),
      ].join(' '),
    ).includes(t),
  );
}

// La courbe d'intérêt : 12 mois mesurés, 6 mois prévus, avec une marge qui s'élargit. Fictive, déterministe.
function hachage(s: string) {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const bruit = (k: string) => (hachage(k) % 2001) / 1000 - 1;
const borne = (x: number) => Math.max(0, Math.min(100, x));
export function courbe(p: Produit) {
  const d = p.criteres[0];
  const fin = borne(d + 8 * p.elan + bruit(`${p.id}e`) * 3);
  const debut = borne(fin - 34 * p.elan - 6 + bruit(`${p.id}d`) * 4);
  const mesure: number[] = [];
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const e = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
    mesure.push(borne(debut + (fin - debut) * e + bruit(`${p.id}h${i}`) * 3));
  }
  mesure[11] = fin;
  const pente = ((fin - mesure[8]) / 3) * 0.8;
  const prevu: number[] = [];
  const marge: number[] = [];
  for (let k = 1; k <= 6; k++) {
    prevu.push(
      borne(fin + pente * k * (1 - 0.04 * k) + bruit(`${p.id}f${k}`) * 1.5),
    );
    marge.push(2.5 + k * 2.2);
  }
  return { mesure, prevu, marge };
}
// Le mois de chaque point de la courbe (le 12e point est aujourd'hui, novembre 2026).
export function moisDe(i: number) {
  const d = new Date(2026, 10 + i - 11, 1);
  return d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
}

export const motEtiquette = (p: Produit) => MOT_ETIQUETTE[etiquette(p)];
