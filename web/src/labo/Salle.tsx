import { useMemo } from 'react';
import { Y_ETAGE_LABO } from '../batiment/plan';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { DECOR, MONO, nuance } from '../style/palette';
import type { EmblemeLabo, Produit } from '../donnees/fictives';
import { EmblemeDeLabo } from '../emblemes/labos';
import { PastilleEmbleme } from '../emblemes/ressources';
import { Produit3D } from '../combinee/produits/Produit3D';

// Une pièce de la maquette, vue en coupe : un sol épais et deux murs, comme une maison de poupée.
// Retour des Products (02/12) : les murs montent jusqu'au plancher de l'étage du dessus, sans jour entre les étages.
const L = 7.2,
  P = 5.6,
  HM = Y_ETAGE_LABO - 0.32 + 0.1;
const CARREAU = 0.6;

// Carrelage en damier, dessiné une fois (joints compris) puis répété sur le sol.
function useDamier() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = MONO.base;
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

// Les miniatures des produits du labo sur une planche, centrées, dans l'ordre du classement.
// Elles gardent leur score collé dessus ; leurs blancs ne prennent pas la teinte du labo (teinte.ts).
function Minis({
  produits,
  y,
  pas = 0.8,
}: {
  produits: Produit[];
  y: number;
  pas?: number;
}) {
  return (
    <group position={[0, y, 0]} userData={{ sansTeinteNeutre: true }}>
      {produits.map((p, i) => (
        <Produit3D
          key={p.id}
          produit={p}
          score={null}
          echelle={0.42}
          ombre={false}
          position={[(i - (produits.length - 1) / 2) * pas, 0, 0]}
        />
      ))}
    </group>
  );
}

// etagereMurale : une petite étagère du catalogue sur le mur de gauche, devant la fenêtre, pour le chimiste de l'établi
// de devant (il y va par le bout gauche de son établi, sans croiser personne). Labos du présent seulement.
// couleurMur : la couleur du labo (v2) ; ses murs se reconnaissent de loin, dans la vue d'ensemble.
// embleme : en grand sur le mur de gauche, à la place de l'ancienne fenêtre (03/12).
// produits : les produits du labo, dans l'ordre du classement ; leurs miniatures remplacent les flacons des étagères (03/12).
export function Salle({
  etagereMurale = false,
  couleurMur = DECOR.mur,
  embleme,
  produits = [],
}: {
  etagereMurale?: boolean;
  couleurMur?: string;
  embleme?: EmblemeLabo;
  produits?: Produit[];
}) {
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
      {/* l'emblème du labo en grand, au centre du mur de gauche, dans une pastille blanche */}
      {embleme && (
        <PastilleEmbleme
          position={[-L / 2 + 0.26, HM / 2 - 0.1, -0.4]}
          rotation={[0, Math.PI / 2, 0]}
        >
          <EmblemeDeLabo type={embleme} couleur={couleurMur} />
        </PastilleEmbleme>
      )}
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
        <Minis produits={produits} y={0.035} />
        <RoundedBox
          args={[3.6, 0.07, 0.36]}
          radius={0.025}
          position={[0, 0.62, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={DECOR.boisFonce} roughness={0.9} />
        </RoundedBox>
        <Minis produits={produits} y={0.655} />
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
          <Minis produits={produits.slice(0, 2)} y={0.035} pas={0.65} />
        </group>
      )}
    </group>
  );
}
