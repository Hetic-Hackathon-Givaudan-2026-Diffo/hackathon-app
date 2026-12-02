import { Color } from 'three';

// Guide visuel (proposition, à valider sur la pièce témoin).
// Trois familles de couleurs qui ne se confondent jamais :
// - le verdict, en couleurs profondes (vert durable, orange buzz, encre à confirmer) ;
// - les uniformes des agents du tri, en couleurs franches ;
// - les blouses des chimistes (une par tendance), en pastels.

export const DECOR = {
  fond: '#EAD9C6',
  sol: '#F0E4D1',
  solAlterne: '#DEC8AA',
  solBord: '#C9AD8C',
  mur: '#A9C6E3',
  murBord: '#8FAFD0',
  bois: '#C99E74',
  boisFonce: '#A27A57',
  meuble: '#DFA99E',
  meubleClair: '#EBC3BA',
  peau: '#EFD3AC',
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
  collecteur: '#9A6B4B',
  sentinelle: '#6FA8DC',
  gardeFou: '#8E7CC3',
  juge: '#E2B93B',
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
