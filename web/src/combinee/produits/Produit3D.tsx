import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  MathUtils,
  QuadraticBezierCurve,
  SRGBColorSpace,
  Vector2,
  type Group,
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
function EtiquetteScore({ score, b }: { score: number; b: Bandeau }) {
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

function Tour({ profil, couleur }: { profil: Vector2[]; couleur: Color }) {
  return (
    <mesh castShadow>
      <latheGeometry args={[profil, 64]} />
      <meshStandardMaterial
        color={couleur}
        roughness={0.85}
        side={DoubleSide}
      />
    </mesh>
  );
}

function Mat({ c, r = 0.85 }: { c: Color | string; r?: number }) {
  return <meshStandardMaterial color={c} roughness={r} />;
}

// Un cylindre strié (couvercle de bocal, bouchon de flacon) : le rayon ondule autour de l'axe.
function CylindreStrie({
  r,
  h,
  y,
  nb,
  couleur,
}: {
  r: number;
  h: number;
  y: number;
  nb: number;
  couleur: Color | string;
}) {
  const g = useMemo(() => {
    const g = new CylinderGeometry(r, r, h, 96, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i);
      const f = 1 + 0.045 * Math.cos(nb * Math.atan2(x, z));
      p.setXYZ(i, x * f, p.getY(i), z * f);
    }
    g.computeVertexNormals();
    return g;
  }, [r, h, nb]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} position={[0, y, 0]} castShadow>
      <Mat c={couleur} />
    </mesh>
  );
}

// Le soudage ondulé d'un sachet ou la tête pliée d'un sac.
function Soudure({
  l,
  h,
  p,
  y,
  couleur,
}: {
  l: number;
  h: number;
  p: number;
  y: number;
  couleur: Color;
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
      <Mat c={couleur} />
    </mesh>
  );
}

type Entree = { corps: Color; sombre: Color; score: number };

function Bouteille({ corps, sombre, score }: Entree) {
  const profil = [
    V(0, 0),
    ...arc(0.2, 0.06, 0.06, -Math.PI / 2, 0),
    V(0.26, 0.58),
    ...bez([0.26, 0.58], [0.26, 0.79], [0.09, 0.83]),
    V(0.09, 0.9),
  ];
  return (
    <>
      <Tour profil={profil} couleur={corps} />
      <mesh position={[0, 0.93, 0]}>
        <cylinderGeometry args={[0.115, 0.115, 0.11, 32]} />
        <Mat c={sombre} />
      </mesh>
      <EtiquetteScore
        score={score}
        b={{ y: 0.3, h: 0.3, w: 0.44, rBas: 0.264, rHaut: 0.264 }}
      />
    </>
  );
}

