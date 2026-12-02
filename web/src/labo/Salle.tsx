import { useMemo } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { BLOUSES, DECOR, nuance } from '../style/palette';

// Une pièce de la maquette, vue en coupe : un sol épais et deux murs, comme une maison de poupée.
const L = 7.2,
  P = 5.6,
  HM = 3.0;
const CARREAU = 0.6;

// Carrelage en damier, dessiné une fois (joints compris) puis répété sur le sol.
function useDamier() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#CDB79A';
    g.fillRect(0, 0, 256, 256);
    const joint = 5;
    [
      [0, 0, DECOR.sol],
      [128, 128, DECOR.sol],
      [128, 0, DECOR.solAlterne],
      [0, 128, DECOR.solAlterne],
    ].forEach(([x, y, couleur]) => {
      g.fillStyle = couleur as string;
      g.beginPath();
      g.roundRect(
        (x as number) + joint / 2,
        (y as number) + joint / 2,
        128 - joint,
        128 - joint,
        10,
      );
      g.fill();
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(L / (2 * CARREAU), P / (2 * CARREAU));
    t.anisotropy = 8;
    return t;
  }, []);
}

function Flacon({ couleur, x }: { couleur: string; x: number }) {
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, 0.11, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.09, 0.22, 20]} />
        <meshStandardMaterial color={couleur} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.25, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.04, 0.07, 14]} />
        <meshStandardMaterial color={DECOR.sombre} roughness={0.9} />
      </mesh>
    </group>
  );
}

// etagereMurale : une petite étagère du catalogue sur le mur de gauche, devant la fenêtre, pour le chimiste de l'établi
// de devant (il y va par le bout gauche de son établi, sans croiser personne). Labos du présent seulement.
// couleurMur : la couleur du labo (v2) ; ses murs se reconnaissent de loin, dans la vue d'ensemble.
export function Salle({
  etagereMurale = false,
  couleurMur = DECOR.mur,
}: {
  etagereMurale?: boolean;
  couleurMur?: string;
}) {
  const flacons = Array.from({ length: 14 }, (_, i) =>
    nuance(BLOUSES[(i * 3) % BLOUSES.length], -0.18 - (i % 3) * 0.06),
  );
  const damier = useDamier();
  return (
    <group>
      <RoundedBox
        args={[L, 0.32, P]}
        radius={0.08}
        position={[0, -0.165, -0.4]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color={DECOR.solBord} roughness={1} />
      </RoundedBox>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0.13, 0.001, -0.27]}
        receiveShadow
      >
        <planeGeometry args={[L - 0.26, P - 0.26]} />
        <meshStandardMaterial map={damier} roughness={1} />
      </mesh>
      <RoundedBox
        args={[L, HM, 0.26]}
        radius={0.08}
        position={[0, HM / 2 - 0.1, -0.4 - P / 2 + 0.13]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color={couleurMur} roughness={1} />
      </RoundedBox>
      <RoundedBox
        args={[0.26, HM, P]}
        radius={0.08}
        position={[-L / 2 + 0.13, HM / 2 - 0.1, -0.4]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color={couleurMur} roughness={1} />
      </RoundedBox>
      {/* plinthe */}
      <RoundedBox
        args={[L - 0.3, 0.16, 0.06]}
        radius={0.02}
        position={[0.15, 0.08, -0.4 - P / 2 + 0.29]}
        receiveShadow
      >
        <meshStandardMaterial color={nuance(couleurMur, -0.12)} roughness={1} />
      </RoundedBox>

      {/* l'étagère du catalogue d'arômes (fictif) */}
      <group position={[0.6, 1.75, -0.4 - P / 2 + 0.42]}>
        <RoundedBox
          args={[3.6, 0.07, 0.36]}
          radius={0.025}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={DECOR.boisFonce} roughness={0.9} />
        </RoundedBox>
        <group position={[0, 0.035, 0]}>
          {flacons.slice(0, 7).map((c, i) => (
            <Flacon key={i} couleur={c} x={-1.5 + i * 0.5} />
          ))}
        </group>
        <RoundedBox
          args={[3.6, 0.07, 0.36]}
          radius={0.025}
          position={[0, 0.62, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={DECOR.boisFonce} roughness={0.9} />
        </RoundedBox>
        <group position={[0, 0.655, 0]}>
          {flacons.slice(7).map((c, i) => (
            <Flacon key={i} couleur={c} x={-1.5 + i * 0.5} />
          ))}
        </group>
      </group>

      {etagereMurale && (
        <group
          position={[-L / 2 + 0.44, 1.35, 0.7]}
          rotation={[0, Math.PI / 2, 0]}
        >
          <RoundedBox
            args={[1.5, 0.07, 0.32]}
            radius={0.025}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={DECOR.boisFonce} roughness={0.9} />
          </RoundedBox>
          <group position={[0, 0.035, 0]}>
            {flacons.slice(2, 5).map((c, i) => (
              <Flacon key={i} couleur={c} x={-0.5 + i * 0.5} />
            ))}
          </group>
        </group>
      )}

      {/* une fenêtre sur le mur de gauche, d'où vient la lumière */}
      <group
        position={[-L / 2 + 0.27, 1.55, -1.3]}
        rotation={[0, Math.PI / 2, 0]}
      >
        <RoundedBox args={[1.7, 1.3, 0.05]} radius={0.04}>
          <meshStandardMaterial
            color="#F6E9D3"
            roughness={1}
            emissive="#F6E9D3"
            emissiveIntensity={0.35}
          />
        </RoundedBox>
        <mesh position={[0, 0, 0.03]}>
          <boxGeometry args={[0.06, 1.3, 0.03]} />
          <meshStandardMaterial color={DECOR.murBord} roughness={1} />
        </mesh>
        <mesh position={[0, 0, 0.03]}>
          <boxGeometry args={[1.7, 0.06, 0.03]} />
          <meshStandardMaterial color={DECOR.murBord} roughness={1} />
        </mesh>
      </group>
    </group>
  );
}
