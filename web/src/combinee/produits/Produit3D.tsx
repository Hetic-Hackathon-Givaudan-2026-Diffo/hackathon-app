import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  EquirectangularReflectionMapping,
  MathUtils,
  QuadraticBezierCurve,
  SRGBColorSpace,
  Vector2,
  type Group,
  type Texture,
} from 'three';
import { labo, type Pack, type Produit } from '../../donnees/fictives';
import { COULEUR_PALIER, palier } from '../../donnees/opportunites';

// L'objet 3D d'un produit (C19, C20) : un objet générique par segment, à la couleur du labo, dans le style « jouet »
// mat et arrondi du prototype, avec l'étiquette du score collée dessus.
// Composant PUR : un <group> sans <Canvas>, sans lumière, sans caméra. Il se pose dans n'importe quelle scène :
// l'étagère de l'interface (vague 3), la vue labo, la fenêtre produit. L'objet repose sur y = 0, centré en x et z,
// et mesure environ 1 unité de haut (la boîte de pâtisserie est plus basse, comme dans la vie).
//
// Usage : <Produit3D produit={p} echelle={1.2} survol={estSurvole} />

const CREME = '#FBF5EC';
const FEUILLE = '#E6E3DC'; // l'opercule du pot
const ENCRE = '#14201E';

function fonce(hexa: string, f: number) {
  return new Color(hexa).multiplyScalar(1 - f);
}

// ---------- L'étiquette du score : une CanvasTexture dessinée avec Familjen Grotesk ----------
// La police est servie par le projet (@fontsource, importée par la page) : aucune requête extérieure.
// On attend qu'elle soit chargée avant de dessiner, sinon le chiffre serait en police de secours.
let policePrete = false;
let promessePolice: Promise<void> | null = null;
function chargerPolice(): Promise<void> {
  if (!promessePolice) {
    promessePolice = (
      typeof document === 'undefined'
        ? Promise.resolve([])
        : document.fonts.load('700 64px "Familjen Grotesk"', '0123456789')
    )
      .catch(() => [])
      .then(() => {
        policePrete = true;
      });
  }
  return promessePolice;
}
function usePolice() {
  const [pret, setPret] = useState(policePrete);
  useEffect(() => {
    if (!pret) {
      let vivant = true;
      chargerPolice().then(() => vivant && setPret(true));
      return () => {
        vivant = false;
      };
    }
  }, [pret]);
  return pret;
}

const PX_PAR_UNITE = 640; // la résolution de la texture : de quoi rester net quand l'objet est grand (fenêtre produit)

