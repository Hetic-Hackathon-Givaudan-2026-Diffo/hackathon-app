import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { type IdEtage } from '../donnees/fictives';
import { METIERS, MONO, nuance } from '../style/palette';
import { Chute } from './Conduit';
import { Etage, Socle } from './Etage';
import { MurDesDossiers } from './MurDesDossiers';
import { RepereTour } from './RepereTour';
import {
  EmblemeDeRessource,
  PastilleEmbleme,
  type EmblemeRessource,
} from '../emblemes/ressources';
import { H_ETAGE, TOUR_Z, type IdEtageTri, type Lieu } from './plan';
import { Tuyau } from '../chaine/Rendu';
import { LABOS } from '../donnees/fictives';

// Les labos servis par la conduite du fond (le labo pâtisserie a son tuyau direct).
const LABOS_DESSERVIS = LABOS.map((l) => l.id).filter(
  (l) => l !== D.PREMIER_LABO,
);
import * as D from '../chaine/disposition';

// La tour de tri : le décor de chaque étage (bureaux, tapis, tribune, chutes, tuyaux).
// Les ouvriers et les paquets viennent de la simulation de la chaîne (src/chaine).

const COULEUR: Record<IdEtageTri, string> = {
  sentinelles: METIERS.sentinelle,
  'garde-fous': METIERS.gardeFou,
  juges: METIERS.juge,
};
const ORDRE: IdEtageTri[] = ['sentinelles', 'garde-fous', 'juges'];

function Bureau({
  x,
  z,
  largeur = 1.2,
  couleur,
}: {
  x: number;
  z: number;
  largeur?: number;
  couleur: string;
}) {
  return (
    <RoundedBox
      args={[largeur, 0.62, 0.62]}
      radius={0.06}
      position={[x, 0.31, z]}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial color={couleur} roughness={0.95} />
    </RoundedBox>
  );
}

function Entonnoir({ position }: { position: THREE.Vector3 }) {
  return (
    <group position={[position.x, position.y - 0.55, position.z]}>
      <mesh position={[0, 0.45, 0]} rotation={[Math.PI, 0, 0]} castShadow>
        <coneGeometry args={[0.3, 0.38, 24, 1, true]} />
        <meshStandardMaterial
          color={MONO.trait}
          roughness={0.85}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.13, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.035, 0.26, 8]} />
        <meshStandardMaterial color={MONO.trait} roughness={0.85} />
      </mesh>
    </group>
  );
}

// L'emblème d'un étage (03/12) : dans une pastille blanche, en haut du mur du fond, vers la gauche (au-dessus des machines).
function PastilleTour({
  type,
  largeur,
  profondeur,
}: {
  type: EmblemeRessource;
  largeur: number;
  profondeur: number;
}) {
  return (
    <PastilleEmbleme
      rayon={0.8}
      position={[
        -largeur / 2 + 1.3,
        (H_ETAGE - 0.26) * 0.68,
        -profondeur / 2 + 0.24,
      ]}
    >
      <EmblemeDeRessource type={type} />
    </PastilleEmbleme>
  );
}

// Un point de la tour exprimé dans le repère d'un étage (l'étage est posé en y, centré en TOUR_Z).
const local = (x: number, z: number): [number, number, number] => [
  x,
  0,
  z - TOUR_Z,
];

