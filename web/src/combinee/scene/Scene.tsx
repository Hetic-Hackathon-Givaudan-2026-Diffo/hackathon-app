import { useEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import { createPortal } from 'react-dom';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CameraControls,
  Environment,
  Lightformer,
  SoftShadows,
} from '@react-three/drei';
import { type IdLaboPresent } from '../../donnees/fictives';
import { Batiment, type Depuis } from './Batiment';
import {
  cadrage,
  directionVue,
  USINE,
  X_LABO,
  Y_LABO,
  Z_LABOS,
  distanceSuivi,
  estLaboPresent,
  posteProduit,
  sectionProduit,
  viseeSuivi,
  type Lieu,
  type V3,
} from '../../batiment/plan';
import { monde } from '../../chaine/programmes';
import { DECOR } from '../../style/palette';

// Copie de la scène pour la combinée (refonte du 01/12) : les vagues suivantes y changent la caméra et les vues.
// Ajout de la vague 1 : la pause du parcours (le bâtiment s'arrête, l'horloge de la scène aussi).
// La scène 3D, à l'origine commune à la v2 3D et à la version combinée : l'usine à 7 labos, en vue fixe (retours des Products :
// « vue fixe en isométrie ») ; on ne tourne pas autour, on passe d'un lieu à l'autre par l'interface ou par un clic.
// La caméra place le sujet au centre de la partie libre de l'écran (hors des volets).

// RETOUR C27 (01/12) : la scène est vue par une caméra ORTHOGRAPHIQUE, pour toutes les vues. Plus de perspective : les 7 labos
// ont la même taille à l'écran, comme une maquette posée sur une table. Choix de la caméra unique (plutôt qu'une bascule entre
// deux caméras, qui aurait demandé de fondre une perspective en orthographique à chaque aller-retour) : une seule caméra,
// `CameraControls` la déplace et la zoome (c.zoomTo) ; aucune bascule à gérer, aucune discontinuité.
// Dans cette caméra, la taille ne dépend plus de la distance mais du ZOOM (pixels par unité du monde) : la hauteur visible vaut
// hauteur de l'écran / zoom. Là où l'ancien cadrage donnait une distance en perspective, on en tire le zoom équivalent
// (zoomDeDistance : même hauteur visible à la cible, avec l'ancien champ de 30°).
const DEMI_CHAMP = Math.tan(THREE.MathUtils.degToRad(30) / 2);
export const zoomDeDistance = (distance: number, hauteur: number) =>
  hauteur / 2 / (Math.max(0.1, distance) * DEMI_CHAMP);