function dessiner(
  texte: string,
  fond: string,
  encre: string,
  l: number,
  h: number,
) {
  const toile = document.createElement('canvas');
  toile.width = l;
  toile.height = h;
  const c = toile.getContext('2d')!;
  c.fillStyle = fond;
  c.fillRect(0, 0, l, h);
  // Un filet intérieur discret : le bandeau se lit comme une étiquette collée.
  c.strokeStyle =
    encre === ENCRE ? 'rgba(20,32,30,0.28)' : 'rgba(255,255,255,0.55)';
  c.lineWidth = Math.max(3, h * 0.035);
  c.strokeRect(
    c.lineWidth * 1.6,
    c.lineWidth * 1.6,
    l - c.lineWidth * 3.2,
    h - c.lineWidth * 3.2,
  );
  let taille = h * 0.74;
  const police = (t: number) =>
    `700 ${t}px "Familjen Grotesk", system-ui, sans-serif`;
  c.font = police(taille);
  const mesure = c.measureText(texte).width;
  if (mesure > l * 0.8) {
    taille *= (l * 0.8) / mesure;
    c.font = police(taille);
  }
  c.fillStyle = encre;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(texte, l / 2, h * 0.54);
  const t = new CanvasTexture(toile);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

type Bandeau = { y: number; h: number; w: number } & (
  { plan: number } | { rBas: number; rHaut: number }
);

// Le bandeau du score : à plat sur une face (`plan` = profondeur de la face) ou enroulé sur un corps rond
// (rayons en bas et en haut, pour suivre un pot qui s'évase).
// Sans score (null : les miniatures décoratives des labos, 03/12), pas d'étiquette.
function EtiquetteScore({ score, b }: { score: number | null; b: Bandeau }) {
  return score === null ? null : <Bandeau3D score={score} b={b} />;
}
function Bandeau3D({ score, b }: { score: number; b: Bandeau }) {
  const pret = usePolice();
  const ton = palier(score).ton;
  const l = Math.round(b.w * PX_PAR_UNITE);
  const h = Math.round(b.h * PX_PAR_UNITE);
  const texture = useMemo(
    () =>
      pret || typeof document !== 'undefined'
        ? dessiner(
            String(score),
            COULEUR_PALIER[ton],
            ton === 'faible' ? ENCRE : '#FFFFFF',
            l,
            h,
          )
        : null,
    [pret, score, ton, l, h],
  );
  useEffect(() => () => texture?.dispose(), [texture]);
  const matiere = (
    <meshBasicMaterial
      map={texture}
      toneMapped={false}
      side={DoubleSide}
      polygonOffset
      polygonOffsetFactor={-2}
    />
  );
  if ('plan' in b) {
    return (
      <mesh position={[0, b.y, b.plan]}>
        <planeGeometry args={[b.w, b.h]} />
        {matiere}
      </mesh>
    );
  }
  const angle = b.w / ((b.rBas + b.rHaut) / 2);
  return (
    <mesh position={[0, b.y, 0]}>
      <cylinderGeometry
        args={[b.rHaut, b.rBas, b.h, 40, 1, true, -angle / 2, angle]}
      />
      {matiere}
    </mesh>
  );
}

// ---------- Les pièces ----------
const arc = (
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  n = 6,
) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return new Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a));
  });
const bez = (
  p0: [number, number],
  c: [number, number],
  p1: [number, number],
  n = 10,
) =>
  new QuadraticBezierCurve(
    new Vector2(...p0),
    new Vector2(...c),
    new Vector2(...p1),
  ).getPoints(n);
const V = (x: number, y: number) => new Vector2(x, y);

// ---------- Les matières (03/12) : mat par défaut, et de légers effets de métal, de verre et de vernis ----------
// L'étagère et la fenêtre produit n'ont pas d'environnement de reflets : chaque matière brillante reçoit le sien, un
// petit studio peint (ciel clair, sol sombre, deux boîtes à lumière), le même dans toutes les scènes.
let studio: Texture | null = null;
function reflets() {
  if (studio) return studio;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(0.5, '#D9D4CC');
  g.addColorStop(1, '#5F5A55');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#FFFFFF';
  x.fillRect(36, 18, 34, 46);
  x.fillRect(150, 26, 56, 22);
  studio = new CanvasTexture(c);
  studio.mapping = EquirectangularReflectionMapping;
  studio.colorSpace = SRGBColorSpace;
  return studio;
}

function Mat({ c, r = 0.85 }: { c: Color | string; r?: number }) {
  return <meshStandardMaterial color={c} roughness={r} />;
}
function Metal({ c, r = 0.32 }: { c: Color | string; r?: number }) {
  return (
    <meshStandardMaterial
      color={c}
      roughness={r}
      metalness={0.75}
      envMap={reflets()}
    />
  );
}
function Vernis({ c, r = 0.45 }: { c: Color | string; r?: number }) {
  return (
    <meshPhysicalMaterial
      color={c}
      roughness={r}
      clearcoat={1}
      clearcoatRoughness={0.15}
      envMap={reflets()}
      envMapIntensity={0.6}
    />
  );
}
function Verre() {
  return (
    <meshPhysicalMaterial
      color="#F2F8FF"
      roughness={0.05}
      transparent
      opacity={0.3}
      depthWrite={false}
      side={DoubleSide}
      envMap={reflets()}
      envMapIntensity={1.4}
    />
  );
}

function Tour({
  profil,
  children,
  ombre = true,
}: {
  profil: Vector2[];
  children: ReactNode;
  ombre?: boolean;
}) {
  return (
    <mesh castShadow={ombre}>
      <latheGeometry args={[profil, 64]} />
      {children}
    </mesh>
  );
}

