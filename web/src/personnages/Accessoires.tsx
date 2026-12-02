import { RoundedBox } from '@react-three/drei';
import { DECOR, nuance } from '../style/palette';

// Accessoires des métiers. Chaque emplacement (tête, visage, mains, dos) part du point d'attache du personnage.

function Mat({
  couleur,
  rugosite = 0.9,
}: {
  couleur: string;
  rugosite?: number;
}) {
  return <meshStandardMaterial color={couleur} roughness={rugosite} />;
}

// Sur la tête : l'emplacement est 0,25 au-dessus du centre de la tête (rayon 0,3).
export function Casquette({ couleur }: { couleur: string }) {
  return (
    <group position={[0, -0.25, 0]}>
      <mesh castShadow>
        <sphereGeometry
          args={[0.315, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2.15]}
        />
        <Mat couleur={couleur} />
      </mesh>
      <mesh
        position={[0, 0.1, 0.27]}
        rotation={[0.18, 0, 0]}
        scale={[1, 1, 0.75]}
        castShadow
      >
        <cylinderGeometry
          args={[0.2, 0.2, 0.03, 32, 1, false, -Math.PI / 2, Math.PI]}
        />
        <Mat couleur={nuance(couleur, -0.2)} />
      </mesh>
    </group>
  );
}

export function Toque({ couleur }: { couleur: string }) {
  return (
    <group position={[0, -0.04, 0]}>
      <mesh position={[0, 0.07, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.22, 0.17, 32]} />
        <Mat couleur={nuance(couleur, -0.15)} />
      </mesh>
      <mesh position={[0, 0.0, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.215, 0.025, 10, 40]} />
        <Mat couleur={DECOR.sombre} />
      </mesh>
    </group>
  );
}

// Sur le visage : l'emplacement est devant les yeux.
export function Jumelles() {
  return (
    <group position={[0, 0.01, 0.08]}>
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[s * 0.075, 0, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <cylinderGeometry args={[0.055, 0.065, 0.16, 20]} />
          <Mat couleur={DECOR.sombre} rugosite={0.75} />
        </mesh>
      ))}
      <mesh castShadow>
        <boxGeometry args={[0.07, 0.04, 0.06]} />
        <Mat couleur={DECOR.sombre} />
      </mesh>
    </group>
  );
}

// Dans la main : l'emplacement est sous la main.
export function Tampon({ couleur }: { couleur: string }) {
  return (
    <group position={[0, 0.02, 0.04]}>
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.028, 0.028, 0.12, 12]} />
        <Mat couleur={DECOR.bois} />
      </mesh>
      <RoundedBox
        args={[0.17, 0.06, 0.12]}
        radius={0.02}
        position={[0, -0.06, 0]}
        castShadow
      >
        <Mat couleur={nuance(couleur, -0.35)} />
      </RoundedBox>
    </group>
  );
}

export function Marteau() {
  return (
    <group position={[0, 0.02, 0.03]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh position={[0, 0.1, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.022, 0.3, 12]} />
        <Mat couleur={DECOR.boisFonce} />
      </mesh>
      <mesh position={[0, 0.26, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.055, 0.055, 0.18, 20]} />
        <Mat couleur={DECOR.bois} />
      </mesh>
    </group>
  );
}

export function Valise({ couleur }: { couleur: string }) {
  return (
    <group position={[0, -0.18, 0.02]}>
      <RoundedBox args={[0.4, 0.3, 0.14]} radius={0.04} castShadow>
        <Mat couleur={couleur} />
      </RoundedBox>
      <mesh position={[0, 0.17, 0]}>
        <torusGeometry args={[0.05, 0.015, 8, 20, Math.PI]} />
        <Mat couleur={DECOR.sombre} />
      </mesh>
    </group>
  );
}

// Dans le dos.
export function SacADos({ couleur }: { couleur: string }) {
  return (
    <group>
      <RoundedBox args={[0.42, 0.44, 0.2]} radius={0.07} castShadow>
        <Mat couleur={nuance(couleur, -0.2)} />
      </RoundedBox>
      <RoundedBox
        args={[0.34, 0.14, 0.05]}
        radius={0.03}
        position={[0, 0.1, -0.11]}
        castShadow
      >
        <Mat couleur={nuance(couleur, -0.35)} />
      </RoundedBox>
      {/* Les données ramassées dépassent du sac */}
      {[
        [-0.1, 0.27, 0.02, '#F3DC85'],
        [0.05, 0.3, -0.02, '#BFDDF2'],
        [0.12, 0.25, 0.03, '#F2B8C6'],
      ].map(([x, y, z, c]) => (
        <RoundedBox
          key={String(c)}
          args={[0.12, 0.12, 0.12]}
          radius={0.025}
          position={[x as number, y as number, z as number]}
          rotation={[0.3, x as number, 0.2]}
          castShadow
        >
          <Mat couleur={c as string} />
        </RoundedBox>
      ))}
    </group>
  );
}

// Le Mineur (v2, la mine des données) : un casque à lampe, à la couleur de son équipe, et une pioche.
export function CasqueMineur({ couleur }: { couleur: string }) {
  return (
    <group position={[0, -0.22, 0]}>
      <mesh castShadow>
        <sphereGeometry
          args={[0.33, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2.1]}
        />
        <Mat couleur={couleur} />
      </mesh>
      <mesh position={[0, 0.0, 0]} rotation={[0, 0, 0]} castShadow>
        <cylinderGeometry args={[0.38, 0.38, 0.03, 36]} />
        <Mat couleur={nuance(couleur, -0.2)} />
      </mesh>
      <mesh
        position={[0, 0.17, 0.29]}
        rotation={[Math.PI / 2 - 0.35, 0, 0]}
        castShadow
      >
        <cylinderGeometry args={[0.07, 0.07, 0.06, 20]} />
        <Mat couleur={DECOR.sombre} />
      </mesh>
      <mesh position={[0, 0.18, 0.325]} rotation={[Math.PI / 2 - 0.35, 0, 0]}>
        <circleGeometry args={[0.055, 20]} />
        <meshStandardMaterial
          color="#FFE7A8"
          emissive="#FFD27A"
          emissiveIntensity={0.9}
          roughness={0.6}
        />
      </mesh>
    </group>
  );
}

export function Pioche() {
  return (
    <group position={[0, 0.02, 0.03]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh position={[0, 0.16, 0]} castShadow>
        <cylinderGeometry args={[0.022, 0.024, 0.42, 12]} />
        <Mat couleur={DECOR.boisFonce} />
      </mesh>
      {[-1, 1].map((c) => (
        <mesh
          key={c}
          position={[c * 0.1, 0.36, 0]}
          rotation={[0, 0, (-c * Math.PI) / 2 + c * 0.25]}
          castShadow
        >
          <coneGeometry args={[0.035, 0.2, 12]} />
          <Mat couleur="#8E99A3" />
        </mesh>
      ))}
    </group>
  );
}
