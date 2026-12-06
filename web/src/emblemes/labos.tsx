import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { EmblemeLabo } from '../donnees/fictives';
import { Bouteille } from './familles';

// Les emblèmes des labos (v2, retours de l'équipe du 13/11) : un par labo, dessiné une fois pour toutes par le code
// (pas de fiche d'IA : il y a quatre labos, pas des centaines de tendances). Il dit en gros sur quels produits on y
// travaille ; il coiffe tous les chimistes du labo, son enseigne et son rayon.
// Même contrat que les emblèmes des tendances (emblemes.md) : 1 de haut, posé sur sa base, centré.

function Mat({
  couleur,
  rugosite = 0.85,
}: {
  couleur: string;
  rugosite?: number;
}) {
  return <meshStandardMaterial color={couleur} roughness={rugosite} />;
}

// La pâtisserie : un petit gâteau dans sa caissette, une cerise sur le dessus.
function Gateau() {
  return (
    <group>
      <mesh position={[0, 0.21, 0]} castShadow>
        <cylinderGeometry args={[0.36, 0.27, 0.42, 18]} />
        <Mat couleur="#F3E6D3" />
      </mesh>
      <mesh position={[0, 0.47, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.27, 0.13, 16, 36]} />
        <Mat couleur="#E98FAB" />
      </mesh>
      <mesh position={[0, 0.64, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.17, 0.11, 16, 32]} />
        <Mat couleur="#EE9DB6" />
      </mesh>
      <mesh position={[0, 0.76, 0]} castShadow>
        <sphereGeometry args={[0.12, 20, 14]} />
        <Mat couleur="#F2ACC1" />
      </mesh>
      <mesh position={[0, 0.91, 0]} castShadow>
        <sphereGeometry args={[0.085, 18, 12]} />
        <Mat couleur="#C8384E" rugosite={0.6} />
      </mesh>
    </group>
  );
}

// Les glaces et produits laitiers : un cornet à deux boules.
function Cornet() {
  return (
    <group>
      <mesh position={[0, 0.27, 0]} rotation={[Math.PI, 0, 0]} castShadow>
        <coneGeometry args={[0.22, 0.54, 24]} />
        <Mat couleur="#D9A35F" />
      </mesh>
      <mesh position={[0, 0.6, 0]} castShadow>
        <sphereGeometry args={[0.24, 24, 18]} />
        <Mat couleur="#F7E7B4" />
      </mesh>
      <mesh position={[0.02, 0.83, 0]} castShadow>
        <sphereGeometry args={[0.17, 22, 16]} />
        <Mat couleur="#F2B3C4" />
      </mesh>
    </group>
  );
}

// Le futur : un sablier, le long terme. Gros montants sombres et sable franc : il doit se lire en petit, sur une tête.
function Sablier() {
  const verre = useMemo(() => {
    const p = [
      [0.05, 0.1],
      [0.25, 0.17],
      [0.3, 0.3],
      [0.08, 0.5],
      [0.3, 0.7],
      [0.25, 0.83],
      [0.05, 0.9],
    ];
    return new THREE.LatheGeometry(
      p.map(([x, y]) => new THREE.Vector2(x, y)),
      32,
    );
  }, []);
  const bois = '#6B4E37';
  const sable = '#D9A441';
  return (
    <group>
      {[0.055, 0.945].map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow>
          <cylinderGeometry args={[0.38, 0.38, 0.11, 28]} />
          <Mat couleur={bois} />
        </mesh>
      ))}
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        return (
          <mesh
            key={i}
            position={[Math.cos(a) * 0.33, 0.5, Math.sin(a) * 0.33]}
            castShadow
          >
            <cylinderGeometry args={[0.045, 0.045, 0.8, 10]} />
            <Mat couleur={bois} />
          </mesh>
        );
      })}
      <mesh geometry={verre}>
        <meshStandardMaterial
          color="#F4F0FA"
          roughness={0.3}
          transparent
          opacity={0.5}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* le sable : un tas en bas, un reste en haut, un filet entre les deux */}
      <mesh position={[0, 0.21, 0]} castShadow>
        <coneGeometry args={[0.25, 0.2, 24]} />
        <Mat couleur={sable} />
      </mesh>
      <mesh position={[0, 0.66, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.2, 0.16, 24]} />
        <Mat couleur={sable} />
      </mesh>
      <mesh position={[0, 0.4, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 0.22, 6]} />
        <Mat couleur={sable} />
      </mesh>
    </group>
  );
}

// Salé et culinaire : un bol fumant, deux baguettes posées dessus.
function Bol() {
  return (
    <group>
      <mesh position={[0, 0.22, 0]} castShadow>
        <sphereGeometry
          args={[0.38, 28, 18, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]}
        />
        <Mat couleur="#E9BFA6" />
      </mesh>
      <mesh position={[0, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.35, 28]} />
        <Mat couleur="#C9653E" />
      </mesh>
      <mesh position={[0, 0.05, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.18, 0.1, 20]} />
        <Mat couleur="#D9A68A" />
      </mesh>
      {[-0.06, 0.06].map((z) => (
        <mesh
          key={z}
          position={[0.05, 0.3, z]}
          rotation={[0, 0.25, Math.PI / 2 - 0.12]}
          castShadow
        >
          <cylinderGeometry args={[0.018, 0.024, 0.9, 8]} />
          <Mat couleur="#6B4E37" />
        </mesh>
      ))}
      {[-0.14, 0.02, 0.16].map((x, i) => (
        <mesh key={x} position={[x, 0.55 + i * 0.06, -0.05]} castShadow>
          <sphereGeometry args={[0.07 + i * 0.01, 12, 10]} />
          <meshStandardMaterial
            color="#FFFFFF"
            roughness={1}
            transparent
            opacity={0.7}
          />
        </mesh>
      ))}
    </group>
  );
}

