import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Familles d'emblèmes fabriquées par le code : une famille couvre beaucoup de tendances
// (agrumes, litchi, fruits ronds…) en changeant seulement ses réglages.

export function FruitRond({
  couleur,
  picots = 0,
  feuille = false,
  aplati = 1,
}: {
  couleur: string;
  picots?: number;
  feuille?: boolean;
  aplati?: number;
}) {
  const geometrie = useMemo(() => {
    let g: THREE.BufferGeometry = new THREE.SphereGeometry(0.5, 72, 48);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const bosse = Math.abs(
        Math.sin(v.x * 23) * Math.sin(v.y * 23) * Math.sin(v.z * 23),
      );
      const r = 0.5 * (1 + picots * 0.07 * bosse);
      p.setXYZ(i, v.x * r, v.y * r * aplati, v.z * r);
    }
    g.computeVertexNormals();
    return g;
  }, [picots, aplati]);

  const hauteur = aplati;
  return (
    <group>
      <mesh
        geometry={geometrie}
        position={[0, hauteur / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={couleur} roughness={0.85} />
      </mesh>
      <mesh position={[0, hauteur + 0.04, 0]} castShadow>
        <cylinderGeometry args={[0.025, 0.035, 0.12, 12]} />
        <meshStandardMaterial color="#6B4E37" roughness={0.9} />
      </mesh>
      {feuille && (
        <mesh
          position={[0.13, hauteur + 0.07, 0]}
          rotation={[0.2, 0, -0.9]}
          scale={[0.09, 0.2, 0.035]}
          castShadow
        >
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial color="#6E9B45" roughness={0.85} />
        </mesh>
      )}
    </group>
  );
}

// ---------- Familles ajoutées le 12/11 au soir (usine agrandie) : fleurs, herbes, produits laitiers, boissons, confiserie ----------
// Même contrat que les autres : environ 1 de haut, posé sur sa base, centré ; matières mates.

function Mat({
  couleur,
  rugosite = 0.85,
}: {
  couleur: string;
  rugosite?: number;
}) {
  return <meshStandardMaterial color={couleur} roughness={rugosite} />;
}

// Une fleur ouverte, tournée vers l'avant, sur une courte tige : hibiscus, fleur de sureau, fleur d'oranger…
export function Fleur({
  couleur,
  coeur = '#F1D27A',
  petales = 5,
}: {
  couleur: string;
  coeur?: string;
  petales?: number;
}) {
  const n = Math.max(4, Math.min(8, Math.round(petales)));
  return (
    <group>
      <mesh position={[0, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.045, 0.4, 10]} />
        <Mat couleur="#5E8A42" />
      </mesh>
      <group position={[0, 0.62, 0]} rotation={[-0.55, 0, 0]}>
        {Array.from({ length: n }, (_, i) => {
          const a = (i / n) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0]}
              rotation={[0, 0, a]}
              scale={[0.2, 0.12, 0.05]}
              castShadow
            >
              <sphereGeometry args={[1, 20, 12]} />
              <Mat couleur={couleur} />
            </mesh>
          );
        })}
        <mesh position={[0, 0, 0.04]} castShadow>
          <sphereGeometry args={[0.1, 16, 12]} />
          <Mat couleur={coeur} />
        </mesh>
      </group>
    </group>
  );
}

// Une touffe de longues feuilles, en éventail : pandan, citronnelle, menthe…
export function Feuilles({
  couleur,
  nombre = 5,
}: {
  couleur: string;
  nombre?: number;
}) {
  const n = Math.max(3, Math.min(7, Math.round(nombre)));
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const a = (i / (n - 1) - 0.5) * 1.1;
        return (
          <group key={i} rotation={[0, (i - (n - 1) / 2) * 0.35, a]}>
            <mesh position={[0, 0.45, 0]} scale={[0.07, 0.48, 0.02]} castShadow>
              <sphereGeometry args={[1, 12, 16]} />
              <Mat couleur={i % 2 ? nuancer(couleur, 0.12) : couleur} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

// Un pot avec son couvercle : skyr, yaourt, miso, caramel…
export function Pot({
  couleur,
  couvercle = '#6B4E37',
}: {
  couleur: string;
  couvercle?: string;
}) {
  return (
    <group>
      <mesh position={[0, 0.3, 0]} castShadow>
        <cylinderGeometry args={[0.36, 0.3, 0.6, 32]} />
        <Mat couleur={couleur} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.345, 0.315, 0.2, 32, 1, true]} />
        <Mat couleur="#F7F1E6" />
      </mesh>
      <mesh position={[0, 0.66, 0]} castShadow>
        <cylinderGeometry args={[0.39, 0.39, 0.12, 32]} />
        <Mat couleur={couvercle} />
      </mesh>
      <mesh position={[0, 0.76, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.1, 0.08, 16]} />
        <Mat couleur={couvercle} />
      </mesh>
    </group>
  );
}

