import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Lieu } from '../../batiment/plan';
import { MONO } from '../../style/palette';

// Retour de Flora (02/12) : un labo vide (rien à développer) prend la couleur de base de la tour, chimistes compris ;
// au survol, sa couleur revient à moitié. Seules les matières colorées changent : le mobilier et le carrelage sont déjà
// dans la couleur de base.
type Etat = 'gris' | 'grisSurvol' | 'pastel' | 'plein';
// Pour chaque état : la part de la couleur d'origine (le reste est la couleur de base), et l'éclaircissement vers le blanc.
const ETATS: Record<Etat, { mix: number; clair: number }> = {
  gris: { mix: 0, clair: 0 },
  grisSurvol: { mix: 0.5, clair: 0 },
  pastel: { mix: 1, clair: 0.08 },
  plein: { mix: 1, clair: 0 },
};
const BASE = new THREE.Color(MONO.base);
const BLANC = new THREE.Color('#ffffff');

export type { Etat };

// L'état d'un labo dans la vue d'ensemble. Partagé par la salle (Labos.tsx) et par ses chimistes (chaine/Rendu.tsx),
// qui changent de couleur ensemble. Hors vue d'ensemble (un labo ouvert, un parcours), les labos gardent leur couleur.
export function etatLabo({
  lieu,
  suivi,
  marqueur,
  eteint,
  survol,
}: {
  lieu: Lieu;
  suivi: boolean;
  marqueur: number;
  eteint: boolean;
  survol: boolean;
}): Etat {
  if (lieu !== 'ensemble' || suivi) return 'plein';
  const auSurvol = survol; // en vue d'ensemble, aucun labo n'est ouvert
  return marqueur > 0 && !eteint
    ? auSurvol
      ? 'plein'
      : 'pastel'
    : auSurvol
      ? 'grisSurvol'
      : 'gris';
}

type Teinte = { m: THREE.MeshStandardMaterial; origine: THREE.Color };

// Le groupe d'un labo : à chaque image, ses matières glissent vers l'état voulu (couleur d'origine mémorisée une fois).
// Chaque matière est clonée à la première lecture : aucune n'est partagée avec un autre labo.
export function useTeinte(
  groupe: React.RefObject<THREE.Group | null>,
  etat: Etat,
) {
  const teintes = useRef<Teinte[]>([]);
  const niveau = useRef({ mix: ETATS[etat].mix, clair: ETATS[etat].clair });
  const hsl = useRef({ h: 0, s: 0, l: 0 });
  const appliquer = () => {
    const { mix, clair } = niveau.current;
    for (const t of teintes.current)
      t.m.color.copy(BASE).lerp(t.origine, mix).lerp(BLANC, clair);
  };
  const collecter = (g: THREE.Group) => {
    const connue = (m: THREE.Material) =>
      teintes.current.some((t) => t.m === m);
    const lire = (m: THREE.Material) => {
      if (connue(m) || !(m as THREE.MeshStandardMaterial).color) return m;
      (m as THREE.MeshStandardMaterial).color.getHSL(hsl.current);
      if (hsl.current.s < 0.12) return m; // déjà dans la couleur de base (mobilier, carrelage, peau) : on n'y touche pas
      const c = m.clone() as THREE.MeshStandardMaterial;
      teintes.current.push({ m: c, origine: c.color.clone() });
      return c;
    };
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(lire)
        : lire(mesh.material);
    });
  };
  const frames = useRef(0);
  useFrame((_, dt) => {
    const g = groupe.current;
    if (!g) return;
    // les enfants se montent en plusieurs images : on relit la liste des matières pendant la première seconde
    if (frames.current < 60 && frames.current++ % 10 === 0) {
      collecter(g);
      appliquer();
    }
    const cible = ETATS[etat];
    const n = niveau.current;
    const ds = cible.mix - n.mix,
      dc = cible.clair - n.clair;
    if (Math.abs(ds) < 0.002 && Math.abs(dc) < 0.002) {
      if (ds !== 0 || dc !== 0) {
        n.mix = cible.mix;
        n.clair = cible.clair;
        appliquer();
      }
      return;
    }
    const k = 1 - Math.exp(-dt * 9);
    n.mix += ds * k;
    n.clair += dc * k;
    appliquer();
  });
  return niveau;
}
