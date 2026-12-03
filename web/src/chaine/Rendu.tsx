import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTeinte, type Etat } from '../combinee/scene/teinte';
import { labo, type IdLaboPresent } from '../donnees/fictives';
import { RepereTour } from '../batiment/RepereTour';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox, useCursor } from '@react-three/drei';
import * as THREE from 'three';
import type { Forme } from '../donnees/fictives';
import { FORMES, GEOMETRIES } from './formes';
import {
  Chimiste,
  Collecteur,
  GardeFou,
  Juge,
  Sentinelle,
} from '../personnages/Metiers';
import { METIERS, MONO, nuance } from '../style/palette';
import type { Lieu } from '../batiment/plan';
import type { Annonce, Monde, Ouvrier } from './sim';
import * as D from './disposition';

const MAX = 700; // par forme

// ---------- Les données et les paquets de la chaîne ----------
// Une donnée a la forme de sa source (chaine/formes.ts). Un paquet est une cagette à la couleur de sa tendance,
// puis de son verdict, d'où dépassent les formes des trois données qu'elle contient : chaque donnée garde sa source.
// plafond : on masque ce qui est au-dessus de l'étage visité (les étages du dessus sont soulevés).
export function Signaux({
  m,
  plafond = Infinity,
}: {
  m: Monde;
  plafond?: number;
}) {
  const formes = useRef<Partial<Record<Forme, THREE.InstancedMesh>>>({});
  const outils = useMemo(
    () => ({
      m4: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      e: new THREE.Euler(),
      s: new THREE.Vector3(),
      p: new THREE.Vector3(),
      n: Object.fromEntries(FORMES.map((f) => [f, 0])) as Record<Forme, number>,
    }),
    [],
  );
  useLayoutEffect(() => {
    const blanc = new THREE.Color('#ffffff');
    for (const im of Object.values(formes.current)) {
      if (im) for (let i = 0; i < im.count; i++) im.setColorAt(i, blanc);
    }
  }, []);
  useFrame(() => {
    const ims = formes.current;
    const { m4, q, e, s, n } = outils;
    for (const f of FORMES) n[f] = 0;
    const poser = (
      f: Forme,
      pos: THREE.Vector3,
      echelle: number,
      couleur: THREE.Color,
    ) => {
      const im = ims[f];
      if (!im || n[f] >= MAX) return;
      s.setScalar(echelle);
      m4.compose(pos, q, s);
      im.setMatrixAt(n[f], m4);
      im.setColorAt(n[f], couleur);
      n[f]++;
    };
    for (const sig of m.signaux) {
      if (sig.pos.y > plafond) continue;
      const tourne = !sig.pose && !sig.porteur;
      e.set(
        tourne ? m.temps * 1.1 + sig.spin : 0,
        tourne ? m.temps * 0.8 + sig.spin : sig.spin * 0.2,
        0,
      );
      q.setFromEuler(e);
      const t = sig.taille * Math.min(1, sig.age * 3);
      // 02/12 : toutes les données de la chaîne sont des orbes (plus de forme par source ni de cagette) ;
      // seules les pièces des labos qui ont une forme déclarée la gardent.
      poser(sig.forme ?? 'sphere', sig.pos, t, sig.couleur);
    }
    for (const f of FORMES) {
      const im = ims[f];
      if (!im) continue;
      im.count = n[f];
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  });
  return (
    <group>
      {FORMES.map((f) => (
        <instancedMesh
          key={f}
          ref={(im) => {
            if (im) formes.current[f] = im;
          }}
          args={[GEOMETRIES[f], undefined, MAX]}
          castShadow
          frustumCulled={false}
        >
          <meshStandardMaterial roughness={0.75} />
        </instancedMesh>
      ))}
    </group>
  );
}

// Un chimiste prend la teinte de son labo (02/12) : couleur de base quand le labo est vide, à moitié au survol.
function ChimisteTeinte({ o, etat }: { o: Ouvrier; etat: Etat }) {
  const ref = useRef<THREE.Group>(null);
  useTeinte(
    ref,
    etat,
    o.labo && o.labo !== 'futur' ? labo(o.labo).couleur : undefined,
  );
  return (
    <group ref={ref}>
      <Chimiste labo={o.labo!} pilote={o} />
    </group>
  );
}

// ---------- Les ouvriers, pilotés par la simulation ----------
function Ouvrier3D({
  o,
  m,
  parle: parleDans,
  onClic,
  interactif,
  etat,
}: {
  o: Ouvrier;
  m: Monde;
  parle: (l: Lieu) => boolean;
  onClic: (o: Ouvrier) => void;
  interactif: boolean;
  etat?: Etat;
}) {
  const ref = useRef<THREE.Group>(null);
  const [survol, setSurvol] = useState(false);
  const [annonce, setAnnonce] = useState<Annonce | null>(null);
  const [parle, setParle] = useState(parleDans(o.lieu));
  useCursor(survol);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    g.position.copy(o.pos);
    g.rotation.y = o.rot;
    // La bulle suit la dernière décision, puis s'efface ; une nouvelle décision la remplace.
    const a =
      o.annonce && m.temps - o.annonce.t < o.annonce.duree ? o.annonce : null;
    if (a !== annonce) setAnnonce(a);
    // Un chimiste invité change de lieu en chemin : ses bulles le suivent.
    const p = parleDans(o.lieu);
    if (p !== parle) setParle(p);
  });
  return (
    // En vue d'ensemble, les ouvriers ne captent pas la souris : on survole le labo à travers eux (test du 01/12).
    <group
      ref={ref}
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
              onClic(o);
            }
          : undefined
      }
    >
      {o.metier === 'collecteur' && <Collecteur pilote={o} />}
      {o.metier === 'sentinelle' && <Sentinelle pilote={o} />}
      {o.metier === 'garde-fou' && <GardeFou pilote={o} />}
      {o.metier === 'juge' && <Juge pilote={o} />}
      {o.metier === 'chimiste' && o.labo && (
        <ChimisteTeinte o={o} etat={etat ?? 'plein'} />
      )}
      {parle && annonce && (
        // La bulle ne tourne pas avec l'ouvrier : elle est posée au-dessus de sa tête, face à l'écran.
        <Html
          key={annonce.t}
          position={[0, o.metier === 'chimiste' ? 2.15 : 1.85, 0]}
          center
          className={`bulle bulle-${annonce.ton}`}
          zIndexRange={[15, 11]}
          style={{ animationDuration: `${annonce.duree}s` }}
        >
          {annonce.texte}
        </Html>
      )}
    </group>
  );
}

