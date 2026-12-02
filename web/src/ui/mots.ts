import type { Phase, Verdict } from '../donnees/fictives';

// Les mots affichés pour les verdicts et les phases de vie, partagés par tous les panneaux.
export const MOT_VERDICT: Record<Verdict, string> = {
  durable: 'Durable',
  buzz: 'Buzz',
  'a-confirmer': 'À confirmer',
};
export const MOT_PHASE: Record<Phase, string> = {
  emergence: 'émergence',
  croissance: 'croissance',
  maturite: 'maturité',
  declin: 'déclin',
};
export const nombre = (n: number) => n.toLocaleString('fr-FR');
