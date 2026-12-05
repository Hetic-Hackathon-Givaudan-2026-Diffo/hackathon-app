import { useEffect, useState } from 'react';
import {
  CRITERES,
  etiquette,
  labo,
  NOM_SOURCE,
  type Produit,
} from '../donnees/fictives';
import {
  dateClaire,
  palier,
  recommandation,
  tendancesDe,
} from '../donnees/opportunites';
import { IconeEtiquette } from '../commun/Pack';
import { Courbe } from '../commun/Courbe';
import { BoutonRetenir } from '../commun/selection';
import { MOT_VERDICT } from '../ui/mots';

// La petite carte d'un produit (retour du test, 30/11 : « une petite carte, pas un gros panneau ») : la recommandation en haut,
// le score, le verdict de sa tendance et deux sources datées ; le reste se déplie à la demande.
// Audit UX du 30/11 : Échap la ferme, « Retenir » l'ajoute à la sélection, le bouton du détail reste en haut du détail,
// et la courbe de prévision fait partie du détail.
export function PetiteCarte({
  p,
  onFermer,
  onSuivant,
  onPrecedent,
  retenu,
  onRetenir,
}: {
  p: Produit;
  onFermer: () => void;
  onSuivant?: () => void;
  onPrecedent?: () => void;
  retenu: boolean;
  onRetenir: () => void;
}) {
  const [detail, setDetail] = useState(false);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFermer();
      if (e.key === 'ArrowLeft' && onPrecedent) onPrecedent();
      if (e.key === 'ArrowRight' && onSuivant) onSuivant();
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [onFermer, onPrecedent, onSuivant]);
  const l = labo(p.labo);
  const pal = palier(p.scoreOpportunite);
  const e = etiquette(p);
  const sources = p.preuves.filter((x) => x.statut === 'Retenu').slice(0, 2);
  return (
    <aside
      className={`carte${detail ? ' depliee' : ''}`}
      aria-label={`Fiche courte : ${p.nom}`}
    >
      <header className="carte-tete">
        <span className="carte-segment">
          <i style={{ background: l.couleur }} />
          {l.titre}
        </span>
        <span className="carte-nav">
          <button
            onClick={onPrecedent}
            disabled={!onPrecedent}
            aria-label="Produit précédent"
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
            onClick={onSuivant}
            disabled={!onSuivant}
            aria-label="Produit suivant"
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
          <button onClick={onFermer} aria-label="Fermer (Échap)">
            <svg
              width="16"
              height="16"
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
      </header>
      <h2>{p.nom}</h2>
      <div className="carte-score">
        <b>
          {p.scoreOpportunite}
          <small>/100</small>
        </b>
        <span>
          <strong className={pal.ton}>{pal.reco}</strong>
          <span className={`badge-e ${e}`}>
            <IconeEtiquette e={e} taille={12} />
            {e === 'etagere' ? 'Sur étagère' : 'Nouvel arôme'}
          </span>
        </span>
      </div>
      <p className="carte-phrase">{recommandation(p)}</p>
      <BoutonRetenir retenu={retenu} onClick={onRetenir} />
      <h3>Pourquoi</h3>
      <ul className="carte-tendances">
        {tendancesDe(p).map((t) => (
          <li key={t.id}>
            <span className={`verdict ${t.verdict}`}>
              {MOT_VERDICT[t.verdict]}
            </span>
            {t.nom}
            <small>confiance {Math.round(t.confiance * 100)} %</small>
          </li>
        ))}
      </ul>
      <ul className="carte-sources">
        {sources.map((x) => (
          <li key={x.titre}>
            {x.titre}
            <small>
              {NOM_SOURCE[x.source] ?? x.source} · {dateClaire(x.date)}
            </small>
          </li>
        ))}
      </ul>
      <button
        className="carte-plus"
        onClick={() => setDetail((v) => !v)}
        aria-expanded={detail}
      >
        {detail ? 'Moins de détail' : 'Voir le détail'}
      </button>
      {detail && (
        <div className="carte-detail">
          <h3>L’intérêt, mesuré et prévu</h3>
          <Courbe p={p} largeur={320} hauteur={110} />
          <h3>Le score, critère par critère</h3>
          <ul className="fp-criteres">
            {CRITERES.map((c, k) => (
              <li key={c.nom}>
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
          <h3>L’action</h3>
          <ol className="carte-actions">
            {p.actions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
          <p className="carte-delai">
            Mise sur le marché estimée : <b>{p.delai}</b>
          </p>
          <h3>Les arômes</h3>
          <ul className="fp-aromes">
            {p.aromes.map((a) => (
              <li key={a.code}>
                <i style={{ background: a.couleur }} />
                {a.nom}
                <small>{a.catalogue ? 'au catalogue' : 'à développer'}</small>
              </li>
            ))}
          </ul>
          <h3>Ce qui le distingue</h3>
          <p className="carte-phrase">{p.differenciation}</p>
          <h3>La concurrence</h3>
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
        </div>
      )}
    </aside>
  );
}