// parle : les bulles ne s'affichent que dans le lieu visité (en vue d'ensemble, elles feraient du bruit).
export function Ouvriers({
  m,
  cache,
  parle,
  onClic,
  interactif = true,
  etatLabo,
}: {
  m: Monde;
  cache: (l: Lieu) => boolean;
  parle: (l: Lieu) => boolean;
  onClic: (o: Ouvrier) => void;
  interactif?: boolean;
  etatLabo?: (id: IdLaboPresent) => Etat;
}) {
  return (
    <group>
      {m.ouvriers
        .filter((o) => !cache(o.lieu))
        .map((o) => (
          <Ouvrier3D
            key={o.id}
            o={o}
            m={m}
            parle={parle}
            onClic={onClic}
            interactif={interactif}
            etat={o.labo && o.labo !== 'futur' ? etatLabo?.(o.labo) : undefined}
          />
        ))}
    </group>
  );
}

// ---------- Le monte-charge, ses nacelles, et les bacs ----------
// Chaque donnée qui monte est posée sur sa nacelle (avant, des godets tournaient à vide à côté des données).
const NACELLES = 10;
export function MonteCharge({
  m,
  cacheHaut = false,
}: {
  m: Monde;
  cacheHaut?: boolean;
}) {
  const nacelles = useRef<THREE.Group[]>([]);
  const H = D.MC.haut - D.SOL;
  useFrame(() => {
    let i = 0;
    for (const s of m.signaux) {
      if (!s.nacelle || i >= NACELLES) continue;
      const g = nacelles.current[i++];
      if (!g) continue;
      g.visible = true;
      g.position.set(s.pos.x, s.pos.y - s.taille / 2 - 0.05, s.pos.z);
    }
    for (; i < NACELLES; i++)
      if (nacelles.current[i]) nacelles.current[i].visible = false;
  });
  const rien = () => null;
  return (
    <group>
      <RepereTour>
        {[-0.32, 0.32].map((dx) => (
          <RoundedBox
            key={dx}
            args={[0.14, H + 0.4, 0.14]}
            radius={0.03}
            position={[D.MC.x + dx, D.SOL + (H + 0.4) / 2, D.MC.z]}
            castShadow
          >
            <meshStandardMaterial color={MONO.trait} roughness={0.85} />
          </RoundedBox>
        ))}
        <RoundedBox
          args={[D.MC.x - D.BAC_S.x + 0.9, 0.12, 0.5]}
          radius={0.03}
          position={[
            (D.MC.x + D.BAC_S.x) / 2,
            D.MC.haut + 0.25,
            (D.MC.z + D.BAC_S.z) / 2,
          ]}
          castShadow
        >
          <meshStandardMaterial color={MONO.trait} roughness={0.85} />
        </RoundedBox>
        <Bac
          position={[D.BAC_MC.x, D.SOL, D.BAC_MC.z]}
          couleur={METIERS.collecteur}
        />
        {!cacheHaut && (
          <Bac
            position={[D.BAC_S.x, D.S.y, D.BAC_S.z]}
            couleur={METIERS.sentinelle}
          />
        )}
        <Bac
          position={[D.ENTREE_J.x, D.J.y, D.ENTREE_J.z]}
          couleur={METIERS.juge}
          petit
        />
      </RepereTour>
      {/* les nacelles suivent les données, dans le repère du monde */}
      {Array.from({ length: NACELLES }, (_, i) => (
        <group
          key={i}
          visible={false}
          ref={(g) => {
            if (g) nacelles.current[i] = g;
          }}
        >
          <mesh castShadow raycast={rien}>
            <boxGeometry args={[0.36, 0.06, 0.36]} />
            <meshStandardMaterial color={METIERS.collecteur} roughness={0.9} />
          </mesh>
          {[-1, 1].map((c) => (
            <mesh
              key={c}
              position={[c * 0.17, 0.07, 0]}
              castShadow
              raycast={rien}
            >
              <boxGeometry args={[0.03, 0.14, 0.36]} />
              <meshStandardMaterial
                color={nuance(METIERS.collecteur, -0.15)}
                roughness={0.9}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

export function Bac({
  position,
  couleur,
  petit = false,
}: {
  position: [number, number, number];
  couleur: string;
  petit?: boolean;
}) {
  const l = petit ? 0.7 : 0.9;
  const c = nuance(couleur, 0.15);
  return (
    <group position={position}>
      <RoundedBox
        args={[l, 0.06, l]}
        radius={0.02}
        position={[0, 0.03, 0]}
        receiveShadow
      >
        <meshStandardMaterial color={c} roughness={0.95} />
      </RoundedBox>
      {[
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ].map(([sx, sz]) => (
        <RoundedBox
          key={`${sx}${sz}`}
          args={[sx ? 0.06 : l, 0.22, sz ? 0.06 : l]}
          radius={0.02}
          position={[(sx * l) / 2, 0.11, (sz * l) / 2]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={c} roughness={0.95} />
        </RoundedBox>
      ))}
    </group>
  );
}

// Un tuyau de verre le long d'une courbe.
export function Tuyau({
  courbe,
  rayon = 0.16,
}: {
  courbe: THREE.Curve<THREE.Vector3>;
  rayon?: number;
}) {
  const geo = useMemo(
    () => new THREE.TubeGeometry(courbe, 48, rayon, 16, false),
    [courbe, rayon],
  );
  return (
    <mesh geometry={geo}>
      <meshPhysicalMaterial
        color="#EEF7FF"
        roughness={0.1}
        clearcoat={1}
        transparent
        opacity={0.22}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
