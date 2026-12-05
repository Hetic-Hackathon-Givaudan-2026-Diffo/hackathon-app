import type { ReactNode } from 'react';
import type { ThreeElements } from '@react-three/fiber';

// Retour des Products (03/12) : les emblèmes des ressources (la mine et les trois étages de la tour), dans le même contrat que
// ceux des labos (labos.tsx) : 1 de haut, posé sur sa base, centré. En gris chaud avec une touche de beige : la tour et la
// mine restent monochromes.
export type EmblemeRessource = 'pioche' | 'etiquette' | 'entonnoir' | 'loupe';

const GRIS = '#8F877E';
const FONCE = '#5E5750';
const BEIGE = '#D7B88C';

function Mat({
  couleur,
  rugosite = 0.85,
}: {
  couleur: string;
  rugosite?: number;
}) {
  return <meshStandardMaterial color={couleur} roughness={rugosite} />;
}

// Les signaux (la mine) : une pioche.
function Pioche() {
  return (
    <group rotation={[0, 0, -0.5]} position={[0.1, 0.05, 0]}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.06, 0.85, 14]} />
        <Mat couleur={BEIGE} />
      </mesh>
      <mesh
        position={[0, 0.62, 0]}
        rotation={[0, 0, Math.PI / 2 + 0.2 * Math.PI]}
        castShadow
      >
        <torusGeometry args={[0.42, 0.07, 12, 32, 0.6 * Math.PI]} />
        <Mat couleur={FONCE} />
      </mesh>
    </group>
  );
}

// La classification : une étiquette, avec son œillet et son fil.
function Etiquette() {
  return (
    <group rotation={[0, 0, 0.3]} position={[0, 0.05, 0]}>
      <mesh position={[0, 0.4, 0]} castShadow>
        <boxGeometry args={[0.5, 0.72, 0.08]} />
        <Mat couleur={BEIGE} />
      </mesh>
      <mesh position={[0, 0.66, 0.045]}>
        <torusGeometry args={[0.07, 0.025, 10, 24]} />
        <Mat couleur={FONCE} />
      </mesh>
      {[0.36, 0.22].map((y) => (
        <mesh key={y} position={[0, y, 0.045]}>
          <boxGeometry args={[0.32, 0.05, 0.01]} />
          <Mat couleur={GRIS} />
        </mesh>
      ))}
      <mesh position={[0.08, 0.86, 0]} rotation={[0, 0, -0.5]}>
        <cylinderGeometry args={[0.015, 0.015, 0.36, 8]} />
        <Mat couleur={FONCE} />
      </mesh>
    </group>
  );
}

// Le centre de tri : un entonnoir.
function Entonnoir() {
  return (
    <group>
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.46, 0.07, 0.5, 28, 1, true]} />
        <meshStandardMaterial color={GRIS} roughness={0.85} side={2} />
      </mesh>
      <mesh position={[0, 0.97, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.46, 0.035, 10, 32]} />
        <Mat couleur={FONCE} />
      </mesh>
      <mesh position={[0, 0.27, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.06, 0.42, 14]} />
        <Mat couleur={GRIS} />
      </mesh>
      <mesh position={[0, 0.1, 0]}>
        <sphereGeometry args={[0.07, 14, 10]} />
        <Mat couleur={BEIGE} />
      </mesh>
    </group>
  );
}

// L'analyse : une loupe.
function Loupe() {
  return (
    <group rotation={[0, 0, 0.6]} position={[0.12, 0.02, 0]}>
      <mesh position={[0, 0.66, 0]} castShadow>
        <torusGeometry args={[0.3, 0.07, 14, 36]} />
        <Mat couleur={FONCE} />
      </mesh>
      <mesh position={[0, 0.66, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 0.03, 32]} />
        <meshStandardMaterial
          color="#DCE6EA"
          roughness={0.2}
          transparent
          opacity={0.7}
        />
      </mesh>
      <mesh position={[0, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.07, 0.42, 14]} />
        <Mat couleur={BEIGE} />
      </mesh>
    </group>
  );
}

export function EmblemeDeRessource({ type }: { type: EmblemeRessource }) {
  switch (type) {
    case 'pioche':
      return <Pioche />;
    case 'etiquette':
      return <Etiquette />;
    case 'entonnoir':
      return <Entonnoir />;
    case 'loupe':
      return <Loupe />;
  }
}

// Une pastille blanche posée contre un mur (sa face regarde +z), l'emblème aplati au centre (03/12).
// Elle garde son blanc dans un labo : la teinte du labo ne touche pas ses blancs (teinte.ts, sansTeinteNeutre).
export function PastilleEmbleme({
  rayon = 1.05,
  children,
  ...groupe
}: Omit<ThreeElements['group'], 'children'> & {
  rayon?: number;
  children: ReactNode;
}) {
  const e = rayon / 0.875; // l'emblème occupe la pastille comme dans les labos (1,2 pour un rayon de 1,05)
  return (
    <group {...groupe} userData={{ sansTeinteNeutre: true }}>
      <mesh
        position={[0, 0, 0.03]}
        rotation={[Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <cylinderGeometry args={[rayon, rayon, 0.06, 64]} />
        <meshStandardMaterial color="#FFFFFF" roughness={1} />
      </mesh>
      <group position={[0, -0.5 * e, 0.08]} scale={[e, e, 0.3]}>
        {children}
      </group>
    </group>
  );
}
