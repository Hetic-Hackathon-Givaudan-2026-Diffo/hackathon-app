import { Color } from 'three';

// Guide visuel (proposition, à valider sur la pièce témoin).
// Trois familles de couleurs qui ne se confondent jamais :
// - le verdict, en couleurs profondes (vert durable, orange buzz, encre à confirmer) ;
// - les uniformes des agents du tri, en couleurs franches ;
// - les blouses des chimistes (une par tendance), en pastels.

// Retour des Products (02/12) : seuls les labos, leurs chimistes et les signaux sont en couleur. La tour, la mine,
// leurs machines et leurs agents sont dans une seule couleur de base, plus foncée au survol (MONO.survol).
export const MONO = {
  clair: '#F4F0EB',
  base: '#E4DED7',
  fonce: '#CBC3B9',
  trait: '#A9A096',
  survol: -0.1,
} as const;

export const DECOR = {
  fond: '#FBF8F5',
  // 02/12 : le carrelage, le mobilier des labos et la peau des personnages passent dans la couleur de base.
  sol: MONO.clair,
  solAlterne: '#ECE7E1',
  solBord: '#DDD7D0',
  mur: '#A9C6E3',
  murBord: '#8FAFD0',
  bois: MONO.fonce,
  boisFonce: MONO.trait,
  meuble: MONO.base,
  meubleClair: MONO.clair,
  peau: MONO.clair,
  joue: '#E8A3A0',
  oeil: '#2B2420',
  sombre: '#3A3633',
} as const;

export const ENCRE = '#14201E';

export const VERDICT = {
  durable: '#0F7B6C',
  buzz: '#EE8A3C',
  'a-confirmer': ENCRE,
} as const;

export const METIERS = {
  collecteur: MONO.fonce,
  sentinelle: MONO.fonce,
  gardeFou: MONO.fonce,
  juge: MONO.fonce,
} as const;

export const BLOUSES = [
  '#F3DC85',
  '#C9DC9A',
  '#F2B8C6',
  '#CFC3EE',
  '#BFDDF2',
  '#E8D3A9',
  '#D8B4D8',
  '#D2B9A3',
];

export function hachage(texte: string): number {
  let h = 0;
  for (const c of texte) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// Une tendance sans couleur déclarée reçoit toujours la même blouse, tirée de son identifiant.
export function couleurBlouse(id: string, couleur?: string): string {
  return couleur ?? BLOUSES[hachage(id) % BLOUSES.length];
}

// f > 0 éclaircit, f < 0 assombrit.
export function nuance(hexa: string, f: number): string {
  const c = new Color(hexa);
  c.lerp(new Color(f > 0 ? '#ffffff' : '#000000'), Math.abs(f));
  return `#${c.getHexString()}`;
}

// Retour des Products (03/12) : au survol, la tour et la mine prennent une légère teinte beige (au lieu de foncer).
const BEIGE = new Color('#E2C49A');
export function auSurvol(hexa: string, survol: boolean): string {
  return survol ? `#${new Color(hexa).lerp(BEIGE, 0.4).getHexString()}` : hexa;
}
