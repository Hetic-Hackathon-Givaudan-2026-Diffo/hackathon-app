import { useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox, useCursor } from '@react-three/drei';
import * as THREE from 'three';
import {
  etiquette as etiquetteDe,
  identite,
  MOT_ETIQUETTE,
  PRODUITS,
  tendance,
  type Emballage,
  type IdLabo,
  type IdLaboPresent,
  type Produit,
  type Tendance,
} from '../donnees/fictives';
import { Embleme } from '../emblemes/Embleme';
import { EmblemeDeLabo } from '../emblemes/labos';
import { monde } from '../chaine/programmes';
import { ENCRE, nuance } from '../style/palette';
import { RAYON, RAYON_Z, xLabo, type Lieu } from './plan';

// Les rayons (v2, retours de l'équipe du 13/11) : « les produits à valider arrivent dans un rayon de supermarché, où l'on
// voit les produits ; un labo a un rayon ». À grande échelle, on ne savait plus où cliquer ni quoi regarder : le rayon
// montre d'un coup d'œil ce que chaque labo propose, et c'est là qu'on clique pour ouvrir une fiche.
// Chaque produit a son emplacement : ses emballages (la forme dépend du labo, la couleur de sa tendance), l'emblème
// de ses tendances en tête, et une étiquette (nom, score, à valider ou validé). Quand une preuve est versée dans
// le produit au labo, ses emballages sautent un instant : on voit le travail du labo arriver en rayon.

const W = RAYON.largeur;
const P = RAYON.profondeur;
const Y_ETAGERE = 0.68;
const ECHELLE = 1.25; // des emballages plus grands que nature : ce sont eux qu'on regarde
const CREME = '#F6F1E7';

function Mat({ couleur }: { couleur: string }) {
  return <meshStandardMaterial color={couleur} roughness={0.85} />;
}

// Un emballage, posé sur sa base, d'environ 0,3 de haut.
function Paquet({
  sorte,
  couleur,
  accent,
  position,
}: {
  sorte: Emballage;
  couleur: string;
  accent: string;
  position: [number, number, number];
}) {
  const p = { position, scale: ECHELLE };
  switch (sorte) {
    case 'boite':
      return (
        <group {...p}>
          <RoundedBox
            args={[0.3, 0.26, 0.2]}
            radius={0.025}
            position={[0, 0.13, 0]}
            castShadow
          >
            <Mat couleur={couleur} />
          </RoundedBox>
          <RoundedBox
            args={[0.31, 0.08, 0.205]}
            radius={0.01}
            position={[0, 0.12, 0]}
          >
            <Mat couleur={CREME} />
          </RoundedBox>
          <RoundedBox
            args={[0.31, 0.03, 0.205]}
            radius={0.008}
            position={[0, 0.235, 0]}
          >
            <Mat couleur={accent} />
          </RoundedBox>
        </group>
      );
    case 'bouteille':
      return (
        <group {...p}>
          <mesh position={[0, 0.14, 0]} castShadow>
            <cylinderGeometry args={[0.075, 0.08, 0.28, 18]} />
            <Mat couleur={couleur} />
          </mesh>
          <mesh position={[0, 0.13, 0]}>
            <cylinderGeometry args={[0.082, 0.082, 0.1, 18]} />
            <Mat couleur={CREME} />
          </mesh>
          <mesh position={[0, 0.31, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.06, 0.07, 14]} />
            <Mat couleur={couleur} />
          </mesh>
          <mesh position={[0, 0.36, 0]} castShadow>
            <cylinderGeometry args={[0.038, 0.038, 0.04, 14]} />
            <Mat couleur={accent} />
          </mesh>
        </group>
      );
    case 'pot':
      return (
        <group {...p}>
          <mesh position={[0, 0.08, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.1, 0.16, 22]} />
            <Mat couleur={CREME} />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.113, 0.105, 0.07, 22]} />
            <Mat couleur={couleur} />
          </mesh>
          <mesh position={[0, 0.17, 0]} castShadow>
            <cylinderGeometry args={[0.125, 0.125, 0.025, 22]} />
            <Mat couleur={accent} />
          </mesh>
        </group>
      );
    case 'bocal':
      return (
        <group {...p}>
          <mesh position={[0, 0.1, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.1, 0.2, 22]} />
            <Mat couleur={couleur} />
          </mesh>
          <mesh position={[0, 0.1, 0.0]}>
            <cylinderGeometry args={[0.102, 0.102, 0.07, 22]} />
            <Mat couleur={CREME} />
          </mesh>
          <mesh position={[0, 0.225, 0]} castShadow>
            <cylinderGeometry args={[0.105, 0.105, 0.05, 22]} />
            <Mat couleur={accent} />
          </mesh>
        </group>
      );
  }
}