// L'angle de la vue d'ensemble, en degrés : à peu près isométrique (35° d'élévation, 30° d'azimut). On l'ajuste sans toucher
// au code par l'adresse : ?azimut=30&elevation=35.
// 02/12 : élévation abaissée à 22° pour voir l'intérieur des labos du rez-de-chaussée sous ceux de l'étage.
// Retour des Products (02/12) : 42° d'azimut, l'angle de leur capture, d'où l'enseigne « Trend Lab » se lit.
const ANGLE_DEFAUT = { azimut: 42, elevation: 22 };
function angleVue() {
  const q = new URLSearchParams(window.location.search);
  const lire = (nom: string, defaut: number, min: number, max: number) => {
    const v = parseFloat(q.get(nom) ?? '');
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defaut;
  };
  return {
    azimut: lire('azimut', ANGLE_DEFAUT.azimut, -80, 80),
    elevation: lire('elevation', ANGLE_DEFAUT.elevation, 5, 85),
  };
}
// Vers la caméra (la caméra est à cette direction de la cible). Azimut 0 = de face ; positif = la caméra passe du côté droit.
function directionAngle(azimut: number, elevation: number) {
  const a = THREE.MathUtils.degToRad(azimut),
    e = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(
    Math.sin(a) * Math.cos(e),
    Math.sin(e),
    Math.cos(a) * Math.cos(e),
  );
}
// La boîte d'un labo (la même que celle du survol, Labos.tsx) ; on y ajoute de quoi loger le titre et la pastille au-dessus.
// Retour des Products (02/12) : la vue d'ensemble pivote autour du centre de l'usine (glisser, ou les boutons quart de tour).
// Le zoom est celui où l'usine entière tient à l'écran sous l'angle courant.
function emprise(azimut: number, elevation: number) {
  const dir = directionAngle(azimut, elevation);
  const droite = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
  const haut = dir.clone().cross(droite).normalize();
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  const c = new THREE.Vector3();
  // 03/12 (retour des Products) : l'enseigne n'est plus dans USINE (plan.ts) : le centrage et la rotation ne tiennent compte que
  // de l'usine.
  for (const b of USINE)
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? b.x1 : b.x0, i & 2 ? b.y1 : b.y0, i & 4 ? b.z1 : b.z0);
      const x = c.dot(droite),
        y = c.dot(haut);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  // Le centre de l'emprise à l'écran (dans le plan de la caméra) : la vue y vise, l'usine reste centrée en tournant.
  const centre = droite
    .multiplyScalar((x0 + x1) / 2)
    .addScaledVector(haut, (y0 + y1) / 2);
  return { l: x1 - x0, h: y1 - y0, centre };
}
// 03/12 : la caméra a une légère perspective et la zone libre est décalée (maquette) : ce qui est proche de la caméra grossit
// et se décale plus que le reste (vue de dos, la mine sortait de l'écran). Le zoom de départ (emprise, sans perspective) est
// donc vérifié sur une caméra virtuelle placée exactement comme la vraie (decaler, placer) : on projette les coins de l'usine
// et on réduit ou agrandit le zoom jusqu'à ce qu'ils tiennent dans la zone libre, à 24 px du bord.
const CAM_TEST = new THREE.PerspectiveCamera();
function ajusterZoom(
  zoom: number,
  centre: THREE.Vector3,
  dir: THREE.Vector3,
  l: number,
  h: number,
  m: Marges,
) {
  const bord = 24;
  const gauche = Math.max(0, m.gauche) + bord,
    droite = l - m.droite - bord,
    haut = m.haut + bord,
    bas = h - m.bas;
  const mx = (m.gauche + l - m.droite) / 2,
    my = (m.haut + h - m.bas) / 2; // là où decaler pose la cible, à l'écran
  const c = new THREE.Vector3();
  for (let k = 0; k < 4; k++) {
    const t = centre.clone(),
      p = centre.clone().addScaledVector(dir, DISTANCE_ENSEMBLE);
    decaler(p, t, zoom, l, h, m);
    placer(p, t, zoom, h);
    CAM_TEST.fov = CHAMP;
    CAM_TEST.aspect = l / h;
    CAM_TEST.near = 0.5;
    CAM_TEST.far = 900;
    CAM_TEST.updateProjectionMatrix();
    CAM_TEST.position.copy(p);
    CAM_TEST.lookAt(t);
    CAM_TEST.updateMatrixWorld();
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const b of USINE)
      for (let i = 0; i < 8; i++) {
        c.set(
          i & 1 ? b.x1 : b.x0,
          i & 2 ? b.y1 : b.y0,
          i & 4 ? b.z1 : b.z0,
        ).project(CAM_TEST);
        const x = ((c.x + 1) / 2) * l,
          y = ((1 - c.y) / 2) * h;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    // Le facteur qui fait tenir le côté le plus juste (l'usine grandit ou rétrécit autour de la cible).
    const f = Math.min(
      (mx - gauche) / Math.max(1, mx - x0),
      (droite - mx) / Math.max(1, x1 - mx),
      (my - haut) / Math.max(1, my - y0),
      (bas - my) / Math.max(1, y1 - my),
    );
    zoom *= f;
    if (Math.abs(f - 1) < 0.01) break;
  }
  return zoom;
}
const SENSIBILITE = 0.35; // degrés par pixel glissé
const PAS_ROTATION = 45; // un clic sur un bouton : un huitième de tour (retour des Products, 02/12 : avant, un quart)

