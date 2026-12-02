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
import { Poste } from '../../labo/Poste';
import { Salle } from '../../labo/Salle';
import { Bac } from '../../chaine/Rendu';
import * as D from '../../chaine/disposition';
import { VERDICT } from '../../style/palette';
import { Enseigne } from '../../batiment/Labos';
import { EMPLACEMENTS, X_LABO, type Lieu } from '../../batiment/plan';

// Copie pour la combinée (refonte du 01/12, vague 2 : C11 à C13) de src/batiment/Labos.tsx. Trois changements :
// - la couleur du labo a trois états (grisé : rien à développer ; pastel : une opportunité ; pleine : le labo survolé),
//   appliqués à tout ce que le labo porte, avec une transition douce ;
// - une boîte invisible couvre le labo entier et porte seule le survol et le clic ; les étiquettes HTML n'interceptent rien ;
// - le marqueur est une mini-étiquette verte (le code visuel de l'étiquette de score des produits) qui porte le nombre
//   de produits à 75 ou plus, et le titre du labo s'affiche juste au-dessus.

type Etat = 'gris' | 'pastel' | 'plein';
// Pour chaque état : la part de saturation gardée, et la part d'éclaircissement vers le blanc.
const ETATS: Record<Etat, { sat: number; clair: number }> = {
  gris: { sat: 0, clair: 0.05 },
  pastel: { sat: 0.72, clair: 0.2 },
  plein: { sat: 1, clair: 0 },
};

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
const BOITE = { l: 7.6, h: 4.4, p: 6.0, y: 2.2, z: -0.4 };

type Teinte = {
  m: THREE.MeshStandardMaterial;
  h: number;
  s: number;
  l: number;
};

// Le groupe d'un labo : à chaque image, ses matières glissent vers l'état voulu (couleur d'origine mémorisée une fois).
// Chaque matière est clonée à la première lecture : aucune n'est partagée avec un autre labo.
function useTeinte(groupe: React.RefObject<THREE.Group | null>, etat: Etat) {
  const teintes = useRef<Teinte[]>([]);
  const niveau = useRef({
    sat: ETATS[etat].sat,
    clair: ETATS[etat].clair,
    pret: false,
  });
  const hsl = useRef({ h: 0, s: 0, l: 0 });
  const appliquer = () => {
    const { sat, clair } = niveau.current;
    for (const t of teintes.current) {
      const l = t.l + (1 - t.l) * clair;
      t.m.color.setHSL(t.h, t.s * sat, l);
    }
  };
  const collecter = (g: THREE.Group) => {
    const connue = (m: THREE.Material) =>
      teintes.current.some((t) => t.m === m);
    const lire = (m: THREE.Material) => {
      if (connue(m) || !(m as THREE.MeshStandardMaterial).color) return m;
      const c = m.clone() as THREE.MeshStandardMaterial;
      c.color.getHSL(hsl.current);
      teintes.current.push({
        m: c,
        h: hsl.current.h,
        s: hsl.current.s,
        l: hsl.current.l,
      });
      return c;
    };
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(lire)
        : lire(mesh.material);
    });
  };
  const frames = useRef(0);
  useFrame((_, dt) => {
    const g = groupe.current;
    if (!g) return;
    // les enfants se montent en plusieurs images : on relit la liste des matières pendant la première seconde
    if (frames.current < 60 && frames.current++ % 10 === 0) {
      collecter(g);
      appliquer();
    }
    const cible = ETATS[etat];
    const n = niveau.current;
    const ds = cible.sat - n.sat,
      dc = cible.clair - n.clair;
    if (Math.abs(ds) < 0.002 && Math.abs(dc) < 0.002) {
      if (ds !== 0 || dc !== 0) {
        n.sat = cible.sat;
        n.clair = cible.clair;
        appliquer();
      }
      return;
    }
    const k = 1 - Math.exp(-dt * 9);
    n.sat += ds * k;
    n.clair += dc * k;
    appliquer();
  });
  return niveau;
}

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
  const etat: Etat =
    survol && reactif && !eteint
      ? 'plein'
      : avecOpportunite
        ? 'pastel'
        : 'gris';
  // Hors vue d'ensemble (un labo ouvert, un parcours), les labos gardent leur couleur : l'état ne vaut que pour la vue d'ensemble.
  const etatEffectif: Etat = lieu === 'ensemble' && !suivi ? etat : 'plein';
  const groupe = useRef<THREE.Group>(null);
  useTeinte(groupe, etatEffectif);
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
        BOITE.y + ((i & 2 ? 1 : -1) * BOITE.h) / 2,
        BOITE.z + ((i & 4 ? 1 : -1) * BOITE.p) / 2,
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
      etat,
      survol,
      marqueur: ensemble ? marqueur : 0,
    };
  });

  return (
    <group visible={!masque}>
      <group position={[X_LABO[id], 0, 0]}>
        <group ref={groupe}>
          <Salle etagereMurale couleurMur={l.couleur} />
          <Enseigne labo={id} position={[-0.7, 3.12, -2.92]} />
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
            position={[0, 3.9, -1.8]}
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
              {survol && <span className="labo-titre">{l.titre}</span>}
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
        position={[D.plateauPresent(id).x, 0, D.plateauPresent(id).z]}
        couleur={VERDICT.durable}
        petit
      />
    </group>
  );
}
