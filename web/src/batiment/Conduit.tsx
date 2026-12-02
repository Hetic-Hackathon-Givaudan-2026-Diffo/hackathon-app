import * as THREE from 'three';

// La chute centrale : un tube de verre vertical qui traverse les étages du tri.
export function Chute({
  x,
  z,
  bas,
  haut,
}: {
  x: number;
  z: number;
  bas: number;
  haut: number;
}) {
  const h = haut - bas;
  return (
    <group position={[x, bas + h / 2, z]}>
      <mesh>
        <cylinderGeometry args={[0.32, 0.32, h, 32, 1, true]} />
        <meshPhysicalMaterial
          color="#EEF7FF"
          roughness={0.1}
          clearcoat={1}
          transparent
          opacity={0.2}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      {[-h / 2, h / 2].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.33, 0.04, 10, 36]} />
          <meshStandardMaterial color="#8E99A3" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}
