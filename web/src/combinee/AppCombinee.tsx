import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ETAGES,
  etiquette,
  labo,
  LABOS,
  type IdLaboPresent,
} from '../donnees/fictives';
import { MONO } from '../style/palette';
import {
  CLASSEMENT,
  cherche,
  fortsDu,
  produitsDu,
} from '../donnees/opportunites';
import { estLaboPresent, type Lieu } from '../batiment/plan';
import { Scene, type Marges } from './scene/Scene';
import { ChoixLabo, LesCoulisses, Recherche } from './scene/Hud';
import { FenetreProduit } from './FenetreProduit';
import { VolProduit, type PhaseVol } from './VolProduit';
import { Etagere, mesuresEtagere, type Filtre } from './etagere/Etagere';
import {
  arreterParcours,
  etatParcours,
  lancerParcours,
  lieuDeLEtape,
  NB_ETAPES,
} from './parcours';

// v1 combinée (test du 01/12) : la maquette de Flora (FigJam du 30/11, section 4), qui réunit les deux interfaces.
// - En haut, l'usine en vue fixe : les labos s'allument au survol, avec le nom du segment, et portent une pastille.
// - Le filtre « Tous les labos » et la recherche (par arôme ou par produit) font le focus sur un segment ; une recherche
//   présente dans plusieurs segments les marque d'une pastille ; la croix revient à la vue par défaut.
// - En bas, « Les meilleures opportunités », classées par score, qui remplacent le panneau latéral : Tout, Sur étagère,
//   Nouvel arôme. Depuis la vague 3 (01/12) c'est l'étagère de l'interface (src/combinee/etagere/) : objets 3D ; depuis le retour C26
//   elle est la même, au même endroit, dans la vue labo (produits du labo, centrés), où le labo est flou derrière elle.
// - Un produit s'ouvre dans la fenêtre de la maquette de Flora (« Vue produit (modale) ») : preuves, produit, action, avec
//   les flèches ; l'écran n'est pas coupé en deux (Juan-Salvador, 01/12, après un essai de la petite carte de la 3D).
// - Audit UX du 30/11 : la meilleure opportunité est mise en avant.
// - Refonte du 01/12 (vague 1, travail/2026-12-01-refonte-combinee/contrat.md, C1 à C8) : le menu « Les coulisses » (en
//   haut à gauche) réunit les quatre étapes et le parcours d'un signal, avec ses commandes ; l'étagère du bas se masque
//   pendant le parcours. Tout ce que la combinée modifie vit sous src/combinee/ (copies de la scène, du HUD et de la
//   fenêtre produit) : la 2D et la 3D v2 ne bougent pas.

