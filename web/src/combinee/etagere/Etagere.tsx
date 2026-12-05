import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { Canvas } from '@react-three/fiber';
import { PerspectiveCamera, View } from '@react-three/drei';
import {
  etiquette,
  type Etiquette,
  type Produit,
} from '../../donnees/fictives';
import { Produit3D } from '../produits/Produit3D';
import '../produits/produits.css';
import './etagere.css';

// L'ÉTAGÈRE DE L'INTERFACE (refonte du 01/12, vague 3, C16 à C18). Un seul composant, deux modes :
// - « ensemble » : en bas de l'écran, fixe (elle ne suit pas la caméra), pleine largeur, les produits classés par score,
//   avec défilement horizontal (flèches, molette, glisser) ;
// - « labo » : EXACTEMENT la même étagère (même rectangle, mêmes mesures : retour C26 du 01/12, une seule étagère), qui montre
//   les produits du labo, centrés ; seuls le titre (le nom du labo) et la liste changent. Le mode ne sert plus qu'à nommer la vue.
// Technique du présentoir (produits/presentoir.tsx) : UN <Canvas> fixe et transparent, posé au-dessus de l'étagère
// (pointer-events: none) ; chaque case est un bloc DOM qui contient une <View> de drei, qui dessine l'objet 3D dans son
// rectangle. Le survol et le clic viennent du DOM.
// Empilement (tout vit dans le contexte d'empilement de « .hud », voir etagere.css) : le bois de l'étagère (1), les cases
// (2), le canvas des objets (5), les plaques et leurs infobulles (6, donc AU-DESSUS des objets : l'infobulle d'un picto qui
// déborde sur la case voisine reste visible), les flèches (8), l'en-tête de la page (10). Aucun ancêtre ne doit créer de
// contexte d'empilement (pas de transform, d'opacity, de z-index, et PAS de position: fixed, qui en crée un à lui seul : l'étagère
// est en position absolue dans « .hud », qui couvre la fenêtre) sur « .etagere-ui » : sinon l'ordre ci-dessus se perd.
// Le zoom de l'ouverture d'un produit (vol.css) agrandit tout ce bloc (.eta-zoom) d'un seul tenant : il est donc LUI qui forme
// le contexte d'empilement, l'ordre ci-dessus se jouant à l'intérieur ; le canvas reçoit la transformation inverse pour que les
// <View> (qui lisent les rectangles à l'écran) restent justes.
// Le défilement horizontal ne rogne pas les objets sur le canvas : en vue d'ensemble l'étagère couvre toute la largeur,
// ce qui sort du défilement sort de l'écran.

export type ModeEtagere = 'ensemble' | 'labo';
export type Filtre = 'tout' | Etiquette;
// Les mesures de l'étagère, reprises de la maquette des Products du 03/12 (Figma, 1920 × 970), en pixels fixes : une colonne de
// 190 de large tous les 211, l'objet dans une vue de 190 × 150, l'étiquette de 190 × 73. Elles ne dépendent pas de la vue :
// la scène s'en sert aussi pour garder ses marges (AppCombinee). `hauteur` va du haut du titre au bas de la fenêtre.
export const ETAGERE = {
  tete: 80, // le titre (30) et les onglets (31), 19 entre les deux
  bande: 282, // 03/12 : 16 de moins, l'en-tête descend vers les produits, qui ne bougent pas ; sous les onglets : les produits (sans fond derrière eux), puis le bois (155) jusqu'en bas
  colonne: 190,
  ecart: 21,
  vue: 150,
  hautVue: 24, // la vue de l'objet, posée 24 sous le haut de la bande
  dessusBois: 127, // le haut du bois, depuis le haut de la bande
  hautEtiquette: 189, // le haut de l'étiquette, depuis le haut de la bande
};
export function mesuresEtagere() {
  return { hauteur: ETAGERE.tete + ETAGERE.bande };
}

// Onglets renommés (maquette du 03/12) : « Arômes prêts » pour les produits dont les arômes sont au catalogue.
const ONGLETS: { f: Filtre; mot: string }[] = [
  { f: 'tout', mot: 'Toutes les opportunités' },
  { f: 'etagere', mot: 'Arômes prêts' },
  { f: 'nouvel-arome', mot: 'Nouveaux arômes' },
];
export const PASTILLE: Record<Etiquette, string> = {
  etagere: 'Arômes prêts',
  'nouvel-arome': 'Nouveaux arômes',
};