// Snacks : un sachet de chips, le haut pincé.
function Sachet() {
  return (
    <group>
      <RoundedBoxSimple
        largeur={0.56}
        hauteur={0.74}
        profondeur={0.2}
        y={0.42}
        couleur="#CFDDA0"
      />
      <mesh position={[0, 0.83, 0]} castShadow>
        <boxGeometry args={[0.58, 0.08, 0.05]} />
        <Mat couleur="#9FB45C" />
      </mesh>
      <mesh position={[0, 0.04, 0]} castShadow>
        <boxGeometry args={[0.58, 0.08, 0.05]} />
        <Mat couleur="#9FB45C" />
      </mesh>
      <mesh position={[0, 0.44, 0.105]}>
        <circleGeometry args={[0.16, 24]} />
        <Mat couleur="#E8B830" />
      </mesh>
    </group>
  );
}

// Nutrition et santé : une gélule en deux couleurs, posée en biais.
function Gelule() {
  return (
    <group position={[0, 0.48, 0]} rotation={[0, 0, 0.55]}>
      <mesh position={[0, 0.17, 0]} castShadow>
        <capsuleGeometry args={[0.19, 0.34, 10, 24]} />
        <Mat couleur="#9A87C8" rugosite={0.5} />
      </mesh>
      <mesh position={[0, -0.17, 0]} castShadow>
        <capsuleGeometry args={[0.19, 0.34, 10, 24]} />
        <Mat couleur="#F6F1E7" rugosite={0.5} />
      </mesh>
    </group>
  );
}

// Alimentation animale : un os.
function Os() {
  const bout = (x: number) =>
    [-0.09, 0.09].map((z) => (
      <mesh key={`${x}${z}`} position={[x, 0.5, z]} castShadow>
        <sphereGeometry args={[0.15, 18, 14]} />
        <Mat couleur="#F3E9D6" />
      </mesh>
    ));
  return (
    <group rotation={[0, 0, 0.35]}>
      <mesh position={[0, 0.5, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.1, 0.1, 0.7, 16]} />
        <Mat couleur="#F3E9D6" />
      </mesh>
      {bout(-0.38)}
      {bout(0.38)}
    </group>
  );
}

function RoundedBoxSimple({
  largeur,
  hauteur,
  profondeur,
  y,
  couleur,
}: {
  largeur: number;
  hauteur: number;
  profondeur: number;
  y: number;
  couleur: string;
}) {
  return (
    <mesh position={[0, y, 0]} castShadow>
      <boxGeometry args={[largeur, hauteur, profondeur]} />
      <Mat couleur={couleur} />
    </mesh>
  );
}

// 03/12 (retour des Products) : avec `couleur`, l'emblème passe dans les nuances du labo. Chaque pièce garde sa luminosité
// d'origine (le dessin reste lisible) et prend la teinte du labo. Les matériaux sont clonés : les autres emblèmes ne
// bougent pas. Calcul en sRGB, comme teinte.ts (three.js lit en linéaire par défaut).
export function EmblemeDeLabo({
  type,
  couleur,
}: {
  type: EmblemeLabo;
  couleur?: string;
}) {
  const groupe = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    if (!couleur || !groupe.current) return;
    const SRGB = THREE.SRGBColorSpace;
    const labo = new THREE.Color(couleur).getHSL({ h: 0, s: 0, l: 0 }, SRGB);
    groupe.current.traverse((o) => {
      const m = (o as THREE.Mesh).material as
        THREE.MeshStandardMaterial | undefined;
      if (!m?.color) return;
      const { l } = m.color.getHSL({ h: 0, s: 0, l: 0 }, SRGB);
      const c = m.clone();
      c.color.setHSL(
        labo.h,
        Math.max(0.35, labo.s),
        Math.min(0.9, Math.max(0.28, l)),
        SRGB,
      );
      (o as THREE.Mesh).material = c;
    });
  }, [couleur, type]);
  return <group ref={groupe}>{dessin(type)}</group>;
}

function dessin(type: EmblemeLabo) {
  switch (type) {
    case 'gateau':
      return <Gateau />;
    case 'bouteille':
      return (
        <Bouteille liquide="#3E97A8" etiquette="#F4EEE4" bouchon="#2E6F7C" />
      );
    case 'cornet':
      return <Cornet />;
    case 'sablier':
      return <Sablier />;
    case 'bol':
      return <Bol />;
    case 'sachet':
      return <Sachet />;
    case 'gelule':
      return <Gelule />;
    case 'os':
      return <Os />;
  }
}
