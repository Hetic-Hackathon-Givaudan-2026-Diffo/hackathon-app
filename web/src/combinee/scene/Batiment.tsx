import { useEffect, useRef, useState } from 'react';
import { etatLabo } from './teinte';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ENCRE } from '../../style/palette';
import { LABOS, PRODUITS, type IdLaboPresent } from '../../donnees/fictives';
import { Benne } from '../../batiment/Benne';
import { LaboPresent } from './Labos';
import { TourDeTri } from '../../batiment/TourDeTri';
import {
  estLaboPresent,
  type IdEtageTri,
  type Lieu,
} from '../../batiment/plan';
import { monde } from '../../chaine/programmes';
import { MonteCharge, Ouvriers, Signaux } from '../../chaine/Rendu';
import { Mine, Wagonnets } from '../../batiment/Mine';
import { Enseigne } from '../../batiment/Enseigne';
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

// Test du 01/12 : les étiquettes des étapes sont masquées par défaut (retours des Products) ; chaque labo porte une pastille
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
  onSurvol,
  survolMenu = null,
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
  /** Le labo, l'étage de la tour ou la mine survolé, pour que l'interface affiche son nom en haut au centre (maquette du 03/12). */
  onSurvol?: (id: string | null) => void;
  /** Le labo survolé dans le menu déroulant : il s'allume comme au survol dans la 3D (03/12). */
  survolMenu?: string | null;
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
  useEffect(() => {
    onSurvol?.(survole);
  }, [survole, onSurvol]);
  // Ce qui est visé, par la souris dans la 3D (un labo, un étage de la tour, la mine) ou dans le menu :
  // les labos qui ne sont pas visés s'atténuent à 50 % (03/12).
  const vise = survolMenu ?? survole;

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
      {/* Retour des Products (02/12) : plus de socle ni de trottoir, le fond fait office de sol, au niveau du sol des salles. */}
      {/* v2 : plus de mer ; la maquette est posée sur une grande table, et toute la donnée sort de la mine */}
      {/* Retour des Products (03/12) : le sol éclairé jaunissait le fond ; il ne garde que les ombres, sur le fond exact (#FBF8F5). */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, D.SOL - 0.002, -4]}
        receiveShadow
      >
        <planeGeometry args={[400, 400]} />
        <shadowMaterial opacity={0.14} />
      </mesh>
      <Enseigne />
      <Mine
        lieu={lieu}
        onClic={() => allerA('mine')}
        onSurvol={survoler('mine')}
      />
      <Wagonnets m={monde} />
      <MonteCharge m={monde} cacheHaut={iActif > 0} />
      <TourDeTri lieu={lieu} allerA={allerA} onSurvol={survoler} />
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
          survol={vise === l.id}
          attenue={!!vise && vise !== l.id}
          onSurvol={survoler(l.id)}
        />
      ))}
      <Ouvriers
        m={monde}
        cache={cache}
        parle={(l) => l === lieu}
        onClic={clicOuvrier}
        interactif={lieu !== 'ensemble'}
        etatLabo={(id) =>
          etatLabo({
            lieu,
            suivi,
            eteint: eteints.has(id),
            survol: vise === id,
            attenue: !!vise && vise !== id,
          })
        }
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
