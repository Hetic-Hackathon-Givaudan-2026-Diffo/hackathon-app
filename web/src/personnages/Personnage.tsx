import { useRef, type ReactNode } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import * as THREE from 'three';
import { DECOR, nuance } from '../style/palette';

// React Three Fiber 9 ne fournit plus GroupProps : on le tire de ThreeElements.
type GroupProps = ThreeElements['group'];

// Le personnage de base, commun à tous les métiers : un petit bonhomme de bois, sans jambes,
// qui se déplace en sautillant. Les métiers ne changent que la tenue, la couleur et les accessoires.

export type Tenue = 'blouse' | 'manteau' | 'uniforme';
export type Geste =
  | 'repos'
  | 'travail'
  | 'attente'
  | 'guet'
  | 'tampon'
  | 'marteau'
  | 'marche'
  | 'porter'
  | 'ramasser'
  | 'lecture'
  | 'verser';

// Un pilote (la simulation de la chaîne) peut changer le geste à chaque image, sans redessiner le personnage.
export interface Pilote {
  geste: Geste;
}

const PROFIL: [number, number][] = [
  [0, 0],
  [0.34, 0],
  [0.39, 0.03],
  [0.4, 0.08],
  [0.38, 0.3],
  [0.33, 0.58],
  [0.27, 0.78],
  [0.2, 0.88],
  [0, 0.9],
];
const CORPS = new THREE.LatheGeometry(
  PROFIL.map(([x, y]) => new THREE.Vector2(x, y)),
  56,
);

// Rayon du corps à une hauteur donnée : pour poser poches et boutons à sa surface.
function rayon(y: number): number {
  for (let i = 1; i < PROFIL.length; i++) {
    const [r0, y0] = PROFIL[i - 1];
    const [r1, y1] = PROFIL[i];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0 || 1);
  }
  return 0;
}

// L'insigne de poitrine : posé sur le corps, à gauche des boutons (le corps se resserre en montant, d'où la légère inclinaison).
const X_POITRINE = 0.12,
  Y_POITRINE = 0.6; // en haut de la poitrine : plus bas, l'établi le cache
// le pied de l'insigne touche le corps à sa hauteur ; l'inclinaison suit le resserrement du corps jusqu'en haut
const Z_POITRINE = Math.sqrt(rayon(Y_POITRINE) ** 2 - X_POITRINE ** 2);

function Mat({
  couleur,
  rugosite = 0.9,
}: {
  couleur: string;
  rugosite?: number;
}) {
  return <meshStandardMaterial color={couleur} roughness={rugosite} />;
}

