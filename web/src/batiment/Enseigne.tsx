import { useState } from 'react';
import { Center, Text3D } from '@react-three/drei';
// Converti une fois depuis Anton-Regular.ttf (TTFLoader de three-stdlib), en ne gardant que les lettres de « TREND » et « LAB ».
import police from '../assets/anton-trendlab.typeface.json';
import { ENSEIGNE } from './plan';
import { MONO, nuance } from '../style/palette';

// Retour de Flora (02/12) : « Trend Lab » en lettres 3D, debout au sol, à l'écart à gauche des labos, dans le sens de la tour, en couleur de base (foncé au survol).
// Anton (licence OFL), une capitale condensée façon Bebas : aucune dépendance en plus.
export function Enseigne() {
  const [survol, setSurvol] = useState(false);
  // Center top : lettres centrées sur x et z, le pied posé au sol.
  return (
    <group position={[ENSEIGNE.x, 0, ENSEIGNE.z]}>
      {/* La rotation va sous Center : Center mesure en repère monde, il doit voir le texte déjà tourné. */}
      <Center top cacheKey={ENSEIGNE.taille}>
        <group rotation={[0, ENSEIGNE.angle, 0]}>
          <Mot texte="TREND" survol={survol} setSurvol={setSurvol} />
          <group position={ENSEIGNE.lab}>
            <Mot texte="LAB" survol={survol} setSurvol={setSurvol} />
          </group>
        </group>
      </Center>
    </group>
  );
}

function Mot({
  texte,
  survol,
  setSurvol,
}: {
  texte: string;
  survol: boolean;
  setSurvol: (v: boolean) => void;
}) {
  return (
    <Text3D
      font={police as never}
      size={ENSEIGNE.taille}
      height={ENSEIGNE.epaisseur}
      letterSpacing={ENSEIGNE.espace}
      bevelEnabled
      bevelSize={0.06}
      bevelThickness={0.08}
      bevelSegments={3}
      curveSegments={6}
      // Projette son ombre au sol sans en recevoir : la face lue tourne le dos à la lumière principale,
      // et l'ombre portée sur elle-même y faisait des stries (retour de Flora, 02/12).
      castShadow
      onPointerOver={(e) => {
        e.stopPropagation();
        setSurvol(true);
      }}
      onPointerOut={() => setSurvol(false)}
    >
      {texte}
      <meshStandardMaterial
        color={nuance(MONO.base, survol ? MONO.survol : 0)}
        roughness={0.85}
      />
    </Text3D>
  );
}
