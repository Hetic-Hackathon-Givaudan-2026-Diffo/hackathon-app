import { useEffect, useRef, useState } from 'react';
import {
  ETAPES_TRAITEMENT,
  LABOS,
  labo,
  NOM_SOURCE,
  PRODUITS,
  TENDANCES,
  type IdLaboPresent,
} from '../donnees/fictives';
import { fortsDu } from '../donnees/opportunites';
import { estLaboPresent, type Lieu } from '../batiment/plan';
import { monde } from '../chaine/programmes';
import { MOT_VERDICT } from '../ui/mots';
import { useTic } from '../ui/Raisons';

// Les pièces d'interface communes à la v2 3D et à la combinée : le choix du labo, la recherche, le récit de
// « Play me » (le parcours d'un signal à travers les quatre étapes) et la légende des étapes.

// ---------- Le choix du labo (retours des Products : « filtre déroulant ; à la sélection, focus sur le segment ») ----------
export function ChoixLabo({
  lieu,
  onChoisir,
}: {
  lieu: Lieu;
  onChoisir: (l: Lieu) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOuvert(false);
    };
    window.addEventListener('mousedown', dehors);
    return () => window.removeEventListener('mousedown', dehors);
  }, [ouvert]);
  const titre = estLaboPresent(lieu) ? labo(lieu).titre : 'Tous les labos';
  return (
    <div className="choix-labo" ref={ref}>
      <button
        className="choix-bouton"
        aria-haspopup="listbox"
        aria-expanded={ouvert}
        onClick={() => setOuvert((v) => !v)}
      >
        {estLaboPresent(lieu) && (
          <i style={{ background: labo(lieu).couleur }} />
        )}
        <span>{titre}</span>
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
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {ouvert && (
        <ul className="choix-liste" role="listbox">
          <li>
            <button
              role="option"
              aria-selected={!estLaboPresent(lieu)}
              onClick={() => {
                onChoisir('ensemble');
                setOuvert(false);
              }}
            >
              Tous les labos
            </button>
          </li>
          {LABOS.map((l) => (
            <li key={l.id}>
              <button
                role="option"
                aria-selected={lieu === l.id}
                onClick={() => {
                  onChoisir(l.id);
                  setOuvert(false);
                }}
              >
                <i style={{ background: l.couleur }} />
                {l.titre}
                {fortsDu(l.id) > 0 && (
                  <small>{fortsDu(l.id)} en priorité</small>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- La recherche, par arôme ou par produit, avec sa croix pour revenir à la vue par défaut ----------
export function Recherche({
  q,
  setQ,
  onValider,
}: {
  q: string;
  setQ: (s: string) => void;
  onValider?: () => void;
}) {
  return (
    <div className="recherche">
      <svg
        width="17"
        height="17"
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
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Rechercher un arôme ou un produit"
        aria-label="Rechercher un arôme ou un produit"
        onKeyDown={(e) => {
          if (e.key === 'Enter') onValider?.();
          if (e.key === 'Escape') setQ('');
        }}
      />
      {q && (
        <button
          className="recherche-x"
          onClick={() => setQ('')}
          aria-label="Effacer la recherche"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
    </div>
  );
}

// ---------- Les quatre étapes ----------
export const etapeDuLieu = (l: Lieu): number | null =>
  l === 'mine'
    ? 1
    : l === 'sentinelles' || l === 'garde-fous' || l === 'benne'
      ? 2
      : l === 'juges'
        ? 3
        : estLaboPresent(l)
          ? 4
          : null;
export const LIEU_DE_L_ETAPE: Record<number, Lieu> = {
  1: 'mine',
  2: 'garde-fous',
  3: 'juges',
  4: 'labo-sucre',
};

// La légende des étapes : repliable ; un clic sur une étape y emmène et l'explique, chiffres du jour compris.
export function LegendeEtapes({
  lieu,
  onEtape,
  ouverteAuDepart = true,
}: {
  lieu: Lieu;
  onEtape: (n: number) => void;
  ouverteAuDepart?: boolean;
}) {
  const [ouverte, setOuverte] = useState(ouverteAuDepart);
  const active = etapeDuLieu(lieu);
  return (
    <section
      className={`legende${ouverte ? '' : ' repliee'}`}
      aria-label="Comment le score se fabrique"
    >
      <button
        className="legende-tete"
        onClick={() => setOuverte((v) => !v)}
        aria-expanded={ouverte}
      >
        <span>Comment le score se fabrique</span>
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
          <path d={ouverte ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
        </svg>
      </button>
      {ouverte && (
        <ol>
          {ETAPES_TRAITEMENT.map((e) => (
            <li key={e.numero} className={active === e.numero ? 'active' : ''}>
              <button onClick={() => onEtape(e.numero)}>
                <span className="num">{e.numero}</span>
                <span className="corps">
                  <b>{e.nom}</b>
                  {active === e.numero && (
                    <span className="phrase">{e.phrase}</span>
                  )}
                  <small>{e.chiffre}</small>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// ---------- « Play me » : le récit du parcours d'un signal, étape par étape ----------
export function RecitEtapes({
  onArreter,
  onAutre,
  onProduit,
}: {
  onArreter: () => void;
  onAutre: () => void;
  onProduit: (id: string) => void;
}) {
  useTic(250);
  const v = monde.suivi;
  if (!v) return null;
  const n = etapeDuLieu(v.etape) ?? 1;
  const t = TENDANCES.find((x) => x.id === v.signal.tendance);
  const source = v.signal.source
    ? (NOM_SOURCE[v.signal.source] ?? v.signal.source)
    : 'une source ouverte';
  const p = t ? PRODUITS.find((x) => x.tendances.includes(t.id)) : undefined;
  let phrase: string;
  if (n === 1) phrase = `Un signal est récolté dans ${source}.`;
  else if (n === 2)
    phrase = t
      ? `Des règles simples le rangent sous la tendance « ${t.nom} » et vérifient qu’il n’est ni un doublon, ni hors sujet.`
      : 'Des règles simples cherchent à quelle tendance il appartient.';
  else if (n === 3)
    phrase = t
      ? `Les IA entraînées jugent la tendance « ${t.nom} » : ${MOT_VERDICT[t.verdict].toLowerCase()}.`
      : 'Les IA entraînées jugent sa tendance.';
  else
    phrase = p
      ? `Il arrive au labo ${labo(p.labo as IdLaboPresent).court} : le score de « ${p.nom} » est recalculé, ${p.scoreOpportunite} sur 100.`
      : 'Il arrive au labo : le score du produit est recalculé.';
  return (
    <section className="recit" aria-live="polite">
      <ol className="recit-etapes">
        {ETAPES_TRAITEMENT.map((e) => (
          <li
            key={e.numero}
            className={
              e.numero < n || v.fini
                ? 'faite'
                : e.numero === n
                  ? 'en-cours'
                  : ''
            }
          >
            <span>{e.numero}</span>
            {e.nom}
          </li>
        ))}
      </ol>
      <p className="recit-texte">{phrase}</p>
      <div className="recit-actions">
        {v.fini && p && (
          <button className="principal" onClick={() => onProduit(p.id)}>
            Voir « {p.nom} »
          </button>
        )}
        {v.fini && <button onClick={onAutre}>Suivre un autre signal</button>}
        <button onClick={onArreter}>{v.fini ? 'Fermer' : 'Arrêter'}</button>
      </div>
    </section>
  );
}

export function BoutonPlay({
  onClick,
  actif,
}: {
  onClick: () => void;
  actif: boolean;
}) {
  return (
    <button
      className={`play${actif ? ' actif' : ''}`}
      onClick={onClick}
      title="Suivre un signal à travers les quatre étapes"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
      </svg>
      <span>Play me !</span>
    </button>
  );
}
