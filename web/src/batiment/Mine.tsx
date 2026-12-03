import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox, useCursor } from '@react-three/drei';
import * as THREE from 'three';
import { formeDe } from '../donnees/fictives';
import { GEOMETRIES } from '../chaine/formes';
import { hasard, type Monde } from '../chaine/sim';
import * as D from '../chaine/disposition';
import { ENCRE, METIERS, MONO, nuance } from '../style/palette';
import type { Lieu } from './plan';

// La mine des données (v2, retours de l'équipe du 13/11) : une seule source visible, d'où sort toute la donnée.
// Vue en coupe, comme les labos : le massif au fond, la galerie ouverte vers nous. Une veine par source ouverte,
// incrustée des formes de sa source (le code des formes reste : sphère GDELT, cube Wikipédia, cône Google Trends,
// boîte Open Food Facts, journal plié pour la presse, pièce pour la Banque mondiale et la FAO). Au-dessus de chaque
// veine, sa forme en grand, à l'encre : c'est elle qui apprend le code. Les rails sortent par le portail de gauche.

// Retour de Flora (02/12) : la mine est monochrome, dans la couleur de base, et fonce au survol.
const ROCHE = MONO.base;
const ROCHE_SOMBRE = MONO.fonce;
const COLLINE = MONO.clair;
const BOIS = MONO.trait;
const cx = (D.MINE.x0 + D.MINE.x1) / 2;
const largeur = D.MINE.x1 - D.MINE.x0;
const profondeurGalerie = D.MINE.zAvant - D.MINE.zFond;

// Une veine : la roche plus sombre, incrustée des formes de sa source.
function Veine({
  x,
  court,
  graine,
  etiquette,
  f,
}: {
  x: number;
  court: string;
  graine: number;
  etiquette: boolean;
  f: number;
}) {
  const forme = formeDe(court);
  const incrustes = useMemo(() => {
    const r = hasard(graine);
    return Array.from({ length: 9 }, () => ({
      p: [
        x + (r() - 0.5) * 0.8,
        D.SOL + 0.3 + r() * 1.45,
        D.MINE.zFond + 0.1,
      ] as [number, number, number],
      e: 0.15 + r() * 0.1,
      rot: [r() * 3, r() * 3, r() * 3] as [number, number, number],
    }));
  }, [x, graine]);
  return (
    <group>
      <RoundedBox
        args={[1.05, 1.8, 0.1]}
        radius={0.06}
        position={[x, D.SOL + 0.98, D.MINE.zFond + 0.03]}
        receiveShadow
      >
        <meshStandardMaterial color={nuance(ROCHE_SOMBRE, f)} roughness={1} />
      </RoundedBox>
      {incrustes.map((c, i) => (
        <mesh
          key={i}
          geometry={GEOMETRIES[forme]}
          position={c.p}
          rotation={c.rot}
          scale={c.e}
          castShadow
        >
          <meshStandardMaterial color={MONO.clair} roughness={0.85} />
        </mesh>
      ))}
      {/* la forme de la source, en grand, au-dessus de la veine */}
      <mesh
        geometry={GEOMETRIES[forme]}
        position={[x, D.SOL + 2.2, D.MINE.zFond + 0.3]}
        rotation={forme === 'journal' ? [0.5, 0.4, 0] : [0, 0.6, 0]}
        scale={0.34}
        castShadow
      >
        <meshStandardMaterial color={ENCRE} roughness={0.85} />
      </mesh>
      {/* la lampe de la veine */}
      <mesh position={[x, D.SOL + 1.95, D.MINE.zFond + 0.55]}>
        <sphereGeometry args={[0.07, 14, 10]} />
        <meshStandardMaterial
          color={MONO.clair}
          emissive={MONO.clair}
          emissiveIntensity={0.5}
          roughness={0.6}
        />
      </mesh>
      {etiquette && (
        <Html
          position={[x, D.SOL + 2.65, D.MINE.zFond + 0.3]}
          center
          className="nom-chimiste"
          zIndexRange={[10, 0]}
        >
          {court}
        </Html>
      )}
    </group>
  );
}

