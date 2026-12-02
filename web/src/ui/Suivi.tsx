import { monde } from '../chaine/programmes';
import { useTic } from './Raisons';

// Le récit du voyage de la donnée suivie, mis à jour à chaque étape de la chaîne (src/chaine, « raconter »).
// Une fois le voyage fini : en suivre une autre jusqu'au bout, ou une au hasard (la plupart finissent à la benne).
export function RecitSuivi({
  onAutre,
  onArreter,
}: {
  onAutre: (valide: boolean) => void;
  onArreter: () => void;
}) {
  useTic(250);
  const v = monde.suivi;
  if (!v) return null;
  return (
    <section className="recit" aria-live="polite">
      <p className="sur-titre">
        Suivre un signal{v.valide ? ' jusqu’au bout' : ', pris au hasard'}
        {v.fini ? ' : voyage terminé' : ''}
      </p>
      <p className="recit-texte">{v.recit}</p>
      <div className="recit-actions">
        {v.fini && (
          <button className="recit-principal" onClick={() => onAutre(true)}>
            Suivre un autre signal
          </button>
        )}
        {v.fini && (
          <button className="recit-secondaire" onClick={() => onAutre(false)}>
            Un signal au hasard
          </button>
        )}
        <button className="recit-secondaire" onClick={onArreter}>
          {v.fini ? 'Fermer' : 'Arrêter'}
        </button>
      </div>
    </section>
  );
}