function useFenetre() {
  const [t, setT] = useState({ l: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const f = () => setT({ l: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return t;
}

function Case({
  p,
  rang,
  enAvant,
  ouvert,
  vole,
  glisse,
  onChoisir,
}: {
  p: Produit;
  rang: number;
  enAvant: boolean;
  ouvert: boolean;
  vole: boolean;
  glisse: RefObject<boolean>;
  onChoisir: (id: string) => void;
}) {
  const [survol, setSurvol] = useState(false);
  const [focus, setFocus] = useState(false);
  const choisir = () => {
    if (!glisse.current) onChoisir(p.id);
  };
  return (
    <div
      className={`eta-case${enAvant ? ' en-avant' : ''}${ouvert ? ' ouvert' : ''}`}
      data-produit={p.id}
      onPointerEnter={() => setSurvol(true)}
      onPointerLeave={() => setSurvol(false)}
    >
      <div
        className="eta-objet"
        role="button"
        tabIndex={0}
        aria-label={`${p.nom}, ${p.scoreOpportunite} sur 100`}
        onClick={choisir}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onChoisir(p.id);
          }
        }}
      >
        <View className="eta-vue">
          <PerspectiveCamera
            makeDefault
            position={[0, 0.8, 5.4]}
            fov={14.5}
            onUpdate={(c) => c.lookAt(0, 0.6, 0)}
          />
          <ambientLight intensity={1.5} />
          <directionalLight position={[2, 4, 3]} intensity={1.6} />
          {/* Quand l'objet vole ou que la fenêtre le montre (VolProduit), la case ne dessine plus le sien. */}
          {!vole && (
            <Produit3D
              produit={p}
              survol={survol || focus || enAvant}
              rotation={[0, -0.4, 0]}
            />
          )}
        </View>
      </div>
      {/* L'étiquette (maquette du 03/12), de taille fixe : le rang dans une pastille noire, le nom, l'état des arômes. */}
      <div className="eta-etiquette" onClick={choisir}>
        <span className="eta-rang">{rang}</span>
        <span className="eta-nom" title={p.nom}>
          {p.nom}
        </span>
        <span className={`eta-pastille ${etiquette(p)}`}>
          {PASTILLE[etiquette(p)]}
        </span>
      </div>
    </div>
  );
}

export function Etagere({
  mode,
  titre,
  liste,
  filtre,
  onFiltre,
  enAvant,
  ouvertId,
  voleId,
  onProduit,
}: {
  mode: ModeEtagere;
  titre: string;
  liste: Produit[];
  filtre: Filtre;
  onFiltre: (f: Filtre) => void;
  /** Le produit mis en évidence (clic depuis la vue d'ensemble : on passe par son labo avant d'ouvrir la fenêtre). */
  enAvant: string | null;
  ouvertId: string | null;
  /** Le produit dont l'objet vole ou se trouve dans la fenêtre : sa case n'en dessine pas (vague 4). */
  voleId: string | null;
  onProduit: (id: string) => void;
}) {
  const { l: W, h: H } = useFenetre();
  const lab = mode === 'labo';
  const { hauteur } = mesuresEtagere();
  const E = ETAGERE;
  const style = {
    left: 0,
    width: W,
    height: hauteur,
    top: H - hauteur,
    '--tete': `${E.tete}px`,
    '--bande': `${E.bande}px`,
    '--cw': `${E.colonne}px`,
    '--ecart': `${E.ecart}px`,
    '--vh': `${E.vue}px`,
    '--haut-vue': `${E.hautVue}px`,
    '--dessus-bois': `${E.dessusBois}px`,
    '--haut-etiquette': `${E.hautEtiquette}px`,
  } as CSSProperties;

  // Défilement horizontal (vue d'ensemble) : molette, glisser, flèches.
  const bande = useRef<HTMLDivElement>(null);
  const glisse = useRef(false);
  const depart = useRef({ x: 0, gauche: 0, bas: false });
  const [bords, setBords] = useState({ g: false, d: false, deborde: false });
  const mesurer = () => {
    const b = bande.current;
    if (!b) return;
    const g = b.scrollLeft > 4,
      d = b.scrollLeft < b.scrollWidth - b.clientWidth - 4,
      deborde = b.scrollWidth > b.clientWidth + 2;
    setBords((o) =>
      o.g === g && o.d === d && o.deborde === deborde ? o : { g, d, deborde },
    );
  };
  useEffect(() => {
    bande.current?.scrollTo({ left: 0 });
    const t = setTimeout(mesurer, 50);
    return () => clearTimeout(t);
  }, [liste, W, H, mode]);
  useEffect(() => {
    const b = bande.current;
    if (!b) return;
    const molette = (e: WheelEvent) => {
      if (b.scrollWidth <= b.clientWidth) return;
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      b.scrollLeft += d;
      e.preventDefault();
    };
    b.addEventListener('wheel', molette, { passive: false });
    return () => b.removeEventListener('wheel', molette);
  }, []);
  const defiler = (sens: number) =>
    bande.current?.scrollBy({
      left: sens * Math.max(300, (bande.current?.clientWidth ?? 800) * 0.6),
      behavior: 'smooth',
    });

  return (
    <div className="eta-zoom">
      <section
        className={`etagere-ui ${lab ? 'labo' : 'ensemble'}${bords.deborde ? ' deborde' : ''}`}
        style={style}
        aria-label={
          lab
            ? `Les produits du labo ${titre}`
            : 'Les meilleures opportunités, classées par score'
        }
      >
        <div className="eta-tete">
          <h2 className="bas-titre">{titre}</h2>
          <div className="eta-ligne">
            <div className="onglets-bas" role="tablist">
              {ONGLETS.map(({ f, mot }) => (
                <button
                  key={f}
                  role="tab"
                  aria-selected={filtre === f}
                  onClick={() => onFiltre(f)}
                >
                  {mot}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div
          className="eta-bande"
          ref={bande}
          onScroll={mesurer}
          onPointerDown={(e) => {
            glisse.current = false;
            depart.current = {
              x: e.clientX,
              gauche: bande.current?.scrollLeft ?? 0,
              bas: e.button === 0,
            };
          }}
          onPointerMove={(e) => {
            if (!depart.current.bas || !(e.buttons & 1)) return;
            const dx = e.clientX - depart.current.x;
            if (Math.abs(dx) > 5) glisse.current = true;
            if (glisse.current && bande.current)
              bande.current.scrollLeft = depart.current.gauche - dx;
          }}
          onPointerUp={() => {
            depart.current.bas = false;
            setTimeout(() => {
              glisse.current = false;
            }, 0);
          }}
          onPointerLeave={() => {
            depart.current.bas = false;
          }}
        >
          <div className="eta-piste">
            <div className="eta-planche" />
            {liste.map((p, i) => (
              <Case
                key={p.id}
                p={p}
                rang={i + 1}
                enAvant={enAvant === p.id}
                ouvert={ouvertId === p.id}
                vole={voleId === p.id}
                glisse={glisse}
                onChoisir={onProduit}
              />
            ))}
            {!liste.length && (
              <p className="eta-vide">
                {lab && filtre === 'tout'
                  ? 'Aucune opportunité dans ce labo pour l’instant.' // données du pipeline : un labo peut n'avoir aucun produit
                  : 'Aucun produit pour ce filtre. Effacez la recherche ou changez d’onglet.'}
              </p>
            )}
          </div>
        </div>
        {bords.g && (
          <button
            className="eta-fleche gauche"
            onClick={() => defiler(-1)}
            aria-label="Produits précédents"
          >
            <Chevron sens={-1} />
          </button>
        )}
        {bords.d && (
          <button
            className="eta-fleche droite"
            onClick={() => defiler(1)}
            aria-label="Produits suivants"
          >
            <Chevron sens={1} />
          </button>
        )}
      </section>
      <Canvas
        flat
        dpr={[1, 2]}
        eventSource={document.getElementById('racine')!}
        className="eta-canvas"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 5,
          pointerEvents: 'none',
        }}
      >
        <View.Port />
      </Canvas>
    </div>
  );
}

function Chevron({ sens }: { sens: 1 | -1 }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={sens === 1 ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'} />
    </svg>
  );
}
