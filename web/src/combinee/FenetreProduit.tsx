import { useEffect, useState } from 'react';
import {
  CRITERES,
  etiquette,
  labo,
  MENTION_DONNEES,
  NOM_SOURCE,
  type Preuve,
  type Produit,
} from '../donnees/fictives';
import {
  dateClaire,
  palier,
  rang,
  tendancesDe,
  CLASSEMENT,
} from '../donnees/opportunites';
import { MOT_VERDICT } from '../ui/mots';
import { Courbe } from '../commun/Courbe';
import { IconeEtiquette } from '../commun/Pack';
import './vol.css';

// Le lien d'une preuve (03/12) : son lien si la Data le livre (champ « lien » du pipeline) ; sinon une recherche des
// tendances du produit sur la vraie source (les preuves de démonstration sont fictives : on ne pointe jamais vers un
// faux article).
const e_ = encodeURIComponent;
const RECHERCHE: Record<string, (q: string[]) => string> = {
  'Google Trends': (q) =>
    `https://trends.google.com/trends/explore?q=${e_(q.join(','))}`,
  GDELT: (q) => {
    const t = q.map((x) => `"${x}"`).join(' OR ');
    return `https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&format=html&query=${e_(q.length > 1 ? `(${t})` : t)}`;
  }, // GDELT exige des parenthèses autour d'un OR
  Wikipédia: (q) => `https://fr.wikipedia.org/w/index.php?search=${e_(q[0])}`,
  'Open Food Facts': (q) =>
    `https://fr.openfoodfacts.org/cgi/search.pl?search_simple=1&search_terms=${e_(q.join(' '))}`,
  Presse: (q) =>
    `https://news.google.com/search?hl=fr&gl=FR&ceid=FR:fr&q=${e_(q.join(' '))}`,
  'Banque mondiale': () =>
    'https://www.worldbank.org/en/research/commodity-markets',
};
RECHERCHE['Presse agroalimentaire'] = RECHERCHE.Presse;
const lienPreuve = (x: Preuve, q: string[]) =>
  x.lien ?? RECHERCHE[x.source]?.(q);

// Copie pour la combinée (refonte du 01/12) de src/commun/FenetreProduit.tsx : sans « Retenir » (C3) et sans « Données
// fictives » (C1) ; la 2D garde l'original. La vague 4 y mettra l'objet 3D du produit.
// La fenêtre d'un produit (maquette de Flora, FigJam du 30/11, « Vue produit », revue le 03/12) : à gauche la courbe
// de l'intérêt en tête, puis les preuves et la tendance qui le porte ; au centre le produit, son score, la
// recommandation et le détail du score ; à droite l'action et la composition. Les flèches passent au produit voisin
// dans la liste en cours (le classement filtré). Échap ou la croix ferment.
// Retour du jury (03/12) : 4 preuves au plus (les « Retenu » d'abord, puis par fiabilité), et un bouton déplie les
// autres. La liste revient repliée quand on passe à un autre produit.
// Données du pipeline (02/12) : chaque preuve est une carte cliquable qui ouvre sa source dans un nouvel onglet ;
// « La concurrence » n'est plus montrée quand elle est vide (l'équipe ne l'affiche plus) ; une ligne discrète dit ce
// qui est réel et ce qui est simulé.

// L'origine des textes de l'IA : ils sont pré-calculés en local et figés dans cache/opportunities/ (ADR 0007).
// À mettre à jour si le pipeline est relancé avec un autre modèle ou à une autre date.
const CACHE_IA = { modele: 'qwen3:8b', date: '2 décembre 2026' };

