import { useState } from 'react';
import { Html, RoundedBox, useCursor } from '@react-three/drei';
import { BUZZ_PAR_JOUR, ECARTES_PAR_JOUR } from '../donnees/fictives';
import { MONO, nuance, VERDICT } from '../style/palette';
import { nombre } from '../ui/mots';
import { BENNE } from './plan';

// La benne : rien ne se perd, chaque rejet y garde sa raison.
export function Benne({
  actif,
  etiquette,
  onClick,
}: {
  actif: boolean;
  etiquette: boolean;
  onClick: () => void;
}) {
  const [survol, setSurvol] = useState(false);
  useCursor(survol && !actif);
  const L = 1.8,
    H = 1.1,
    P = 1.3,
    e = 0.1;
  const caisse = nuance(MONO.base, survol && !actif ? MONO.survol : 0);
  const paquets: [number, number, number, string][] = [
    [-0.5, 0.95, 0.2, '#9C958D'],
    [-0.1, 1.0, -0.2, VERDICT.buzz],
    [0.35, 0.92, 0.25, '#9C958D'],
    [0.55, 1.02, -0.25, '#9C958D'],
    [0.05, 1.12, 0.05, VERDICT.buzz],
    [-0.45, 1.08, -0.3, '#B7B0A8'],
  ];
  return (
    <group
      position={BENNE}
      onPointerOver={(ev) => {
        ev.stopPropagation();
        setSurvol(true);
      }}
      onPointerOut={() => setSurvol(false)}
      onClick={(ev) => {
        ev.stopPropagation();
        onClick();
      }}
    >
      <RoundedBox
        args={[L, e, P]}
        radius={0.03}
        position={[0, e / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={caisse} roughness={0.95} />
      </RoundedBox>
      {[
        [-1, 0],
        [1, 0],
      ].map(([sx]) => (
        <RoundedBox
          key={`x${sx}`}
          args={[e, H, P]}
          radius={0.03}
          position={[sx * (L / 2 - e / 2), H / 2, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={caisse} roughness={0.95} />
        </RoundedBox>
      ))}
      {[-1, 1].map((sz) => (
        <RoundedBox
          key={`z${sz}`}
          args={[L, H * (sz > 0 ? 0.85 : 1), e]}
          radius={0.03}
          position={[0, (H * (sz > 0 ? 0.85 : 1)) / 2, sz * (P / 2 - e / 2)]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={caisse} roughness={0.95} />
        </RoundedBox>
      ))}
      {paquets.map(([x, y, z, c], i) => (
        <RoundedBox
          key={i}
          args={[0.24, 0.24, 0.24]}
          radius={0.05}
          position={[x, y - 0.1, z]}
          rotation={[i, i * 0.7, 0]}
          castShadow
        >
          <meshStandardMaterial color={c} roughness={0.8} />
        </RoundedBox>
      ))}
      {[-0.6, 0.6].map((x) => (
        <mesh
          key={x}
          position={[x, 0.12, P / 2 + 0.02]}
          rotation={[0, 0, Math.PI / 2]}
        >
          <cylinderGeometry args={[0.13, 0.13, 0.1, 20]} />
          <meshStandardMaterial color={MONO.trait} roughness={0.9} />
        </mesh>
      ))}
      {etiquette && (
        <Html
          position={[1.0, 1.6, -0.4]}
          className="etiquette-etage a-droite"
          zIndexRange={[10, 0]}
        >
          <span className="pastille" style={{ background: caisse }} />
          <span>
            <strong>La benne</strong>
            <span>
              {nombre(ECARTES_PAR_JOUR)} écartés, {BUZZ_PAR_JOUR} buzz par jour
            </span>
          </span>
        </Html>
      )}
    </group>
  );
}
