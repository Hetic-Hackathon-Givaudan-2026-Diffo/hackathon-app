import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Forme } from '../donnees/fictives';

// Les formes des données, une par source (donnees/fictives.ts, SOURCES) : environ 1 de côté, centrées,
// pour être mises à l'échelle de la donnée. Une forme se reconnaît avant une couleur, et de près seulement :
// la bouée porte la même forme en grand, c'est elle qui apprend le code.
export const FORMES: Forme[] = [
  'sphere',
  'cube',
  'cone',
  'boite',
  'journal',
  'piece',
];

export const GEOMETRIES: Record<Forme, THREE.BufferGeometry> = {
  sphere: new THREE.SphereGeometry(0.56, 20, 14),
  cube: new RoundedBoxGeometry(1, 1, 1, 2, 0.26),
  cone: new THREE.ConeGeometry(0.62, 1.15, 20),
  boite: new THREE.CylinderGeometry(0.42, 0.42, 1.05, 20),
  journal: new RoundedBoxGeometry(1.2, 0.3, 0.86, 2, 0.08),
  piece: new THREE.CylinderGeometry(0.6, 0.6, 0.28, 24),
};

// La cagette d'un paquet : la Sentinelle y range trois données ; elle prend la couleur de la tendance, puis du verdict.
export const CAGETTE = new RoundedBoxGeometry(1, 1, 1, 2, 0.22);
export const CAGETTE_ECHELLE = new THREE.Vector3(1.5, 0.6, 1.0); // en tailles de paquet : large et basse
// Où dépassent les trois données, dans le repère de la cagette (en tailles de paquet), et leur taille.
export const MARQUES = { x: 0.48, y: 0.5, taille: 0.42 };
