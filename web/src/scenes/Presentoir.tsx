import type { ThreeElements } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import { Embleme } from '../emblemes/Embleme';
import { FAMILLES, type SpecEmbleme } from '../emblemes/modele';
import fichesIA from '../emblemes/fiches-ia.json';
import { DECOR } from '../style/palette';

// React Three Fiber 9 ne fournit plus GroupProps : on le tire de ThreeElements.
type GroupProps = ThreeElements['group'];

// Le présentoir des emblèmes (emblemes.md, « une page de contrôle qui affiche tous les emblèmes côte à côte ») :
// en haut, les familles écrites en code, chacune dessinée avec sa fiche d'exemple ; en bas, les fiches remplies
// par l'IA locale pour des tendances à venir, vérifiées puis figées (outils/fiche-embleme.mjs). Une fiche refusée
// montrerait le repli, avec sa raison.

const ECART = 1.6;
const PAR_RANG = 6;
const NOUVELLES = new Set([
  'graine',
  'coque',
  'bouteille',
  'baies',
  'baton',
  'tranche',
]); // écrites le 13/11

interface Case {
  cle: string;
  titre: string;
  detail: string;
  spec: SpecEmbleme;
  couleurRepli: string;
}

const FAMILLES_CASES: Case[] = Object.entries(FAMILLES).map(([id, f]) => ({
  cle: `famille-${id}`,
  titre: id,
  detail: NOUVELLES.has(id) ? 'nouvelle, 13/11' : 'déjà là',
  spec: f.exemple as unknown as SpecEmbleme,
  couleurRepli: '#CFC3EE',
}));

type FicheIA = { nom: string; fiche: SpecEmbleme | null; raison?: string };
const IA_CASES: Case[] = Object.entries(
  fichesIA as Record<string, FicheIA>,
).map(([id, f]) => ({
  cle: `ia-${id}`,
  titre: f.nom,
  detail: f.fiche ? f.fiche.type : `refusée : ${f.raison}`,
  spec: f.fiche ?? { type: 'aucun' },
  couleurRepli: '#D5D0CA',
}));

function Etagere({
  cases,
  y,
  etiquettes,
}: {
  cases: Case[];
  y: number;
  etiquettes: boolean;
}) {
  const largeur = (cases.length - 1) * ECART + 1.1;
  return (
    <group position={[0, y, 0]}>
      <RoundedBox
        args={[largeur, 0.08, 0.7]}
        radius={0.03}
        position={[0, -0.04, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={DECOR.boisFonce} roughness={0.9} />
      </RoundedBox>
      {cases.map((c, i) => (
        <group
          key={c.cle}
          position={[(i - (cases.length - 1) / 2) * ECART, 0, 0]}
        >
          <group scale={0.62}>
            <Embleme spec={c.spec} couleurRepli={c.couleurRepli} />
          </group>
          {etiquettes && (
            <Html
              position={[0, -0.24, 0.45]}
              center
              className="etiquette-embleme"
              zIndexRange={[10, 0]}
            >
              <strong>{c.titre}</strong>
              <span>{c.detail}</span>
            </Html>
          )}
        </group>
      ))}
    </group>
  );
}

function Titre({
  y,
  x,
  texte,
  detail,
  visible,
}: {
  y: number;
  x: number;
  texte: string;
  detail: string;
  visible: boolean;
}) {
  if (!visible) return null;
  return (
    <Html
      position={[x, y, 0]}
      className="etiquette-etage"
      zIndexRange={[10, 0]}
    >
      <span>
        <strong>{texte}</strong>
        <span>{detail}</span>
      </span>
    </Html>
  );
}

// Par rangs de six, de haut en bas : les familles, puis les fiches de l'IA ; un titre au-dessus de chaque bloc.
const H_RANG = 1.3;
function rangs(cases: Case[]) {
  return Array.from({ length: Math.ceil(cases.length / PAR_RANG) }, (_, i) =>
    cases.slice(i * PAR_RANG, (i + 1) * PAR_RANG),
  );
}

export function Presentoir({
  etiquettes,
  ...p
}: Omit<GroupProps, 'children'> & { etiquettes: boolean }) {
  const familles = rangs(FAMILLES_CASES);
  const ia = rangs(IA_CASES);
  // y de chaque rang, en partant du bas ; un demi-rang de plus entre les deux blocs, pour le titre.
  const yIA = ia.map((_, i) => (ia.length - 1 - i) * H_RANG + 0.15);
  const yFamilles = familles.map(
    (_, i) => yIA[0] + H_RANG * 1.6 + (familles.length - 1 - i) * H_RANG,
  );
  const haut = yFamilles[0] + 1.3;
  const largeur = PAR_RANG * ECART + 1.2;
  const gauche = -largeur / 2 + 0.3;
  return (
    <group {...p}>
      <RoundedBox
        args={[largeur, haut + 0.3, 0.2]}
        radius={0.06}
        position={[0, haut / 2 - 0.15, -0.45]}
        receiveShadow
      >
        <meshStandardMaterial color={DECOR.mur} roughness={1} />
      </RoundedBox>
      <RoundedBox
        args={[largeur + 0.2, 0.24, 1.4]}
        radius={0.08}
        position={[0, -0.12, 0]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color={DECOR.murBord} roughness={1} />
      </RoundedBox>
      {familles.map((r, i) => (
        <Etagere
          key={`f${i}`}
          cases={r}
          y={yFamilles[i]}
          etiquettes={etiquettes}
        />
      ))}
      {ia.map((r, i) => (
        <Etagere key={`i${i}`} cases={r} y={yIA[i]} etiquettes={etiquettes} />
      ))}
      <Titre
        visible={etiquettes}
        x={gauche}
        y={yFamilles[0] + 1.5}
        texte="Les familles"
        detail="écrites en code, une fois pour toutes ; chacune avec sa fiche d’exemple"
      />
      <Titre
        visible={etiquettes}
        x={gauche}
        y={yIA[0] + 1.45}
        texte="Fiches remplies par l’IA"
        detail={`${IA_CASES.length} tendances à venir ; IA locale, fiche vérifiée puis figée`}
      />
    </group>
  );
}
