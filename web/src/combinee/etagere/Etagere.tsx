import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { Canvas } from '@react-three/fiber';
import { PerspectiveCamera, View } from '@react-three/drei';
import type { Etiquette, Produit } from '../../donnees/fictives';
import { IconeEtiquette } from '../../commun/Pack';
import { Produit3D } from '../produits/Produit3D';
import { PlaqueProduit } from '../produits/PlaqueProduit';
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
// Les mesures de l'étagère (retour C26 : agrandie d'environ 1,35 fois par rapport à la première version). Elles ne dépendent que
// de la taille de la fenêtre, jamais de la vue : la scène s'en sert aussi pour garder ses marges (AppCombinee).
// `k` est le facteur d'échelle de tout ce qui n'est pas l'objet (plaques, pictos, bois, texte), transmis au CSS (--k).
export function mesuresEtagere(H: number) {
  const k = H >= 800 ? 1.35 : 1.32;
  const vh = Math.round((H >= 800 ? 150 : 128) * k);
  const cw = Math.round(vh * (H >= 800 ? 1.5 : 1.8)); // cases plus larges que hautes : le nom se lit en entier sur deux lignes
  const ecart = Math.round(10 * k);
  const tete = Math.round(54 * k);
  const hauteur = tete + 10 + Math.round(vh + 63 * k) + Math.round(22 * k);
  return { k, vh, cw, ecart, tete, hauteur };
}

const ONGLETS: { f: Filtre; mot: string }[] = [
  { f: 'tout', mot: 'Tout' },
  { f: 'etagere', mot: 'Sur étagère' },
  { f: 'nouvel-arome', mot: 'Nouvel arôme' },
];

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
        <span className={`eta-rang${rang === 1 ? ' premier' : ''}`}>
          {rang === 1 ? 'N° 1' : rang}
        </span>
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
      <PlaqueProduit produit={p} infobulle="haut" />
    </div>
  );
}

export function Etagere({
  mode,
  titre,
  liste,
  filtre,
  onFiltre,
  compte,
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
  compte: string;
  /** Le produit mis en évidence (clic depuis la vue d'ensemble : on passe par son labo avant d'ouvrir la fenêtre). */
  enAvant: string | null;
  ouvertId: string | null;
  /** Le produit dont l'objet vole ou se trouve dans la fenêtre : sa case n'en dessine pas (vague 4). */
  voleId: string | null;
  onProduit: (id: string) => void;
}) {
  const { l: W, h: H } = useFenetre();
  const lab = mode === 'labo';
  const { k, vh, cw, ecart, tete, hauteur } = mesuresEtagere(H);
  const style = {
    left: 0,
    width: W,
    height: hauteur,
    top: H - hauteur,
    '--k': k,
    '--cw': `${cw}px`,
    '--vh': `${vh}px`,
    '--ecart': `${ecart}px`,
    '--tete': `${tete}px`,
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
                  {f !== 'tout' && <IconeEtiquette e={f} taille={13} />}
                  {mot}
                </button>
              ))}
            </div>
            <span className="bas-compte">{compte}</span>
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
