import { useRef, useState, type KeyboardEvent } from 'react';
import type { Produit } from '../donnees/fictives';
import { courbe, moisDe } from '../donnees/opportunites';

// L'intérêt pour le produit : 12 mois mesurés (trait plein), 6 mois prévus (pointillés) et la marge d'incertitude.
// Repris du prototype TrendLab de l'équipe, en plus petit.
// Données du pipeline (02/12) : la vraie courbe de la tendance (recherches Google, moyennes mensuelles), la prévision
// de la Data et sa zone à 80 % (bas, haut). Sans courbe du pipeline (données inventées), l'ancienne courbe calculée.
// Une tendance du pipeline sans courbe (null) le dit, au lieu de montrer une courbe inventée.

// « 2026-11 » décalé de k mois : « nov. » sans le point, comme moisDe.
function moisCourt(aaaamm: string, k = 0) {
  const [a, m] = aaaamm.split('-').map(Number);
  return new Date(a, m - 1 + k, 1)
    .toLocaleDateString('fr-FR', { month: 'short' })
    .replace('.', '');
}

// Survol (#87) : « 2026-11 » décalé de k mois, en chiffres (« 11/2026 ») pour l'étiquette et en toutes lettres
// (« novembre 2026 ») pour les lecteurs d'écran. La date passe d'elle-même à l'année suivante (12/2026 puis 01/2027).
function moisDuSurvol(aaaamm: string, k = 0) {
  const [a, m] = aaaamm.split('-').map(Number);
  const d = new Date(a, m - 1 + k, 1);
  return {
    chiffres: `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`,
    lettres: d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
  };
}

