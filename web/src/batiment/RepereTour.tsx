import type { ReactNode } from 'react';
import { ROT_TOUR } from '../chaine/disposition';
import { TOUR_Z } from './plan';

// Le repère de la tour pivotée (02/12) : le décor y est dessiné comme avant, face à la caméra,
// puis tourné autour de l'axe de la tour (x = 0, z = TOUR_Z), comme monde() dans disposition.ts.
export function RepereTour({ children }: { children: ReactNode }) {
  return (
    <group position={[0, 0, TOUR_Z]} rotation={[0, ROT_TOUR, 0]}>
      <group position={[0, 0, -TOUR_Z]}>{children}</group>
    </group>
  );
}