function Pot({ corps, sombre, score }: Entree) {
  const rBas = 0.24,
    rHaut = 0.33,
    H = 0.58;
  const r = (y: number) => rBas + ((rHaut - rBas) * y) / H;
  const profil = [
    V(0, 0),
    ...arc(0.19, 0.05, 0.05, -Math.PI / 2, 0),
    V(rHaut, H),
    V(0, H),
  ];
  return (
    <>
      <Tour profil={profil} couleur={corps} />
      <mesh position={[0, H + 0.005, 0]}>
        <cylinderGeometry args={[0.35, 0.35, 0.05, 48]} />
        <Mat c={sombre} />
      </mesh>
      <mesh position={[0, H + 0.04, 0]}>
        <cylinderGeometry args={[0.335, 0.335, 0.03, 48]} />
        <Mat c={FEUILLE} r={0.6} />
      </mesh>
      <mesh position={[0.3, H + 0.058, 0]} rotation={[0, 0, 0.08]}>
        <boxGeometry args={[0.13, 0.012, 0.07]} />
        <Mat c={FEUILLE} r={0.6} />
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

function Boite({ corps, sombre, score }: Entree) {
  return (
    <>
      <RoundedBox
        args={[0.74, 0.4, 0.56]}
        radius={0.03}
        smoothness={4}
        position={[0, 0.2, 0]}
        castShadow
      >
        <Mat c={corps} />
      </RoundedBox>
      <RoundedBox
        args={[0.78, 0.14, 0.6]}
        radius={0.03}
        smoothness={4}
        position={[0, 0.47, 0]}
        castShadow
      >
        <Mat c={sombre} />
      </RoundedBox>
      <RoundedBox
        args={[0.1, 0.152, 0.62]}
        radius={0.015}
        smoothness={3}
        position={[0, 0.47, 0]}
      >
        <Mat c={CREME} />
      </RoundedBox>
      <EtiquetteScore
        score={score}
        b={{ y: 0.2, h: 0.26, w: 0.5, plan: 0.284 }}
      />
    </>
  );
}

function Bocal({ corps, sombre, score }: Entree) {
  const profil = [
    V(0, 0),
    ...arc(0.24, 0.06, 0.06, -Math.PI / 2, 0),
    V(0.3, 0.52),
    ...arc(0.25, 0.52, 0.05, 0, Math.PI / 2),
    V(0, 0.57),
  ];
  return (
    <>
      <Tour profil={profil} couleur={corps} />
      <CylindreStrie r={0.295} h={0.17} y={0.65} nb={26} couleur={sombre} />
      <EtiquetteScore
        score={score}
        b={{ y: 0.3, h: 0.28, w: 0.5, rBas: 0.304, rHaut: 0.304 }}
      />
    </>
  );
}

function Sachet({ corps, sombre, score }: Entree) {
  return (
    <>
      <RoundedBox
        args={[0.58, 0.82, 0.2]}
        radius={0.09}
        smoothness={5}
        position={[0, 0.43, 0]}
        castShadow
      >
        <Mat c={corps} />
      </RoundedBox>
      <Soudure l={0.58} h={0.08} p={0.06} y={0.9} couleur={sombre} />
      <Soudure l={0.58} h={0.08} p={0.06} y={0.04} couleur={sombre} />
      <EtiquetteScore
        score={score}
        b={{ y: 0.45, h: 0.28, w: 0.4, plan: 0.104 }}
      />
    </>
  );
}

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
      <Tour profil={profil} couleur={corps} />
      <CylindreStrie r={0.2} h={0.22} y={0.72} nb={22} couleur={CREME} />
      <EtiquetteScore
        score={score}
        b={{ y: 0.3, h: 0.3, w: 0.5, rBas: 0.274, rHaut: 0.274 }}
      />
    </>
  );
}

function Sac({ corps, sombre, score }: Entree) {
  return (
    <>
      <RoundedBox
        args={[0.64, 0.8, 0.34]}
        radius={0.06}
        smoothness={4}
        position={[0, 0.4, 0]}
        castShadow
      >
        <Mat c={corps} />
      </RoundedBox>
      <RoundedBox
        args={[0.66, 0.1, 0.22]}
        radius={0.04}
        smoothness={3}
        position={[0, 0.84, 0]}
      >
        <Mat c={sombre} />
      </RoundedBox>
      <RoundedBox
        args={[0.66, 0.025, 0.36]}
        radius={0.01}
        smoothness={2}
        position={[0, 0.77, 0]}
      >
        <Mat c={sombre} />
      </RoundedBox>
      <EtiquetteScore
        score={score}
        b={{ y: 0.38, h: 0.28, w: 0.46, plan: 0.174 }}
      />
    </>
  );
}

const FORMES: Record<
  Pack,
  { Forme: (e: Entree) => React.JSX.Element; ombre: number }
> = {
  bouteille: { Forme: Bouteille, ombre: 0.62 },
  pot: { Forme: Pot, ombre: 0.8 },
  boite: { Forme: Boite, ombre: 1.0 },
  bocal: { Forme: Bocal, ombre: 0.72 },
  sachet: { Forme: Sachet, ombre: 0.72 },
  flacon: { Forme: Flacon, ombre: 0.66 },
  sac: { Forme: Sac, ombre: 0.86 },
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
  /** Pour afficher un autre score que celui du produit (le présentoir montre un score par palier). */
  score?: number;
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
          score={score ?? produit.scoreOpportunite}
        />
      </group>
    </group>
  );
}