export function TourDeTri({
  lieu,
  allerA,
  onSurvol,
}: {
  lieu: Lieu;
  allerA: (l: Lieu) => void;
  onSurvol?: (id: IdEtage) => (b: boolean) => void;
}) {
  // Quand on visite un étage, ceux du dessus s'effacent, comme on soulève l'étage d'une maquette.
  const iActif = ORDRE.indexOf(lieu as IdEtageTri);
  const cache = (id: IdEtageTri) => iActif > 0 && ORDRE.indexOf(id) < iActif;

  return (
    <group>
      <RepereTour>
        <Socle
          largeur={D.J.largeur - 0.4}
          profondeur={D.J.profondeur - 0.4}
          hauteur={D.J.y - 0.26 + 0.32}
        />

        <Etage
          {...D.S}
          couleur={COULEUR.sentinelles}
          actif={lieu === 'sentinelles'}
          cache={cache('sentinelles')}
          onClick={() => allerA('sentinelles')}
          onSurvol={onSurvol?.('sentinelles')}
        >
          <PastilleTour
            type="etiquette"
            largeur={D.S.largeur}
            profondeur={D.S.profondeur}
          />
          {D.BUREAUX_S.map((x) => (
            <Bureau
              key={x}
              x={x}
              z={D.BUREAU_S_Z - TOUR_Z}
              couleur={nuance(METIERS.sentinelle, 0.35)}
            />
          ))}
        </Etage>

        <Etage
          {...D.G}
          couleur={COULEUR['garde-fous']}
          actif={lieu === 'garde-fous'}
          cache={cache('garde-fous')}
          onClick={() => allerA('garde-fous')}
          onSurvol={onSurvol?.('garde-fous')}
        >
          <PastilleTour
            type="entonnoir"
            largeur={D.G.largeur}
            profondeur={D.G.profondeur}
          />
          {/* le tapis roulant */}
          <RoundedBox
            args={[D.TAPIS.x1 - D.TAPIS.x0 + 0.6, 0.42, 0.62]}
            radius={0.06}
            position={[(D.TAPIS.x0 + D.TAPIS.x1) / 2, 0.21, D.TAPIS.z - TOUR_Z]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={MONO.trait} roughness={0.9} />
          </RoundedBox>
          <RoundedBox
            args={[D.TAPIS.x1 - D.TAPIS.x0 + 0.5, 0.02, 0.5]}
            radius={0.01}
            position={[
              (D.TAPIS.x0 + D.TAPIS.x1) / 2,
              0.425,
              D.TAPIS.z - TOUR_Z,
            ]}
            receiveShadow
          >
            <meshStandardMaterial
              color={nuance(MONO.trait, -0.25)}
              roughness={1}
            />
          </RoundedBox>
          {/* la gouttière des rejets, le long du mur du fond */}
          <RoundedBox
            args={[D.GOUTTIERE.x0 - D.GOUTTIERE.x1, 0.12, 0.36]}
            radius={0.03}
            position={[
              (D.GOUTTIERE.x0 + D.GOUTTIERE.x1) / 2,
              0.36,
              D.GOUTTIERE.z - TOUR_Z,
            ]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color={nuance(METIERS.gardeFou, 0.3)}
              roughness={0.95}
            />
          </RoundedBox>
          {[0.24, -0.24].map((dz) => (
            <RoundedBox
              key={dz}
              args={[D.GOUTTIERE.x0 - D.GOUTTIERE.x1, 0.14, 0.04]}
              radius={0.015}
              position={[
                (D.GOUTTIERE.x0 + D.GOUTTIERE.x1) / 2,
                0.45,
                D.GOUTTIERE.z - TOUR_Z + dz * 0.75,
              ]}
              castShadow
            >
              <meshStandardMaterial
                color={nuance(METIERS.gardeFou, 0.15)}
                roughness={0.95}
              />
            </RoundedBox>
          ))}
          {/* l'arrivée de la chute des Sentinelles et le départ vers les Juges */}
          <mesh
            position={local(D.CHUTE_GJ.x, D.CHUTE_GJ.z)}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <ringGeometry args={[0.2, 0.32, 24]} />
            <meshStandardMaterial color={MONO.trait} roughness={0.9} />
          </mesh>
        </Etage>

        <Etage
          {...D.J}
          couleur={COULEUR.juges}
          actif={lieu === 'juges'}
          onClick={() => allerA('juges')}
          onSurvol={onSurvol?.('juges')}
        >
          <PastilleTour
            type="loupe"
            largeur={D.J.largeur}
            profondeur={D.J.profondeur}
          />
          <Bureau
            x={D.TRIBUNE.x}
            z={D.TRIBUNE.z - TOUR_Z}
            largeur={D.TRIBUNE.largeur - 0.4}
            couleur={nuance(METIERS.juge, 0.3)}
          />
          <MurDesDossiers
            profondeur={D.J.profondeur}
            etiquettes={lieu === 'juges'}
          />
        </Etage>
        <Entonnoir position={D.SORTIES_J.present.bouche} />
        <Entonnoir position={D.SORTIES_J.futur.bouche} />
        <Entonnoir position={D.SORTIES_J.buzz.bouche} />

        {/* les chutes de verre entre les étages */}
        {!cache('sentinelles') && (
          <Chute
            x={D.CHUTE_SG.x}
            z={D.CHUTE_SG.z}
            bas={D.G.y + 0.42}
            haut={D.S.y + 0.4}
          />
        )}
        <Chute
          x={D.CHUTE_GJ.x}
          z={D.CHUTE_GJ.z}
          bas={D.J.y + 0.15}
          haut={D.G.y + 0.05}
        />
      </RepereTour>
      {/* les tuyaux vers les labos et la benne, dans le repère du monde */}
      <Tuyau courbe={D.TUYAU_REJET} />
      <Tuyau courbe={D.TUYAU_PATISSERIE} />
      <Tuyau courbe={D.TUYAU_VERS_CONDUITE} />
      <Tuyau courbe={D.CONDUITE} />
      <Tuyau courbe={D.MONTEE} />
      <Tuyau courbe={D.CONDUITE_HAUT} />
      {LABOS_DESSERVIS.map((l) => (
        <Tuyau key={l} courbe={D.descente(l)} rayon={0.14} />
      ))}
      <Tuyau courbe={D.TUYAU_BUZZ} />
    </group>
  );
}