// La gondole : socle, fond à la couleur du labo, une étagère, montants, et le fronton coiffé de l'emblème du labo.
function Gondole({ labo, children }: { labo: IdLabo; children: ReactNode }) {
  const l = identite(labo);
  return (
    <group position={[xLabo(labo), 0, RAYON_Z]}>
      <RoundedBox
        args={[W, 0.16, P]}
        radius={0.04}
        position={[0, 0.08, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#EFE7DA" roughness={0.95} />
      </RoundedBox>
      <RoundedBox
        args={[W, 1.08, 0.08]}
        radius={0.03}
        position={[0, 0.7, -P / 2 + 0.04]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={nuance(l.couleur, 0.12)}
          roughness={0.95}
        />
      </RoundedBox>
      <RoundedBox
        args={[W - 0.1, 0.05, P - 0.14]}
        radius={0.015}
        position={[0, Y_ETAGERE - 0.025, 0.02]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#F3ECE0" roughness={0.95} />
      </RoundedBox>
      {/* les bandes d'étiquettes, au bord des deux niveaux */}
      {[0.16, Y_ETAGERE].map((y) => (
        <RoundedBox
          key={y}
          args={[W - 0.1, 0.06, 0.02]}
          radius={0.01}
          position={[0, y - 0.03, P / 2 - 0.05]}
        >
          <meshStandardMaterial
            color={nuance(l.couleur, -0.08)}
            roughness={1}
          />
        </RoundedBox>
      ))}
      {[-1, 1].map((c) => (
        <RoundedBox
          key={c}
          args={[0.08, 1.3, P]}
          radius={0.03}
          position={[(c * W) / 2, 0.65, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={nuance(l.couleur, -0.15)}
            roughness={0.95}
          />
        </RoundedBox>
      ))}
      <RoundedBox
        args={[W + 0.1, 0.3, 0.1]}
        radius={0.04}
        position={[0, 1.36, -P / 2 + 0.05]}
        castShadow
      >
        <meshStandardMaterial
          color={nuance(l.couleur, -0.12)}
          roughness={0.95}
        />
      </RoundedBox>
      <group position={[0, 1.5, -P / 2 + 0.05]} scale={0.55}>
        <EmblemeDeLabo type={l.embleme} />
      </group>
      {children}
    </group>
  );
}

// Un emplacement du rayon : survol, clic, et le saut des emballages quand le labo y verse une preuve.
function Emplacement({
  x,
  largeur,
  saut,
  actif,
  ouvert,
  onClic,
  etiquette,
  onSurvol,
  children,
}: {
  x: number;
  largeur: number;
  saut: () => number;
  actif: boolean;
  ouvert: boolean;
  onClic: () => void;
  onSurvol?: (b: boolean) => void;
  etiquette: ReactNode;
  children: ReactNode;
}) {
  const [survol, setSurvol] = useState(false);
  useCursor(survol && !ouvert);
  const contenu = useRef<THREE.Group>(null);
  const fond = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const g = contenu.current;
    if (g) {
      const d = saut();
      const e = Math.exp(-d * 4);
      g.position.y = 0.06 * e * Math.abs(Math.cos(d * 14));
    }
    const f = fond.current;
    if (f) {
      const m = f.material as THREE.MeshStandardMaterial;
      m.opacity = THREE.MathUtils.damp(
        m.opacity,
        survol || ouvert ? 0.5 : 0,
        10,
        dt,
      );
    }
  });
  return (
    <group
      position={[x, 0, 0]}
      onPointerOver={(e) => {
        e.stopPropagation();
        setSurvol(true);
        onSurvol?.(true);
      }}
      onPointerOut={() => {
        setSurvol(false);
        onSurvol?.(false);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onClic();
      }}
    >
      {/* le fond de l'emplacement s'éclaire au survol et quand sa fiche est ouverte */}
      <mesh ref={fond} position={[0, 0.7, -P / 2 + 0.085]}>
        <planeGeometry args={[largeur - 0.12, 1.06]} />
        <meshStandardMaterial
          color="#FFFFFF"
          roughness={1}
          transparent
          opacity={0}
          depthWrite={false}
        />
      </mesh>
      <group ref={contenu}>{children}</group>
      {actif && (
        <Html
          position={[0, 0.02, P / 2 + 0.15]}
          center
          className={`etiquette-rayon${ouvert ? ' ouverte' : ''}`}
          zIndexRange={[12, 10]}
        >
          {etiquette}
        </Html>
      )}
    </group>
  );
}

// Les facings d'un produit : trois emballages en bas ; en haut, deux autour de l'emblème de ses tendances.
function Facings({
  sorte,
  couleur,
  accent,
  tendances,
  largeur,
}: {
  sorte: Emballage;
  couleur: string;
  accent: string;
  tendances: Tendance[];
  largeur: number;
}) {
  const pas = Math.min(0.48, (largeur - 0.4) / 3);
  return (
    <group>
      {[-1, 0, 1].map((k) => (
        <Paquet
          key={`b${k}`}
          sorte={sorte}
          couleur={couleur}
          accent={accent}
          position={[k * pas, 0.16, 0.08]}
        />
      ))}
      {[-1, 1].map((k) => (
        <Paquet
          key={`h${k}`}
          sorte={sorte}
          couleur={couleur}
          accent={accent}
          position={[k * pas * 1.15, Y_ETAGERE, 0.08]}
        />
      ))}
      {tendances.map((t, i) => (
        <group
          key={t.id}
          position={[(i - (tendances.length - 1) / 2) * 0.3, Y_ETAGERE, 0.1]}
          scale={tendances.length > 1 ? 0.28 : 0.36}
        >
          <Embleme spec={t.embleme} couleurRepli={t.couleur} />
        </group>
      ))}
    </group>
  );
}

// L'étiquette d'un produit au rayon : son nom, son score, et ce qu'il demande (sur étagère ou nouvel arôme).
function EtiquetteProduit({ p }: { p: Produit }) {
  const e = etiquetteDe(p);
  return (
    <>
      <strong>{p.nom}</strong>
      <span className="ligne">
        <span className="score">{p.scoreOpportunite}</span>
        <span className={`etat ${e}`}>{MOT_ETIQUETTE[e]}</span>
      </span>
    </>
  );
}

// Le rayon d'un labo du présent : ses trois produits, à valider.
export function Rayon({
  labo,
  lieu,
  allerA,
  produitOuvert,
  ouvrirProduit,
  valides,
  onSurvol,
  etiquettes = true,
}: {
  labo: IdLaboPresent;
  lieu: Lieu;
  allerA: (l: Lieu) => void;
  produitOuvert: string | null;
  ouvrirProduit: (id: string) => void;
  valides: Set<string>;
  onSurvol?: (b: boolean) => void;
  etiquettes?: boolean;
}) {
  const l = identite(labo);
  const produits = PRODUITS.filter((p) => p.labo === labo);
  const largeur = W / produits.length;
  const actif = lieu === labo && etiquettes;
  return (
    <Gondole labo={labo}>
      {produits.map((p, k) => {
        const ts = p.tendances.map(tendance);
        return (
          <Emplacement
            key={p.id}
            x={(k - (produits.length - 1) / 2) * largeur}
            largeur={largeur}
            saut={() => monde.temps - (monde.versements[p.id] ?? -99)}
            actif={actif}
            ouvert={produitOuvert === p.id}
            onClic={() => (actif ? ouvrirProduit(p.id) : allerA(labo))}
            etiquette={<EtiquetteProduit p={p} />}
            onSurvol={onSurvol}
          >
            <Facings
              sorte={l.emballage}
              couleur={nuance(ts[0].couleur, -0.08)}
              accent={nuance(l.couleur, -0.2)}
              tendances={ts}
              largeur={largeur}
            />
            {valides.has(p.id) && <Pastille />}
          </Emplacement>
        );
      })}
    </Gondole>
  );
}

// Une pastille « validé » posée sur le bord de l'étagère, à l'encre.
function Pastille() {
  return (
    <mesh
      position={[0, Y_ETAGERE + 0.02, P / 2 - 0.02]}
      rotation={[Math.PI / 2, 0, 0]}
    >
      <cylinderGeometry args={[0.07, 0.07, 0.02, 20]} />
      <meshStandardMaterial color={ENCRE} roughness={0.8} />
    </mesh>
  );
}
