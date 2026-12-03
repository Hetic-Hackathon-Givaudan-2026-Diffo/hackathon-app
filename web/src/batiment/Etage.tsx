import { useState, type ReactNode } from 'react';
import { RoundedBox, useCursor } from '@react-three/drei';
import { auSurvol, MONO } from '../style/palette';
import { H_ETAGE, TOUR_Z } from './plan';

// Un étage de la tour de tri, vu en coupe : un plancher et un mur du fond à la couleur de l'équipe.
export function Etage({
  y,
  largeur,
  profondeur,
  couleur,
  actif,
  cache = false,
  onClick,
  onSurvol,
  children,
}: {
  y: number;
  largeur: number;
  profondeur: number;
  couleur: string;
  actif: boolean;
  cache?: boolean;
  onClick: () => void;
  onSurvol?: (b: boolean) => void; // le nom de l'étage s'affiche en haut au centre, comme pour les labos (03/12)
  children?: ReactNode;
}) {
  const [survol, setSurvol] = useState(false);
  useCursor(survol && !actif);
  const hMur = H_ETAGE - 0.26;
  // couleur : gardée dans la signature, l'étage est maintenant monochrome (02/12) et prend une teinte beige au survol (03/12).
  void couleur;
  const f = survol && !actif;
  const sol = auSurvol(MONO.clair, f);
  return (
    // Un étage masqué n'est pas rendu du tout : invisible, il intercepterait encore les clics.
    cache ? null : (
      <group
        position={[0, y, TOUR_Z]}
        onPointerOver={(e) => {
          e.stopPropagation();
          setSurvol(true);
          onSurvol?.(true);
        }}
        onPointerOut={() => {
          setSurvol(false);
          onSurvol?.(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        <RoundedBox
          args={[largeur, 0.26, profondeur]}
          radius={0.06}
          position={[0, -0.13, 0]}
          receiveShadow
          castShadow
        >
          <meshStandardMaterial color={sol} roughness={1} />
        </RoundedBox>
        <RoundedBox
          args={[largeur, hMur, 0.24]}
          radius={0.06}
          position={[0, hMur / 2, -profondeur / 2 + 0.12]}
          receiveShadow
          castShadow
        >
          <meshStandardMaterial color={auSurvol(MONO.base, f)} roughness={1} />
        </RoundedBox>
        <RoundedBox
          args={[largeur - 0.1, 0.12, 0.05]}
          radius={0.02}
          position={[0, 0.06, -profondeur / 2 + 0.26]}
          receiveShadow
        >
          <meshStandardMaterial color={auSurvol(MONO.fonce, f)} roughness={1} />
        </RoundedBox>
        {children}
      </group>
    )
  );
}

// Le pied de l'entonnoir : un bloc plein sous l'étage des Juges.
export function Socle({
  largeur,
  profondeur,
  hauteur,
}: {
  largeur: number;
  profondeur: number;
  hauteur: number;
}) {
  return (
    <RoundedBox
      args={[largeur, hauteur, profondeur]}
      radius={0.08}
      position={[0, hauteur / 2 - 0.32, TOUR_Z]}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial color={MONO.fonce} roughness={1} />
    </RoundedBox>
  );
}
