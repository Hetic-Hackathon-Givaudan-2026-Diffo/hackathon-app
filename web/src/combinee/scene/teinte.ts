import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Lieu } from '../../batiment/plan';
import { MONO } from '../../style/palette';

// Retours des Products (02/12 et 03/12) : un labo éteint (aucune opportunité dans le segment) garde 25 % de sa couleur,
// chimistes compris ; au survol, elle revient en entier. Un labo avec des opportunités, même toutes sous 75, reste allumé. Seules les matières colorées changent : le mobilier et le carrelage sont déjà
// dans la couleur de base.
type Etat = 'gris' | 'attenue' | 'pastel' | 'plein';
// Pour chaque état : la part de la couleur d'origine (le reste est la couleur de base), et l'éclaircissement vers le blanc.
const ETATS: Record<Etat, { mix: number; clair: number }> = {
  gris: { mix: 0.25, clair: 0 },
  attenue: { mix: 0.5, clair: 0 }, // 03/12 : un autre labo est survolé
  pastel: { mix: 1, clair: 0.08 },
  plein: { mix: 1, clair: 0 },
};
const BASE = new THREE.Color(MONO.base);
const BLANC = new THREE.Color('#ffffff');
const SRGB = THREE.SRGBColorSpace;

export type { Etat };

// L'état d'un labo dans la vue d'ensemble. Partagé par la salle (Labos.tsx) et par ses chimistes (chaine/Rendu.tsx),
// qui changent de couleur ensemble. Hors vue d'ensemble (un labo ouvert, un parcours), les labos gardent leur couleur.
export function etatLabo({
  lieu,
  suivi,
  eteint,
  survol,
  attenue = false,
}: {
  lieu: Lieu;
  suivi: boolean;
  eteint: boolean;
  survol: boolean;
  attenue?: boolean;
}): Etat {
  if (lieu !== 'ensemble' || suivi) return 'plein';
  // en vue d'ensemble, aucun labo n'est ouvert
  return survol ? 'plein' : eteint ? 'gris' : attenue ? 'attenue' : 'pastel';
}

type Teinte = {
  m: THREE.MeshStandardMaterial;
  depart: THREE.Color;
  origine: THREE.Color;
};

// Le groupe d'un labo : à chaque image, ses matières glissent vers l'état voulu (couleur d'origine mémorisée une fois).
// Chaque matière est clonée à la première lecture : aucune n'est partagée avec un autre labo.
// couleur : la couleur du labo. Retour des Products (03/12) : l'intérieur (sol, mobilier) et la peau des chimistes en prennent
// une nuance, à leur propre clarté ; éteints, ils reviennent à leur couleur de base.
export function useTeinte(
  groupe: React.RefObject<THREE.Group | null>,
  etat: Etat,
  couleur?: string,
) {
  const teintes = useRef<Teinte[]>([]);
  const niveau = useRef({ mix: ETATS[etat].mix, clair: ETATS[etat].clair });
  const hsl = useRef({ h: 0, s: 0, l: 0 });
  const appliquer = () => {
    const { mix, clair } = niveau.current;
    for (const t of teintes.current)
      t.m.color.copy(t.depart).lerp(t.origine, mix).lerp(BLANC, clair);
  };
  const collecter = (g: THREE.Group) => {
    const connue = (m: THREE.Material) =>
      teintes.current.some((t) => t.m === m);
    const lire = (m: THREE.Material, garderNeutres = false) => {
      if (connue(m) || !(m as THREE.MeshStandardMaterial).color) return m;
      const h = hsl.current;
      (m as THREE.MeshStandardMaterial).color.getHSL(h, SRGB); // en sRGB : par défaut, three.js lit en linéaire
      // dans la couleur de base (mobilier, carrelage, peau) : presque sans couleur. On mesure l'écart entre les composantes
      // (la saturation seule ne suffit pas : un beige très clair a une saturation forte).
      const neutre = (1 - Math.abs(2 * h.l - 1)) * h.s < 0.08;
      if (neutre && (!couleur || garderNeutres || h.l < 0.3)) return m; // les yeux et les bouchons sombres restent tels quels
      const c = m.clone() as THREE.MeshStandardMaterial;
      if (!neutre)
        teintes.current.push({ m: c, depart: BASE, origine: c.color.clone() });
      else {
        // le carrelage est une image : sa couleur blanche la multiplie, on la teinte nettement sous le blanc
        const l = c.map ? 0.88 : h.l * 0.93;
        const labo = new THREE.Color(couleur).getHSL(
          { h: 0, s: 0, l: 0 },
          SRGB,
        );
        teintes.current.push({
          m: c,
          depart: c.color.clone(),
          origine: new THREE.Color().setHSL(labo.h, labo.s * 0.7, l, SRGB),
        });
      }
      return c;
    };
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Les miniatures de produits (Salle.tsx) gardent leurs blancs : seules leurs couleurs vives suivent l'état du labo.
      let p: THREE.Object3D | null = o;
      while (p && p !== g && !p.userData.sansTeinteNeutre) p = p.parent;
      const garderNeutres = !!p && p !== g;
      const lireIci = (m: THREE.Material) => lire(m, garderNeutres);
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(lireIci)
        : lireIci(mesh.material);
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
