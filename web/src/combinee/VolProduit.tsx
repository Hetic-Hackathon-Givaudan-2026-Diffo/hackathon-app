import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import { MathUtils, type Group } from 'three';
import { LABOS, PRODUITS, type Produit } from '../donnees/fictives';
import { Produit3D } from './produits/Produit3D';

// L'OBJET VOLANT (refonte du 01/12, vague 4, C23 à C25). Un <Canvas> propre, plein écran, transparent et sans événements,
// posé AU-DESSUS de la fenêtre produit (z-index 150), qui dessine l'objet d'UN seul produit. (Pas de <View> de drei ici :
// les <View> sont partagées par tous les canvas de la page, l'étagère s'y dessinerait aussi, par-dessus la fenêtre.)
// L'objet est placé « comme s'il était dans un rectangle » : même caméra et mêmes lumières que la case de l'étagère
// (etagere/Etagere.tsx), mais sur tout l'écran ; l'échelle et la position du groupe 3D reproduisent le rectangle voulu.
// Le rectangle suit, image après image :
// - à l'ouverture (« montée ») : de la case de l'étagère vers la place de l'objet dans la fenêtre (.fp-pack). Le produit
//   lévite d'abord (il monte avec un petit rebond), puis il grandit et gagne le centre ;
// - fenêtre ouverte : il colle à .fp-pack (lu à chaque image : le redimensionnement, les flèches et l'entrée de la
//   fenêtre ne le décalent jamais) ; l'objet flotte et se balance ; changer de produit le fait « éclore » ;
// - à la fermeture (« retour ») : le chemin inverse, jusqu'à la case, où l'objet se repose.
// Il n'y a jamais deux objets pour un même produit : la case cache le sien (voleId) dès que l'objet volant a dessiné ses
// premières images (onPret), et le retrouve à la fin du retour (onFini).

type Rect = { x: number; y: number; w: number; h: number };
export type PhaseVol = 'montee' | 'fenetre' | 'retour';
/** Hors vol, le canvas reste monté mais au repos (il ne dessine plus) : le premier clic n'a plus à le créer ni à compiler les formes. */
export type EtatVol = PhaseVol | 'repos';
export const DUREE_MONTEE = 1000;
const DUREE_RETOUR = 850;
/** Le fond (scène floutée et étagère) avance vers le produit : échelle de 1 à 1 + ZOOM_FOND pendant la montée. */
const ZOOM_FOND = 0.08;

const lire = (el: Element | null): Rect | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0
    ? { x: r.x, y: r.y, w: r.width, h: r.height }
    : null;
};
const caseDe = (id: string) =>
  lire(document.querySelector(`[data-produit="${id}"] .eta-vue`));