// Un cylindre strié (caissette de cupcake, couvercle de bocal, bouchon) : le rayon ondule autour de l'axe.
function CylindreStrie({
  r,
  rBas = r,
  h,
  y,
  nb,
  amp = 0.045,
  children,
}: {
  r: number;
  rBas?: number;
  h: number;
  y: number;
  nb: number;
  amp?: number;
  children: ReactNode;
}) {
  const g = useMemo(() => {
    const g = new CylinderGeometry(r, rBas, h, 96, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i);
      const f = 1 + amp * Math.cos(nb * Math.atan2(x, z));
      p.setXYZ(i, x * f, p.getY(i), z * f);
    }
    g.computeVertexNormals();
    return g;
  }, [r, rBas, h, nb, amp]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} position={[0, y, 0]} castShadow>
      {children}
    </mesh>
  );
}

// Un sachet gonflé : une boîte dont l'épaisseur retombe vers les bords (pincés comme une soudure).
// `mini` garde une épaisseur aux bords (un sac à soufflets) ; `fondPlat` laisse le bas carré (le sac tient debout).
function Coussin({
  l,
  h,
  p,
  y,
  mini = 0.05,
  fondPlat = false,
  children,
}: {
  l: number;
  h: number;
  p: number;
  y: number;
  mini?: number;
  fondPlat?: boolean;
  children: ReactNode;
}) {
  const g = useMemo(() => {
    const g = new BoxGeometry(l, h, p, 32, 32, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i) / (l / 2),
        ny = pos.getY(i) / (h / 2);
      const fx = Math.min(1, 1.6 * Math.sqrt(Math.max(0, 1 - nx * nx)));
      const fy = fondPlat && ny < 0 ? 1 : Math.min(1, 1.6 * (1 - ny ** 8));
      pos.setZ(i, pos.getZ(i) * (mini + (1 - mini) * fx * fy));
    }
    g.computeVertexNormals();
    return g;
  }, [l, h, p, mini, fondPlat]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} position={[0, y, 0]} castShadow>
      {children}
    </mesh>
  );
}

// Le soudage ondulé d'un sachet ou la tête pliée d'un sac.
function Soudure({
  l,
  h,
  p,
  y,
  children,
}: {
  l: number;
  h: number;
  p: number;
  y: number;
  children: ReactNode;
}) {
  const g = useMemo(() => {
    const g = new BoxGeometry(l, h, p, 70, 1, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (Math.abs(z) > 1e-4)
        pos.setZ(i, z + Math.sign(z) * 0.014 * Math.cos(pos.getX(i) * 70));
    }
    g.computeVertexNormals();
    return g;
  }, [l, h, p]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} position={[0, y, 0]}>
      {children}
    </mesh>
  );
}

// Une étiquette enroulée (papier) autour d'un corps rond.
function Manchon({
  r,
  y,
  h,
  c,
}: {
  r: number;
  y: number;
  h: number;
  c: Color | string;
}) {
  return (
    <mesh position={[0, y, 0]}>
      <cylinderGeometry args={[r, r, h, 48, 1, true]} />
      <meshStandardMaterial color={c} roughness={0.7} side={DoubleSide} />
    </mesh>
  );
}

type Entree = { corps: Color; sombre: Color; score: number | null };

