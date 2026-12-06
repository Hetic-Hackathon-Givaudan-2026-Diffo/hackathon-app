import { Center, Text3D } from '@react-three/drei';
// Converti une fois depuis Anton-Regular.ttf (TTFLoader de three-stdlib), en ne gardant que les lettres de « TREND » et « LAB ».
import police from '../assets/anton-trendlab.typeface.json';
import { ENSEIGNE } from './plan';
import { MONO } from '../style/palette';

// Retour des Products (02/12) : « Trend Lab » en lettres 3D, debout au sol, à l'écart à gauche des labos, dans le sens de la tour, en couleur de base, sans effet au survol (03/12).
// Anton (licence OFL), une capitale condensée façon Bebas : aucune dépendance en plus.
export function Enseigne() {
  // Center top : lettres centrées sur x et z, le pied posé au sol.
  return (
    <group position={[ENSEIGNE.x, 0, ENSEIGNE.z]}>
      {/* La rotation va sous Center : Center mesure en repère monde, il doit voir le texte déjà tourné. */}
      <Center top cacheKey={ENSEIGNE.taille}>
        <group rotation={[0, ENSEIGNE.angle, 0]}>
          <Mot texte="TREND" />
          <group position={ENSEIGNE.lab}>
            <Mot texte="LAB" />
          </group>
        </group>
      </Center>
    </group>
  );
}

function Mot({ texte }: { texte: string }) {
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
      // et l'ombre portée sur elle-même y faisait des stries (retour des Products, 02/12).
      castShadow
    >
      {texte}
      <meshStandardMaterial color={MONO.base} roughness={0.85} />
    </Text3D>
  );
}