const placeDansFenetre = () => lire(document.querySelector('.fp-pack'));
// Correction du 03/12 : la colonne du milieu défile (et la fiche entière sous 900 px, vol.css). Fenêtre ouverte, le canvas est
// découpé à la zone visible du conteneur qui fait défiler .fp-pack : l'objet disparaît sous le bord de la colonne comme le
// reste de son contenu, au lieu de passer par-dessus le titre. Le découpage est relu à chaque image (défilement et
// redimensionnement compris) ; à l'ouverture et à la fermeture, il est retiré pour ne pas couper le vol.
const conteneurDefilant = (el: Element | null): Element | null => {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return null;
};
const decoupe = (largeur: number, hauteur: number): string => {
  const boite = conteneurDefilant(document.querySelector('.fp-pack'));
  if (!boite) return '';
  const r = boite.getBoundingClientRect();
  const px = (v: number) => `${Math.max(0, Math.round(v))}px`;
  return `inset(${px(r.top)} ${px(largeur - r.right)} ${px(hauteur - r.bottom)} ${px(r.left)})`;
};
const borne = (v: number) => Math.min(1, Math.max(0, v));
const entreeSortie = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const douce = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);
// Le zoom du fond (vol.css) passe par trois variables CSS de <html> : l'échelle et le point de zoom (centre de la case).
const racine = () => document.documentElement;
const poserZoom = (echelle: number, c: Rect) => {
  const st = racine().style;
  st.setProperty('--zoom', echelle.toFixed(5));
  st.setProperty('--zoom-x', `${(c.x + c.w / 2).toFixed(1)}px`);
  st.setProperty('--zoom-y', `${(c.y + c.h / 2).toFixed(1)}px`);
};
const rendreFond = () => {
  const st = racine().style;
  st.removeProperty('--zoom');
  st.removeProperty('--zoom-x');
  st.removeProperty('--zoom-y');
};
const rebond = (t: number) => {
  const c1 = 2.2,
    c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

// Le rectangle à l'avancement u (0 = sur l'étagère, 1 = dans la fenêtre) : lévitation puis déplacement.
function rectangle(u: number, a: Rect, b: Rect): { r: Rect; mv: number } {
  const lev = rebond(borne(u / 0.3));
  const mv = entreeSortie(borne((u - 0.22) / 0.78));
  const monte = 0.3 * a.h * lev * (1 - mv);
  return {
    mv,
    r: {
      x: MathUtils.lerp(a.x, b.x, mv),
      y: MathUtils.lerp(a.y, b.y, mv) - monte,
      w: MathUtils.lerp(a.w, b.w, mv),
      h: MathUtils.lerp(a.h, b.h, mv),
    },
  };
}

interface Rappels {
  onPret: () => void;
  onRevele: () => void;
  onArrive: () => void;
  onFini: () => void;
}

function Objet({
  produit,
  phase,
  rappels,
}: {
  produit: Produit;
  phase: EtatVol;
  rappels: React.RefObject<Rappels>;
}) {
  const groupe = useRef<Group>(null);
  const { size, gl } = useThree();
  // Le découpage du canvas : posé seulement fenêtre ouverte, retiré à tout autre moment et au démontage.
  const poserDecoupe = (valeur: string) => {
    const st = gl.domElement.style;
    if (st.clipPath !== valeur) st.clipPath = valeur;
  };
  const s = useRef<{
    t0: number;
    tRetour: number;
    images: number;
    revele: boolean;
    arrive: boolean;
    fini: boolean;
    phase: EtatVol;
    depart: Rect | null;
    dernier: string;
    eclosion: number;
  }>({
    t0: 0,
    tRetour: 0,
    images: 0,
    revele: false,
    arrive: false,
    fini: false,
    phase,
    depart: null,
    dernier: produit.id,
    eclosion: -1e9,
  });
  // Chaque vol repart à zéro : la montée note la case de départ et l'instant, le retour l'instant du départ de la fenêtre.
  useLayoutEffect(() => {
    const e = s.current;
    if (phase === 'montee')
      Object.assign(e, {
        t0: performance.now(),
        depart: caseDe(produit.id),
        images: 0,
        revele: false,
        arrive: false,
        fini: false,
        dernier: produit.id,
        eclosion: -1e9,
      });
    if (phase === 'retour') e.tRetour = performance.now();
    if (phase !== 'fenetre') gl.domElement.style.clipPath = '';
    e.phase = phase;
  }, [phase, gl]);

  // Quoi qu'il arrive (retour au repos forcé, changement de page), le fond est rendu à l'échelle 1 et le canvas entier.
  useEffect(() => rendreFond, []);
  useEffect(() => {
    const canvas = gl.domElement;
    return () => {
      canvas.style.clipPath = '';
    };
  }, [gl]);
  useFrame(({ clock }) => {
    const g = groupe.current;
    const e = s.current;
    if (!g || e.phase === 'repos') return;
    const fin = placeDansFenetre();
    const now = performance.now();
    let u = 1;
    if (e.phase === 'montee') u = borne((now - e.t0) / DUREE_MONTEE);
    else if (e.phase === 'retour')
      u = 1 - borne((now - e.tRetour) / DUREE_RETOUR);
    const case_ = caseDe(produit.id) ?? e.depart;
    const a = case_ ?? e.depart ?? fin;
    const b = fin ?? a;
    if (!a || !b) return;
    poserDecoupe(e.phase === 'fenetre' ? decoupe(size.width, size.height) : '');
    const { r, mv } = rectangle(u, a, b);
    // La vue avance : le fond s'agrandit avec l'avancement du vol (courbe douce), autour du centre de la case de départ.
    if (e.depart) poserZoom(1 + ZOOM_FOND * douce(u), e.depart);
    // Le rectangle r (en pixels) devient une position et une échelle dans la caméra plein écran : la hauteur du rectangle
    // montre HAUTEUR_VUE unités du plan de l'objet ; le centre du rectangle regarde le point (0 ; 0,6).
    const k = r.h / size.height;
    const cx = ((r.x + r.w / 2 - size.width / 2) / size.height) * HAUTEUR_VUE;
    const cy = (-(r.y + r.h / 2 - size.height / 2) / size.height) * HAUTEUR_VUE;
    // L'objet : il tourne de son angle de case (-0,4) vers un balancement lent ; il flotte quand il est arrivé.
    const t = clock.elapsedTime;
    g.rotation.y = -0.4 + mv * 0.5 + mv * Math.sin(t * 0.9) * 0.45;
    g.position.set(
      cx,
      0.6 + cy - 0.6 * k + Math.sin(t * 1.4) * 0.05 * mv * k,
      0,
    );
    if (e.dernier !== produit.id) {
      e.dernier = produit.id;
      e.eclosion = now;
    }
    g.scale.setScalar(
      k * (0.7 + 0.3 * rebond(borne((now - e.eclosion) / 320))),
    );
    if (e.images < 3) {
      e.images++;
      if (e.images === 3) rappels.current?.onPret();
    }
    if (e.phase === 'montee') {
      if (u > 0.55 && !e.revele) {
        e.revele = true;
        rappels.current?.onRevele();
      }
      if (u >= 1 && !e.arrive) {
        e.arrive = true;
        rappels.current?.onArrive();
      }
    }
    if (e.phase === 'retour' && u <= 0 && !e.fini) {
      e.fini = true;
      rendreFond();
      rappels.current?.onFini();
    }
  }, -1);

  return (
    <group ref={groupe}>
      <Produit3D
        key={produit.id}
        produit={produit}
        survol={phase === 'montee'}
      />
    </group>
  );
}

const POSITION_CAMERA: [number, number, number] = [0, 0.8, 5.4];
const FOV_CAMERA = 14.5;
// Ce que voit la caméra, en hauteur, au niveau de l'objet (le même cadrage que la case de l'étagère).
const HAUTEUR_VUE =
  2 * Math.hypot(0.2, 5.4) * Math.tan(MathUtils.degToRad(FOV_CAMERA / 2));

// Au chargement de la page, le canvas dessine un instant un objet de chaque forme, minuscule, pour que le navigateur
// compile les formes avant le premier clic (sans cela, le premier vol saccade).
const ECHANTILLON = LABOS.map((l) =>
  PRODUITS.find((p) => p.labo === l.id),
).filter((p): p is Produit => !!p);

export function VolProduit({
  produit,
  phase,
  ...rappels
}: { produit: Produit; phase: EtatVol } & Rappels) {
  const r = useRef<Rappels>(rappels);
  r.current = rappels;
  const [chauffe, setChauffe] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setChauffe(false), 2500);
    return () => clearTimeout(t);
  }, []);
  return (
    <Canvas
      flat
      dpr={[1, 2]}
      frameloop={chauffe || phase !== 'repos' ? 'always' : 'demand'}
      className="vol-canvas"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 150,
        pointerEvents: 'none',
      }}
    >
      <PerspectiveCamera
        makeDefault
        position={POSITION_CAMERA}
        fov={FOV_CAMERA}
        near={0.1}
        far={50}
        onUpdate={(c) => c.lookAt(0, 0.6, 0)}
      />
      <ambientLight intensity={1.5} />
      <directionalLight position={[2, 4, 3]} intensity={1.6} />
      {chauffe &&
        ECHANTILLON.map((p) => (
          <group key={p.id} scale={0.001}>
            <Produit3D produit={p} />
          </group>
        ))}
      {phase !== 'repos' && (
        <Objet produit={produit} phase={phase} rappels={r} />
      )}
    </Canvas>
  );
}