// Boissons : une bouteille de soda en verre, taille marquée, liquide à la couleur du labo, capsule en métal.
function Bouteille({ corps, sombre, score }: Entree) {
  const verre = [
    V(0, 0),
    ...arc(0.17, 0.05, 0.05, -Math.PI / 2, 0),
    V(0.225, 0.36),
    V(0.19, 0.43),
    V(0.225, 0.5),
    V(0.225, 0.6),
    ...bez([0.225, 0.6], [0.225, 0.8], [0.085, 0.84]),
    V(0.085, 0.92),
  ];
  const liquide = [
    V(0, 0.012),
    V(0.2, 0.012),
    V(0.207, 0.36),
    V(0.173, 0.43),
    V(0.207, 0.5),
    V(0.207, 0.6),
    ...bez([0.207, 0.6], [0.207, 0.71], [0.15, 0.74]),
    V(0, 0.74),
  ];
  return (
    <>
      <Tour profil={liquide}>
        <Vernis c={corps.clone().multiplyScalar(0.7)} r={0.2} />
      </Tour>
      <Tour profil={verre} ombre={false}>
        <Verre />
      </Tour>
      <Manchon r={0.229} y={0.22} h={0.24} c={corps} />
      <mesh position={[0, 0.885, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.088, 0.012, 8, 32]} />
        <Verre />
      </mesh>
      <CylindreStrie r={0.1} h={0.08} y={0.955} nb={21}>
        <Metal c={sombre} />
      </CylindreStrie>
      <EtiquetteScore
        score={score}
        b={{ y: 0.22, h: 0.19, w: 0.36, rBas: 0.232, rHaut: 0.232 }}
      />
    </>
  );
}

// Produits laitiers : un pot de yaourt évasé, opercule en aluminium avec sa languette.
function Pot({ corps, sombre, score }: Entree) {
  const rBas = 0.24,
    rHaut = 0.33,
    H = 0.6;
  const r = (y: number) => rBas + ((rHaut - rBas) * y) / H;
  const profil = [
    V(0, 0),
    ...arc(0.19, 0.05, 0.05, -Math.PI / 2, 0),
    V(rHaut, H),
    V(0, H),
  ];
  return (
    <>
      <Tour profil={profil}>
        <Vernis c={corps} r={0.5} />
      </Tour>
      <mesh position={[0, H + 0.005, 0]}>
        <cylinderGeometry args={[0.35, 0.35, 0.04, 48]} />
        <Mat c={sombre} r={0.6} />
      </mesh>
      <mesh position={[0, H + 0.03, 0]}>
        <cylinderGeometry args={[0.345, 0.345, 0.012, 48]} />
        <Metal c={FEUILLE} r={0.38} />
      </mesh>
      <mesh position={[0.31, H + 0.04, 0.04]} rotation={[0, -0.3, 0.12]}>
        <boxGeometry args={[0.14, 0.008, 0.09]} />
        <Metal c={FEUILLE} r={0.38} />
      </mesh>
      <EtiquetteScore
        score={score}
        b={{
          y: 0.31,
          h: 0.28,
          w: 0.4,
          rBas: r(0.17) + 0.004,
          rHaut: r(0.45) + 0.004,
        }}
      />
    </>
  );
}

// Sucré : un cupcake, caissette plissée à la couleur du labo, crème en spirale et une cerise vernie.
function Cupcake({ corps, score }: Entree) {
  const r = (y: number) => 0.25 + (0.08 * y) / 0.38;
  return (
    <>
      <CylindreStrie r={0.33} rBas={0.25} h={0.38} y={0.19} nb={28} amp={0.06}>
        <Mat c={corps} r={0.7} />
      </CylindreStrie>
      {(
        [
          [0.27, 0.1, 0.44],
          [0.19, 0.09, 0.55],
          [0.1, 0.08, 0.65],
        ] as const
      ).map(([R, t, y]) => (
        <mesh
          key={y}
          position={[0, y, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <torusGeometry args={[R, t, 16, 40]} />
          <Vernis c={CREME} r={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.72, 0]}>
        <sphereGeometry args={[0.075, 20, 14]} />
        <Vernis c={CREME} r={0.6} />
      </mesh>
      <mesh position={[0, 0.85, 0]} castShadow>
        <sphereGeometry args={[0.075, 24, 16]} />
        <Vernis c="#D23A3A" r={0.18} />
      </mesh>
      <mesh position={[0.03, 0.95, 0]} rotation={[0, 0, -0.35]}>
        <cylinderGeometry args={[0.008, 0.008, 0.12, 6]} />
        <Mat c="#5E4A2E" />
      </mesh>
      <EtiquetteScore
        score={score}
        b={{
          y: 0.2,
          h: 0.22,
          w: 0.42,
          rBas: r(0.09) * 1.065,
          rHaut: r(0.31) * 1.065,
        }}
      />
    </>
  );
}

// Salé : une boîte de conserve en fer-blanc, étiquette papier à la couleur du labo, bords sertis et anneau d'ouverture.
const ACIER = '#C9CCD1';
function Conserve({ corps, score }: Entree) {
  return (
    <>
      <mesh position={[0, 0.31, 0]} castShadow>
        <cylinderGeometry args={[0.27, 0.27, 0.6, 48]} />
        <Metal c={ACIER} r={0.28} />
      </mesh>
      {[0.015, 0.615].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.27, 0.016, 10, 48]} />
          <Metal c={ACIER} r={0.28} />
        </mesh>
      ))}
      <Manchon r={0.274} y={0.31} h={0.44} c={corps} />
      <mesh position={[0.08, 0.626, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.07, 0.014, 8, 24]} />
        <Metal c={ACIER} r={0.25} />
      </mesh>
      <mesh position={[0, 0.622, 0]}>
        <boxGeometry args={[0.1, 0.008, 0.05]} />
        <Metal c={ACIER} r={0.25} />
      </mesh>
      <EtiquetteScore
        score={score}
        b={{ y: 0.31, h: 0.24, w: 0.42, rBas: 0.277, rHaut: 0.277 }}
      />
    </>
  );
}