// Une tasse sur sa soucoupe, avec ce qu'elle contient sur le dessus : café, thé, chocolat…
export function Tasse({
  couleur,
  dessus = '#E9D8BF',
}: {
  couleur: string;
  dessus?: string;
}) {
  return (
    <group>
      <mesh position={[0, 0.03, 0]} castShadow>
        <cylinderGeometry args={[0.46, 0.4, 0.06, 32]} />
        <Mat couleur="#F4EEE4" />
      </mesh>
      <mesh position={[0, 0.34, 0]} castShadow>
        <cylinderGeometry args={[0.33, 0.25, 0.56, 32]} />
        <Mat couleur={couleur} />
      </mesh>
      <mesh position={[0, 0.61, 0]} scale={[1, 0.4, 1]} castShadow>
        <sphereGeometry args={[0.31, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <Mat couleur={dessus} />
      </mesh>
      <mesh
        position={[0.34, 0.36, 0]}
        rotation={[0, 0, Math.PI / 2]}
        castShadow
      >
        <torusGeometry args={[0.12, 0.035, 10, 20, Math.PI]} />
        <Mat couleur={couleur} />
      </mesh>
    </group>
  );
}

// Un bonbon dans son papillote : confiseries.
export function Bonbon({
  couleur,
  rayure = '#FFFFFF',
}: {
  couleur: string;
  rayure?: string;
}) {
  return (
    <group position={[0, 0.34, 0]} rotation={[0, 0, 0.35]}>
      <mesh castShadow>
        <sphereGeometry args={[0.28, 24, 18]} />
        <Mat couleur={couleur} />
      </mesh>
      {[-0.12, 0, 0.12].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry
            args={[Math.sqrt(0.28 * 0.28 - x * x) + 0.005, 0.025, 8, 32]}
          />
          <Mat couleur={rayure} />
        </mesh>
      ))}
      {[-1, 1].map((c) => (
        <mesh
          key={c}
          position={[c * 0.38, 0, 0]}
          rotation={[0, 0, (c * Math.PI) / 2]}
          castShadow
        >
          <coneGeometry args={[0.16, 0.24, 16]} />
          <Mat couleur={nuancer(couleur, 0.25)} />
        </mesh>
      ))}
    </group>
  );
}

// ---------- Familles ajoutées le 13/11 (emblemes.md, « À écrire ») : graines, fruits à coque, bouteilles, baies,
// bâtons et gousses, fruits en rondelle. Même contrat : environ 1 de haut, posé sur sa base, centré ; matières mates. ----------

// Un grain debout : café (avec son sillon), fève de cacao, gousse de cardamome. allonge : 1 rond, 2,2 très allongé.
export function Graine({
  couleur,
  allonge = 1.3,
  fente = false,
}: {
  couleur: string;
  allonge?: number;
  fente?: boolean;
}) {
  const a = Math.max(1, Math.min(2.2, allonge));
  const rx = 0.5 / a + 0.08;
  return (
    <group>
      <mesh position={[0, 0.5, 0]} scale={[rx, 0.5, rx * 0.8]} castShadow>
        <sphereGeometry args={[1, 32, 24]} />
        <Mat couleur={couleur} />
      </mesh>
      {fente && (
        <mesh position={[0, 0.5, rx * 0.8 - 0.015]} scale={[0.035, 0.36, 0.03]}>
          <sphereGeometry args={[1, 12, 12]} />
          <Mat couleur={nuancer(couleur, -0.45)} />
        </mesh>
      )}
    </group>
  );
}

