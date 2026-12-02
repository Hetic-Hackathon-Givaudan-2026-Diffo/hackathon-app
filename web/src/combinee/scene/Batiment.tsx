import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { ENCRE } from '../../style/palette';
import { LABOS, PRODUITS, type IdLaboPresent } from '../../donnees/fictives';
import { Benne } from '../../batiment/Benne';
import { LaboPresent } from './Labos';
import { TourDeTri } from '../../batiment/TourDeTri';
import {
  estLaboPresent,
  TROTTOIR,
  X_LABO,
  type IdEtageTri,
  type Lieu,
} from '../../batiment/plan';
import { monde } from '../../chaine/programmes';
import { MonteCharge, Ouvriers, Signaux } from '../../chaine/Rendu';
import { Mine, Wagonnets } from '../../batiment/Mine';
import type { Ouvrier } from '../../chaine/sim';
import * as D from '../../chaine/disposition';

const ORDRE: IdEtageTri[] = ['sentinelles', 'garde-fous', 'juges'];

// L'anneau qui marque la donnée suivie (« Suivre un signal ») : il l'entoure et pulse, sans jamais intercepter un clic.
function Repere({ actif }: { actif: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const v = monde.suivi;
    g.visible = actif && !!v;
    if (!v) return;
    g.position.copy(v.signal.pos);
    g.rotation.y = clock.elapsedTime * 1.2;
    g.scale.setScalar(
      (1 + 0.12 * Math.sin(clock.elapsedTime * 5)) *
        Math.max(0.6, v.signal.taille * 3),
    );
  });
  const rien = () => null;
  return (
    <group ref={ref} visible={false}>
      <mesh rotation={[Math.PI / 2, 0, 0]} raycast={rien}>
        <torusGeometry args={[0.32, 0.035, 10, 48]} />
        <meshStandardMaterial color={ENCRE} roughness={0.6} />
      </mesh>
      <mesh rotation={[Math.PI / 2.6, 0, 0]} raycast={rien}>
        <torusGeometry args={[0.38, 0.02, 8, 48]} />
        <meshStandardMaterial
          color={ENCRE}
          roughness={0.6}
          transparent
          opacity={0.5}
        />
      </mesh>
    </group>
  );
}

// Copie de combinee (refonte du 01/12) : différences avec src/batiment/Batiment.tsx : la pause de la simulation ; plus aucun
// rayon dans la scène (vague 2, C9 : les produits vivent sur l'étagère de l'interface) ; les labos de ./Labos (C11 à C13).
// Ancienne note : seule différence avec src/batiment/Batiment.tsx, la pause de la simulation.
// L'usine entière : la mer et sa récolte, le monte-charge, la tour de tri, la benne, les deux labos.
export type Depuis = 'rayon' | 'poste'; // d'où l'on a ouvert une fiche : la caméra y plonge

const AUCUN = new Set<string>();

