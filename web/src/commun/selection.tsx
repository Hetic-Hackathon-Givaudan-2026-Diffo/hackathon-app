import { useState } from 'react';

// « Retenir » (audit UX du 30/11 : la mission 4 demandait de retenir des produits sans fonction pour le faire).
// La sélection vit dans la page, sans rien enregistrer : un rechargement la vide, ce qui évite qu'un testeur hérite
// de la sélection du précédent, ou d'une autre version.
export function useSelection() {
  const [ids, setIds] = useState<string[]>([]);
  return {
    ids,
    a: (id: string) => ids.includes(id),
    basculer: (id: string) =>
      setIds((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id])),
    vider: () => setIds([]),
  };
}

export function Etoile({
  pleine,
  taille = 16,
}: {
  pleine: boolean;
  taille?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={taille}
      height={taille}
      aria-hidden="true"
      fill={pleine ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinejoin="round"
    >
      <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
    </svg>
  );
}

export function BoutonRetenir({
  retenu,
  onClick,
  compact = false,
}: {
  retenu: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      className={`retenir${retenu ? ' retenu' : ''}${compact ? ' compact' : ''}`}
      onClick={onClick}
      aria-pressed={retenu}
      title={retenu ? 'Retirer de ma sélection' : 'Ajouter à ma sélection'}
    >
      <Etoile pleine={retenu} />
      {!compact && <span>{retenu ? 'Retenu' : 'Retenir'}</span>}
    </button>
  );
}
