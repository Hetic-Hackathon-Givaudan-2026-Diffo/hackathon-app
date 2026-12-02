import type { Produit } from '../donnees/fictives';
import { courbe, moisDe } from '../donnees/opportunites';

// L'intérêt pour le produit : 12 mois mesurés (trait plein), 6 mois prévus (pointillés) et la marge d'incertitude.
// Repris du prototype TrendLab de l'équipe, en plus petit.
export function Courbe({
  p,
  largeur = 300,
  hauteur = 120,
}: {
  p: Produit;
  largeur?: number;
  hauteur?: number;
}) {
  const s = courbe(p);
  const G = 26,
    D = 8,
    H = 8,
    B = 20;
  const pw = largeur - G - D,
    ph = hauteur - H - B,
    N = 18;
  const X = (i: number) => G + (i * pw) / (N - 1);
  const Y = (v: number) => H + ph * (1 - v / 100);
  const f = (n: number) => n.toFixed(1);
  const mesure = s.mesure
    .map((v, i) => `${i ? 'L' : 'M'}${f(X(i))} ${f(Y(v))}`)
    .join('');
  const prevu =
    `M${f(X(11))} ${f(Y(s.mesure[11]))}` +
    s.prevu.map((v, k) => `L${f(X(12 + k))} ${f(Y(v))}`).join('');
  let bande = `M${f(X(11))} ${f(Y(s.mesure[11]))}`;
  s.prevu.forEach((v, k) => {
    bande += `L${f(X(12 + k))} ${f(Y(Math.min(100, v + s.marge[k])))}`;
  });
  for (let k = 5; k >= 0; k--)
    bande += `L${f(X(12 + k))} ${f(Y(Math.max(0, s.prevu[k] - s.marge[k])))}`;
  bande += 'Z';
  const delta = Math.round(s.prevu[5] - s.mesure[11]);
  return (
    <figure className="courbe">
      <svg
        viewBox={`0 0 ${largeur} ${hauteur}`}
        role="img"
        aria-label={`Intérêt sur 12 mois, et ${delta >= 0 ? '+' : ''}${delta} points prévus à 6 mois`}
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
            {i === 11 ? 'auj.' : moisDe(i)}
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
      </svg>
      <figcaption>
        Prévision à 6 mois :{' '}
        <b>
          {delta >= 0 ? '+' : ''}
          {delta} points
        </b>
      </figcaption>
    </figure>
  );
}