// Un fruit à coque : amande (pointue), noisette (ronde, avec sa collerette), noix…
const PROFIL_POINTU: [number, number][] = [
  [0, 0],
  [0.26, 0.04],
  [0.38, 0.22],
  [0.37, 0.46],
  [0.27, 0.72],
  [0.12, 0.92],
  [0, 1],
];
const PROFIL_ROND: [number, number][] = [
  [0, 0],
  [0.3, 0.04],
  [0.45, 0.28],
  [0.46, 0.52],
  [0.36, 0.78],
  [0.14, 0.95],
  [0, 1],
];
export function Coque({
  couleur,
  pointe = false,
  chapeau = false,
}: {
  couleur: string;
  pointe?: boolean;
  chapeau?: boolean;
}) {
  const corps = useMemo(
    () =>
      new THREE.LatheGeometry(
        (pointe ? PROFIL_POINTU : PROFIL_ROND).map(
          ([x, y]) => new THREE.Vector2(x, y),
        ),
        40,
      ),
    [pointe],
  );
  const coupe = useMemo(
    () =>
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.34, 0.02],
          [0.48, 0.16],
          [0.5, 0.34],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        40,
      ),
    [],
  );
  return (
    <group>
      <mesh geometry={corps} castShadow>
        <Mat couleur={couleur} />
      </mesh>
      {chapeau && (
        <mesh geometry={coupe} position={[0, -0.01, 0]} castShadow>
          <meshStandardMaterial
            color={nuancer(couleur, 0.35)}
            roughness={0.9}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}

// Une bouteille : kombucha, limonade, sirop, jus. Le liquide se voit à travers le verre (rendu mat), une étiquette, un bouchon.
export function Bouteille({
  liquide,
  etiquette = '#F4EEE4',
  bouchon = '#3A3633',
}: {
  liquide: string;
  etiquette?: string;
  bouchon?: string;
}) {
  return (
    <group>
      <mesh position={[0, 0.3, 0]} castShadow>
        <cylinderGeometry args={[0.27, 0.27, 0.6, 32]} />
        <Mat couleur={liquide} />
      </mesh>
      <mesh position={[0, 0.66, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.27, 0.16, 32]} />
        <Mat couleur={liquide} />
      </mesh>
      <mesh position={[0, 0.8, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.1, 0.14, 24]} />
        <Mat couleur={nuancer(liquide, 0.2)} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.275, 0.275, 0.26, 32, 1, true]} />
        <Mat couleur={etiquette} />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.12, 0.12, 24]} />
        <Mat couleur={bouchon} />
      </mesh>
    </group>
  );
}

// Des petits fruits : en grappe sur une tige (raisin, groseille) ou en petit tas (framboise, myrtille).
export function Baies({
  couleur,
  nombre = 6,
  grappe = false,
}: {
  couleur: string;
  nombre?: number;
  grappe?: boolean;
}) {
  const n = Math.max(3, Math.min(9, Math.round(nombre)));
  const places = useMemo(() => {
    const p: [number, number, number][] = [];
    if (grappe) {
      // de haut en bas, des rangées qui rétrécissent
      const rangees = n <= 4 ? [2, 1, 1] : n <= 6 ? [3, 2, 1] : [4, 3, 2];
      let reste = n,
        y = 0.72;
      for (const k of rangees) {
        const m = Math.min(k, reste);
        for (let i = 0; i < m; i++)
          p.push([(i - (m - 1) / 2) * 0.27, y, (i % 2) * 0.08]);
        reste -= m;
        y -= 0.22;
        if (!reste) break;
      }
    } else {
      const bas = Math.min(n, 4);
      for (let i = 0; i < bas; i++) {
        const a = (i / bas) * Math.PI * 2;
        p.push([Math.cos(a) * 0.22, 0.17, Math.sin(a) * 0.22]);
      }
      for (let i = bas; i < n; i++) {
        const a = (i / (n - bas)) * Math.PI * 2 + 0.5;
        p.push([Math.cos(a) * 0.1, 0.42 + (i - bas) * 0.06, Math.sin(a) * 0.1]);
      }
    }
    return p;
  }, [n, grappe]);
  return (
    <group>
      {grappe && (
        <mesh position={[0, 0.88, 0]} castShadow>
          <cylinderGeometry args={[0.025, 0.03, 0.22, 8]} />
          <Mat couleur="#6B4E37" />
        </mesh>
      )}
      {places.map((q, i) => (
        <mesh key={i} position={q} castShadow>
          <sphereGeometry args={[0.17, 20, 14]} />
          <Mat couleur={i % 3 === 1 ? nuancer(couleur, -0.12) : couleur} />
        </mesh>
      ))}
    </group>
  );
}

