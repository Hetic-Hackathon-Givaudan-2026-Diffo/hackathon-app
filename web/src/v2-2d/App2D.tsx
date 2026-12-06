import { useEffect, useMemo, useRef, useState } from 'react';
import {
  etiquette,
  labo,
  LABOS,
  NOM_SOURCE,
  type Etiquette,
  type IdLaboPresent,
  type Produit,
} from '../donnees/fictives';
import { CLASSEMENT, cherche } from '../donnees/opportunites';
import { FenetreProduit } from '../commun/FenetreProduit';
import { IconeEtiquette, Pack } from '../commun/Pack';
import { LegendeEtiquettes } from '../commun/Legende';
import { Etoile, useSelection } from '../commun/selection';

// v2 2D (test du 01/12) : le prototype TrendLab des Products, la paillasse et ses tubes, repris sur les données communes.
// Ce qui change (retour du test, 30/11 ; les Products, FigJam du 30/11) : les 7 segments de Givaudan dans le filtre, les étiquettes
// « sur étagère » et « nouvel arôme », la recherche par produit ou par arôme, la fiche du produit en fenêtre avec la
// recommandation en haut et les sources derrière le score, les polices du projet (D13), et une petite porte vers l'usine.

const LARGEUR = 1280;
const HAUTEUR = 800;
type Filtre = 'tout' | Etiquette;

function useEchelle() {
  const [e, setE] = useState({ k: 1, w: LARGEUR, h: HAUTEUR });
  useEffect(() => {
    const calc = () => {
      const k = Math.min(
        window.innerWidth / LARGEUR,
        window.innerHeight / HAUTEUR,
      );
      setE({ k, w: window.innerWidth / k, h: window.innerHeight / k });
    };
    calc();
    window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
  }, []);
  return e;
}

const niveau = (s: number) =>
  Math.max(14, Math.min(144, 14 + ((s - 30) * 130) / 70));
const teinte = (s: number) => {
  const v = Math.round(214 - (44 * Math.max(0, Math.min(100, s))) / 100);
  return `rgb(${v},${v},${v})`;
};