// Test du 01/12 : les étiquettes des étapes sont masquées par défaut (retours de Flora) ; chaque labo porte une pastille
// (ses opportunités fortes, ou ce que la recherche y a trouvé) ; les labos sans résultat de recherche s'effacent.
export function Batiment({
  lieu,
  allerA,
  produitOuvert,
  ouvrirProduit,
  suivi,
  enPause = false,
  cartouches = false,
  marqueurs,
  recherche = false,
  eteints = AUCUN,
}: {
  lieu: Lieu;
  allerA: (l: Lieu) => void;
  produitOuvert: string | null;
  ouvrirProduit: (id: string, depuis: Depuis) => void;
  suivi: boolean;
  enPause?: boolean; // la pause du parcours d'un signal : la simulation s'arrête (voir combinee/parcours.ts)
  cartouches?: boolean;
  marqueurs: Partial<Record<IdLaboPresent, number>>;
  recherche?: boolean;
  eteints?: Set<string>;
}) {
  // La chaîne tourne en continu, par petits pas (1/20 de seconde au plus) ; une image trop longue (onglet en
  // arrière-plan) est plafonnée à un quart de seconde. En enregistrement accéléré, une image vaut plusieurs pas.
  useFrame((_, dt) => {
    if (enPause) return;
    const total = Math.min(dt, 0.25);
    const n = Math.max(1, Math.ceil(total / (1 / 20)));
    for (let k = 0; k < n; k++) monde.pas(total / n);
  });

  // Le labo survolé (la boîte invisible qui le couvre, voir Labos.tsx) : il prend sa couleur pleine et dit son nom.
  const [survole, setSurvole] = useState<string | null>(null);
  const survoler = (id: string) => (b: boolean) =>
    setSurvole((v) => (b ? id : v === id ? null : v));

  // Vue labo (vague 3, C15) : les labos voisins ne se voient plus. Pendant le vol vers le labo (depuis la vue d'ensemble ou
  // depuis un autre labo), on garde tout visible un instant, le temps que la caméra arrive ; ensuite seul le labo ouvert reste.
  const [depart, setDepart] = useState<Lieu | null>(null);
  const dernier = useRef<Lieu>(lieu);
  useEffect(() => {
    if (dernier.current === lieu) return;
    setDepart(dernier.current);
    dernier.current = lieu;
    const t = setTimeout(() => setDepart(null), 950);
    return () => clearTimeout(t);
  }, [lieu]);
  const masque = (id: string) =>
    estLaboPresent(lieu) &&
    id !== lieu &&
    !(depart !== null && (id === depart || !estLaboPresent(depart)));

  // Les ouvriers des étages du dessus s'effacent avec leur étage.
  const iActif = ORDRE.indexOf(lieu as IdEtageTri);
  const cache = (l: Lieu) =>
    (iActif > 0 &&
      ORDRE.indexOf(l as IdEtageTri) >= 0 &&
      ORDRE.indexOf(l as IdEtageTri) < iActif) ||
    (estLaboPresent(l) && masque(l));

  const clicOuvrier = (o: Ouvrier) => {
    if (lieu !== o.lieu) return allerA(o.lieu);
    if (estLaboPresent(o.lieu)) {
      const p = PRODUITS.find(
        (x) => x.labo === o.lieu && x.tendances.includes(o.tendance ?? ''),
      );
      return p && ouvrirProduit(p.id, 'poste');
    }
  };

  return (
    <group>
      {/* l'île, en deux parties : la tour et ses abords, la rue des labos qui s'étire à gauche */}
      {D.ILES.map((i) => (
        <RoundedBox
          key={i.x0}
          args={[i.x1 - i.x0, 0.34, i.z1 - i.z0]}
          radius={0.12}
          position={[(i.x0 + i.x1) / 2, -0.5, (i.z0 + i.z1) / 2]}
          receiveShadow
          castShadow
        >
          <meshStandardMaterial color="#CDB496" roughness={1} />
        </RoundedBox>
      ))}
      {/* le trottoir de la rue des labos, au niveau du sol des salles : on y passe d'un labo à l'autre */}
      <RoundedBox
        args={[TROTTOIR.x1 - TROTTOIR.x0, 0.32, TROTTOIR.z1 - TROTTOIR.z0]}
        radius={0.06}
        position={[
          (TROTTOIR.x0 + TROTTOIR.x1) / 2,
          -0.16,
          (TROTTOIR.z0 + TROTTOIR.z1) / 2,
        ]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color="#E2D3BE" roughness={1} />
      </RoundedBox>
      {/* les couloirs entre les labos */}
      {Object.values(X_LABO)
        .map((x) => x + 3.8)
        .map((x) => (
          <RoundedBox
            key={x}
            args={[0.8, 0.06, 5.4]}
            radius={0.02}
            position={[x, -0.3, -0.4]}
            receiveShadow
          >
            <meshStandardMaterial color="#E7D9C6" roughness={1} />
          </RoundedBox>
        ))}
      {/* v2 : plus de mer ; la maquette est posée sur une grande table, et toute la donnée sort de la mine */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, D.SOL_DEHORS, -4]}
        receiveShadow
      >
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color="#E3D2B9" roughness={1} />
      </mesh>
      <Mine lieu={lieu} onClic={() => allerA('mine')} cartouches={cartouches} />
      <Wagonnets m={monde} />
      <MonteCharge m={monde} cacheHaut={iActif > 0} />
      <TourDeTri lieu={lieu} allerA={allerA} cartouches={cartouches} />
      <Benne
        actif={lieu === 'benne'}
        etiquette={lieu === 'ensemble' && cartouches}
        onClick={() => allerA('benne')}
      />
      {LABOS.map((l) => (
        <LaboPresent
          key={l.id}
          id={l.id}
          lieu={lieu}
          suivi={suivi}
          allerA={allerA}
          produitOuvert={produitOuvert}
          ouvrirProduit={(id) => ouvrirProduit(id, 'poste')}
          masque={masque(l.id)}
          marqueur={marqueurs[l.id] ?? 0}
          recherche={recherche}
          eteint={eteints.has(l.id)}
          survol={survole === l.id}
          onSurvol={survoler(l.id)}
        />
      ))}
      <Ouvriers
        m={monde}
        cache={cache}
        parle={(l) => l === lieu}
        onClic={clicOuvrier}
        interactif={lieu !== 'ensemble'}
      />
      <Signaux
        m={monde}
        plafond={
          lieu === 'garde-fous'
            ? D.S.y - 0.15
            : lieu === 'juges'
              ? D.G.y - 0.15
              : Infinity
        }
      />
      <Repere actif={suivi} />
    </group>
  );
}
