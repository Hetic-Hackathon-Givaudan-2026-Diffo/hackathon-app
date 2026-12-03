import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { TENDANCES, type Tendance } from '../donnees/fictives';
import { Embleme } from '../emblemes/Embleme';
import { couleurDeTendance, monde } from '../chaine/programmes';
import { couleurBlouse, DECOR, VERDICT } from '../style/palette';
import { Verre } from '../labo/Verrerie';
import { MOT_VERDICT, nombre } from '../ui/mots';

// Le mur des Juges (revue.md, point 1) : le verdict se rend par tendance, pas par paquet.
// Un dossier par tendance : une éprouvette remplie jusqu'à sa confiance, à la couleur du segment de la tendance (gris pour un buzz),
// bouchée par l'emblème de la tendance. Chaque preuve versée au dossier le fait réagir.
// Le buzz garde ses bulles, pour rester lisible sans la couleur (D13, point 6).

const H_TUBE = 0.62;
const R_TUBE = 0.1;
const Y_PLANCHE = 1.0; // au-dessus de la tête des Juges
const H_RANGEE = 0.86; // deux étagères l'une au-dessus de l'autre
const LARGEUR_UTILE = 6.4; // entre le premier et le dernier dossier d'une étagère, dans la largeur de l'étage
const RECENT = 3.5; // secondes pendant lesquelles un dossier qui vient de recevoir une preuve montre son étiquette

function Dossier({
  t,
  x,
  y,
  etiquette,
}: {
  t: Tendance;
  x: number;
  y: number;
  etiquette: boolean;
}) {
  const groupe = useRef<THREE.Group>(null);
  const bulles = useRef<THREE.Mesh[]>([]);
  const [compte, setCompte] = useState(monde.preuves[t.id] ?? 0);
  const [recent, setRecent] = useState(false);
  const niveau = Math.max(0.08, t.confiance) * (H_TUBE - 0.06);
  const graines = useMemo(
    () =>
      Array.from({ length: t.verdict === 'buzz' ? 6 : 0 }, (_, i) => ({
        dx: Math.cos(i * 2.1) * 0.05,
        dz: Math.sin(i * 2.1) * 0.05,
        v: 0.18 + (i % 3) * 0.06,
        p: i * 0.29,
      })),
    [t.verdict],
  );

  useFrame(({ clock }) => {
    const g = groupe.current;
    if (!g) return;
    // La preuve qui arrive : l'éprouvette sursaute, puis se pose.
    const depuis = monde.temps - (monde.dernierePreuve[t.id] ?? -99);
    const e = Math.exp(-depuis * 5);
    g.scale.set(
      1 + 0.12 * e,
      1 + 0.22 * e * Math.cos(depuis * 18),
      1 + 0.12 * e,
    );
    const n = monde.preuves[t.id] ?? 0;
    if (n !== compte) setCompte(n);
    const r = depuis < RECENT;
    if (r !== recent) setRecent(r);
    bulles.current.forEach((b, i) => {
      const s = graines[i];
      if (!b || !s) return;
      b.position.set(
        s.dx,
        0.04 + ((clock.elapsedTime * s.v + s.p) % 1) * (niveau - 0.06),
        s.dz,
      );
    });
  });

  const couleur = couleurDeTendance(t);
  return (
    <group position={[x, y, 0]}>
      <group ref={groupe}>
        <mesh position={[0, H_TUBE / 2, 0]} castShadow>
          <cylinderGeometry args={[R_TUBE, R_TUBE, H_TUBE, 32, 1, true]} />
          <Verre />
        </mesh>
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[R_TUBE, 32]} />
          <Verre />
        </mesh>
        <mesh position={[0, 0.02 + niveau / 2, 0]}>
          <cylinderGeometry args={[R_TUBE * 0.86, R_TUBE * 0.86, niveau, 28]} />
          <meshStandardMaterial color={couleur} roughness={0.4} />
        </mesh>
        {graines.map((_, i) => (
          <mesh
            key={i}
            ref={(m) => {
              if (m) bulles.current[i] = m;
            }}
          >
            <sphereGeometry args={[0.022, 10, 8]} />
            <meshStandardMaterial
              color="#FFFFFF"
              roughness={0.3}
              transparent
              opacity={0.8}
            />
          </mesh>
        ))}
        {/* le bouchon : l'emblème de la tendance */}
        <group position={[0, H_TUBE - 0.02, 0]} scale={0.27}>
          <Embleme
            spec={t.embleme}
            couleurRepli={couleurBlouse(t.id, t.couleur)}
          />
        </group>
      </group>
      {/* L'étiquette se montre quand le dossier vient de recevoir une preuve : avec dix-sept dossiers, toutes à la fois feraient du bruit. */}
      {etiquette && recent && (
        <Html position={[0, H_TUBE + 0.42, 0]} zIndexRange={[10, 0]}>
          <div key={compte} className={`dossier-mur${compte ? ' vient' : ''}`}>
            <strong>{t.nom}</strong>
            <span
              className="mot-verdict"
              style={{
                color: t.verdict === 'buzz' ? '#B85A12' : VERDICT[t.verdict],
              }}
            >
              {MOT_VERDICT[t.verdict]}, {Math.round(t.confiance * 100)} %
            </span>
            <span className="compte">
              {nombre(compte)} preuve{compte > 1 ? 's' : ''}
            </span>
          </div>
        </Html>
      )}
    </group>
  );
}

export function MurDesDossiers({
  profondeur,
  etiquettes,
}: {
  profondeur: number;
  etiquettes: boolean;
}) {
  // Deux étagères : les tendances du présent et du futur en bas, puis la suite en haut.
  const parRangee = Math.ceil(TENDANCES.length / 2);
  const ecart = Math.min(1.05, LARGEUR_UTILE / Math.max(1, parRangee - 1));
  // Devant le mur du fond de l'étage (repère local de l'étage : le mur est à -profondeur/2).
  const z = -profondeur / 2 + 0.24 + 0.17;
  return (
    <group position={[0, Y_PLANCHE, z]}>
      {[0, 1].map((r) => (
        <RoundedBox
          key={r}
          args={[(parRangee - 1) * ecart + 0.5, 0.07, 0.28]}
          radius={0.03}
          position={[0, r * H_RANGEE - 0.035, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={DECOR.boisFonce} roughness={0.9} />
        </RoundedBox>
      ))}
      {TENDANCES.map((t, i) => {
        const r = Math.floor(i / parRangee);
        const k = i % parRangee;
        const n = r === 0 ? parRangee : TENDANCES.length - parRangee;
        return (
          <Dossier
            key={t.id}
            t={t}
            x={(k - (n - 1) / 2) * ecart}
            y={r * H_RANGEE}
            etiquette={etiquettes}
          />
        );
      })}
    </group>
  );
}