// Des bâtons : cannelle (roulée), vanille (fine et sombre), réglisse, citronnelle. Liés par un ruban s'ils sont plusieurs.
export function Baton({
  couleur,
  nombre = 2,
  roule = false,
}: {
  couleur: string;
  nombre?: number;
  roule?: boolean;
}) {
  const n = Math.max(1, Math.min(3, Math.round(nombre)));
  const r = roule ? 0.09 : 0.05;
  return (
    <group>
      {Array.from({ length: n }, (_, i) => (
        <group
          key={i}
          position={[(i - (n - 1) / 2) * 0.16, 0.48, 0]}
          rotation={[0, i * 0.8, (i - (n - 1) / 2) * 0.12]}
        >
          {roule ? (
            <>
              <mesh castShadow>
                <cylinderGeometry
                  args={[r, r, 0.95, 20, 1, true, 0.4, Math.PI * 1.7]}
                />
                <meshStandardMaterial
                  color={couleur}
                  roughness={0.9}
                  side={THREE.DoubleSide}
                />
              </mesh>
              <mesh>
                <cylinderGeometry
                  args={[
                    r * 0.6,
                    r * 0.6,
                    0.95,
                    16,
                    1,
                    true,
                    2.4,
                    Math.PI * 1.4,
                  ]}
                />
                <meshStandardMaterial
                  color={nuancer(couleur, -0.15)}
                  roughness={0.9}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </>
          ) : (
            <mesh castShadow>
              <capsuleGeometry args={[r, 0.85, 6, 12]} />
              <Mat couleur={couleur} />
            </mesh>
          )}
        </group>
      ))}
      {n > 1 && (
        <mesh
          position={[0, 0.48, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[1, 0.7, 1]}
        >
          <torusGeometry args={[0.07 * n + 0.08, 0.025, 8, 28]} />
          <Mat couleur="#C9A46A" />
        </mesh>
      )}
    </group>
  );
}

// Un fruit en rondelle, debout face à nous : citron, orange, pamplemousse, kiwi. Écorce, chair, quartiers.
export function Tranche({
  chair,
  ecorce,
  quartiers = 8,
}: {
  chair: string;
  ecorce: string;
  quartiers?: number;
}) {
  const n = Math.max(6, Math.min(12, Math.round(quartiers)));
  return (
    <group position={[0, 0.5, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.48, 0.48, 0.14, 40]} />
        <Mat couleur={ecorce} />
      </mesh>
      <mesh position={[0, 0, 0.072]}>
        <circleGeometry args={[0.42, 40]} />
        <Mat couleur={chair} />
      </mesh>
      {Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return (
          <mesh
            key={i}
            position={[Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.076]}
            rotation={[0, 0, a]}
          >
            <planeGeometry args={[0.4, 0.022]} />
            <Mat couleur={nuancer(chair, 0.45)} />
          </mesh>
        );
      })}
      <mesh position={[0, 0, 0.078]}>
        <circleGeometry args={[0.05, 16]} />
        <Mat couleur={nuancer(chair, 0.45)} />
      </mesh>
    </group>
  );
}

function nuancer(hexa: string, f: number) {
  const c = new THREE.Color(hexa);
  c.lerp(new THREE.Color(f > 0 ? '#ffffff' : '#000000'), Math.abs(f));
  return `#${c.getHexString()}`;
}
