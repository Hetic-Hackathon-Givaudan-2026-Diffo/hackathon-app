import { useEffect, useState } from 'react';
import {
  PREUVE_PILOTE,
  RAISONS,
  VARIABLES,
  type Argument,
  type Note,
  type Tendance,
} from '../donnees/fictives';
import { couleurBlouse } from '../style/palette';

// Les raisons d'un verdict, partagées par la fiche du produit et le dossier du labo du futur :
// le parcours veut « comprendre le verdict » et « vérifier qu'on peut s'y fier » dans la fiche, pas sur un écran à part.

// Un rafraîchissement régulier, pour les compteurs qui suivent la chaîne en direct.
export function useTic(ms = 500) {
  const [, setTic] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTic((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

const SIGNE: Record<Note, string> = { [-1]: '−1', 0: '0', 1: '+1' };
const SENS: Record<Note, string> = {
  [-1]: 'signe de buzz',
  0: 'neutre',
  1: 'signe de durée',
};

// Les variables de la méthode, notées de -1 à +1 pour chaque tendance (une colonne par tendance).
export function TableauNotes({ tendances }: { tendances: Tendance[] }) {
  const avecRaisons = tendances.filter((t) => RAISONS[t.id]);
  if (!avecRaisons.length) return null;
  const total = (t: Tendance) =>
    RAISONS[t.id].notes.reduce<number>((a, n) => a + n, 0);
  return (
    <section>
      <h2>Pourquoi ce verdict</h2>
      <table className="notes">
        <thead>
          <tr>
            <th scope="col">
              <span className="hors-ecran">Variable</span>
            </th>
            {avecRaisons.map((t) => (
              <th scope="col" key={t.id}>
                <span
                  className="pastille petite"
                  style={{ background: couleurBlouse(t.id, t.couleur) }}
                />{' '}
                {t.nom}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {VARIABLES.map((v, i) => (
            <tr key={v.id}>
              <th scope="row" title={v.question}>
                {v.nom}
              </th>
              {avecRaisons.map((t) => {
                const n = RAISONS[t.id].notes[i];
                return (
                  <td
                    key={t.id}
                    className={`note note-${n}`}
                    aria-label={SENS[n]}
                  >
                    {SIGNE[n]}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="total">
            <th scope="row">Total</th>
            {avecRaisons.map((t) => (
              <td key={t.id}>{total(t) > 0 ? `+${total(t)}` : total(t)}</td>
            ))}
          </tr>
        </tbody>
      </table>
      {avecRaisons
        .filter((t) => RAISONS[t.id].gardeFou)
        .map((t) => (
          <p key={t.id} className="garde-fou">
            <strong>Garde-fou, {t.nom} :</strong> {RAISONS[t.id].gardeFou}
          </p>
        ))}
      <p className="legende">
        +1 signe de durée, −1 signe de buzz, à poids égaux : la méthode proposée
        à Data le 12/11, à valider. Notes inventées pour la démonstration.
      </p>
    </section>
  );
}

export function Arguments({
  titre,
  liste,
}: {
  titre: string;
  liste: Argument[];
}) {
  return (
    <section>
      <h2>{titre}</h2>
      <ul className="lignes">
        {liste.map((a) => (
          <li key={a.texte}>
            <span className="l-titre">{a.texte}</span>
            <span className="l-detail">
              {a.source}
              {a.verifie && (
                <span className="verifie"> · vérifié, {a.verifie}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PeutOnSyFier() {
  return (
    <section>
      <h2>Peut-on s'y fier ?</h2>
      <p>
        <strong>{PREUVE_PILOTE.titre}.</strong> {PREUVE_PILOTE.texte}
      </p>
      <p className="verifie">Vérifié, {PREUVE_PILOTE.source}.</p>
    </section>
  );
}

export function CeQuiFeraitBasculer({ tendances }: { tendances: Tendance[] }) {
  const avec = tendances.filter((t) => RAISONS[t.id]);
  if (!avec.length) return null;
  return (
    <section>
      <h2>Ce qui ferait changer le verdict</h2>
      {avec.map((t) => (
        <p key={t.id} className="basculerait">
          {avec.length > 1 && <strong>{t.nom} : </strong>}
          {RAISONS[t.id].basculerait}
        </p>
      ))}
    </section>
  );
}
