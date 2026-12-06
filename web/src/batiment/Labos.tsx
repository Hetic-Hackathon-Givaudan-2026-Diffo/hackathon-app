import { useRef } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import { Html, RoundedBox, useCursor } from '@react-three/drei';
import * as THREE from 'three';
import {
  identite,
  labo,
  PRODUITS,
  tendance,
  type IdLabo,
  type IdLaboPresent,
} from '../donnees/fictives';
import { Poste } from '../labo/Poste';
import { Salle } from '../labo/Salle';
import { Bac } from '../chaine/Rendu';
import * as D from '../chaine/disposition';
import { EmblemeDeLabo } from '../emblemes/labos';
import { nuance, VERDICT } from '../style/palette';
import { EMPLACEMENTS, X_LABO, Y_LABO, Z_LABOS, type Lieu } from './plan';

// React Three Fiber 9 ne fournit plus GroupProps : on le tire de ThreeElements.
type GroupProps = ThreeElements['group'];

// L'arrivée d'un tuyau de l'analyse dans un labo : un entonnoir sur pied, et le plateau où l'on vient se servir.
function Reception({ position }: { position: THREE.Vector3 }) {
  return (
    <group position={[position.x, 0, position.z]}>
      <mesh position={[0, 0.95, 0]} rotation={[Math.PI, 0, 0]} castShadow>
        <coneGeometry args={[0.32, 0.4, 28, 1, true]} />
        <meshStandardMaterial
          color="#8E99A3"
          roughness={0.8}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.38, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 0.8, 10]} />
        <meshStandardMaterial color="#8E99A3" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.02, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[0.25, 0.28, 0.05, 24]} />
        <meshStandardMaterial color="#8E99A3" roughness={0.8} />
      </mesh>
    </group>
  );
}

// L'enseigne du labo : un panneau à sa couleur sur le haut du mur du fond, coiffé de son emblème en grand.
export function Enseigne({
  labo: idLabo,
  ...p
}: Omit<GroupProps, 'children' | 'id'> & { labo: IdLabo }) {
  const l = identite(idLabo);
  return (
    <group {...p}>
      <RoundedBox
        args={[2.3, 0.56, 0.14]}
        radius={0.06}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={nuance(l.couleur, -0.12)}
          roughness={0.95}
        />
      </RoundedBox>
      <RoundedBox
        args={[2.05, 0.34, 0.03]}
        radius={0.03}
        position={[0, 0, 0.075]}
        receiveShadow
      >
        <meshStandardMaterial color={nuance(l.couleur, 0.35)} roughness={1} />
      </RoundedBox>
      <group position={[0, 0.27, 0]} scale={1.05}>
        <EmblemeDeLabo type={l.embleme} />
      </group>
    </group>
  );
}

// Le cadre qui s'allume autour d'un labo survolé (retours des Products : « highlight sur les labos au survol, avec le nom
// du segment ») : on voit ce qu'on peut cliquer avant de cliquer.
function Cadre({ allume, couleur }: { allume: boolean; couleur: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const cible = allume ? 1 : 0;
    g.userData.v = THREE.MathUtils.damp(g.userData.v ?? 0, cible, 12, dt);
    g.visible = g.userData.v > 0.02;
    g.position.y = 0.04 + 0.1 * g.userData.v;
    g.traverse((o) => {
      const m = (o as THREE.Mesh).material as
        THREE.MeshStandardMaterial | undefined;
      if (m) m.opacity = g.userData.v;
    });
  });
  const c = nuance(couleur, -0.3);
  const L = 7.5,
    P = 5.9,
    e = 0.16,
    z0 = -0.4;
  const barres: [number, number, number, number][] = [
    [0, z0 - P / 2, L, e],
    [0, z0 + P / 2, L, e],
    [-L / 2, z0, e, P],
    [L / 2, z0, e, P],
  ];
  return (
    <group ref={ref} visible={false}>
      {barres.map(([x, z, w, d]) => (
        <mesh key={`${x}${z}`} position={[x, 0, z]} raycast={() => null}>
          <boxGeometry args={[w, 0.08, d]} />
          <meshStandardMaterial
            color={c}
            emissive={c}
            emissiveIntensity={0.35}
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

// Un labo : un segment, ses trois postes, ses chimistes (pilotés par la chaîne). En vue d'ensemble, une pastille
// au-dessus du toit compte ses opportunités fortes (retours des Products : « style marker clustering ») ; pendant une
// recherche, elle compte les produits trouvés, et les labos sans résultat s'effacent.
export function LaboPresent({
  id,
  lieu,
  allerA,
  produitOuvert,
  ouvrirProduit,
  marqueur,
  recherche,
  eteint,
  survol,
  onSurvol,
}: {
  id: IdLaboPresent;
  lieu: Lieu;
  allerA: (l: Lieu) => void;
  produitOuvert: string | null;
  ouvrirProduit: (id: string) => void;
  marqueur: number;
  recherche: boolean;
  eteint: boolean;
  survol: boolean;
  onSurvol: (b: boolean) => void;
}) {
  const actif = lieu === id;
  const ensemble = lieu === 'ensemble';
  const l = labo(id);
  const produits = PRODUITS.filter((p) => p.labo === id);
  useCursor(survol && !actif);
  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        if (!actif) allerA(id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onSurvol(true);
      }}
      onPointerOut={() => onSurvol(false)}
    >
      <group position={[X_LABO[id], Y_LABO[id], Z_LABOS]}>
        <Salle etagereMurale couleurMur={l.couleur} />
        <Enseigne labo={id} position={[-0.7, 3.12, -2.92]} />
        <Cadre allume={survol && !actif && !eteint} couleur={l.couleur} />
        {produits.map((produit) => {
          const e = EMPLACEMENTS[produit.emplacement];
          const largeur =
            produit.emplacement === 'devant' && produit.tendances.length < 2
              ? 1.9
              : e.largeur;
          return (
            <Poste
              key={produit.id}
              produit={produit}
              tendances={produit.tendances.map(tendance)}
              ouvert={produitOuvert === produit.id}
              interactif={actif}
              largeur={largeur}
              onOuvrir={(p) => (actif ? ouvrirProduit(p) : allerA(id))}
              position={[e.x, 0, e.z]}
            />
          );
        })}
        {ensemble && !eteint && (survol || marqueur > 0) && (
          <Html
            position={[0, 4.6, -1.2]}
            center
            pointerEvents="none"
            className={`labo-repere${survol ? ' survol' : ''}${recherche ? ' en-recherche' : ''}`}
            zIndexRange={[14, 10]}
          >
            {marqueur > 0 && (
              <span
                className="pastille-compte"
                style={{
                  background: recherche ? '#0A373A' : nuance(l.couleur, -0.45),
                }}
              >
                {marqueur}
              </span>
            )}
            {survol && (
              <span className="labo-nom">
                <strong>{l.titre}</strong>
                <span>
                  {recherche
                    ? `${marqueur} produit${marqueur > 1 ? 's' : ''} trouvé${marqueur > 1 ? 's' : ''}`
                    : `${produits.length} produits${marqueur ? `, ${marqueur} à développer en priorité` : ''}`}
                </span>
              </span>
            )}
          </Html>
        )}
      </group>
      <Reception position={D.receptionPresent(id)} />
      <Bac
        position={[D.plateauPresent(id).x, 0, D.plateauPresent(id).z]}
        couleur={VERDICT.durable}
        petit
      />
    </group>
  );
}