// Les rails : deux fers sur des traverses, segment par segment.
function Rails() {
  return (
    <group>
      {D.RAILS.slice(1).map((b, i) => {
        const a = D.RAILS[i];
        const l = a.distanceTo(b);
        const angle = Math.atan2(-(b.z - a.z), b.x - a.x);
        const n = Math.max(1, Math.floor(l / 0.34));
        return (
          <group
            key={i}
            position={[(a.x + b.x) / 2, D.SOL, (a.z + b.z) / 2]}
            rotation={[0, angle, 0]}
          >
            {[-0.17, 0.17].map((z) => (
              <mesh key={z} position={[0, 0.06, z]} castShadow receiveShadow>
                <boxGeometry args={[l + 0.08, 0.04, 0.04]} />
                <meshStandardMaterial
                  color={nuance(MONO.trait, -0.15)}
                  roughness={0.6}
                />
              </mesh>
            ))}
            {Array.from({ length: n }, (_, k) => (
              <mesh
                key={k}
                position={[-l / 2 + (k + 0.5) * (l / n), 0.02, 0]}
                receiveShadow
              >
                <boxGeometry args={[0.1, 0.035, 0.5]} />
                <meshStandardMaterial color={BOIS} roughness={0.95} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

// Les wagonnets : un sous chaque donnée qui roule sur les rails (comme les nacelles du monte-charge).
const WAGONS = 24;
export function Wagonnets({ m }: { m: Monde }) {
  const refs = useRef<THREE.Group[]>([]);
  useFrame(() => {
    let i = 0;
    for (const s of m.signaux) {
      if (!s.wagon || i >= WAGONS) continue;
      const g = refs.current[i++];
      if (!g) continue;
      g.visible = true;
      g.position.set(s.pos.x, D.Y_RAIL + 0.08, s.pos.z);
      g.rotation.y = s.cap ?? 0;
    }
    for (; i < WAGONS; i++)
      if (refs.current[i]) refs.current[i].visible = false;
  });
  const rien = () => null;
  const caisse = nuance(METIERS.collecteur, -0.1);
  return (
    <group>
      {Array.from({ length: WAGONS }, (_, i) => (
        <group
          key={i}
          visible={false}
          ref={(g) => {
            if (g) refs.current[i] = g;
          }}
        >
          <mesh position={[0, 0.03, 0]} castShadow raycast={rien}>
            <boxGeometry args={[0.38, 0.04, 0.3]} />
            <meshStandardMaterial color={caisse} roughness={0.9} />
          </mesh>
          {[
            [0.17, 0, 0.04, 0.3],
            [-0.17, 0, 0.04, 0.3],
            [0, 0.13, 0.38, 0.04],
            [0, -0.13, 0.38, 0.04],
          ].map(([x, z, lx, lz], k) => (
            <mesh key={k} position={[x, 0.1, z]} castShadow raycast={rien}>
              <boxGeometry args={[lx, 0.14, lz]} />
              <meshStandardMaterial
                color={nuance(caisse, 0.12)}
                roughness={0.9}
              />
            </mesh>
          ))}
          {[
            [-0.12, -0.16],
            [0.12, -0.16],
            [-0.12, 0.16],
            [0.12, 0.16],
          ].map(([x, z], k) => (
            <mesh
              key={k}
              position={[x, -0.02, z]}
              rotation={[Math.PI / 2, 0, 0]}
              raycast={rien}
            >
              <cylinderGeometry args={[0.05, 0.05, 0.03, 12]} />
              <meshStandardMaterial color={MONO.trait} roughness={0.8} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

export function Mine({
  lieu,
  onClic,
  cartouches = false,
}: {
  lieu: Lieu;
  onClic: () => void;
  cartouches?: boolean;
}) {
  const [survol, setSurvol] = useState(false);
  useCursor(survol && lieu !== 'mine');
  const etiquettes = lieu === 'mine';
  const zPortail = D.PORTAIL.z;
  const zMurs = (D.MINE.zFond + D.MINE.zAvant) / 2;
  const hMur = 2.4;
  const f = survol && lieu !== 'mine' ? MONO.survol : 0;
  const t = (c: string) => nuance(c, f);
  return (
    <group
      onPointerOver={(e) => {
        e.stopPropagation();
        setSurvol(true);
      }}
      onPointerOut={() => setSurvol(false)}
      onClick={(e) => {
        e.stopPropagation();
        if (lieu !== 'mine') onClic();
      }}
    >
      {/* La mine pivotée (02/12) : le décor reste écrit dans son repère d'origine, ce groupe le place (disposition.ts, mondeMine). */}
      <group
        position={[...D.REPERE_MINE.position]}
        rotation={[0, D.ROT_TOUR, 0]}
      >
        <group position={[-D.REPERE_MINE.centre.x, 0, -D.REPERE_MINE.centre.z]}>
          {/* le sol de la galerie */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[cx, D.SOL + 0.005, zMurs]}
            receiveShadow
          >
            <planeGeometry args={[largeur, profondeurGalerie]} />
            <meshStandardMaterial color={t(MONO.clair)} roughness={1} />
          </mesh>
          {/* le massif : le fond de la galerie, et la colline par-dessus */}
          <RoundedBox
            args={[largeur + 0.6, 3.2, 2.4]}
            radius={0.3}
            position={[cx, D.SOL + 1.6, D.MINE.zFond - 1.2]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={t(ROCHE)} roughness={1} />
          </RoundedBox>
          {(
            [
              [-3, 2.9, 2.3, 0.55],
              [0.6, 3.1, 2.8, 0.6],
              [3.6, 2.8, 2.0, 0.5],
            ] as const
          ).map(([dx, y, r, sy], i) => (
            <mesh
              key={i}
              position={[cx + dx, D.SOL + y, D.MINE.zFond - 1.5]}
              scale={[1, sy, 0.75]}
              castShadow
              receiveShadow
            >
              <sphereGeometry args={[r, 32, 20]} />
              <meshStandardMaterial
                color={t(i % 2 ? COLLINE : nuance(COLLINE, -0.05))}
                roughness={1}
              />
            </mesh>
          ))}
          {/* le mur de gauche, percé du portail des rails ; le mur de droite, plein */}
          <RoundedBox
            args={[0.7, hMur, zPortail - 0.55 - D.MINE.zFond]}
            radius={0.15}
            position={[
              D.MINE.x0,
              D.SOL + hMur / 2,
              (D.MINE.zFond + zPortail - 0.55) / 2,
            ]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={t(ROCHE)} roughness={1} />
          </RoundedBox>
          <RoundedBox
            args={[0.7, hMur, D.MINE.zAvant - zPortail - 0.55]}
            radius={0.15}
            position={[
              D.MINE.x0,
              D.SOL + hMur / 2,
              (D.MINE.zAvant + zPortail + 0.55) / 2,
            ]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={t(ROCHE)} roughness={1} />
          </RoundedBox>
          <RoundedBox
            args={[0.7, hMur - 1.3, 1.2]}
            radius={0.12}
            position={[D.MINE.x0, D.SOL + 1.3 + (hMur - 1.3) / 2, zPortail]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={t(ROCHE)} roughness={1} />
          </RoundedBox>
          {/* le boisage du portail */}
          {[-0.52, 0.52].map((dz) => (
            <mesh
              key={dz}
              position={[D.MINE.x0 - 0.38, D.SOL + 0.66, zPortail + dz]}
              castShadow
            >
              <boxGeometry args={[0.14, 1.32, 0.14]} />
              <meshStandardMaterial color={t(BOIS)} roughness={0.95} />
            </mesh>
          ))}
          <mesh
            position={[D.MINE.x0 - 0.38, D.SOL + 1.36, zPortail]}
            castShadow
          >
            <boxGeometry args={[0.16, 0.16, 1.3]} />
            <meshStandardMaterial color={t(BOIS)} roughness={0.95} />
          </mesh>
          <RoundedBox
            args={[0.7, hMur, D.MINE.zAvant - D.MINE.zFond]}
            radius={0.15}
            position={[D.MINE.x1, D.SOL + hMur / 2, zMurs]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={t(ROCHE)} roughness={1} />
          </RoundedBox>
          {/* le boisage de la galerie : des poteaux entre les veines, une poutre au-dessus */}
          {[
            ...D.VEINES.map((b) => b.x - 0.65),
            D.VEINES[D.VEINES.length - 1].x + 0.65,
          ].map((x) => (
            <mesh
              key={x}
              position={[x, D.SOL + 1.2, D.MINE.zFond + 0.18]}
              castShadow
            >
              <boxGeometry args={[0.14, 2.4, 0.14]} />
              <meshStandardMaterial color={t(BOIS)} roughness={0.95} />
            </mesh>
          ))}
          <mesh
            position={[cx - 0.25, D.SOL + 2.42, D.MINE.zFond + 0.18]}
            castShadow
          >
            <boxGeometry args={[largeur - 0.6, 0.16, 0.16]} />
            <meshStandardMaterial color={t(BOIS)} roughness={0.95} />
          </mesh>
          {D.VEINES.map((b, i) => (
            <Veine
              key={b.court}
              x={b.x}
              court={b.court}
              graine={1300 + i * 17}
              etiquette={etiquettes}
              f={f}
            />
          ))}
          {/* la galerie des réseaux sociaux, condamnée */}
          <group position={[D.GALERIE_CONDAMNEE.x, D.SOL, D.MINE.zFond + 0.05]}>
            <RoundedBox
              args={[D.GALERIE_CONDAMNEE.largeur, 1.55, 0.06]}
              radius={0.05}
              position={[0, 0.8, 0]}
            >
              <meshStandardMaterial color={t(MONO.trait)} roughness={1} />
            </RoundedBox>
            {[0.62, -0.62].map((a) => (
              <mesh
                key={a}
                position={[0, 0.8, 0.08]}
                rotation={[0, 0, a]}
                castShadow
              >
                <boxGeometry args={[1.25, 0.14, 0.05]} />
                <meshStandardMaterial color={t(BOIS)} roughness={0.95} />
              </mesh>
            ))}
            {etiquettes && (
              <Html
                position={[0, 2.1, 0.3]}
                center
                className="etiquette-poste"
                zIndexRange={[10, 0]}
              >
                <span className="etiquette-sur">Galerie condamnée</span>
                <strong>Réseaux sociaux non ouverts</strong>
                <span className="etiquette-sur">
                  TikTok, Instagram, Reddit : on n'y creuse pas
                </span>
              </Html>
            )}
          </group>
          {lieu === 'ensemble' && cartouches && (
            <Html
              position={[cx, 0, D.MINE.zAvant + 0.9]}
              className="etiquette-etage centre"
              zIndexRange={[10, 0]}
            >
              <span
                className="pastille"
                style={{ background: METIERS.collecteur }}
              />
              <span>
                <strong>1 · Les signaux</strong>
                <span>12 400 par jour</span>
              </span>
            </Html>
          )}
        </group>
      </group>
      <Rails />
    </group>
  );
}
