import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useCursor } from '@react-three/drei';
import * as THREE from 'three';
import {
  auPoste,
  labo,
  PRODUITS,
  tendance,
  type IdLaboPresent,
} from '../../donnees/fictives';
import { produitsDu } from '../../donnees/opportunites';
import { Poste } from '../../labo/Poste';
import { Salle } from '../../labo/Salle';
import { Bac } from '../../chaine/Rendu';
import * as D from '../../chaine/disposition';
import { VERDICT } from '../../style/palette';
import { etatLabo, useTeinte } from './teinte';
import {
  EMPLACEMENTS,
  X_LABO,
  Y_ETAGE_LABO,
  Y_LABO,
  Z_LABOS,
  type Lieu,
} from '../../batiment/plan';

// Copie pour la combinée (refonte du 01/12, vague 2 : C11 à C13) de src/batiment/Labos.tsx. Trois changements :
// - la couleur du labo a trois états (grisé : rien à développer ; pastel : une opportunité ; pleine : le labo survolé),
//   appliqués à tout ce que le labo porte, avec une transition douce ;
// - une boîte invisible couvre le labo entier et porte seule le survol et le clic ; les étiquettes HTML n'interceptent rien ;
// - le marqueur est une mini-étiquette verte (le code visuel de l'étiquette de score des produits) qui porte le nombre
//   de produits à 75 ou plus, et le titre du labo s'affiche juste au-dessus.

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

// Le volume du labo (la salle, ses murs, l'enseigne et son emblème), pour la boîte de survol.
const BOITE = {
  l: 7.6,
  h: Y_ETAGE_LABO - 0.1,
  p: 6.0,
  y: (Y_ETAGE_LABO - 0.1) / 2,
  z: -0.4,
}; // la hauteur d'un étage (labos sur deux niveaux)

// Le texte de l'explication du marqueur.
const phraseMarqueur = (n: number, recherche: boolean) =>
  recherche
    ? `${n} produit${n > 1 ? 's' : ''} trouvé${n > 1 ? 's' : ''} dans ce labo`
    : `${n} opportunité${n > 1 ? 's' : ''} forte${n > 1 ? 's' : ''} dans ce labo`;

export function LaboPresent({
  id,
  lieu,
  suivi,
  allerA,
  produitOuvert,
  ouvrirProduit,
  masque = false,
  marqueur,
  recherche,
  eteint,
  survol,
  attenue = false,
  onSurvol,
}: {
  id: IdLaboPresent;
  lieu: Lieu;
  suivi: boolean;
  allerA: (l: Lieu) => void;
  produitOuvert: string | null;
  ouvrirProduit: (id: string) => void;
  masque?: boolean;
  marqueur: number;
  recherche: boolean;
  eteint: boolean;
  survol: boolean;
  attenue?: boolean;
  onSurvol: (b: boolean) => void;
}) {
  const actif = lieu === id;
  const ensemble = lieu === 'ensemble' && !suivi;
  const l = labo(id);
  const produits = PRODUITS.filter((p) => p.labo === id && auPoste(p)); // trois établis au plus (données du pipeline)
  // Le survol et le clic ne servent que dans la vue d'ensemble (et pour passer d'un labo à l'autre) : pas pendant un parcours.
  const reactif = !suivi && !actif;
  useCursor(survol && reactif);
  const avecOpportunite = marqueur > 0 && !eteint;
  const etatEffectif = etatLabo({ lieu, suivi, eteint, survol, attenue });
  const groupe = useRef<THREE.Group>(null);
  useTeinte(groupe, etatEffectif, labo(id).couleur);
  useEffect(() => {
    if (!reactif) onSurvol(false);
  }, [reactif]);

  // Pour les contrôles automatiques, en développement seulement : l'état du labo et son rectangle à l'écran.
  const { camera, size } = useThree();
  const coins = useRef<THREE.Vector3[]>([]);
  useFrame(() => {
    if (!import.meta.env.DEV) return;
    if (!coins.current.length)
      for (let i = 0; i < 8; i++) coins.current.push(new THREE.Vector3());
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    coins.current.forEach((c, i) => {
      c.set(
        X_LABO[id] + ((i & 1 ? 1 : -1) * BOITE.l) / 2,
        Y_LABO[id] + BOITE.y + ((i & 2 ? 1 : -1) * BOITE.h) / 2,
        Z_LABOS + BOITE.z + ((i & 4 ? 1 : -1) * BOITE.p) / 2,
      ).project(camera);
      const x = ((c.x + 1) / 2) * size.width,
        y = ((1 - c.y) / 2) * size.height;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    });
    const w = window as unknown as { __labos?: Record<string, unknown> };
    (w.__labos ??= {})[id] = {
      x0,
      y0,
      x1,
      y1,
      visible: !masque,
      etat: etatEffectif,
      survol,
      marqueur: ensemble ? marqueur : 0,
    };
  });

  return (
    <group visible={!masque}>
      <group position={[X_LABO[id], Y_LABO[id], Z_LABOS]}>
        <group ref={groupe}>
          {/* 03/12 : ni étagère murale, ni enseigne au-dessus du labo ; l'emblème est au centre du mur de gauche (Salle.tsx). */}
          <Salle
            couleurMur={l.couleur}
            embleme={l.embleme}
            produits={produitsDu(id)}
          />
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
        </group>
        {/* La zone de survol et de clic : le labo entier. Elle porte seule les événements du labo (R3F ne lance un rayon que
            vers les objets qui ont des gestionnaires) ; les étiquettes HTML n'interceptent jamais la souris. */}
        <mesh
          position={[0, BOITE.y, BOITE.z]}
          visible={false}
          onClick={
            reactif
              ? (e) => {
                  e.stopPropagation();
                  allerA(id);
                }
              : undefined
          }
          onPointerOver={
            reactif
              ? (e) => {
                  e.stopPropagation();
                  onSurvol(true);
                }
              : undefined
          }
          onPointerOut={reactif ? () => onSurvol(false) : undefined}
        >
          <boxGeometry args={[BOITE.l, BOITE.h, BOITE.p]} />
          <meshBasicMaterial />
        </mesh>
        {ensemble && (avecOpportunite || (survol && !eteint)) && (
          <Html
            position={[2.6, 2.5, 2.3]}
            center
            pointerEvents="none"
            zIndexRange={[14, 10]}
            style={{ pointerEvents: 'none' }}
          >
            <div className={`labo-repere${survol ? ' survol' : ''}`}>
              {avecOpportunite && (
                <span
                  className="etiquette-labo"
                  style={{
                    background: recherche ? VERDICT.durable : undefined,
                  }}
                >
                  {marqueur}
                </span>
              )}
              {survol && avecOpportunite && (
                <span className="labo-explication">
                  {phraseMarqueur(marqueur, recherche)}
                </span>
              )}
            </div>
          </Html>
        )}
      </group>
      <Reception position={D.receptionPresent(id)} />
      <Bac
        position={[D.plateauPresent(id).x, Y_LABO[id], D.plateauPresent(id).z]}
        couleur={VERDICT.durable}
        petit
      />
    </group>
  );
}