// Snacks : un paquet de chips gonflé, film métallisé, soudures crantées en haut et en bas.
function Sachet({ corps, sombre, score }: Entree) {
  return (
    <>
      <Coussin l={0.6} h={0.84} p={0.28} y={0.46}>
        <meshStandardMaterial
          color={corps}
          roughness={0.3}
          metalness={0.35}
          envMap={reflets()}
        />
      </Coussin>
      <Soudure l={0.6} h={0.07} p={0.03} y={0.9}>
        <Metal c={sombre} r={0.35} />
      </Soudure>
      <Soudure l={0.6} h={0.07} p={0.03} y={0.035}>
        <Metal c={sombre} r={0.35} />
      </Soudure>
      <EtiquetteScore
        score={score}
        b={{ y: 0.46, h: 0.26, w: 0.38, plan: 0.145 }}
      />
    </>
  );
}

// Nutrition et santé : un pilulier verni, étiquette crème, bouchon strié, deux gélules posées à côté.
function Flacon({ corps, score }: Entree) {
  const profil = [
    V(0, 0),
    ...arc(0.18, 0.09, 0.09, -Math.PI / 2, 0),
    V(0.27, 0.52),
    ...arc(0.18, 0.52, 0.09, 0, Math.PI / 2),
    V(0, 0.61),
  ];
  return (
    <>
      <Tour profil={profil}>
        <Vernis c={corps} r={0.35} />
      </Tour>
      <Manchon r={0.274} y={0.3} h={0.3} c={CREME} />
      <CylindreStrie r={0.2} h={0.2} y={0.72} nb={22}>
        <Vernis c={CREME} r={0.5} />
      </CylindreStrie>
      <mesh position={[0.36, 0.045, 0.2]} rotation={[0, 0.6, Math.PI / 2]}>
        <capsuleGeometry args={[0.045, 0.1, 4, 12]} />
        <Vernis c={corps} r={0.2} />
      </mesh>
      <mesh position={[0.24, 0.045, 0.33]} rotation={[0, -0.4, Math.PI / 2]}>
        <capsuleGeometry args={[0.045, 0.1, 4, 12]} />
        <Vernis c={CREME} r={0.2} />
      </mesh>
      <EtiquetteScore
        score={score}
        b={{ y: 0.3, h: 0.24, w: 0.42, rBas: 0.277, rHaut: 0.277 }}
      />
    </>
  );
}

