import { DECOR, nuance } from '../style/palette';

// Repli : une petite fiole à la couleur de la tendance. Aucune tendance ne reste sans chimiste,
// même avant que son emblème existe.
export function Repli({ couleur }: { couleur: string }) {
  const corps = nuance(couleur, -0.15);
  return (
    <group>
      <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
        <sphereGeometry args={[0.32, 40, 28]} />
        <meshStandardMaterial color={corps} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.12, 0.26, 24]} />
        <meshStandardMaterial color={corps} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.085, 0.1, 0.12, 20]} />
        <meshStandardMaterial color={DECOR.boisFonce} roughness={0.95} />
      </mesh>
    </group>
  );
}