// Le nombre de preuves montrées avant le bouton « Voir les autres preuves ».
const PREUVES_VISIBLES = 4;
export function FenetreProduit({
  p,
  liste,
  onChoisir,
  onFermer,
  etat = 'visible',
}: {
  p: Produit;
  liste: Produit[];
  onChoisir: (id: string) => void;
  onFermer: () => void;
  etat?: 'attente' | 'visible' | 'sortie';
}) {
  const ordre = liste.length ? liste : CLASSEMENT;
  const i = ordre.findIndex((x) => x.id === p.id);
  const precedent = i > 0 ? ordre[i - 1] : undefined;
  const suivant = i >= 0 && i < ordre.length - 1 ? ordre[i + 1] : undefined;
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFermer();
      if (e.key === 'ArrowLeft' && precedent) onChoisir(precedent.id);
      if (e.key === 'ArrowRight' && suivant) onChoisir(suivant.id);
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [precedent, suivant, onChoisir, onFermer]);

  const l = labo(p.labo);
  const pal = palier(p.scoreOpportunite);
  const e = etiquette(p);
  const retenues = p.preuves.filter((x) => x.statut === 'Retenu');
  const termes = tendancesDe(p).map((t) => t.nom);
  // Les « Retenu » d'abord, puis par fiabilité décroissante.
  const preuvesTriees = [...p.preuves].sort(
    (a, b) =>
      Number(b.statut === 'Retenu') - Number(a.statut === 'Retenu') ||
      b.fiabilite - a.fiabilite,
  );
  // La liste dépliée vaut pour un produit : passer au voisin la remet repliée.
  const [deplieePour, setDeplieePour] = useState<string | null>(null);
  const depliee = deplieePour === p.id;
  const autres = Math.max(0, preuvesTriees.length - PREUVES_VISIBLES);
  const preuvesMontrees = depliee
    ? preuvesTriees
    : preuvesTriees.slice(0, PREUVES_VISIBLES);
  return (
    <div className={`fp-voile fp-3d ${etat}`} onClick={onFermer}>
      <div
        className="fp"
        role="dialog"
        aria-modal="true"
        aria-label={`Fiche du produit ${p.nom}`}
        onClick={(ev) => ev.stopPropagation()}
      >
        <button
          className="fp-fermer"
          onClick={onFermer}
          aria-label="Fermer la fiche"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <button
          className="fp-fleche gauche"
          disabled={!precedent}
          onClick={() => precedent && onChoisir(precedent.id)}
          aria-label="Produit précédent"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
        </button>
        <button
          className="fp-fleche droite"
          disabled={!suivant}
          onClick={() => suivant && onChoisir(suivant.id)}
          aria-label="Produit suivant"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>

        <h2 className="fp-titre">{p.nom}</h2>
        <p className="fp-segment">
          {l.titre} · {p.sousCategorie} · rang {rang(p)} sur {CLASSEMENT.length}
        </p>

        <div className="fp-grille">
          {/* ---- La tendance, l'intérêt et les preuves ---- */}
          <section
            className="fp-volet"
            tabIndex={0}
            aria-label="La tendance, l’intérêt et les preuves du produit (défile)"
          >
            <h3 className="fp-courbe-titre">L’intérêt, mesuré et prévu</h3>
            <Courbe p={p} />
            <h3>Les preuves</h3>
            <p className="fp-resume">
              {retenues.length} signaux retenus sur {p.preuves.length}
            </p>
            <ul className="fp-preuves" id={`fp-preuves-${p.id}`}>
              {preuvesMontrees.map((x, k) => {
                const lien = lienPreuve(x, termes);
                const contenu = (
                  <>
                    <span className="t">{x.titre}</span>
                    <span className="m">
                      {NOM_SOURCE[x.source] ?? x.source} · {dateClaire(x.date)}
                    </span>
                    <span className={x.statut === 'Retenu' ? 'v ok' : 'v'}>
                      {x.statut}
                      <small>fiabilité {x.fiabilite} %</small>
                    </span>
                  </>
                );
                return (
                  <li key={`${k}-${x.titre}`}>
                    {lien ? (
                      <a
                        href={lien}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Ouvrir ${NOM_SOURCE[x.source] ?? x.source} (nouvel onglet)`}
                      >
                        {contenu}
                        <span className="hors-ecran">
                          (s’ouvre dans un nouvel onglet)
                        </span>
                      </a>
                    ) : (
                      <div>{contenu}</div>
                    )}
                  </li>
                );
              })}
            </ul>
            {autres > 0 && (
              <button
                type="button"
                className="fp-voir-preuves"
                aria-expanded={depliee}
                aria-controls={`fp-preuves-${p.id}`}
                onClick={() => setDeplieePour(depliee ? null : p.id)}
              >
                {depliee
                  ? 'Masquer'
                  : autres === 1
                    ? 'Voir l’autre preuve'
                    : `Voir les ${autres} autres preuves`}
              </button>
            )}
            <h4>La tendance qui le porte</h4>
            <ul className="fp-tendances">
              {tendancesDe(p).map((t) => (
                <li key={t.id}>
                  <span className={`verdict ${t.verdict}`}>
                    {MOT_VERDICT[t.verdict]}
                  </span>
                  <span>
                    {t.nom}
                    <small>confiance {Math.round(t.confiance * 100)} %</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* ---- Le produit ---- */}
          <section className="fp-centre">
            <div className="fp-pack" aria-hidden="true" />
            <p className="fp-score">
              {p.scoreOpportunite}
              <small>/100</small>
            </p>
            <p className={`fp-reco ${pal.ton}`}>{pal.reco}</p>
            <p className={`fp-etiquette ${e}`}>
              <IconeEtiquette e={e} />
              {e === 'etagere' ? 'Sur étagère' : 'Nouvel arôme'}
            </p>
            <div className="fp-detail-score">
              <h4>Le score, critère par critère</h4>
              <ul className="fp-criteres">
                {CRITERES.map((c, k) => (
                  <li key={c.nom} title={p.notesCriteres?.[k]}>
                    <span className="n">
                      {c.nom}
                      <small>{Math.round(c.poids * 100)} %</small>
                    </span>
                    <span className="b">
                      <i style={{ width: `${p.criteres[k]}%` }} />
                    </span>
                    <span className="s">{p.criteres[k]}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* ---- L'action et la composition ---- */}
          <section
            className="fp-volet"
            tabIndex={0}
            aria-label="L’action et la composition (défile)"
          >
            <h3>L’action</h3>
            <ol className="fp-actions">
              {p.actions.map((a, k) => (
                <li key={`${k}-${a}`}>{a}</li>
              ))}
            </ol>
            <p className="fp-delai">
              <span>Mise sur le marché estimée</span>
              <b>{p.delai}</b>
            </p>
            <h4>Les arômes</h4>
            <ul className="fp-aromes">
              {p.aromes.map((a) => (
                <li key={a.code}>
                  <i style={{ background: a.couleur }} />
                  {a.nom}
                  <small>{a.catalogue ? 'au catalogue' : 'à développer'}</small>
                </li>
              ))}
            </ul>
            <h4>Ce qui le distingue</h4>
            <p className="fp-texte">{p.differenciation}</p>
            {p.concurrence.length > 0 && (
              <>
                <h4>La concurrence</h4>
                <ul className="fp-concurrence">
                  {p.concurrence.map((c) => (
                    <li key={c.produit}>
                      {c.produit}
                      <small>
                        {c.qui}, {c.quand}
                      </small>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
        {MENTION_DONNEES && (
          <p className="fp-mention">
            {MENTION_DONNEES}
            {p.redigeParIA
              ? ` Textes rédigés par une IA (${CACHE_IA.modele}, modèle local), pré-calculés le ${CACHE_IA.date}.`
              : ''}
          </p>
        )}
      </div>
    </div>
  );
}