const Fleche = ({ sens }: { sens: 1 | -1 }) => (
  <svg
    width="22"
    height="22"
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

// La taille de la fenêtre, suivie quand on la redimensionne : l'étagère et les marges de la caméra en dépendent.
function useFenetre() {
  const [t, setT] = useState({ l: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const f = () => setT({ l: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return t;
}

// Texte sombre ou blanc sur la couleur d'un labo, selon sa clarté (la pastille « LABO » prend la couleur du labo survolé).
function encreSur(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lum =
    (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) /
    255;
  return lum > 0.62 ? 'rgba(0,0,0,.9)' : '#fff';
}

export default function AppCombinee() {
  const { l: largeurFenetre, h: hauteurFenetre } = useFenetre();
  const [lieu, setLieu] = useState<Lieu>('ensemble');
  const [q, setQ] = useState('');
  const [filtre, setFiltre] = useState<Filtre>('tout');
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [suivi, setSuivi] = useState(false);
  const [enPause, setEnPause] = useState(false);
  const [enAvant, setEnAvant] = useState<string | null>(null);
  const [survol3d, setSurvol] = useState<string | null>(null);
  const [survolMenu, setSurvolMenu] = useState<string | null>(null);
  const survol = survolMenu ?? survol3d;
  const etageSurvole = ETAGES.find((e) => e.id === survol);
  const survolInfo = etageSurvole
    ? { pastille: 'Ressources', nom: etageSurvole.equipe, couleur: MONO.fonce }
    : survol && LABOS.some((l) => l.id === survol)
      ? {
          pastille: 'Labo',
          nom: labo(survol as IdLaboPresent).titre,
          couleur: labo(survol as IdLaboPresent).couleur,
        }
      : null;
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Vague 4 : l'objet volant (VolProduit). `pret` = il a dessiné ses premières images (la case lâche alors le sien) ;
  // `revele` = la fenêtre, montée dès le départ mais invisible, apparaît autour de lui.
  const [vol, setVol] = useState<{
    id: string;
    phase: PhaseVol;
    pret: boolean;
  } | null>(null);
  const [revele, setRevele] = useState(false);
  // Le produit à ouvrir dès que la caméra est arrivée dans son labo (clic depuis la vue d'ensemble, C22).
  const enAttente = useRef<string | null>(null);

  const trouves = useMemo(() => (q.trim() ? cherche(q) : CLASSEMENT), [q]);
  const recherche = !!q.trim();
  const marqueurs = useMemo(() => {
    const m: Partial<Record<IdLaboPresent, number>> = {};
    if (recherche)
      trouves.forEach((p) => {
        m[p.labo] = (m[p.labo] ?? 0) + 1;
      });
    else
      LABOS.forEach((l) => {
        m[l.id] = fortsDu(l.id);
      });
    return m;
  }, [recherche, trouves]);
  // Retour de Flora (03/12) : un labo n'est éteint que si son segment n'a aucune opportunité (aucun résultat en recherche) ;
  // s'il en a, même toutes sous 75, il reste allumé, sans marqueur.
  const eteints = useMemo(
    () =>
      new Set(
        LABOS.filter((l) =>
          recherche ? !marqueurs[l.id] : !produitsDu(l.id).length,
        ).map((l) => l.id),
      ),
    [recherche, marqueurs],
  );

  // La liste du bas suit le labo, la recherche et l'onglet.
  const liste = useMemo(
    () =>
      trouves.filter(
        (p) =>
          (!estLaboPresent(lieu) || p.labo === lieu) &&
          (filtre === 'tout' || etiquette(p) === filtre),
      ),
    [trouves, lieu, filtre],
  );

  const arreterSuivi = () => {
    setSuivi(false);
    setEnPause(false);
    arreterParcours();
  };
  const annulerOuverture = () => {
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = null;
    enAttente.current = null;
  };
  const razVol = () => {
    setVol(null);
    setRevele(false);
  };
  const allerA = (l: Lieu) => {
    annulerOuverture();
    setEnAvant(null);
    if (suivi) arreterSuivi();
    setOuvert(null);
    razVol();
    setLieu(l);
  };
  // Le parcours (voir parcours.ts) : lancer, sauter à une étape, aller à la précédente ou à la suivante, arrêter.
  const allerAEtape = (n: number) => {
    lancerParcours(Math.min(NB_ETAPES, Math.max(1, n)));
    setOuvert(null);
    setSuivi(true);
  };
  const lancer = () => {
    setEnPause(false);
    allerAEtape(1);
  };
  const etapeCourante = () => etatParcours()?.etape ?? 1;
  const arreter = () => {
    arreterSuivi();
    setLieu('ensemble');
  };
  // Ouvrir un produit (C23) : la fenêtre se monte (invisible) et l'objet vole de la case vers sa place dans la fenêtre.
  const ouvrir = (id: string) => {
    annulerOuverture();
    setEnAvant(null);
    if (suivi) arreterSuivi();
    fermetureDemandee.current = false;
    setOuvert(id);
    setRevele(false);
    setVol({ id, phase: 'montee', pret: false });
  };
  // Fermer (C25) : seulement fenêtre ouverte et arrivée ; l'objet repart se poser sur l'étagère (retour), puis tout se défait.
  // Un ✕ ou Échap pendant la montée (la fenêtre est déjà visible) est retenu : le retour part dès l'arrivée.
  const fermetureDemandee = useRef(false);
  const fermerFenetre = () => {
    if (vol?.phase === 'montee') fermetureDemandee.current = true;
    setVol((v) => (v && v.phase === 'fenetre' ? { ...v, phase: 'retour' } : v));
  };
  // Un clic sur un produit de l'étagère (retour de Flora, 03/12) : la fenêtre s'ouvre sur place, depuis la vue labo comme
  // depuis la vue d'ensemble, sans passer par le labo ; à la fermeture on retrouve la même vue.
  const choisirProduit = (id: string) => {
    if (!vol && CLASSEMENT.some((x) => x.id === id)) ouvrir(id);
  };
  const cameraArrivee = () => {
    const id = enAttente.current;
    if (!id) return;
    enAttente.current = null;
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => ouvrir(id), 150); // le temps que l'étagère finisse de se poser
  };
  useEffect(() => annulerOuverture, []);
  // Vue labo : Échap ramène à la vue d'ensemble, ← et → changent de labo (quand aucune fenêtre n'est ouverte : la fenêtre gère son propre Échap).
  // Retour C28 : le sens est celui de la vue d'ensemble. La rangée y va de gauche à droite en sens inverse de LABOS (le premier
  // labo est le plus à droite) : ← mène donc au labo d'INDICE suivant, qui est à gauche, → à l'indice précédent. Pas de bouclage.
  const iLabo = estLaboPresent(lieu)
    ? LABOS.findIndex((l) => l.id === lieu)
    : -1;
  useEffect(() => {
    if (!estLaboPresent(lieu) || suivi || ouvert) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return allerA('ensemble');
      // ← et → : labo précédent ou suivant, sauf dans un champ de saisie.
      const c = e.target as HTMLElement | null;
      if (
        c &&
        (c.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(c.tagName))
      )
        return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === 'ArrowLeft' && iLabo < LABOS.length - 1) {
        e.preventDefault();
        allerA(LABOS[iLabo + 1].id);
      }
      if (e.key === 'ArrowRight' && iLabo > 0) {
        e.preventDefault();
        allerA(LABOS[iLabo - 1].id);
      }
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [lieu, suivi, ouvert, iLabo]);
  // Recherche (Flora) : si elle ne trouve que dans un segment, on y entre ; sinon les pastilles disent où.
  const changerQ = (s: string) => {
    setQ(s);
    const r = s.trim() ? cherche(s) : [];
    const segs = new Set(r.map((p) => p.labo));
    if (segs.size === 1) {
      setOuvert(null);
      setLieu([...segs][0]);
    } else if (estLaboPresent(lieu)) {
      setOuvert(null);
      setLieu('ensemble');
    }
  };
  const pOuvert = ouvert ? CLASSEMENT.find((p) => p.id === ouvert) : undefined;
  // La fenêtre passe par-dessus la scène : la caméra ne bouge pas quand on ouvre un produit. Pendant le parcours,
  // l'étagère du bas est masquée et le menu « Les coulisses » occupe la gauche : la donnée suivie est centrée entre les deux.
  const marges: Marges = suivi
    ? { gauche: 330, droite: 0, haut: 110, bas: 30 }
    : // Retour de Flora (03/12) : en vue labo, la salle prend tout l'écran, derrière l'interface.
      estLaboPresent(lieu)
      ? { gauche: 0, droite: 0, haut: 0, bas: 0 }
      : // Maquette du 03/12 (Figma, 1920 × 970) : l'usine occupe à peu près x 170 à 1550 et y 235 à 700, au-dessus de l'étagère.
        // Le haut et le bas en pixels fixes (l'en-tête et l'étagère ont une hauteur fixe ; en proportion, l'usine passait sous
        // l'étagère dans une petite fenêtre) : 73 et 267, les valeurs de la maquette. Les côtés en proportion : x 170 et 1550 sur
        // 1920, soit 9 % et 19 %. (Avant, -9 % à gauche compensait l'enseigne, qui comptait dans le cadrage et tirait l'usine à droite.)
        {
          gauche: Math.round(0.09 * largeurFenetre),
          droite: Math.round(0.19 * largeurFenetre),
          haut: 73,
          bas: mesuresEtagere(hauteurFenetre).hauteur - 95,
        };

  return (
    <>
      <div className="fond-zoom">
        <Scene
          lieu={lieu}
          setLieu={(l) => {
            setOuvert(null);
            razVol();
            setLieu(l);
          }}
          produitOuvert={null}
          depuis="rayon"
          ouvrirProduit={(id) => ouvrir(id)}
          fermer={() => {}}
          masquerHtml={estLaboPresent(lieu) && !suivi}
          onRepos={cameraArrivee}
          suivi={suivi}
          enPause={enPause}
          marqueurs={marqueurs}
          recherche={recherche}
          eteints={eteints}
          marges={marges}
          onSurvol={setSurvol}
          survolMenu={survolMenu}
        />
      </div>

      {/* Vue labo (C16) : le labo est flou derrière l'étagère ; le calque passe entre la scène et l'interface. */}
      <div
        className={`flou-labo${estLaboPresent(lieu) && !suivi ? ' actif' : ''}`}
        aria-hidden="true"
      />

      <div className="hud combinee">
        <header className="hud-haut">
          <div className="marque">
            <h1>TrendLab</h1>
            <p className="accroche">
              L’usine qui transforme les tendances
              <br />
              en opportunité
            </p>
            <LesCoulisses
              lieu={lieu}
              suivi={suivi}
              enPause={enPause}
              fenetreOuverte={!!ouvert}
              onLancer={lancer}
              onArreter={arreter}
              onPause={() => setEnPause((v) => !v)}
              onPrecedente={() => allerAEtape(etapeCourante() - 1)}
              onSuivante={() => allerAEtape(etapeCourante() + 1)}
              onEtape={(n) =>
                suivi ? allerAEtape(n) : allerA(lieuDeLEtape[n])
              }
            />
          </div>
          <div className="hud-centre">
            {/* 03/12 : le retour à la vue d'ensemble, une flèche à gauche du menu, dans le même style. */}
            {lieu !== 'ensemble' && !suivi && (
              <button
                className="bouton-retour"
                onClick={() => allerA('ensemble')}
                aria-label="Retour à la vue d’ensemble"
                title="Vue d’ensemble"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </button>
            )}
            <ChoixLabo
              lieu={lieu}
              onChoisir={allerA}
              onSurvol={setSurvolMenu}
            />
          </div>
          <div className="hud-droite">
            <Recherche
              q={q}
              setQ={changerQ}
              onValider={() => {
                if (liste[0]) choisirProduit(liste[0].id);
              }}
            />
          </div>
        </header>

        {/* Maquette du 03/12 : le labo, l'étage de la tour ou la mine survolé dans la vue d'ensemble, son nom en haut au centre.
            Les labos portent leur couleur ; la tour et la mine, monochromes, sont des « Ressources » dans la couleur de base foncée. */}
        {/* Survol venu du menu : la liste nomme déjà le labo, et le titre passerait par-dessus. */}
        {lieu === 'ensemble' && !suivi && !survolMenu && survolInfo && (
          <div className="survol-labo" aria-live="polite">
            <span
              className="survol-pastille"
              style={{
                background: survolInfo.couleur,
                color: encreSur(survolInfo.couleur),
              }}
            >
              {survolInfo.pastille}
            </span>
            <p className="survol-nom">{survolInfo.nom}</p>
          </div>
        )}

        {estLaboPresent(lieu) && !suivi && (
          <>
            <button
              className="labo-fleche gauche"
              onClick={() => allerA(LABOS[iLabo + 1].id)}
              disabled={iLabo >= LABOS.length - 1}
              aria-label="Labo de gauche"
              title={
                iLabo < LABOS.length - 1 ? LABOS[iLabo + 1].titre : undefined
              }
            >
              <Fleche sens={-1} />
            </button>
            <button
              className="labo-fleche droite"
              onClick={() => allerA(LABOS[iLabo - 1].id)}
              disabled={iLabo <= 0}
              aria-label="Labo de droite"
              title={iLabo > 0 ? LABOS[iLabo - 1].titre : undefined}
            >
              <Fleche sens={1} />
            </button>
          </>
        )}

        {!suivi && (
          <Etagere
            mode={estLaboPresent(lieu) ? 'labo' : 'ensemble'}
            filtre={filtre}
            onFiltre={setFiltre}
            liste={liste}
            titre={
              estLaboPresent(lieu)
                ? labo(lieu).titre
                : recherche
                  ? `Résultats pour « ${q.trim()} »`
                  : 'Les meilleures opportunités'
            }
            enAvant={enAvant}
            ouvertId={ouvert}
            voleId={vol?.pret ? vol.id : null}
            onProduit={choisirProduit}
          />
        )}
      </div>

      {/* Le noir léger du vol, la fenêtre (montée dès le départ, invisible jusqu'à la révélation) et l'objet volant. */}
      <div
        className={`vol-voile${vol && vol.phase !== 'retour' ? ' actif' : ''}`}
        data-phase={vol?.phase ?? ''}
        aria-hidden="true"
      />
      {pOuvert && (
        <FenetreProduit
          p={pOuvert}
          onFermer={fermerFenetre}
          etat={
            vol?.phase === 'retour' ? 'sortie' : revele ? 'visible' : 'attente'
          }
        />
      )}
      {(pOuvert ?? CLASSEMENT[0]) && (
        <VolProduit
          produit={pOuvert ?? CLASSEMENT[0]}
          phase={vol && pOuvert ? vol.phase : 'repos'}
          onPret={() => setVol((v) => (v ? { ...v, pret: true } : v))}
          onRevele={() => setRevele(true)}
          onArrive={() => {
            const ferme = fermetureDemandee.current;
            fermetureDemandee.current = false;
            setVol((v) =>
              v ? { ...v, phase: ferme ? 'retour' : 'fenetre' } : v,
            );
          }}
          onFini={() => {
            setOuvert(null);
            razVol();
          }}
        />
      )}
    </>
  );
}
