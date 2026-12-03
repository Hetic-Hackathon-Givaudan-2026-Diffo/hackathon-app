import type { ThreeElements } from '@react-three/fiber';
import { identite, type IdLabo } from '../donnees/fictives';
import { EmblemeDeLabo } from '../emblemes/labos';
import { METIERS, nuance } from '../style/palette';
import {
  CasqueMineur,
  Casquette,
  Jumelles,
  Marteau,
  Pioche,
  Tampon,
  Toque,
} from './Accessoires';
import { Personnage, type Geste, type Pilote } from './Personnage';

// React Three Fiber 9 ne fournit plus GroupProps : on le tire de ThreeElements.
type GroupProps = ThreeElements['group'];

// Les agents du tri : des équipes en uniforme, reconnaissables à leur métier.
type P = Omit<GroupProps, 'children'> & {
  decalage?: number;
  geste?: Geste;
  pilote?: Pilote;
};

// Les Collecteurs sont devenus des Mineurs (v2) : casque à lampe et pioche, la même couleur d'équipe.
export const Collecteur = ({ geste = 'marteau', ...p }: P) => (
  <Personnage
    {...p}
    geste={geste}
    couleur={METIERS.collecteur}
    tenue="uniforme"
    tete={<CasqueMineur couleur={nuance(METIERS.collecteur, 0.1)} />}
    mainDroite={<Pioche />}
  />
);

export const Sentinelle = ({ geste = 'guet', ...p }: P) => (
  <Personnage
    {...p}
    geste={geste}
    couleur={METIERS.sentinelle}
    tenue="uniforme"
    visage={<Jumelles />}
  />
);

export const GardeFou = ({ geste = 'tampon', ...p }: P) => (
  <Personnage
    {...p}
    geste={geste}
    couleur={METIERS.gardeFou}
    tenue="uniforme"
    tete={<Casquette couleur={nuance(METIERS.gardeFou, -0.1)} />}
    mainDroite={<Tampon couleur={METIERS.gardeFou} />}
  />
);

export const Juge = ({ geste = 'marteau', ...p }: P) => (
  <Personnage
    {...p}
    geste={geste}
    couleur={METIERS.juge}
    tenue="uniforme"
    tete={<Toque couleur={METIERS.juge} />}
    mainDroite={<Marteau />}
  />
);

// Les chimistes (v2, retours de l'équipe du 13/11) : une équipe par labo, comme les agents du tri. Ils ne représentent plus
// une tendance : tous les chimistes d'un labo portent sa couleur et son emblème, qui disent sur quels produits il travaille.
// Les tendances se lisent ailleurs : sur le mur des Juges, sur les produits du rayon, dans les dossiers du labo du futur.
export function Chimiste({ labo, geste, ...p }: P & { labo: IdLabo }) {
  const l = identite(labo);
  return (
    <Personnage
      {...p}
      geste={geste ?? 'travail'}
      couleur={l.couleur}
      tenue="blouse"
      // 03/12 : l'emblème du labo est un insigne sur la blouse, aplati contre elle (il coiffait la tête).
      poitrine={
        <group scale={[0.2, 0.2, 0.07]}>
          <EmblemeDeLabo type={l.embleme} couleur={l.couleur} />
        </group>
      }
    />
  );
}
