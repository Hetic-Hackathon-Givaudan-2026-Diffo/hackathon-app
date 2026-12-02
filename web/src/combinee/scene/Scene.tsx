import { useEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CameraControls,
  Environment,
  Lightformer,
  SoftShadows,
} from '@react-three/drei';
import { LABOS, type IdLaboPresent } from '../../donnees/fictives';
import { Batiment, type Depuis } from './Batiment';
import {
  cadrage,
  directionVue,
  X_LABO,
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
// La scène 3D, à l'origine commune à la v2 3D et à la version combinée : l'usine à 7 labos, en vue fixe (retours de Flora :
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
const ANGLE_DEFAUT = { azimut: 30, elevation: 35 };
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
const BOITE_LABO = {
  l: 7.6,
  h: 4.4 + 1.4,
  p: 6.0,
  y: (4.4 + 1.4) / 2,
  z: -0.4,
};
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
    if (!premier.current) onVol(true);
    c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, !premier.current);
    c.zoomTo(zoom, !premier.current);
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
    c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, true);
    c.zoomTo(zoom, true);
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
  /** Vue labo : aucune étiquette HTML de la scène (postes, noms…) ne doit transparaître à travers le flou. */
  masquerHtml?: boolean;
  /** La caméra est arrivée (fin du déplacement). */
  onRepos?: () => void;
}) {
  const [, setEnVol] = useState(false);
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
      const { azimut, elevation } = angleVue();
      const dir = directionAngle(azimut, elevation);
      const droite = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
      const haut = dir.clone().cross(droite).normalize();
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      const c = new THREE.Vector3();
      for (const l of LABOS)
        for (let i = 0; i < 8; i++) {
          c.set(
            X_LABO[l.id] + ((i & 1 ? 1 : -1) * BOITE_LABO.l) / 2,
            BOITE_LABO.y + ((i & 2 ? 1 : -1) * BOITE_LABO.h) / 2,
            BOITE_LABO.z + ((i & 4 ? 1 : -1) * BOITE_LABO.p) / 2,
          );
          const x = c.dot(droite),
            y = c.dot(haut);
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      const largeurUtile = Math.max(
        1,
        fenetre.l - marges.gauche - marges.droite - 48,
      );
      const hauteurUtile = Math.max(1, fenetre.h - marges.haut - marges.bas);
      const zoom = Math.min(largeurUtile / (x1 - x0), hauteurUtile / (y1 - y0));
      const t = droite
        .clone()
        .multiplyScalar((x0 + x1) / 2)
        .addScaledVector(haut, (y0 + y1) / 2);
      const p = t.clone().addScaledVector(dir, DISTANCE_ENSEMBLE);
      return [p.x, p.y, p.z, t.x, t.y, t.z, zoom];
    }
    // Vue labo (vague 3, C14) : de face, à hauteur des postes. La caméra regarde le fond du labo droit devant elle ; le zoom est
    // celui où la salle (7,2 de large, 4,4 de haut, avec un peu d'air) tient entre l'en-tête et l'étagère.
    if (estLaboPresent(lieu) && !sujet) {
      const t = new THREE.Vector3(X_LABO[lieu], 1.3, -0.9);
      const dir = new THREE.Vector3(0, 0.2, 1).normalize();
      const largeurUtile = Math.max(
        1,
        fenetre.l - marges.gauche - marges.droite,
      );
      const hauteurUtile = Math.max(1, fenetre.h - marges.haut - marges.bas);
      const zoom = Math.min(largeurUtile / 8.6, hauteurUtile / 5.2);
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
    marges.gauche,
    marges.droite,
    marges.haut,
    marges.bas,
    fenetre.l,
    fenetre.h,
  ]);
  return (
    <Canvas
      className={masquerHtml ? 'scene-sans-html' : undefined}
      shadows
      dpr={[1, 2]}
      orthographic
      camera={{ position: [13.5, 40, 90], zoom: 30, near: 0.1, far: 400 }}
      onPointerMissed={fermer}
    >
      <color attach="background" args={[DECOR.fond]} />
      <fog attach="fog" args={[DECOR.fond, 150, 300]} />
      <SoftShadows size={22} samples={10} focus={0.4} />
      <hemisphereLight args={['#FFF4E6', '#B89A7A', 0.9]} />
      <directionalLight
        position={[-14, 28, 14]}
        intensity={1.7}
        color="#FFF1DE"
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-64, 34, 26, -26, 1, 140]}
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
          color="#FFF3E2"
        />
        <Lightformer
          form="rect"
          intensity={1.2}
          position={[-7, 3, 2]}
          rotation-y={Math.PI / 2}
          scale={[8, 4, 1]}
          color="#FFE9CC"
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
  );
}
