import { useRef } from 'react';
import {
  etiquette,
  type Etiquette,
  type Produit,
} from '../../donnees/fictives';
import { IconeEtiquette } from '../../commun/Pack';
import './produits.css';

// Ce qui se place sous l'objet, sur le bord de l'étagère (C20) : l'étiquette du nom et le picto rond.
// Le picto dit s'il est « sur étagère » (éclair) ou « nouvel arôme » (fiole) ; son explication s'affiche au survol
// ET au clavier (le picto prend le focus) ; son libellé accessible est l'explication entière (distincte des onglets). Composant DOM : il se place comme n'importe quel bloc HTML.
//
// Usage : <PlaqueProduit produit={p} infobulle="bas" />

export const EXPLICATION_PICTO: Record<Etiquette, string> = {
  etagere:
    'Sur étagère : ses arômes sont déjà au catalogue, on peut le proposer vite',
  'nouvel-arome': 'Nouvel arôme : un arôme reste à développer',
};

export function PlaqueProduit({
  produit,
  infobulle = 'bas',
  className,
}: {
  produit: Produit;
  /** De quel côté s'ouvre l'infobulle : sous la plaque (par défaut) ou au-dessus. */
  infobulle?: 'bas' | 'haut';
  className?: string;
}) {
  const e = etiquette(produit);
  // Retour C26 (étagère agrandie) : au bord de l'écran, l'infobulle serait rognée ; à l'approche (survol ou focus) on la
  // décale juste ce qu'il faut pour qu'elle reste entière dans la fenêtre.
  const bulle = useRef<HTMLSpanElement>(null);
  const garder = () => {
    const b = bulle.current;
    if (!b) return;
    b.style.marginLeft = '0px';
    const r = b.getBoundingClientRect();
    const dx =
      r.right > window.innerWidth - 8
        ? window.innerWidth - 8 - r.right
        : r.left < 8
          ? 8 - r.left
          : 0;
    b.style.marginLeft = `${dx}px`;
  };
  return (
    <div className={`plaque-produit${className ? ` ${className}` : ''}`}>
      <span className="plaque-nom" title={produit.nom}>
        <span className="plaque-nom-texte">{produit.nom}</span>
      </span>
      <span
        className="plaque-picto-zone"
        onPointerEnter={garder}
        onFocus={garder}
      >
        <button
          type="button"
          className={`plaque-picto ${e}`}
          aria-label={EXPLICATION_PICTO[e]}
        >
          <IconeEtiquette e={e} taille={15} />
        </button>
        <span
          ref={bulle}
          role="tooltip"
          aria-hidden="true"
          className={`plaque-infobulle ${infobulle}`}
        >
          {EXPLICATION_PICTO[e]}
        </span>
      </span>
    </div>
  );
}
