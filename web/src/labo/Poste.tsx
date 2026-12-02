import { useRef, useState } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import { Html, RoundedBox, useCursor } from '@react-three/drei';
import * as THREE from 'three';
import type { Produit, Tendance } from '../donnees/fictives';
import { DECOR, ENCRE, nuance } from '../style/palette';
import { Becher, Tube } from './Verrerie';
import { monde } from '../chaine/programmes';

// React Three Fiber 9 ne fournit plus GroupProps : on le tire de ThreeElements.
type GroupProps = ThreeElements['group'];

const H = 0.56; // hauteur du plateau : à la taille des chimistes

function Etabli({ largeur }: { largeur: number }) {
  const tiroir = largeur / 2 - 0.15;
  return (
    <group>
      <RoundedBox
        args={[largeur, H - 0.08, 1.0]}
        radius={0.06}
        position={[0, (H - 0.08) / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={DECOR.meuble} roughness={0.9} />
      </RoundedBox>
      {[-1, 1].map((c) => (
        <RoundedBox
          key={c}
          args={[tiroir, 0.3, 0.03]}
          radius={0.012}
          position={[(c * largeur) / 4, H / 2 - 0.02, 0.5]}
          receiveShadow
        >
          <meshStandardMaterial color={DECOR.meubleClair} roughness={0.9} />
        </RoundedBox>
      ))}
      <RoundedBox
        args={[largeur + 0.2, 0.09, 1.12]}
        radius={0.035}
        position={[0, H - 0.04, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={DECOR.bois} roughness={0.85} />
      </RoundedBox>
    </group>
  );
}

function PorteTubes({
  couleurs,
  ...p
}: Omit<GroupProps, 'children'> & { couleurs: string[] }) {
  return (
    <group {...p}>
      <RoundedBox
        args={[0.2 * couleurs.length + 0.12, 0.1, 0.22]}
        radius={0.03}
        position={[0, 0.05, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={DECOR.boisFonce} roughness={0.9} />
      </RoundedBox>
      {couleurs.map((c, i) => (
        <Tube
          key={i}
          couleur={c}
          niveau={0.45 + 0.15 * (i % 3)}
          position={[(i - (couleurs.length - 1) / 2) * 0.2, 0.06, 0]}
        />
      ))}
    </group>
  );
}

function Bocal({
  couleur,
  ...p
}: Omit<GroupProps, 'children'> & { couleur: string }) {
  return (
    <group {...p}>
      <mesh position={[0, 0.13, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.11, 0.11, 0.26, 28]} />
        <meshStandardMaterial color={couleur} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.28, 0]} castShadow>
        <cylinderGeometry args={[0.115, 0.115, 0.05, 28]} />
        <meshStandardMaterial color={DECOR.sombre} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.13, 0.108]}>
        <planeGeometry args={[0.13, 0.09]} />
        <meshStandardMaterial color="#F7EFE2" roughness={1} />
      </mesh>
    </group>
  );
}

// Anneau au sol : le poste est survolé ou ouvert.
function Anneau({ actif, rayon }: { actif: boolean; rayon: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.opacity = THREE.MathUtils.damp(mat.opacity, actif ? 0.3 : 0, 8, dt);
    const s = THREE.MathUtils.damp(m.scale.x, actif ? 1 : 0.92, 8, dt);
    m.scale.setScalar(s);
  });
  return (
    <mesh
      ref={ref}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.012, -0.25]}
    >
      <ringGeometry args={[rayon, rayon + 0.05, 96]} />
      <meshStandardMaterial
        color={ENCRE}
        roughness={1}
        transparent
        opacity={0}
        depthWrite={false}
      />
    </mesh>
  );
}

// Les chimistes du poste sont pilotés par la chaîne (src/chaine) ; ils portent l'uniforme de leur labo (v2).
export function Poste({
  produit,
  tendances,
  ouvert,
  onOuvrir,
  interactif = true,
  largeur = 2.5,
  ...p
}: Omit<GroupProps, 'children'> & {
  produit: Produit;
  tendances: Tendance[];
  ouvert: boolean;
  onOuvrir: (id: string) => void;
  interactif?: boolean;
  largeur?: number;
}) {
  // Sur un établi étroit, la verrerie se resserre.
  const etroit = largeur < 2;
  const xBecher = etroit ? -0.05 : 0.05;
  const xTubes = etroit ? -0.55 : -0.78;
  const xBocaux = etroit ? [0.42, 0.66] : [0.72, 0.98];
  const [survolBrut, setSurvol] = useState(false);
  const survol = survolBrut && interactif;
  useCursor(survol && !ouvert);
  const couleurs = tendances.map((t) => t.couleur);
  const n = tendances.length;

  return (
    <group
      {...p}
      // Hors du labo, le poste laisse le survol et le clic au labo entier (test du 01/12).
      onPointerOver={
        interactif
          ? (e) => {
              e.stopPropagation();
              setSurvol(true);
            }
          : undefined
      }
      onPointerOut={interactif ? () => setSurvol(false) : undefined}
      onClick={
        interactif
          ? (e) => {
              e.stopPropagation();
              onOuvrir(produit.id);
            }
          : undefined
      }
    >
      <Anneau actif={survol || ouvert} rayon={largeur * 0.62 + 0.25} />
      <Etabli largeur={largeur} />
      <group position={[0, H, 0]}>
        <Becher
          couches={couleurs}
          position={[xBecher, 0, 0.12]}
          pulsation={() => monde.temps - (monde.versements[produit.id] ?? -99)}
        />
        <PorteTubes
          couleurs={produit.aromes.map((a) => a.couleur)}
          position={[xTubes, 0, 0.16]}
        />
        <Bocal
          couleur={nuance(couleurs[0], -0.05)}
          position={[xBocaux[0], 0, -0.05]}
        />
        <Bocal
          couleur={nuance(couleurs[n - 1], -0.18)}
          position={[xBocaux[1], 0, 0.18]}
          scale={0.85}
        />
      </group>
      {survol && !ouvert && (
        <Html
          position={[0, 0.05, 1.25]}
          center
          className="etiquette-poste"
          zIndexRange={[20, 10]}
        >
          <span className="etiquette-sur">Produit en préparation</span>
          <strong>{produit.nom}</strong>
          <span className="etiquette-sur">
            Porté par : {tendances.map((t) => t.nom).join(', ')}
          </span>
          <span className="etiquette-action">Cliquer pour ouvrir</span>
        </Html>
      )}
    </group>
  );
}
