import { useEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CameraControls,
  Environment,
  Lightformer,
  SoftShadows,
} from '@react-three/drei';
import type { IdLaboPresent } from '../donnees/fictives';
import { Batiment, type Depuis } from '../batiment/Batiment';
import {
  cadrage,
  directionVue,
  distanceSuivi,
  estLaboPresent,
  posteProduit,
  sectionProduit,
  viseeSuivi,
  type Lieu,
  type V3,
} from '../batiment/plan';
import { monde } from '../chaine/programmes';
import { DECOR } from '../style/palette';

// La scène 3D commune à la v2 3D et à la version combinée : l'usine à 7 labos, en vue fixe (retours des Products :
// « vue fixe en isométrie ») ; on ne tourne pas autour, on passe d'un lieu à l'autre par l'interface ou par un clic.
// La caméra place le sujet au centre de la partie libre de l'écran (hors des volets).

export interface Marges {
  gauche: number;
  droite: number;
  haut: number;
  bas: number;
}

function decaler(
  p: THREE.Vector3,
  t: THREE.Vector3,
  camera: THREE.Camera,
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
  const fov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov);
  const demiHauteur = vue.length() * Math.tan(fov / 2);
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
}: {
  vers: number[];
  marges: Marges;
  suivi: boolean;
  onLieu: (l: Lieu) => void;
  onVol: (b: boolean) => void;
}) {
  const ref = useRef<ElementRef<typeof CameraControls>>(null);
  const premier = useRef(true);
  const { size, camera } = useThree();
  const cle = `${vers.map((v) => v.toFixed(2)).join()}|${marges.gauche},${marges.droite},${marges.haut},${marges.bas}|${size.width}x${size.height}|${suivi}`;
  useEffect(() => {
    const c = ref.current;
    if (!c || suivi) return;
    const p = new THREE.Vector3(vers[0], vers[1], vers[2]);
    const t = new THREE.Vector3(vers[3], vers[4], vers[5]);
    decaler(p, t, camera, size.width, size.height, marges);
    if (!premier.current) onVol(true);
    c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, !premier.current);
    premier.current = false;
  }, [cle]);

  // La fin du vol (audit UX du 30/11 : les étiquettes se chevauchaient pendant le déplacement).
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const repos = () => onVol(false);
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
    p.copy(t).addScaledVector(d, distanceSuivi(v.etape));
    decaler(p, t, camera, size.width, size.height, marges);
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

export function Scene({
  lieu,
  setLieu,
  produitOuvert,
  depuis,
  ouvrirProduit,
  fermer,
  suivi,
  marqueurs,
  recherche,
  eteints,
  marges,
  etiquettesRayon = true,
}: {
  lieu: Lieu;
  setLieu: (l: Lieu) => void;
  produitOuvert: string | null;
  depuis: Depuis;
  ouvrirProduit: (id: string, d: Depuis) => void;
  fermer: () => void;
  suivi: boolean;
  marqueurs: Partial<Record<IdLaboPresent, number>>;
  recherche: boolean;
  eteints: Set<string>;
  marges: Marges;
  etiquettesRayon?: boolean;
}) {
  const [enVol, setEnVol] = useState(false);
  const sujet = useMemo<V3 | undefined>(() => {
    if (!produitOuvert || !estLaboPresent(lieu)) return undefined;
    return depuis === 'rayon'
      ? sectionProduit(produitOuvert)
      : posteProduit(produitOuvert);
  }, [produitOuvert, lieu, depuis]);
  // En vue d'ensemble, l'usine entière doit tenir dans la partie libre de l'écran : on recule d'autant (au plus 25 %).
  const vers = useMemo(() => {
    const v = cadrage(lieu, sujet, depuis === 'rayon');
    if (lieu !== 'ensemble') return v;
    const f = Math.min(
      1.12,
      window.innerWidth /
        Math.max(1, window.innerWidth - marges.gauche - marges.droite),
    );
    return [
      v[3] + (v[0] - v[3]) * f,
      v[4] + (v[1] - v[4]) * f,
      v[5] + (v[2] - v[5]) * f,
      v[3],
      v[4],
      v[5],
    ];
  }, [lieu, sujet, depuis, marges.gauche, marges.droite]);
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [13.5, 40, 90], fov: 30, near: 0.1, far: 400 }}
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
      <Batiment
        lieu={lieu}
        allerA={setLieu}
        produitOuvert={produitOuvert}
        ouvrirProduit={ouvrirProduit}
        suivi={suivi}
        marqueurs={marqueurs}
        recherche={recherche}
        eteints={eteints}
        etiquettesRayon={etiquettesRayon && !enVol}
      />
      <Realisateur
        vers={vers}
        marges={marges}
        suivi={suivi}
        onLieu={setLieu}
        onVol={setEnVol}
      />
    </Canvas>
  );
}