export function Courbe({
  p,
  largeur = 300,
  hauteur = 120,
}: {
  p: Produit;
  largeur?: number;
  hauteur?: number;
}) {
  // Le mois survolé (0 à 11 mesurés, 12 à 17 prévus), ou null quand rien n'est survolé.
  const [survol, setSurvol] = useState<number | null>(null);
  const toile = useRef<SVGSVGElement>(null);
  if (p.courbe === null)
    return (
      <p className="courbe-absente">
        Pas assez de recherches Google pour tracer la courbe.
      </p>
    );
  const reelle = p.courbe;
  const s = reelle
    ? {
        mesure: reelle.mesure,
        prevu: reelle.prevu,
        bas: reelle.bas,
        haut: reelle.haut,
      }
    : (() => {
        const c = courbe(p);
        return {
          mesure: c.mesure,
          prevu: c.prevu,
          bas: c.prevu.map((v, k) => v - c.marge[k]),
          haut: c.prevu.map((v, k) => v + c.marge[k]),
        };
      })();
  const etiquette = (i: number) =>
    reelle
      ? i < 12
        ? moisCourt(reelle.mois[i])
        : moisCourt(reelle.mois[11], i - 11)
      : moisDe(i);
  const G = 26,
    D = 8,
    H = 8,
    B = 20;
  const pw = largeur - G - D,
    ph = hauteur - H - B,
    N = 18;
  const X = (i: number) => G + (i * pw) / (N - 1);
  const Y = (v: number) => H + ph * (1 - Math.max(0, Math.min(100, v)) / 100);
  const f = (n: number) => n.toFixed(1);
  const mesure = s.mesure
    .map((v, i) => `${i ? 'L' : 'M'}${f(X(i))} ${f(Y(v))}`)
    .join('');
  const prevu =
    `M${f(X(11))} ${f(Y(s.mesure[11]))}` +
    s.prevu.map((v, k) => `L${f(X(12 + k))} ${f(Y(v))}`).join('');
  let bande = `M${f(X(11))} ${f(Y(s.mesure[11]))}`;
  s.haut.forEach((v, k) => {
    bande += `L${f(X(12 + k))} ${f(Y(v))}`;
  });
  for (let k = 5; k >= 0; k--) bande += `L${f(X(12 + k))} ${f(Y(s.bas[k]))}`;
  bande += 'Z';
  const delta = Math.round(s.prevu[5] - s.mesure[11]);

  // Le survol : le mois le plus proche du curseur ou du doigt, la valeur arrondie et, pour un mois prévu, la marge.
  const borne = (i: number) => Math.max(0, Math.min(N - 1, i));
  const moisSous = (clientX: number) => {
    const r = toile.current?.getBoundingClientRect();
    if (!r || !r.width) return null;
    const x = ((clientX - r.left) * largeur) / r.width;
    return borne(Math.round(((x - G) * (N - 1)) / pw));
  };
  const valeur = (i: number) => (i < 12 ? s.mesure[i] : s.prevu[i - 12]);
  // L'étiquette visible : « 11/2026 : 62 », « 05/2027 (prévu) : 70, entre 64 et 76 ».
  // L'annonce aux lecteurs d'écran : « novembre 2026 : 62 », « mai 2027, prévu : 70, entre 64 et 76 ».
  const texteSurvol = (i: number, enLettres: boolean) => {
    const mois = reelle
      ? i < 12
        ? moisDuSurvol(reelle.mois[i])
        : moisDuSurvol(reelle.mois[11], i - 11)
      : null;
    const nom = mois
      ? enLettres
        ? mois.lettres
        : mois.chiffres
      : etiquette(i);
    const v = Math.round(valeur(i));
    if (i < 12) return `${nom} : ${v}`;
    const k = i - 12;
    const marge = `entre ${Math.round(s.bas[k])} et ${Math.round(s.haut[k])}`;
    return enLettres
      ? `${nom}, prévu : ${v}, ${marge}`
      : `${nom} (prévu) : ${v}, ${marge}`;
  };
  const touche = (e: KeyboardEvent) => {
    // La fiche produit écoute aussi ces touches (produit voisin, fermeture) : la courbe les garde pour elle.
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const pas = e.key === 'ArrowLeft' ? -1 : 1;
      setSurvol((i) => (i === null ? 11 : borne(i + pas)));
    } else if (e.key === 'Escape' && survol !== null) {
      e.stopPropagation();
      setSurvol(null);
    }
  };

  return (
    <figure className="courbe">
      <svg
        ref={toile}
        viewBox={`0 0 ${largeur} ${hauteur}`}
        role="img"
        tabIndex={0}
        aria-label={`${reelle ? 'Recherches Google' : 'Intérêt'} sur 12 mois, et ${delta >= 0 ? '+' : ''}${delta} points prévus à 6 mois`}
        onPointerDown={(e) => setSurvol(moisSous(e.clientX))}
        onPointerMove={(e) => setSurvol(moisSous(e.clientX))}
        onPointerLeave={(e) => {
          // Au doigt, l'étiquette reste lisible une fois le doigt levé ; à la souris, elle part avec le curseur.
          if (e.pointerType !== 'touch') setSurvol(null);
        }}
        onKeyDown={touche}
        onBlur={() => setSurvol(null)}
      >
        {[0, 50, 100].map((g) => (
          <g key={g}>
            <line
              x1={G}
              x2={largeur - D}
              y1={Y(g)}
              y2={Y(g)}
              stroke="#E2DED6"
            />
            <text x={G - 5} y={Y(g) + 3} textAnchor="end" className="axe">
              {g}
            </text>
          </g>
        ))}
        {[2, 5, 8, 11, 14, 17].map((i) => (
          <text
            key={i}
            x={X(i)}
            y={hauteur - 5}
            textAnchor="middle"
            className={i === 11 ? 'axe auj' : 'axe'}
          >
            {i === 11 ? 'auj.' : etiquette(i)}
          </text>
        ))}
        <path d={bande} fill="#0A373A" opacity={0.12} />
        <path
          d={mesure}
          fill="none"
          stroke="#0A373A"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <path
          d={prevu}
          fill="none"
          stroke="#0A373A"
          strokeWidth={2}
          strokeDasharray="5 4"
        />
        {survol !== null && (
          <g className="courbe-repere" aria-hidden="true">
            <line x1={X(survol)} x2={X(survol)} y1={H} y2={H + ph} />
            <circle cx={X(survol)} cy={Y(valeur(survol))} r={3.5} />
          </g>
        )}
      </svg>
      {survol !== null && (
        // Près du bord droit, l'étiquette bascule à gauche du repère ; sa largeur est bornée pour rester dans le cadre.
        <div
          className={`courbe-bulle${X(survol) > largeur / 2 ? ' a-gauche' : ''}`}
          style={{ left: `${(X(survol) / largeur) * 100}%` }}
          aria-hidden="true"
        >
          {texteSurvol(survol, false)}
        </div>
      )}
      <p className="courbe-annonce" aria-live="polite">
        {survol !== null ? texteSurvol(survol, true) : ''}
      </p>
      <figcaption>
        Prévision à 6 mois :{' '}
        <b>
          {delta >= 0 ? '+' : ''}
          {delta} points
        </b>
        {reelle && (
          <small className="courbe-source"> · recherches Google</small>
        )}
      </figcaption>
    </figure>
  );
}
