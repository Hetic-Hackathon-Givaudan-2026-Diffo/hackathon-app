import { useEffect, useMemo, useState } from 'react';
import {
  etiquette,
  labo,
  LABOS,
  type IdLaboPresent,
} from '../donnees/fictives';
import {
  CLASSEMENT,
  cherche,
  fortsDu,
  produitsDu,
} from '../donnees/opportunites';
import { estLaboPresent, type Lieu } from '../batiment/plan';
import type { Depuis } from '../batiment/Batiment';
import { monde } from '../chaine/programmes';
import { Scene, type Marges } from '../scene/Scene';
import {
  BoutonPlay,
  ChoixLabo,
  LegendeEtapes,
  LIEU_DE_L_ETAPE,
  Recherche,
  RecitEtapes,
} from '../scene/Hud';
import { IconeEtiquette } from '../commun/Pack';
import { LegendeEtiquettes } from '../commun/Legende';
import { Etoile, useSelection } from '../commun/selection';
import { PetiteCarte } from './PetiteCarte';

// v2 3D (test du 01/12) : l'usine seule, nettoyée (retour du test, 30/11 ; les Products, FigJam du 30/11).
// - On arrive sur une vue fixe de toute l'usine ; on ne tourne pas autour. Les labos s'allument au survol, avec le nom
//   du segment, et portent une pastille : le nombre de produits à développer en priorité.
// - Un clic (ou le menu « Tous les labos ») plonge dans un labo ; on passe d'un labo à l'autre avec les flèches.
// - Une seule colonne à gauche, repliable : les meilleures opportunités (de toute l'usine, ou du labo).
// - Le détail d'un produit dans une petite carte, la recommandation en haut.
// - « Play me ! » suit un signal à travers les quatre étapes ; la légende des étapes les explique.
const parametres = new URLSearchParams(window.location.search);

