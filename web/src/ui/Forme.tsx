import type { Forme } from '../donnees/fictives';
import { ENCRE } from '../style/palette';
import type { JSX } from 'react';

// La forme d'une source, en petit dessin pour les panneaux : la même silhouette qu'en haut du mât de sa bouée.
const DESSINS: Record<Forme, JSX.Element> = {
  sphere: <circle cx="12" cy="12" r="8" />,
  cube: (
    <>
      <path d="M12 3.5 20 8v8.5L12 21l-8-4.5V8z" />
      <path
        d="M4 8l8 4.5L20 8M12 12.5V21"
        fill="none"
        stroke="#FBF6EE"
        strokeWidth="1.2"
      />
    </>
  ),
  cone: (
    <>
      <path d="M12 3 19.5 18.5a7.5 2.6 0 0 1-15 0z" />
    </>
  ),
  boite: (
    <>
      <path d="M6 6.5v11a6 2.4 0 0 0 12 0v-11z" />
      <ellipse
        cx="12"
        cy="6.5"
        rx="6"
        ry="2.4"
        fill="#FBF6EE"
        stroke={ENCRE}
        strokeWidth="1.6"
      />
    </>
  ),
  journal: (
    <>
      <path d="M3 13.5 12 9l9 4.5-9 4.5z" />
      <path d="M3 13.5v2L12 20l9-4.5v-2L12 18z" opacity="0.7" />
    </>
  ),
  piece: (
    <>
      <ellipse cx="12" cy="14.5" rx="8.5" ry="3.6" />
      <ellipse
        cx="12"
        cy="12"
        rx="8.5"
        ry="3.6"
        fill="#FBF6EE"
        stroke={ENCRE}
        strokeWidth="1.6"
      />
    </>
  ),
};

export function DessinForme({ forme }: { forme: Forme }) {
  return (
    <svg
      className="dessin-forme"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill={ENCRE}
      aria-hidden
    >
      {DESSINS[forme]}
    </svg>
  );
}