function DetailsTenue({ tenue, couleur }: { tenue: Tenue; couleur: string }) {
  const clair = nuance(couleur, 0.35);
  const fonce = nuance(couleur, -0.3);
  if (tenue === 'blouse') {
    return (
      <group>
        <mesh position={[0, 0.86, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.2, 0.045, 12, 40]} />
          <Mat couleur={clair} />
        </mesh>
        {[0.2, 0.38, 0.56].map((y) => (
          <mesh key={y} position={[0, y, rayon(y) - 0.005]} castShadow>
            <sphereGeometry args={[0.028, 12, 10]} />
            <Mat couleur={fonce} />
          </mesh>
        ))}
        {[-1, 1].map((c) => (
          <mesh
            key={c}
            position={[c * 0.2, 0.26, rayon(0.26) * 0.86]}
            rotation={[0, c * 0.55, 0]}
            castShadow
          >
            <boxGeometry args={[0.13, 0.11, 0.03]} />
            <Mat couleur={clair} />
          </mesh>
        ))}
      </group>
    );
  }
  if (tenue === 'manteau') {
    return (
      <group>
        <mesh position={[0, 0.84, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.23, 0.07, 12, 40]} />
          <Mat couleur={fonce} />
        </mesh>
        <mesh position={[0, 0.42, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[rayon(0.42) + 0.005, 0.03, 10, 48]} />
          <Mat couleur={fonce} />
        </mesh>
        {[0.2, 0.56].map((y) => (
          <mesh key={y} position={[0, y, rayon(y) - 0.005]} castShadow>
            <sphereGeometry args={[0.032, 12, 10]} />
            <Mat couleur={DECOR.sombre} />
          </mesh>
        ))}
      </group>
    );
  }
  return (
    <group>
      <mesh position={[0, 0.86, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.2, 0.04, 12, 40]} />
        <Mat couleur={fonce} />
      </mesh>
      <mesh
        position={[0.12, 0.55, rayon(0.55) - 0.025]}
        rotation={[Math.PI / 2 - 0.25, 0, -0.3]}
        castShadow
      >
        <cylinderGeometry args={[0.055, 0.055, 0.02, 24]} />
        <Mat couleur={clair} />
      </mesh>
    </group>
  );
}

export interface PropsPersonnage extends Omit<GroupProps, 'children'> {
  couleur: string;
  tenue: Tenue;
  geste?: Geste;
  decalage?: number;
  tete?: ReactNode;
  /** Un insigne sur la poitrine, à gauche des boutons (03/12 : l'emblème du labo sur la blouse). */
  poitrine?: ReactNode;
  visage?: ReactNode;
  mainDroite?: ReactNode;
  mainGauche?: ReactNode;
  dos?: ReactNode;
  pilote?: Pilote;
}

export function Personnage({
  couleur,
  tenue,
  geste = 'repos',
  decalage = 0,
  tete,
  poitrine,
  visage,
  mainDroite,
  mainGauche,
  dos,
  pilote,
  ...reste
}: PropsPersonnage) {
  const racine = useRef<THREE.Group>(null);
  const corps = useRef<THREE.Group>(null);
  const teteRef = useRef<THREE.Group>(null);
  const brasG = useRef<THREE.Group>(null);
  const brasD = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + decalage;
    const r = racine.current,
      c = corps.current,
      h = teteRef.current,
      g = brasG.current,
      d = brasD.current;
    if (!r || !c || !h || !g || !d) return;
    // Par défaut : respiration, bras le long du corps.
    let rx = 0,
      rz = 0,
      y = 0,
      sy = 1 + 0.012 * Math.sin(2 * t);
    let hx = 0,
      hy = 0;
    let gx = 0.05 * Math.sin(1.5 * t),
      gz = -0.18;
    let dx = -0.05 * Math.sin(1.5 * t),
      dz = 0.18;

    switch (pilote ? pilote.geste : geste) {
      case 'porter': {
        // marcher les bras tendus, la charge devant soi
        const s = Math.abs(Math.sin(6 * t));
        y = 0.06 * s;
        sy = 1 - 0.05 * (1 - s) + 0.02 * s;
        gx = dx = -1.15;
        gz = -0.06;
        dz = 0.06;
        hx = 0.12;
        break;
      }
      case 'ramasser':
        rx = 0.45;
        y = -0.04;
        gx = -0.75 + 0.15 * Math.sin(4 * t);
        dx = -0.75 + 0.15 * Math.sin(4 * t + 1);
        hx = 0.3;
        break;
      case 'lecture':
        gx = dx = -2.25;
        gz = 0.32;
        dz = -0.32;
        hx = 0.05 + 0.04 * Math.sin(2 * t);
        hy = 0.12 * Math.sin(1.3 * t);
        break;
      case 'verser':
        gx = -1.55 + 0.12 * Math.sin(5 * t);
        dx = -1.45 + 0.12 * Math.sin(5 * t + 0.6);
        rx = 0.1;
        rz = 0.05 * Math.sin(2.5 * t);
        hx = 0.28;
        break;
      case 'travail':
        gx = -1.25 + 0.28 * Math.sin(7 * t + Math.PI);
        dx = -1.3 + 0.28 * Math.sin(7 * t);
        gz = -0.1;
        dz = 0.1;
        rx = 0.07;
        hx = 0.22 + 0.05 * Math.sin(3.5 * t);
        hy = 0.12 * Math.sin(0.9 * t);
        break;
      case 'attente':
        hy = 0.5 * Math.sin(0.7 * t);
        rz = 0.035 * Math.sin(1.4 * t);
        gx = 0;
        gz = -0.08;
        break;
      case 'guet':
        gx = dx = -2.5;
        gz = 0.38;
        dz = -0.38;
        hy = 0.6 * Math.sin(0.6 * t);
        hx = -0.05;
        break;
      case 'tampon': {
        const coup = Math.pow(Math.abs(Math.sin(2.6 * t)), 0.6);
        dx = -0.55 - 0.75 * coup;
        y = 0.015 * (1 - coup);
        hx = 0.2;
        break;
      }
      case 'marteau': {
        const coup = Math.pow(Math.abs(Math.sin(2.2 * t)), 0.7);
        dx = -0.9 - 1.1 * coup;
        hx = 0.1 + 0.08 * coup;
        break;
      }
      case 'marche': {
        const s = Math.abs(Math.sin(5 * t));
        y = 0.09 * s;
        sy = 1 - 0.06 * (1 - s) + 0.03 * s;
        gx = 0.55 * Math.sin(5 * t);
        dx = -0.55 * Math.sin(5 * t);
        break;
      }
    }
    r.position.y = y;
    r.rotation.set(rx, 0, rz);
    c.scale.set(1 + (1 - sy) * 0.5, sy, 1 + (1 - sy) * 0.5);
    h.rotation.set(hx, hy, 0);
    g.rotation.set(gx, 0, gz);
    d.rotation.set(dx, 0, dz);
  });

  return (
    <group {...reste}>
      <group ref={racine}>
        <group ref={corps}>
          <mesh geometry={CORPS} castShadow receiveShadow>
            <Mat couleur={couleur} />
          </mesh>
          <DetailsTenue tenue={tenue} couleur={couleur} />
          {dos && <group position={[0, 0.5, -0.36]}>{dos}</group>}
          {poitrine && (
            <group
              position={[-X_POITRINE, Y_POITRINE, Z_POITRINE]}
              rotation={[
                -0.3,
                -Math.asin(X_POITRINE / rayon(Y_POITRINE + 0.1)),
                0,
              ]}
            >
              {poitrine}
            </group>
          )}
        </group>

        <group ref={teteRef} position={[0, 1.18, 0]}>
          <mesh castShadow receiveShadow>
            <sphereGeometry args={[0.3, 48, 32]} />
            <Mat couleur={DECOR.peau} rugosite={0.8} />
          </mesh>
          {[-1, 1].map((s) => (
            <group key={s}>
              <mesh position={[s * 0.1, 0.03, 0.275]}>
                <sphereGeometry args={[0.036, 16, 12]} />
                <Mat couleur={DECOR.oeil} rugosite={0.6} />
              </mesh>
              <mesh position={[s * 0.17, -0.07, 0.235]} scale={[1, 0.7, 0.35]}>
                <sphereGeometry args={[0.055, 16, 12]} />
                <Mat couleur={DECOR.joue} />
              </mesh>
            </group>
          ))}
          {tete && <group position={[0, 0.25, 0]}>{tete}</group>}
          {visage && <group position={[0, 0.03, 0.3]}>{visage}</group>}
        </group>

        {(
          [
            ['g', brasG, -1, mainGauche],
            ['d', brasD, 1, mainDroite],
          ] as const
        ).map(([cle, ref, s, main]) => (
          <group key={cle} ref={ref} position={[s * 0.27, 0.76, 0]}>
            <mesh position={[0, -0.18, 0]} castShadow>
              <capsuleGeometry args={[0.07, 0.24, 6, 16]} />
              <Mat couleur={couleur} />
            </mesh>
            <mesh position={[0, -0.39, 0]} castShadow>
              <sphereGeometry args={[0.075, 20, 14]} />
              <Mat couleur={DECOR.peau} rugosite={0.8} />
            </mesh>
            {main && <group position={[0, -0.42, 0]}>{main}</group>}
          </group>
        ))}
      </group>
    </group>
  );
}