function Alambic() {
  // L'illustration de la distillerie, reprise telle quelle du prototype des Products.
  return (
    <svg viewBox="0 0 560 610" aria-hidden="true">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M420 150V290Q420 300 430 300H483A25.5 25.5 0 0 1 483 351H385A25.5 25.5 0 0 0 385 402H483A25.5 25.5 0 0 1 483 453H385A25.5 25.5 0 0 0 385 504H483A25.5 25.5 0 0 1 483 555H334Q314 555 314 535V405Q314 385 294 385H255Q245 385 238 392L188 437"
          stroke="var(--pipe)"
          strokeWidth={22}
        />
        <path
          className="flow"
          d="M420 150V290Q420 300 430 300H483A25.5 25.5 0 0 1 483 351H385A25.5 25.5 0 0 0 385 402H483A25.5 25.5 0 0 1 483 453H385A25.5 25.5 0 0 0 385 504H483A25.5 25.5 0 0 1 483 555H334Q314 555 314 535V405Q314 385 294 385H255Q245 385 238 392L188 437"
          stroke="var(--g1)"
          strokeWidth={4}
        />
      </g>
      <rect x="470" y="97" width="90" height="11" fill="var(--pipe)" />
      <circle cx="420" cy="103" r="53.5" fill="var(--pipe)" />
      <clipPath id="c2">
        <circle cx="420" cy="103" r="46" />
      </clipPath>
      <g clipPath="url(#c2)">
        <path
          className="wave"
          fill="var(--g1)"
          d="M360 92q15-9 30 0t30 0t30 0t30 0t30 0t30 0V160H360z"
        />
      </g>
      <polygon points="74,237 205,237 151,322 129,322" fill="var(--pipe)" />
      <rect x="129" y="320" width="22" height="30" fill="var(--pipe)" />
      <rect x="122" y="341" width="36" height="100" fill="var(--pipe)" />
      <rect x="116" y="333" width="48" height="10" rx="3" fill="var(--pipe)" />
      <circle cx="140" cy="472" r="62" fill="var(--pipe)" />
      <clipPath id="c1">
        <circle cx="140" cy="472" r="54" />
      </clipPath>
      <g clipPath="url(#c1)">
        <path
          className="wave"
          fill="var(--g1)"
          d="M80 460q15-5 30 0t30 0t30 0t30 0t30 0t30 0V540H80z"
        />
        <circle cx="119" cy="456" r="16" fill="var(--g1)" />
        <circle cx="169" cy="454" r="9" fill="var(--g1)" />
        <circle className="bub" cx="110" cy="500" r="4" fill="var(--pipe)" />
        <circle
          className="bub"
          style={{ animationDelay: '-.9s' }}
          cx="150"
          cy="510"
          r="3"
          fill="var(--pipe)"
        />
        <circle
          className="bub"
          style={{ animationDelay: '-1.7s' }}
          cx="175"
          cy="495"
          r="4"
          fill="var(--pipe)"
        />
      </g>
      <path
        d="M46 610L62 525M234 610L218 525"
        stroke="var(--teal)"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M50 515h180c0 8-4 12-10 12H60c-6 0-10-4-10-12z"
        fill="var(--teal)"
      />
      <g className="flame">
        <path
          d="M140 538c10 10 17 18 17 30 0 10-7 16-17 16s-17-6-17-16c0-12 7-20 17-30z"
          fill="var(--g1)"
        />
        <path
          d="M140 556c5 5 8 9 8 14 0 5-3 8-8 8s-8-3-8-8c0-5 3-9 8-14z"
          fill="var(--pipe)"
        />
      </g>
      <path d="M99 610c0-18 18-30 41-30s41 12 41 30z" fill="var(--teal)" />
      <g transform="translate(106 49)">
        <path
          className="drop"
          d="M10 0C10 0 0 14 0 19a10 10 0 0 0 20 0C20 14 10 0 10 0z"
          fill="var(--g1)"
        />
      </g>
      <g transform="translate(153 117)">
        <path
          className="drop"
          style={{ animationDelay: '-1.07s' }}
          d="M10 0C10 0 0 14 0 19a10 10 0 0 0 20 0C20 14 10 0 10 0z"
          fill="var(--g1)"
        />
      </g>
      <g transform="translate(116 167)">
        <path
          className="drop"
          style={{ animationDelay: '-2.13s' }}
          d="M10 0C10 0 0 14 0 19a10 10 0 0 0 20 0C20 14 10 0 10 0z"
          fill="var(--g1)"
        />
      </g>
    </svg>
  );
}

// Les deux cases sous l'alambic : un signal récolté, puis ce que l'analyse en a fait.
function Defilement({ liste }: { liste: Produit[] }) {
  const pool = useMemo(
    () => liste.flatMap((p) => p.preuves.map((x) => ({ p, x }))),
    [liste],
  );
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    setI(0);
    const t = setInterval(() => {
      setPhase(1);
      setTimeout(() => {
        setI((v) => v + 1);
        setPhase(0);
      }, 220);
    }, 3400);
    return () => clearInterval(t);
  }, [pool]);
  const s = pool.length ? pool[i % pool.length] : undefined;
  return (
    <div id="bar">
      <div className="bc">
        <b>Les signaux</b>
        <span className={phase ? 'out' : ''}>
          {s
            ? `${s.x.titre} : ${NOM_SOURCE[s.x.source] ?? s.x.source}`
            : 'Aucun signal sur cette sélection'}
        </span>
      </div>
      <div className="bc">
        <b>L’analyse</b>
        <span className={phase ? 'out' : ''}>
          {s
            ? `${s.p.nom} : ${s.x.statut.toLowerCase()}, fiabilité ${s.x.fiabilite} %`
            : ''}
        </span>
      </div>
    </div>
  );
}

