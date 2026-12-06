import type { Pack as FormePack } from '../donnees/fictives';
import type { Etiquette } from '../donnees/fictives';

// Le pack d'un produit, dessiné à plat (retours des Products, « Liste produit ») : une forme par segment (bouteille, pot,
// boîte, bocal, sachet, flacon, sac), à la couleur du segment, avec le score sur l'étiquette.
// viewBox 60 × 90 : posé sur sa base, centré.

function fonce(hexa: string, f: number) {
  const n = parseInt(hexa.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.round(v * (1 - f)),
  );
  return `rgb(${c.join(',')})`;
}

const TRAIT = '#14201E';

export function Pack({
  forme,
  couleur,
  score,
  taille = 60,
}: {
  forme: FormePack;
  couleur: string;
  score?: number;
  taille?: number;
}) {
  const ombre = fonce(couleur, 0.18);
  const sw = 2;
  const etiquette = (y: number, h: number, x = 12, w = 36) => (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={4}
        fill="#FBF5EC"
        stroke={TRAIT}
        strokeWidth={1.4}
      />
      {score !== undefined && (
        <text
          x={x + w / 2}
          y={y + h / 2 + 5.5}
          textAnchor="middle"
          fontFamily="'Familjen Grotesk', sans-serif"
          fontWeight={700}
          fontSize={15}
          fill={TRAIT}
        >
          {score}
        </text>
      )}
    </g>
  );
  let corps;
  switch (forme) {
    case 'bouteille':
      corps = (
        <g>
          <rect
            x={24}
            y={4}
            width={12}
            height={8}
            rx={2}
            fill={ombre}
            stroke={TRAIT}
            strokeWidth={sw}
          />
          <path
            d="M25 12h10v8c0 4 11 8 11 16v46c0 3-2 5-5 5H19c-3 0-5-2-5-5V36c0-8 11-12 11-16z"
            fill={couleur}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          {etiquette(44, 24, 16, 28)}
        </g>
      );
      break;
    case 'pot':
      corps = (
        <g>
          <rect
            x={8}
            y={30}
            width={44}
            height={9}
            rx={3}
            fill={ombre}
            stroke={TRAIT}
            strokeWidth={sw}
          />
          <path
            d="M10 39h40l-4 44c0 2-2 4-4 4H18c-2 0-4-2-4-4z"
            fill={couleur}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          {etiquette(50, 24, 15, 30)}
        </g>
      );
      break;
    case 'boite':
      corps = (
        <g>
          <path
            d="M8 22l8-8h36l-8 8z"
            fill={ombre}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M44 22l8-8v64l-8 8z"
            fill={ombre}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <rect
            x={8}
            y={22}
            width={36}
            height={64}
            rx={2}
            fill={couleur}
            stroke={TRAIT}
            strokeWidth={sw}
          />
          {etiquette(42, 24, 12, 28)}
        </g>
      );
      break;
    case 'bocal':
      corps = (
        <g>
          <rect
            x={14}
            y={22}
            width={32}
            height={10}
            rx={3}
            fill={ombre}
            stroke={TRAIT}
            strokeWidth={sw}
          />
          <path
            d="M16 32h28c4 0 6 4 6 8v40c0 4-3 7-7 7H17c-4 0-7-3-7-7V40c0-4 2-8 6-8z"
            fill={couleur}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          {etiquette(46, 24)}
        </g>
      );
      break;
    case 'sachet':
      corps = (
        <g>
          <path
            d="M10 16l4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4v4H10z"
            fill={ombre}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M10 20h40c2 18 2 42 0 62l-4 4-4-4-4 4-4-4-4 4-4-4-4 4-4-4-4 4-4-4c-2-20-2-44 0-62z"
            fill={couleur}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          {etiquette(40, 24)}
        </g>
      );
      break;
    case 'flacon':
      corps = (
        <g>
          <rect
            x={14}
            y={14}
            width={32}
            height={16}
            rx={4}
            fill="#FBF5EC"
            stroke={TRAIT}
            strokeWidth={sw}
          />
          <path
            d="M18 14v16M24 14v16M30 14v16M36 14v16M42 14v16"
            stroke={TRAIT}
            strokeWidth={1}
            opacity={0.4}
          />
          <rect
            x={10}
            y={30}
            width={40}
            height={56}
            rx={8}
            fill={couleur}
            stroke={TRAIT}
            strokeWidth={sw}
          />
          {etiquette(46, 24, 13, 34)}
        </g>
      );
      break;
    case 'sac':
      corps = (
        <g>
          <path
            d="M14 10h32l2 12H12z"
            fill={ombre}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M12 22h36l4 60c0 3-2 5-5 5H13c-3 0-5-2-5-5z"
            fill={couleur}
            stroke={TRAIT}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          {etiquette(44, 24, 13, 34)}
        </g>
      );
      break;
  }
  return (
    <svg
      className="pack"
      viewBox="0 0 60 90"
      width={taille}
      height={(taille * 90) / 60}
      aria-hidden="true"
    >
      <ellipse cx={30} cy={87} rx={22} ry={2.6} fill={TRAIT} opacity={0.12} />
      {corps}
    </svg>
  );
}

// Les deux étiquettes des Products : l'éclair (sur étagère, une formule rapide) et la fiole (un nouvel arôme à développer).
export function IconeEtiquette({
  e,
  taille = 14,
}: {
  e: Etiquette;
  taille?: number;
}) {
  return e === 'etagere' ? (
    <svg viewBox="0 0 24 24" width={taille} height={taille} aria-hidden="true">
      <path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="currentColor" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      width={taille}
      height={taille}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" />
      <path d="M7.5 15h9" />
    </svg>
  );
}
