import { estLaboPresent, type Lieu } from '../batiment/plan';
import { monde } from '../chaine/programmes';
import { CLASSEMENT } from '../donnees/opportunites';

// Les commandes du parcours d'un signal (menu « Les coulisses ») : lancer, pause, étape précédente et suivante, saut à
// une étape, arrêt.
//
// Le choix d'implémentation (vague 1 de la refonte, 01/12) :
// - Le parcours est la vraie simulation de l'usine (src/chaine) : une donnée « valide » naît dans une veine de la mine, puis
//   la caméra la suit de main en main, jusqu'à un labo. Rien n'est rejoué ni scripté à l'image près.
// - PAUSE : on ne fait plus avancer la simulation (Batiment, prop `enPause`) et l'horloge de la scène est figée
//   (Scene, `GeleHorloge`). Tout est gelé, la caméra reste posée sur le signal ; à la reprise, tout repart du même point.
// - SAUT (étape précédente, suivante, clic sur une étape) : une donnée ne peut pas être déplacée à la main, les ouvriers
//   n'auraient pas ce qu'ils attendent. On lance donc un nouveau signal valide à la mine, et on accélère la simulation en
//   coulisse (des pas de 1/20 s, comme à l'écran, sans les afficher) jusqu'à l'instant où il entre dans l'étape voulue.
//   La caméra y glisse ensuite, et le parcours reprend à vitesse normale (ou reste en pause si on y était).
//   Avantage : un seul mécanisme pour avancer comme pour reculer, et un parcours toujours cohérent avec l'usine.

export const NB_ETAPES = 4;

// L'étape (1 à 4) qui se joue à un lieu ; le labo du futur est la fin du voyage, comme les labos du présent (étape 4).
export const etapeDeLieu = (l: Lieu): number =>
  l === 'mine'
    ? 1
    : l === 'sentinelles' || l === 'garde-fous' || l === 'benne'
      ? 2
      : l === 'juges'
        ? 3
        : estLaboPresent(l) || l === 'futur'
          ? 4
          : 1;

// L'étape 4 mène au labo du meilleur produit (avec les données du pipeline, un labo peut n'avoir aucun produit).
export const lieuDeLEtape: Record<number, Lieu> = {
  1: 'mine',
  2: 'garde-fous',
  3: 'juges',
  4: CLASSEMENT[0]?.labo ?? 'labo-sucre',
};

// Où en est le parcours : l'étape en cours, et s'il est fini (le signal est arrivé).
export function etatParcours(): { etape: number; fini: boolean } | null {
  const v = monde.suivi;
  return v ? { etape: etapeDeLieu(v.etape), fini: v.fini } : null;
}

// Garde-fou : une étape doit être atteinte bien avant (environ 3 minutes simulées au plus).
const PAS_MAX = 3600;

// Lance un parcours qui commence à l'étape demandée (1 par défaut) : un nouveau signal valide, accéléré jusqu'à l'étape.
export function lancerParcours(etape = 1) {
  monde.lancerSuivi?.(true);
  if (etape <= 1) return;
  for (let i = 0; i < PAS_MAX; i++) {
    monde.pas(1 / 20);
    const v = monde.suivi;
    if (!v || v.fini || etapeDeLieu(v.etape) >= etape) break;
  }
}

export function arreterParcours() {
  monde.suivi = undefined;
}
