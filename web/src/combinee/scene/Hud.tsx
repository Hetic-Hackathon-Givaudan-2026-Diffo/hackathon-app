import { useEffect, useRef, useState } from 'react';
import {
  ETAPES_TRAITEMENT,
  LABOS,
  labo,
  MENTION_DONNEES,
} from '../../donnees/fictives';
import { fortsDu } from '../../donnees/opportunites';
import { estLaboPresent, type Lieu } from '../../batiment/plan';
import { useTic } from '../../ui/Raisons';
import { etatParcours, etapeDeLieu, NB_ETAPES } from '../parcours';

// Copie pour la combinée (refonte du 01/12) des pièces d'interface de src/scene/Hud.tsx : le choix du labo, la
// recherche, et le menu « Les coulisses », qui remplace le bouton « Play me », la légende des étapes et le récit
// du parcours (le panneau RecitEtapes disparaît).

// ---------- Le choix du labo (retours des Products : « filtre déroulant ; à la sélection, focus sur le segment ») ----------
// onSurvol : le labo survolé dans la liste, pour l'allumer dans la 3D (03/12).
export function ChoixLabo({
  lieu,
  onChoisir,
  onSurvol,
}: {
  lieu: Lieu;
  onChoisir: (l: Lieu) => void;
  onSurvol?: (id: string | null) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  // La liste fermée, plus aucun labo n'est survolé. onSurvol doit être stable (chez le parent, c'est le setter d'un
  // useState) : l'effet ne rejoue qu'à l'ouverture ou à la fermeture.
  useEffect(() => {
    if (!ouvert) onSurvol?.(null);
  }, [ouvert, onSurvol]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOuvert(false);
    };
    window.addEventListener('mousedown', dehors);
    return () => window.removeEventListener('mousedown', dehors);
  }, [ouvert]);
  const titre = estLaboPresent(lieu) ? labo(lieu).titre : 'Vue d’ensemble';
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
        <span className="choix-chevron" aria-hidden="true">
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
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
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
              Vue d’ensemble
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
                onMouseEnter={() => onSurvol?.(l.id)}
                onMouseLeave={() => onSurvol?.(null)}
                onFocus={() => onSurvol?.(l.id)}
                onBlur={() => onSurvol?.(null)}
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
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Recherche"
        aria-label="Rechercher un arôme ou un produit"
        onKeyDown={(e) => {
          if (e.key === 'Enter') onValider?.();
          if (e.key === 'Escape') setQ('');
        }}
      />
      {q ? (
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
      ) : (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M20 20l-4.8-4.8" />
        </svg>
      )}
    </div>
  );
}

// ---------- « Les coulisses » : les quatre étapes, et les commandes du parcours d'un signal ----------
// Hors parcours : un menu déroulant (replié au départ) ; un clic sur une étape emmène voir l'endroit, et le bouton
// lance le parcours d'un signal. Pendant le parcours : le menu reste ouvert, l'étape en cours s'allume avec sa phrase,
// et les commandes sont celles d'un lecteur (précédente, pause ou reprise, suivante, arrêter).
const Icone = ({ d, taille = 16 }: { d: string; taille?: number }) => (
  <svg
    width={taille}
    height={taille}
    viewBox="0 0 24 24"
    fill="currentColor"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinejoin="round"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);
const D_LECTURE = 'M7 4.5v15l12.5-7.5z';
const D_PAUSE = 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z';
const D_STOP = 'M6.5 6.5h11v11h-11z';
const D_PRECEDENT = 'M7 5v14M18 5v14L9.5 12z';
const D_SUIVANT = 'M17 5v14M6 5v14l8.5-7z';

export function LesCoulisses({
  lieu,
  suivi,
  enPause,
  fenetreOuverte = false,
  onLancer,
  onArreter,
  onPause,
  onPrecedente,
  onSuivante,
  onEtape,
}: {
  lieu: Lieu;
  suivi: boolean;
  enPause: boolean;
  /** Une fenêtre produit s'ouvre : le menu se replie (il ne reste pas ouvert derrière elle). */
  fenetreOuverte?: boolean;
  onLancer: () => void;
  onArreter: () => void;
  onPause: () => void;
  onPrecedente: () => void;
  onSuivante: () => void;
  onEtape: (n: number) => void;
}) {
  useTic(250); // le parcours avance dans la simulation : on relit l'étape quatre fois par seconde
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    if (fenetreOuverte) setOuvert(false);
  }, [fenetreOuverte]);
  const parcours = suivi ? etatParcours() : null;
  const active = parcours
    ? parcours.etape
    : lieu === 'ensemble'
      ? null
      : etapeDeLieu(lieu);
  const deploye = ouvert || suivi;
  return (
    <section
      className={`coulisses${suivi ? ' en-parcours' : ''}`}
      aria-label="Les coulisses"
    >
      <button
        className="coulisses-tete"
        onClick={() => setOuvert((v) => !v)}
        aria-expanded={deploye}
        disabled={suivi}
      >
        <span>Les coulisses</span>
        {!suivi && (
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
            <path d={ouvert ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
          </svg>
        )}
      </button>
      {deploye && (
        <div className="coulisses-corps">
          {/* Ce qui est réel et ce qui est simulé (AGENTS.md, ADR 0007), en tête des coulisses plutôt que sous le titre. */}
          {MENTION_DONNEES && (
            <p className="coulisses-mention">{MENTION_DONNEES}</p>
          )}
          <p className="coulisses-titre">
            Les quatre étapes qui donnent un score
          </p>
          <ol>
            {ETAPES_TRAITEMENT.map((e) => (
              <li
                key={e.numero}
                className={active === e.numero ? 'active' : ''}
              >
                <button
                  onClick={() => onEtape(e.numero)}
                  aria-current={active === e.numero ? 'step' : undefined}
                >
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
          {!suivi ? (
            <button
              className="coulisses-lancer"
              onClick={onLancer}
              title="Suivre un signal à travers les quatre étapes"
            >
              <Icone d={D_LECTURE} />
              <span>Suivre un signal</span>
            </button>
          ) : (
            <div
              className="coulisses-commandes"
              role="group"
              aria-label="Commandes du parcours"
            >
              <button
                onClick={onPrecedente}
                disabled={!parcours || parcours.etape <= 1}
                title="Étape précédente"
                aria-label="Étape précédente"
              >
                <Icone d={D_PRECEDENT} />
              </button>
              <button
                onClick={onPause}
                disabled={!!parcours?.fini}
                title={enPause ? 'Reprendre' : 'Pause'}
                aria-label={enPause ? 'Reprendre' : 'Pause'}
                aria-pressed={enPause}
                className="pause-reprise"
              >
                <Icone d={enPause ? D_LECTURE : D_PAUSE} />
                <span>{enPause ? 'Reprendre' : 'Pause'}</span>
              </button>
              <button
                onClick={onSuivante}
                disabled={!parcours || parcours.etape >= NB_ETAPES}
                title="Étape suivante"
                aria-label="Étape suivante"
              >
                <Icone d={D_SUIVANT} />
              </button>
              <button
                className="arreter"
                onClick={onArreter}
                title="Arrêter et revenir à la vue d’ensemble"
                aria-label="Arrêter"
              >
                <Icone d={D_STOP} />
                <span>Arrêter</span>
              </button>
            </div>
          )}
          {suivi && parcours?.fini && (
            <p className="coulisses-fin">
              Voyage terminé : le signal est arrivé au labo.{' '}
              <button onClick={onLancer}>Suivre un autre signal</button>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