// Alimentation animale : un sac de croquettes à soufflets, tête pliée, quelques croquettes devant.
const CROQUETTES: [number, number, number][] = [
  [0.24, 0.03, 0.27],
  [0.33, 0.03, 0.2],
  [0.15, 0.03, 0.31],
  [0.27, 0.075, 0.24],
];
function Sac({ corps, sombre, score }: Entree) {
  return (
    <>
      <Coussin l={0.62} h={0.8} p={0.36} y={0.4} mini={0.55} fondPlat>
        <Mat c={corps} r={0.75} />
      </Coussin>
      <Soudure l={0.64} h={0.09} p={0.05} y={0.83}>
        <Mat c={sombre} />
      </Soudure>
      <mesh position={[0, 0.78, 0.04]} rotation={[0.5, 0, 0]}>
        <boxGeometry args={[0.62, 0.012, 0.12]} />
        <Mat c={sombre} />
      </mesh>
      {CROQUETTES.map(([x, y, z]) => (
        <mesh
          key={x}
          position={[x, y, z]}
          scale={[1, 0.6, 1]}
          rotation={[0, x * 9, 0]}
        >
          <torusGeometry args={[0.03, 0.022, 8, 14]} />
          <Mat c="#9A6234" r={0.9} />
        </mesh>
      ))}
      <EtiquetteScore
        score={score}
        b={{ y: 0.4, h: 0.28, w: 0.44, plan: 0.184 }}
      />
    </>
  );
}

const FORMES: Record<
  Pack,
  { Forme: (e: Entree) => React.JSX.Element; ombre: number }
> = {
  bouteille: { Forme: Bouteille, ombre: 0.58 },
  pot: { Forme: Pot, ombre: 0.8 },
  boite: { Forme: Cupcake, ombre: 0.8 },
  bocal: { Forme: Conserve, ombre: 0.7 },
  sachet: { Forme: Sachet, ombre: 0.72 },
  flacon: { Forme: Flacon, ombre: 0.82 },
  sac: { Forme: Sac, ombre: 0.9 },
};

// L'ombre portée : un disque flou sous l'objet (pas de ShadowMap : le même rendu partout, même dans une <View>).
function Ombre({ largeur, survol }: { largeur: number; survol: boolean }) {
  const texture = useMemo(() => {
    const t = document.createElement('canvas');
    t.width = t.height = 128;
    const c = t.getContext('2d')!;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(60,40,20,0.45)');
    g.addColorStop(1, 'rgba(60,40,20,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    return new CanvasTexture(t);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.003, 0]}
      scale={survol ? 0.9 : 1}
    >
      <planeGeometry args={[largeur * 1.3, largeur * 0.95]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

export interface PropsProduit3D extends Omit<
  ThreeElements['group'],
  'ref' | 'children'
> {
  produit: Produit;
  /** Pour afficher un autre score que celui du produit (le présentoir montre un score par palier) ; null : sans étiquette. */
  score?: number | null;
  /** Multiplie la taille de l'objet (1 = environ 1 unité de haut). */
  echelle?: number;
  /** Le survol : l'objet se soulève un peu et grossit à peine. Sans effet sur la scène autour. */
  survol?: boolean;
  /** Le disque d'ombre sous l'objet (vrai par défaut ; à couper si la scène a sa propre ombre). */
  ombre?: boolean;
}

export function Produit3D({
  produit,
  score,
  echelle = 1,
  survol = false,
  ombre = true,
  ...groupe
}: PropsProduit3D) {
  const l = labo(produit.labo);
  const { Forme, ombre: largeurOmbre } = FORMES[l.pack];
  const corps = useMemo(() => new Color(l.couleur), [l.couleur]);
  const sombre = useMemo(() => fonce(l.couleur, 0.2), [l.couleur]);
  const interne = useRef<Group>(null);
  // Le survol s'installe en douceur (pas de saut).
  useFrame((_, dt) => {
    const g = interne.current;
    if (!g) return;
    const k = 1 - Math.exp(-dt * 14);
    g.position.y = MathUtils.lerp(g.position.y, survol ? 0.07 : 0, k);
    g.scale.setScalar(MathUtils.lerp(g.scale.x, survol ? 1.05 : 1, k));
  });
  return (
    <group {...groupe} scale={echelle * ((groupe.scale as number) ?? 1)}>
      {ombre && <Ombre largeur={largeurOmbre} survol={survol} />}
      <group ref={interne}>
        <Forme
          corps={corps}
          sombre={sombre}
          score={score === undefined ? produit.scoreOpportunite : score}
        />
      </group>
    </group>
  );
}
