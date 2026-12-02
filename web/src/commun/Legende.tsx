import { IconeEtiquette } from './Pack';

// La légende des étiquettes et des pastilles (audit UX du 30/11 : jamais expliquées à l'écran).
export function LegendeEtiquettes({
  pastille = false,
}: {
  pastille?: boolean;
}) {
  return (
    <p className="legende-etiquettes">
      <span>
        <span className="badge-e etagere">
          <IconeEtiquette e="etagere" taille={11} />
        </span>
        <b>Sur étagère</b> : ses arômes sont déjà au catalogue, on peut le
        proposer vite
      </span>
      <span>
        <span className="badge-e nouvel-arome">
          <IconeEtiquette e="nouvel-arome" taille={11} />
        </span>
        <b>Nouvel arôme</b> : un arôme reste à développer
      </span>
      {pastille && (
        <span>
          <span className="pastille-legende">1</span>sur un labo : ses produits
          à développer en priorité
        </span>
      )}
    </p>
  );
}
