import { useMemo, useRef } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import * as THREE from 'three';
import { nuance } from '../style/palette';

// React Three Fiber 9 ne fournit plus GroupProps : on le tire de ThreeElements.
type GroupProps = ThreeElements['group'];

// Le verre et les liquides sont les seules matières brillantes de la scène.
// Verre simplement translucide : la vraie réfraction faisait des contours noirs en gros plan.
export function Verre() {
  return (
    <meshPhysicalMaterial
      color="#EEF7FF"
      roughness={0.08}
      metalness={0}
      clearcoat={1}
      clearcoatRoughness={0.1}
      transparent
      opacity={0.26}
      depthWrite={false}
      side={THREE.DoubleSide}
    />
  );
}

// Bécher : le produit en préparation. Une couche de liquide par tendance qui y travaille.
// pulsation : secondes depuis le dernier versement ; le liquide gonfle un instant quand un paquet y tombe.
// remplissage : de 0 à 1, pour un concept qui se prépare sous nos yeux (le labo du futur).
export function Becher({
  couches,
  pulsation,
  remplissage,
  ...p
}: Omit<GroupProps, 'children'> & {
  couches: string[];
  pulsation?: () => number;
  remplissage?: () => number;
}) {
  const liquide = useRef<THREE.Group>(null);
  const R = 0.24,
    H = 0.5,
    hCouche = 0.14;
  const bulles = useRef<THREE.Mesh[]>([]);
  const graines = useMemo(
    () =>
      Array.from({ length: 9 }, (_, i) => ({
        x: Math.cos(i * 2.4) * 0.12 * ((i % 3) / 3 + 0.3),
        z: Math.sin(i * 2.4) * 0.12 * ((i % 3) / 3 + 0.3),
        v: 0.12 + (i % 4) * 0.04,
        p: i * 0.37,
      })),
    [],
  );
  const hauteurLiquide = couches.length * hCouche;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (liquide.current && (pulsation || remplissage)) {
      const e = pulsation ? Math.exp(-pulsation() * 3) : 0;
      const r = remplissage ? Math.max(0.02, Math.min(1, remplissage())) : 1;
      liquide.current.scale.set(1 + 0.04 * e, (1 + 0.25 * e) * r, 1 + 0.04 * e);
    }
    bulles.current.forEach((b, i) => {
      const g = graines[i];
      const y = ((t * g.v + g.p) % 1) * (hauteurLiquide - 0.04) + 0.03;
      b.position.set(g.x + 0.01 * Math.sin(t * 5 + i), y, g.z);
    });
  });

  return (
    <group {...p}>
      <mesh position={[0, H / 2, 0]} castShadow>
        <cylinderGeometry args={[R, R * 0.96, H, 48, 1, true]} />
        <Verre />
      </mesh>
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[R * 0.96, 48]} />
        <Verre />
      </mesh>
      <mesh position={[0, H, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[R, 0.012, 8, 48]} />
        <Verre />
      </mesh>
      <group ref={liquide}>
        {couches.map((c, i) => (
          <mesh key={i} position={[0, 0.012 + hCouche * i + hCouche / 2, 0]}>
            <cylinderGeometry args={[R * 0.9, R * 0.88, hCouche, 40]} />
            <meshStandardMaterial color={nuance(c, -0.12)} roughness={0.35} />
          </mesh>
        ))}
      </group>
      {graines.map((_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            if (m) bulles.current[i] = m;
          }}
        >
          <sphereGeometry args={[0.018, 10, 8]} />
          <meshStandardMaterial
            color="#FFFFFF"
            roughness={0.3}
            transparent
            opacity={0.7}
          />
        </mesh>
      ))}
    </group>
  );
}

// Tube à essai : un arôme du catalogue.
export function Tube({
  couleur,
  niveau = 0.6,
  ...p
}: Omit<GroupProps, 'children'> & { couleur: string; niveau?: number }) {
  const H = 0.42,
    R = 0.055;
  return (
    <group {...p}>
      <mesh position={[0, H / 2, 0]} castShadow>
        <cylinderGeometry args={[R, R, H, 24, 1, true]} />
        <Verre />
      </mesh>
      <mesh position={[0, 0, 0]}>
        <sphereGeometry
          args={[R, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]}
        />
        <Verre />
      </mesh>
      <mesh position={[0, (H * niveau) / 2, 0]}>
        <cylinderGeometry args={[R * 0.82, R * 0.82, H * niveau, 20]} />
        <meshStandardMaterial color={couleur} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, 0]}>
        <sphereGeometry
          args={[R * 0.82, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]}
        />
        <meshStandardMaterial color={couleur} roughness={0.35} />
      </mesh>
    </group>
  );
}