// Retour des Products (02/12) : une légère perspective plutôt que l'isométrie stricte. La caméra est perspective, au champ étroit ;
// les vues gardent leur « zoom » (pixels par unité à la cible) et on en tire la distance qui donne la même taille à la cible.
const CHAMP = 18;
const distancePour = (zoom: number, hauteur: number) =>
  hauteur / zoom / (2 * Math.tan(THREE.MathUtils.degToRad(CHAMP) / 2));
function placer(
  p: THREE.Vector3,
  t: THREE.Vector3,
  zoom: number,
  hauteur: number,
) {
  p.sub(t).normalize().multiplyScalar(distancePour(zoom, hauteur)).add(t);
}
const DISTANCE_ENSEMBLE = 70;
// Parcours « Suivre un signal » : sans perspective, les objets proches paraissent plus gros qu'avant ; on recule un peu le zoom
// pour garder du contexte autour du signal.
const ZOOM_SUIVI = 0.65;

// La taille de la fenêtre, suivie quand on la redimensionne.
function useFenetre() {
  const [t, setT] = useState({ l: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const f = () => setT({ l: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return t;
}

export interface Marges {
  gauche: number;
  droite: number;
  haut: number;
  bas: number;
}

// Décale la caméra pour que le sujet (la cible) se pose au centre de la partie libre de l'écran. En orthographique, c'est exact :
// la hauteur visible vaut hauteur / zoom, quelle que soit la distance.
function decaler(
  p: THREE.Vector3,
  t: THREE.Vector3,
  zoom: number,
  largeur: number,
  hauteur: number,
  m: Marges,
) {
  const vue = t.clone().sub(p);
  const droite = vue
    .clone()
    .cross(new THREE.Vector3(0, 1, 0))
    .normalize();
  const haut = droite.clone().cross(vue).normalize();
  const demiHauteur = hauteur / 2 / zoom;
  const demiLargeur = demiHauteur * (largeur / hauteur);
  const cx = ((m.gauche + (largeur - m.droite)) / 2 / largeur) * 2 - 1;
  const cy = ((m.haut + (hauteur - m.bas)) / 2 / hauteur) * 2 - 1;
  p.addScaledVector(droite, -cx * demiLargeur).addScaledVector(
    haut,
    cy * demiHauteur,
  );
  t.addScaledVector(droite, -cx * demiLargeur).addScaledVector(
    haut,
    cy * demiHauteur,
  );
}

function Realisateur({
  vers,
  marges,
  suivi,
  onLieu,
  onVol,
  onRepos,
}: {
  vers: number[];
  marges: Marges;
  suivi: boolean;
  onLieu: (l: Lieu) => void;
  onVol: (b: boolean) => void;
  onRepos?: () => void;
}) {
  const ref = useRef<ElementRef<typeof CameraControls>>(null);
  const premier = useRef(true);
  // Vague 4 (C22) : la fin réelle du déplacement de caméra, pour enchaîner l'ouverture du produit.
  const reposRef = useRef(onRepos);
  reposRef.current = onRepos;
  const { size } = useThree();
  const cle = `${vers.map((v) => v.toFixed(2)).join()}|${marges.gauche},${marges.droite},${marges.haut},${marges.bas}|${size.width}x${size.height}|${suivi}`;
  useEffect(() => {
    const c = ref.current;
    if (!c || suivi) return;
    const p = new THREE.Vector3(vers[0], vers[1], vers[2]);
    const t = new THREE.Vector3(vers[3], vers[4], vers[5]);
    const zoom = vers[6];
    decaler(p, t, zoom, size.width, size.height, marges);
    placer(p, t, zoom, size.height);
    if (!premier.current) onVol(true);
    c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, !premier.current);
    premier.current = false;
  }, [cle]);

  // La fin du vol (audit UX du 30/11 : les étiquettes se chevauchaient pendant le déplacement).
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const repos = () => {
      onVol(false);
      reposRef.current?.();
    };
    c.addEventListener('rest', repos);
    return () => c.removeEventListener('rest', repos);
  }, [onVol]);
  const lieuSuivi = useRef<Lieu | null>(null);
  const tmp = useMemo(
    () => ({
      p: new THREE.Vector3(),
      t: new THREE.Vector3(),
      d: new THREE.Vector3(),
      avant: new THREE.Vector3(),
      vitesse: new THREE.Vector3(),
      instant: new THREE.Vector3(),
      signal: null as unknown,
    }),
    [],
  );
  useFrame((_, dt) => {
    const c = ref.current;
    const v = monde.suivi;
    if (!suivi || !c || !v) {
      lieuSuivi.current = null;
      tmp.signal = null;
      return;
    }
    const { p, t, d, avant, vitesse, instant } = tmp;
    if (tmp.signal !== v.signal) {
      tmp.signal = v.signal;
      avant.copy(v.signal.pos);
      vitesse.set(0, 0, 0);
    }
    instant
      .copy(v.signal.pos)
      .sub(avant)
      .divideScalar(Math.max(dt, 1 / 240));
    vitesse.lerp(instant, 1 - Math.exp(-dt * 8));
    avant.copy(v.signal.pos);
    t.copy(v.signal.pos).add(
      instant.copy(vitesse).multiplyScalar(0.45).clampLength(0, 2.5),
    );
    t.y += viseeSuivi(v.etape);
    d.set(...directionVue(v.etape)).normalize();
    p.copy(t).addScaledVector(d, distanceSuivi(v.etape)); // en orthographique la distance ne change plus la taille : le zoom s'en charge
    const zoom =
      zoomDeDistance(distanceSuivi(v.etape), size.height) * ZOOM_SUIVI;
    decaler(p, t, zoom, size.width, size.height, marges);
    placer(p, t, zoom, size.height);
    c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, true);
    if (v.etape !== lieuSuivi.current) {
      lieuSuivi.current = v.etape;
      onLieu(v.etape);
    }
  });
  // Vue fixe : aucune rotation, aucun déplacement, aucun zoom à la main (0 = aucune action). Les contrôles restent
  // actifs, sinon la caméra ne suit plus les déplacements commandés par l'interface.
  return (
    <CameraControls
      ref={ref}
      makeDefault
      smoothTime={suivi ? 0.45 : 0.32}
      restThreshold={0.02}
      mouseButtons={{ left: 0, middle: 0, right: 0, wheel: 0 }}
      touches={{ one: 0, two: 0, three: 0 }}
    />
  );
}