export default function App2D() {
  const { k, w, h } = useEchelle();
  const [segments, setSegments] = useState<IdLaboPresent[]>([]);
  const [filtre, setFiltre] = useState<Filtre>('tout');
  const [q, setQ] = useState('');
  const [choisi, setChoisi] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [filtresOuverts, setFiltresOuverts] = useState(true);
  const banc = useRef<HTMLDivElement>(null);
  const sel = useSelection();
  const [vueListe, setVueListe] = useState<'classement' | 'selection'>(
    'classement',
  );
  const [vue, setVue] = useState({
    premier: 1,
    dernier: 1,
    gauche: false,
    droite: false,
  });

  // Le classement suit le segment et l'étiquette ; la recherche ne filtre que la liste de gauche (comme TrendLab).
  const classement = useMemo(
    () =>
      CLASSEMENT.filter(
        (p) =>
          (!segments.length || segments.includes(p.labo)) &&
          (filtre === 'tout' || etiquette(p) === filtre),
      ),
    [segments, filtre],
  );
  const trouves = useMemo(() => {
    if (vueListe === 'selection')
      return CLASSEMENT.filter((p) => sel.ids.includes(p.id));
    const ids = new Set(cherche(q).map((p) => p.id));
    return classement.filter((p) => ids.has(p.id));
  }, [q, classement, vueListe, sel.ids]);
  const rangDe = (p: Produit) => classement.indexOf(p) + 1;

  const majVue = () => {
    const b = banc.current;
    if (!b) return;
    const n = classement.length;
    const premier = Math.min(
      n,
      Math.max(0, Math.floor((b.scrollLeft - 560) / 90)) + 1,
    );
    const dernier = Math.min(
      n,
      Math.max(
        premier,
        Math.floor((b.scrollLeft + b.clientWidth - 10 - 560) / 90) + 1,
      ),
    );
    setVue({
      premier,
      dernier,
      gauche: b.scrollLeft > 1,
      droite: b.scrollLeft < b.scrollWidth - b.clientWidth - 1,
    });
  };
  useEffect(() => {
    if (banc.current) banc.current.scrollLeft = 0;
    majVue();
  }, [classement, w]);

  // La molette fait défiler la paillasse de côté ; un glisser aussi.
  useEffect(() => {
    const b = banc.current;
    if (!b) return;
    const roue = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        b.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };
    b.addEventListener('wheel', roue, { passive: false });
    return () => b.removeEventListener('wheel', roue);
  }, []);
  const glisse = useRef({ bas: false, x: 0, s: 0, bouge: false });

  const allerA = (id: string) => {
    setChoisi(id);
    const i = classement.findIndex((p) => p.id === id);
    if (i < 0 || !banc.current) return;
    banc.current.scrollTo({
      left: Math.max(0, 560 + i * 90 + 45 - banc.current.clientWidth / 2),
      behavior: 'smooth',
    });
  };
  const ouvrir = (id: string) => {
    setChoisi(id);
    setOuvert(id);
  };
  const produitOuvert = ouvert
    ? CLASSEMENT.find((p) => p.id === ouvert)
    : undefined;

  return (
    <>
      <div
        id="app"
        style={{
          ['--k' as string]: k,
          ['--w' as string]: `${w}px`,
          ['--h' as string]: `${h}px`,
        }}
      >
        <header id="top">
          <div className="brand">TrendLab</div>
          <div className="right">
            <span className="mock">
              Tendances : données réelles (Google Trends, GDELT, YouTube).
              Catalogue d’arômes simulé.
            </span>
            <div className="me">
              <i />
              Camille
            </div>
          </div>
        </header>

        <aside id="side" aria-label="Filtres et recherche">
          <button
            className="fhead"
            aria-expanded={filtresOuverts}
            onClick={() => setFiltresOuverts((v) => !v)}
          >
            Filtrer par…
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {filtresOuverts && (
            <div className="fwrap">
              <div className="lbl">Segment</div>
              <div className="chips">
                <button
                  className="chip add"
                  aria-haspopup="true"
                  aria-label="Ajouter un segment"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenu((v) => !v);
                  }}
                >
                  +
                </button>
                {segments.map((s) => (
                  <span key={s} className="chip">
                    {labo(s).titre}
                    <button
                      className="x"
                      aria-label={`Retirer ${labo(s).titre}`}
                      onClick={() =>
                        setSegments((v) => v.filter((x) => x !== s))
                      }
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      >
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  </span>
                ))}
                {!segments.length && (
                  <span className="tous">Tous les segments</span>
                )}
              </div>
              {menu && (
                <div className="menu" onClick={(e) => e.stopPropagation()}>
                  {LABOS.filter((l) => !segments.includes(l.id)).map((l) => (
                    <button
                      key={l.id}
                      onClick={() => {
                        setSegments((v) => [...v, l.id]);
                        setMenu(false);
                      }}
                    >
                      {l.titre}
                      <small>
                        {CLASSEMENT.filter((p) => p.labo === l.id).length}
                      </small>
                    </button>
                  ))}
                </div>
              )}
              <div className="lbl">Arômes</div>
              <div className="onglets" role="tablist">
                {(['tout', 'etagere', 'nouvel-arome'] as Filtre[]).map((f) => (
                  <button
                    key={f}
                    role="tab"
                    aria-selected={filtre === f}
                    onClick={() => setFiltre(f)}
                  >
                    {f !== 'tout' && <IconeEtiquette e={f} taille={13} />}
                    {f === 'tout'
                      ? 'Tout'
                      : f === 'etagere'
                        ? 'Sur étagère'
                        : 'Nouvel arôme'}
                  </button>
                ))}
              </div>
              <LegendeEtiquettes />
            </div>
          )}
          <div className="vues-liste" role="tablist">
            <button
              role="tab"
              aria-selected={vueListe === 'classement'}
              onClick={() => setVueListe('classement')}
            >
              Le classement
            </button>
            <button
              role="tab"
              aria-selected={vueListe === 'selection'}
              onClick={() => setVueListe('selection')}
            >
              <Etoile pleine={sel.ids.length > 0} taille={13} />
              Ma sélection ({sel.ids.length})
            </button>
          </div>
          <div className="sh">
            <b>{vueListe === 'selection' ? 'Ma sélection' : 'Recherche'}</b>
            <small>
              {trouves.length} produit{trouves.length > 1 ? 's' : ''}
              {vueListe === 'selection' && sel.ids.length > 0 ? '' : ''}
            </small>
          </div>
          {vueListe === 'classement' && (
            <div className="search">
              <input
                type="search"
                value={q}
                placeholder="Un produit ou un arôme"
                aria-label="Rechercher un produit ou un arôme"
                autoComplete="off"
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && trouves[0]) ouvrir(trouves[0].id);
                }}
              />
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-4-4" />
              </svg>
            </div>
          )}
          {vueListe === 'selection' && sel.ids.length > 0 && (
            <button className="vider" onClick={sel.vider}>
              Vider la sélection
            </button>
          )}
          <div id="grid" role="list">
            {trouves.length ? (
              trouves.map((p) => {
                const l = labo(p.labo);
                const e = etiquette(p);
                return (
                  <button
                    key={p.id}
                    className={`row${p.id === choisi ? ' sel' : ''}`}
                    role="listitem"
                    title={p.nom}
                    onClick={() =>
                      p.id === choisi ? ouvrir(p.id) : allerA(p.id)
                    }
                    onDoubleClick={() => ouvrir(p.id)}
                  >
                    <span className="rk">
                      {vueListe === 'selection'
                        ? CLASSEMENT.indexOf(p) + 1
                        : rangDe(p)}
                    </span>
                    <span className="ri">
                      <Pack forme={l.pack} couleur={l.couleur} taille={18} />
                    </span>
                    <span className="rn">
                      <b>{p.nom}</b>
                      <small>
                        {sel.a(p.id) && <Etoile pleine taille={10} />} {l.titre}{' '}
                        · {p.preuves.length} sources
                      </small>
                    </span>
                    <span className="rs">
                      <b>{p.scoreOpportunite}</b>
                      <span
                        className={`badge-e ${e}`}
                        title={e === 'etagere' ? 'Sur étagère' : 'Nouvel arôme'}
                      >
                        <IconeEtiquette e={e} taille={11} />
                      </span>
                    </span>
                  </button>
                );
              })
            ) : (
              <p className="empty">
                {vueListe === 'selection'
                  ? 'Rien de retenu pour l’instant : ouvrez un produit et cliquez sur « Retenir ».'
                  : 'Aucun produit trouvé pour cette recherche.'}
              </p>
            )}
          </div>
        </aside>

        <main id="stage" aria-label="Paillasse : classement des opportunités">
          <div
            id="bench"
            ref={banc}
            tabIndex={0}
            onScroll={majVue}
            aria-label="Classement des produits, défilement horizontal"
            onMouseDown={(e) => {
              if (e.button === 0)
                glisse.current = {
                  bas: true,
                  x: e.clientX,
                  s: banc.current!.scrollLeft,
                  bouge: false,
                };
            }}
            onMouseMove={(e) => {
              const g = glisse.current;
              if (!g.bas) return;
              const dx = e.clientX - g.x;
              if (Math.abs(dx) > 5) g.bouge = true;
              if (g.bouge) banc.current!.scrollLeft = g.s - dx / k;
            }}
            onMouseUp={() => {
              glisse.current.bas = false;
            }}
            onMouseLeave={() => {
              glisse.current.bas = false;
            }}
            onClickCapture={(e) => {
              if (glisse.current.bouge) {
                e.stopPropagation();
                e.preventDefault();
                glisse.current.bouge = false;
              }
            }}
          >
            <div id="rail" style={{ ['--n' as string]: classement.length }}>
              <div id="lab">
                <Alambic />
              </div>
              <Defilement liste={classement} />
              <div id="slots">
                {!classement.length && (
                  <p className="none">
                    Aucune opportunité pour ces filtres. Retirez un filtre pour
                    élargir.
                  </p>
                )}
                {classement.map((p, i) => {
                  const l = labo(p.labo);
                  const e = etiquette(p);
                  const lib = `${p.nom}, score ${p.scoreOpportunite} sur 100, rang ${i + 1}`;
                  return (
                    <div
                      key={p.id}
                      className={`slot${p.id === choisi ? ' sel' : ''}`}
                      style={{ ['--i' as string]: i }}
                    >
                      <div className="s-pipe" />
                      <div className="s-rod" />
                      <div className="s-conn" />
                      <div className="s-dt" />
                      <div className="s-drip" />
                      <button
                        className="tube"
                        type="button"
                        aria-label={`${lib}. Ouvrir la fiche`}
                        style={{
                          ['--lc' as string]: teinte(p.scoreOpportunite),
                        }}
                        onClick={() => ouvrir(p.id)}
                      >
                        <span
                          className="liq"
                          style={{ height: `${niveau(p.scoreOpportunite)}px` }}
                        />
                        <span className="sc">{p.scoreOpportunite}</span>
                      </button>
                      <div className="s-bar" />
                      <div className="s-up" />
                      <div className="s-base" />
                      <button
                        className="lab"
                        type="button"
                        aria-label={`${lib}. Ouvrir la fiche`}
                        onClick={() => ouvrir(p.id)}
                      >
                        <Pack forme={l.pack} couleur={l.couleur} taille={20} />
                        <span className="nm">{p.nom}</span>
                        <span className="rk">{i + 1}</span>
                        <span className={`badge-e ${e}`}>
                          <IconeEtiquette e={e} taille={10} />
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="tail" />
            </div>
          </div>
          <div id="nav">
            <span>
              {classement.length
                ? `Classement ${vue.premier} à ${vue.dernier} sur ${classement.length}`
                : 'Aucun produit'}
            </span>
            <button
              disabled={!vue.gauche}
              aria-label="Meilleurs scores"
              onClick={() =>
                banc.current?.scrollBy({ left: -270, behavior: 'smooth' })
              }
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
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
            <button
              disabled={!vue.droite}
              aria-label="Scores plus bas"
              onClick={() =>
                banc.current?.scrollBy({ left: 270, behavior: 'smooth' })
              }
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
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </div>
          {/* La petite porte demandée au test : l'usine en coulisses, pour qui veut voir comment le score se fabrique. */}
          <a
            className="porte"
            href="../v2-3d/?play&depuis=2d"
            title="Voir l’usine qui fabrique le score"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17" />
              <path d="M3 21h18" />
              <circle cx="14" cy="12.5" r="1" fill="currentColor" />
            </svg>
            Entrer dans l’usine
          </a>
        </main>
        {/* Le calque qui ferme le menu des segments vit sous le menu, dans la même page (audit UX du 30/11 : posé au-dessus, il avalait le clic). */}
        {menu && <div className="clic-dehors" onClick={() => setMenu(false)} />}
      </div>
      {produitOuvert && (
        <FenetreProduit
          p={produitOuvert}
          liste={classement}
          onChoisir={(id) => {
            setOuvert(id);
            setChoisi(id);
          }}
          onFermer={() => setOuvert(null)}
          retenu={sel.a(produitOuvert.id)}
          onRetenir={() => sel.basculer(produitOuvert.id)}
        />
      )}
    </>
  );
}