export default function App3D() {
  const [lieu, setLieu] = useState<Lieu>(
    () => (parametres.get('labo') as Lieu) || 'ensemble',
  );
  const [produit, setProduit] = useState<string | null>(null);
  const [depuis, setDepuis] = useState<Depuis>('rayon');
  const [q, setQ] = useState('');
  const [colonne, setColonne] = useState(true);
  const [suivi, setSuivi] = useState(false);
  const [onglet, setOnglet] = useState<'opportunites' | 'selection'>(
    'opportunites',
  );
  const sel = useSelection();
  // Venue de la version 2D par sa porte : un lien pour y revenir (audit UX du 30/11).
  const depuis2d = parametres.get('depuis') === '2d';

  const trouves = useMemo(() => (q.trim() ? cherche(q) : []), [q]);
  const recherche = trouves.length > 0 || !!q.trim();
  // La recherche (les Products) : une pastille par labo qui a des résultats ; les autres s'effacent.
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
  const eteints = useMemo(
    () =>
      new Set(
        recherche ? LABOS.filter((l) => !marqueurs[l.id]).map((l) => l.id) : [],
      ),
    [recherche, marqueurs],
  );

  const arreterSuivi = () => {
    setSuivi(false);
    monde.suivi = undefined;
  };
  const allerA = (l: Lieu) => {
    if (suivi) arreterSuivi();
    setProduit(null);
    setLieu(l);
  };
  const ouvrir = (id: string, d: Depuis = 'rayon') => {
    const p = CLASSEMENT.find((x) => x.id === id)!;
    if (suivi) arreterSuivi();
    setLieu(p.labo);
    setDepuis(d);
    setProduit(id);
  };
  const lancer = () => {
    monde.lancerSuivi?.(true);
    setProduit(null);
    setSuivi(true);
  };
  // La porte de la version 2D (?play) ouvre l'usine sur le parcours d'un signal.
  useEffect(() => {
    if (parametres.has('play')) {
      const t = setTimeout(lancer, 800);
      return () => clearTimeout(t);
    }
  }, []);
  // Une recherche qui ne trouve que dans un segment y emmène directement (les Products) ; sinon les pastilles le disent.
  const valider = () => {
    const segs = new Set(trouves.map((p) => p.labo));
    if (segs.size === 1) allerA([...segs][0]);
    if (trouves.length === 1) ouvrir(trouves[0].id);
  };
  // Comme dans la combinée : une recherche qui ne trouve que dans un segment y entre ; la croix revient à la vue par défaut.
  const changerQ = (s: string) => {
    setQ(s);
    const r = s.trim() ? cherche(s) : [];
    const segs = new Set(r.map((p) => p.labo));
    if (segs.size === 1 && !produit) setLieu([...segs][0]);
    else if (estLaboPresent(lieu) && !produit) setLieu('ensemble');
  };

  // La colonne : la sélection, sinon la recherche, sinon les produits du labo, sinon le haut du classement.
  const enSelection = onglet === 'selection';
  const dansLabo = estLaboPresent(lieu) && !recherche && !enSelection;
  const liste = enSelection
    ? CLASSEMENT.filter((p) => sel.a(p.id))
    : recherche
      ? trouves
      : estLaboPresent(lieu)
        ? produitsDu(lieu)
        : CLASSEMENT.slice(0, 7);
  const titreListe = recherche
    ? `${trouves.length} résultat${trouves.length > 1 ? 's' : ''}`
    : estLaboPresent(lieu)
      ? `Le classement du labo`
      : 'Les meilleures opportunités';

  const pOuvert = produit
    ? CLASSEMENT.find((x) => x.id === produit)
    : undefined;
  const freres = pOuvert ? produitsDu(pOuvert.labo) : [];
  const iP = pOuvert ? freres.indexOf(pOuvert) : -1;
  const iL = estLaboPresent(lieu) ? LABOS.findIndex((l) => l.id === lieu) : -1;

  const marges: Marges = {
    gauche: colonne ? 330 : 90,
    droite: pOuvert ? 410 : 0,
    haut: 80,
    bas: estLaboPresent(lieu) ? 90 : 30,
  };

  return (
    <>
      <Scene
        lieu={lieu}
        setLieu={(l) => {
          if (!suivi) setProduit(null);
          setLieu(l);
        }}
        produitOuvert={produit}
        depuis={depuis}
        ouvrirProduit={(id, d) => ouvrir(id, d)}
        fermer={() => setProduit(null)}
        suivi={suivi}
        marqueurs={marqueurs}
        recherche={recherche}
        eteints={eteints}
        marges={marges}
      />

      <div className="hud">
        <header className="hud-haut">
          <div className="marque">
            <h1>TrendLab</h1>
            <BoutonPlay onClick={lancer} actif={suivi} />
          </div>
          <div className="hud-centre">
            <ChoixLabo lieu={lieu} onChoisir={allerA} />
            <Recherche q={q} setQ={changerQ} onValider={valider} />
          </div>
          <span className="mention">Données fictives</span>
        </header>
        {depuis2d && (
          <a className="retour-2d" href="../v2-2d/">
            ← Revenir au classement
          </a>
        )}

        <section
          className={`colonne${colonne ? '' : ' repliee'}`}
          aria-label="Opportunités"
        >
          <div className="colonne-haut">
            <div className="colonne-onglets" role="tablist">
              <button
                role="tab"
                aria-selected={!enSelection}
                onClick={() => {
                  setOnglet('opportunites');
                  setColonne(true);
                }}
              >
                Opportunités
              </button>
              <button
                role="tab"
                aria-selected={enSelection}
                onClick={() => {
                  setOnglet('selection');
                  setColonne(true);
                }}
              >
                <Etoile pleine={sel.ids.length > 0} taille={14} />
                Ma sélection ({sel.ids.length})
              </button>
            </div>
            <button
              className="colonne-replier"
              onClick={() => setColonne((v) => !v)}
              aria-expanded={colonne}
              aria-label={colonne ? 'Replier la colonne' : 'Déplier la colonne'}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={colonne ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
              </svg>
            </button>
          </div>
          {colonne && (
            <h2 className="colonne-titre">
              {enSelection ? 'Ma sélection' : titreListe}
            </h2>
          )}
          {colonne && (
            <ol className="liste">
              {liste.map((p, i) => {
                const e = etiquette(p);
                return (
                  <li key={p.id}>
                    <button
                      className={p.id === produit ? 'sel' : ''}
                      onClick={() => ouvrir(p.id)}
                    >
                      <span className="rang">
                        {dansLabo ? i + 1 : CLASSEMENT.indexOf(p) + 1}
                      </span>
                      <span className="nom">
                        <b>{p.nom}</b>
                        <small>
                          <i style={{ background: labo(p.labo).couleur }} />
                          {labo(p.labo).titre}
                        </small>
                      </span>
                      <span className="score">
                        {p.scoreOpportunite}
                        <span
                          className={`badge-e ${e}`}
                          title={
                            e === 'etagere' ? 'Sur étagère' : 'Nouvel arôme'
                          }
                        >
                          <IconeEtiquette e={e} taille={11} />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {recherche && !trouves.length && !enSelection && (
                <li className="vide">Aucun produit ni arôme ne correspond.</li>
              )}
              {enSelection && !sel.ids.length && (
                <li className="vide">
                  Rien de retenu pour l’instant : ouvrez un produit et cliquez
                  sur « Retenir ».
                </li>
              )}
            </ol>
          )}
          {colonne && enSelection && sel.ids.length > 0 && (
            <button className="vider" onClick={sel.vider}>
              Vider la sélection
            </button>
          )}
          {colonne && <LegendeEtiquettes pastille={lieu === 'ensemble'} />}
        </section>

        {!suivi && (
          <LegendeEtapes
            lieu={lieu}
            onEtape={(n) => allerA(LIEU_DE_L_ETAPE[n])}
            ouverteAuDepart={false}
          />
        )}

        {estLaboPresent(lieu) && !suivi && (
          <nav className="nav-labos" aria-label="Changer de labo">
            <button
              disabled={iL <= 0}
              onClick={() => allerA(LABOS[iL - 1].id)}
              aria-label="Labo précédent"
            >
              <svg
                width="18"
                height="18"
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
            <span>
              <i style={{ background: labo(lieu).couleur }} />
              {labo(lieu).titre}
            </span>
            <button
              disabled={iL >= LABOS.length - 1}
              onClick={() => allerA(LABOS[iL + 1].id)}
              aria-label="Labo suivant"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
            <button className="retour" onClick={() => allerA('ensemble')}>
              Vue d’ensemble
            </button>
          </nav>
        )}
        {!estLaboPresent(lieu) && lieu !== 'ensemble' && !suivi && (
          <nav className="nav-labos">
            <button className="retour" onClick={() => allerA('ensemble')}>
              Vue d’ensemble
            </button>
          </nav>
        )}

        {suivi && (
          <RecitEtapes
            onArreter={() => {
              arreterSuivi();
              setLieu('ensemble');
            }}
            onAutre={lancer}
            onProduit={(id) => ouvrir(id)}
          />
        )}

        {pOuvert && (
          <PetiteCarte
            p={pOuvert}
            onFermer={() => setProduit(null)}
            retenu={sel.a(pOuvert.id)}
            onRetenir={() => sel.basculer(pOuvert.id)}
            onPrecedent={iP > 0 ? () => ouvrir(freres[iP - 1].id) : undefined}
            onSuivant={
              iP >= 0 && iP < freres.length - 1
                ? () => ouvrir(freres[iP + 1].id)
                : undefined
            }
          />
        )}
      </div>
    </>
  );
}