// La pause fige l'horloge de la scène (les gestes des ouvriers en dépendent) : tant qu'elle dure, on remet le temps
// où il était. L'horloge avance par ajout de l'écart entre deux images, elle repart donc de là à la reprise.
// Priorité négative : passe avant les autres images, et ne prend pas la main sur le rendu.
function GeleHorloge({ enPause }: { enPause: boolean }) {
  const gel = useRef<number | null>(null);
  useFrame(({ clock }) => {
    if (!enPause) {
      gel.current = null;
      return;
    }
    if (gel.current === null) gel.current = clock.elapsedTime;
    clock.elapsedTime = gel.current;
  }, -100);
  return null;
}

export function Scene({
  lieu,
  setLieu,
  produitOuvert,
  depuis,
  ouvrirProduit,
  fermer,
  suivi,
  enPause = false,
  marqueurs,
  recherche,
  eteints,
  marges,
  masquerHtml = false,
  onRepos,
  onSurvol,
  survolMenu,
}: {
  lieu: Lieu;
  setLieu: (l: Lieu) => void;
  produitOuvert: string | null;
  depuis: Depuis;
  ouvrirProduit: (id: string, d: Depuis) => void;
  fermer: () => void;
  suivi: boolean;
  enPause?: boolean;
  marqueurs: Partial<Record<IdLaboPresent, number>>;
  recherche: boolean;
  eteints: Set<string>;
  marges: Marges;
  onSurvol?: (id: string | null) => void;
  survolMenu?: string | null;
  /** Vue labo : aucune étiquette HTML de la scène (postes, noms…) ne doit transparaître à travers le flou. */
  masquerHtml?: boolean;
  /** La caméra est arrivée (fin du déplacement). */
  onRepos?: () => void;
}) {
  const [, setEnVol] = useState(false);
  const [azimut, setAzimut] = useState(() => angleVue().azimut);
  const pivotable = lieu === 'ensemble' && !suivi;
  // Un glisser n'est pas un clic : au-delà de 4 pixels, le clic qui suit est avalé (pas de labo ouvert par mégarde).
  const glisse = useRef<{ x: number; a: number; bouge: boolean } | null>(null);
  const fenetre = useFenetre();
  const sujet = useMemo<V3 | undefined>(() => {
    if (!produitOuvert || !estLaboPresent(lieu)) return undefined;
    return depuis === 'rayon'
      ? sectionProduit(produitOuvert)
      : posteProduit(produitOuvert);
  }, [produitOuvert, lieu, depuis]);
  // Vue d'ensemble (C10, C27) : la rangée des 7 labos seulement, vue de l'isométrique ; la mine et la tour de tri sortent du
  // cadre (le parcours « Suivre un signal » les cadre lui-même). Le zoom se calcule en projetant les 7 boîtes des labos sur le
  // plan de l'écran (droite et haut de la caméra) : la rangée entière tient dans la partie libre, entre l'en-tête et l'étagère ;
  // la cible est posée au centre de cette emprise. Les 7 labos ayant la même taille à l'écran, l'emprise est exacte.
  // Septième valeur : le zoom (voir zoomDeDistance).
  const vers = useMemo(() => {
    if (lieu === 'ensemble') {
      const { elevation } = angleVue();
      const dir = directionAngle(azimut, elevation);
      // Retour des Products (02/12) : l'usine remplit l'écran sous l'angle courant (le zoom suit la rotation, sans à-coup :
      // CameraControls l'amortit). Avant, il valait pour tous les angles à la fois et l'usine paraissait petite.
      const { l, h, centre } = emprise(azimut, elevation);
      const hauteurUtile = Math.max(1, fenetre.h - marges.haut - marges.bas);
      const largeurUtile = Math.max(
        1,
        fenetre.l - Math.max(0, marges.gauche) - marges.droite - 48,
      );
      const zoom = ajusterZoom(
        Math.min(largeurUtile / l, hauteurUtile / h),
        centre,
        dir,
        fenetre.l,
        fenetre.h,
        marges,
      );
      const t = centre;
      const p = t.clone().addScaledVector(dir, DISTANCE_ENSEMBLE);
      return [p.x, p.y, p.z, t.x, t.y, t.z, zoom];
    }
    // Vue labo (vague 3, C14) : de face, à hauteur des postes. La caméra regarde le fond du labo droit devant elle ; le zoom est
    // celui où la salle (7,2 de large, 4,4 de haut, avec un peu d'air) tient entre l'en-tête et l'étagère.
    if (estLaboPresent(lieu) && !sujet) {
      const t = new THREE.Vector3(
        X_LABO[lieu],
        1.3 + Y_LABO[lieu],
        -0.9 + Z_LABOS,
      );
      const dir = new THREE.Vector3(0, 0.2, 1).normalize();
      const largeurUtile = Math.max(
        1,
        fenetre.l - marges.gauche - marges.droite,
      );
      const hauteurUtile = Math.max(1, fenetre.h - marges.haut - marges.bas);
      // 03/12 : la salle couvre tout l'écran (elle déborde sur un côté plutôt que de laisser un vide).
      const zoom = Math.max(largeurUtile / 7.2, hauteurUtile / 4.4);
      const p = t.clone().addScaledVector(dir, 14);
      return [p.x, p.y, p.z, t.x, t.y, t.z, zoom];
    }
    const v = cadrage(lieu, sujet, depuis === 'rayon');
    return [
      ...v,
      zoomDeDistance(
        Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5]),
        fenetre.h,
      ),
    ];
  }, [
    lieu,
    sujet,
    depuis,
    azimut,
    marges.gauche,
    marges.droite,
    marges.haut,
    marges.bas,
    fenetre.l,
    fenetre.h,
  ]);
  return (
    <>
      <Canvas
        className={masquerHtml ? 'scene-sans-html' : undefined}
        shadows
        flat
        dpr={[1, 2]}
        camera={{ position: [13.5, 40, 90], fov: CHAMP, near: 0.5, far: 900 }}
        onPointerMissed={fermer}
        onPointerDown={(e) => {
          glisse.current =
            pivotable && e.button === 0
              ? { x: e.clientX, a: azimut, bouge: false }
              : null;
        }}
        onPointerMove={(e) => {
          const g = glisse.current;
          if (!g || !(e.buttons & 1)) return;
          const dx = e.clientX - g.x;
          if (Math.abs(dx) > 4) g.bouge = true;
          if (g.bouge) setAzimut(g.a - dx * SENSIBILITE);
        }}
        onClickCapture={(e) => {
          if (glisse.current?.bouge) e.stopPropagation();
          glisse.current = null;
        }}
        style={{ cursor: pivotable ? 'grab' : undefined }}
      >
        <color attach="background" args={[DECOR.fond]} />
        <fog attach="fog" args={[DECOR.fond, 320, 700]} />{' '}
        {/* la caméra perspective recule plus loin que l'ancienne */}
        <SoftShadows size={22} samples={10} focus={0.4} />
        {/* Retour des Products (03/12) : lumières neutres, les teintes chaudes jaunissaient la couleur de base. */}
        <hemisphereLight args={['#FFFFFF', '#DCDCDC', 0.9]} />
        <directionalLight
          position={[-14, 28, 14]}
          intensity={1.7}
          color="#FFFFFF"
          castShadow
          shadow-mapSize={[4096, 4096]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.03}
        >
          {/* 03/12 : la zone des ombres va jusqu'au T et au R de TREND LAB (avant, leurs ombres étaient coupées) */}
          <orthographicCamera
            attach="shadow-camera"
            args={[-100, 34, 34, -34, 1, 160]}
          />
        </directionalLight>
        <directionalLight
          position={[14, 10, 14]}
          intensity={0.45}
          color="#E9EEFF"
        />
        <Environment resolution={256}>
          <Lightformer
            form="rect"
            intensity={2.2}
            position={[0, 6, -6]}
            scale={[12, 5, 1]}
            color="#FFFFFF"
          />
          <Lightformer
            form="rect"
            intensity={1.2}
            position={[-7, 3, 2]}
            rotation-y={Math.PI / 2}
            scale={[8, 4, 1]}
            color="#FFFFFF"
          />
          <Lightformer
            form="rect"
            intensity={0.8}
            position={[7, 3, 4]}
            rotation-y={-Math.PI / 2}
            scale={[8, 4, 1]}
            color="#E3ECFF"
          />
        </Environment>
        <GeleHorloge enPause={enPause} />
        <Batiment
          lieu={lieu}
          allerA={setLieu}
          produitOuvert={produitOuvert}
          ouvrirProduit={ouvrirProduit}
          suivi={suivi}
          enPause={enPause}
          marqueurs={marqueurs}
          recherche={recherche}
          eteints={eteints}
          onSurvol={onSurvol}
          survolMenu={survolMenu}
        />
        <Realisateur
          vers={vers}
          marges={marges}
          suivi={suivi}
          onLieu={setLieu}
          onVol={setEnVol}
          onRepos={onRepos}
        />
      </Canvas>
      {/* 03/12 : rendus dans <body> (portail) : dans le bloc de la scène, ils passaient sous les cases de l'étagère et ne
        recevaient plus le clic quand la fenêtre est petite. */}
      {pivotable &&
        createPortal(
          <div className="pivot" style={{ right: 26, bottom: marges.bas + 16 }}>
            <button
              type="button"
              aria-label="Tourner la vue d'un huitième de tour vers la gauche"
              onClick={() => setAzimut((a) => a - PAS_ROTATION)}
            >
              ↺
            </button>
            <button
              type="button"
              aria-label="Tourner la vue d'un huitième de tour vers la droite"
              onClick={() => setAzimut((a) => a + PAS_ROTATION)}
            >
              ↻
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
