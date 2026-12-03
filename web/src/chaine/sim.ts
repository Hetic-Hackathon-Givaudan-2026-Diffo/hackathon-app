import * as THREE from 'three';
import type { Geste } from '../personnages/Personnage';
import type { Lieu, V3 } from '../batiment/plan';
import type { Forme, IdLabo } from '../donnees/fictives';

// Le moteur de la chaîne de production. Chaque signal est un objet qui passe de main en main ;
// chaque ouvrier suit un programme de travail (aller, attendre, prendre, traiter, poser),
// écrit comme une suite d'étapes que le moteur fait avancer à chaque image.

export type Programme = Generator<unknown, void, number>;
export type Courbe = (k: number, cible: THREE.Vector3) => void;

// Hasard reproductible : la même graine donne toujours la même suite.
export function hasard(graine: number) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Signal {
  pos = new THREE.Vector3();
  couleur = new THREE.Color();
  taille = 0.13;
  age = 0;
  spin: number;
  tendance?: string;
  source?: string; // la bouée d'où vient la donnée (nom court) : elle en garde la forme
  sources?: string[]; // un paquet : les sources des données rangées dans sa cagette (elles dépassent du dessus)
  forme?: Forme; // une forme imposée : le flacon d'arôme qu'un chimiste prend à l'étagère du catalogue
  poste?: number; // le poste de pêche vers lequel elle dérive
  nacelle = false; // portée par une nacelle du monte-charge
  wagon = false; // dans un wagonnet, sur les rails de la mine (v2)
  cap?: number; // sur les rails : le sens de la marche (rotation autour de la verticale)
  rejete = false;
  motif?: string; // la raison de l'écart, décidée au tri et lue par le Garde-fou
  trajet?: { courbe: Courbe; t: number; duree: number; fin?: () => void };
  derive?: { vers: THREE.Vector3; vitesse: number };
  flotte = false;
  reserve = false;
  pose = false;
  porteur?: Ouvrier;
  constructor(public id: number) {
    this.spin = (id * 2.399) % (Math.PI * 2);
  }
}

// Une pile d'objets posés quelque part (un bac, un plateau, la benne), rangés en petit tas.
// ecartZ : les cagettes sont plus larges que profondes, on les serre dans la profondeur.
export class Pile {
  items: Signal[] = [];
  constructor(
    public point: THREE.Vector3,
    public cols = 3,
    public ecart = 0.2,
    public ecartZ = ecart,
  ) {}
  private place(i: number, cible: THREE.Vector3) {
    const parCouche = this.cols * this.cols;
    const couche = Math.floor(i / parCouche);
    const j = i % parCouche;
    const cx = (j % this.cols) - (this.cols - 1) / 2;
    const cz = Math.floor(j / this.cols) - (this.cols - 1) / 2;
    const h = Math.min(this.ecart, this.ecartZ);
    cible.set(
      this.point.x + cx * this.ecart,
      this.point.y + couche * h * 0.9 + h / 2,
      this.point.z + cz * this.ecartZ,
    );
  }
  ranger() {
    this.items.forEach((s, i) => this.place(i, s.pos));
  }
  ajouter(s: Signal) {
    s.trajet = undefined;
    s.porteur = undefined;
    s.pose = true;
    this.items.push(s);
    this.ranger();
  }
  prendre(filtre?: (s: Signal) => boolean): Signal | undefined {
    const i = filtre ? this.items.findIndex(filtre) : 0;
    if (i < 0 || i >= this.items.length) return undefined;
    const [s] = this.items.splice(i, 1);
    s.pose = false;
    this.ranger();
    return s;
  }
}

export type Metier =
  'collecteur' | 'sentinelle' | 'garde-fou' | 'juge' | 'chimiste';

// La dernière décision d'un ouvrier, affichée un instant au-dessus de sa tête (vision.md, point 8 de D13).
export type Ton = 'durable' | 'buzz' | 'a-confirmer' | 'ecarte' | 'neutre';
export interface Annonce {
  texte: string;
  ton: Ton;
  t: number;
  duree: number;
}

export class Ouvrier {
  pos: THREE.Vector3;
  rot = 0;
  geste: Geste = 'repos';
  mains: Signal[] = [];
  vitesse = 1.6;
  tenue: 'uniforme' | 'blouse' | 'manteau' = 'uniforme';
  annonce?: Annonce;
  programme?: Programme;
  visite?: string; // un chimiste du présent invité au labo du futur : la tendance qui l'a invité
  labo?: IdLabo; // un chimiste : le labo dont il porte la couleur et l'emblème (il le garde quand il va aider un autre labo)
  constructor(
    public id: string,
    public metier: Metier,
    pos: V3,
    public lieu: Lieu,
    public tendance?: string,
  ) {
    this.pos = new THREE.Vector3(...pos);
  }
}

// Le voyage d'une donnée suivie par la caméra (« Suivre un signal ») : où elle est, et ce qui lui arrive.
// valide : une donnée qu'on suit jusqu'au bout (elle passera les Garde-fous et ira à un labo) ; sinon, son sort est tiré
// comme pour toutes les autres, et elle finit souvent à la benne.
export interface Suivi {
  signal: Signal;
  recit: string;
  etape: Lieu;
  fini: boolean;
  valide: boolean;
}

// L'invitation d'un chimiste du présent au labo du futur (donnees/fictives.ts, CONCEPTS) :
// appelé (il finit son geste), en route, au travail avec son hôte (le concept se prépare), prêt (il est rentré, ou rentre).
export type EtatConcept = 'appele' | 'en-route' | 'prepare' | 'pret';

export class Monde {
  temps = 0;
  suivi?: Suivi;
  lancerSuivi?: (valide: boolean) => void;
  concepts: Record<string, { etat: EtatConcept; t: number }> = {};
  inviter(id: string) {
    if (!this.concepts[id])
      this.concepts[id] = { etat: 'appele', t: this.temps };
  }
  signaux: Signal[] = [];
  ouvriers: Ouvrier[] = [];
  taches: Programme[] = [];
  rand = hasard(20261112);
  acceptes = new Set<string>();
  versements: Record<string, number> = {};
  dossiers: Record<string, number> = {};
  preuves: Record<string, number> = {}; // preuves versées au dossier de chaque tendance, sur le mur des Juges
  dernierePreuve: Record<string, number> = {}; // quand, pour faire réagir le dossier
  stats = {
    recoltes: 0,
    montes: 0,
    regroupes: 0,
    gardes: 0,
    ecartes: 0,
    juges: 0,
    present: 0,
    futur: 0,
    buzz: 0,
  };
  private prochainId = 1;

  creer(pos: THREE.Vector3, couleur: string, taille: number): Signal {
    const s = new Signal(this.prochainId++);
    s.pos.copy(pos);
    s.couleur.set(couleur);
    s.taille = taille;
    this.signaux.push(s);
    return s;
  }

  retirer(s: Signal) {
    const i = this.signaux.indexOf(s);
    if (i >= 0) this.signaux.splice(i, 1);
  }

  envoyer(s: Signal, courbe: Courbe, duree: number, fin?: () => void) {
    s.porteur = undefined;
    s.pose = false;
    s.trajet = { courbe, t: 0, duree, fin };
  }

  ajouterOuvrier(o: Ouvrier, programme: (m: Monde, o: Ouvrier) => Programme) {
    o.programme = programme(this, o);
    this.ouvriers.push(o);
  }

  pas(dt: number) {
    this.temps += dt;
    for (const t of this.taches) t.next(dt);
    for (const o of this.ouvriers) o.programme?.next(dt);
    // Ce qu'on porte suit les mains.
    for (const o of this.ouvriers) {
      const lit = o.geste === 'lecture';
      const avant = lit ? 0.34 : 0.42;
      o.mains.forEach((s, i) => {
        s.pos.set(
          o.pos.x + Math.sin(o.rot) * avant,
          o.pos.y + (lit ? 1.12 : 0.7) + i * (s.taille * 1.6),
          o.pos.z + Math.cos(o.rot) * avant,
        );
      });
    }
    for (const s of [...this.signaux]) {
      s.age += dt;
      if (s.trajet) {
        s.trajet.t += dt / s.trajet.duree;
        const k = Math.min(1, s.trajet.t);
        s.trajet.courbe(k, s.pos);
        if (k >= 1) {
          const fin = s.trajet.fin;
          s.trajet = undefined;
          fin?.();
        }
      } else if (s.derive) {
        const d = s.derive.vers.clone().sub(s.pos).setY(0);
        const l = d.length();
        if (l < 0.05) s.derive = undefined;
        else s.pos.addScaledVector(d, Math.min(l, s.derive.vitesse * dt) / l);
      }
      if (s.flotte) s.pos.y = -0.47 + 0.05 * Math.sin(this.temps * 2 + s.spin);
    }
  }
}

// ---------- Étapes de travail, à enchaîner dans un programme ----------

function amortirAngle(a: number, b: number, vitesse: number, dt: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-vitesse * dt));
}

export function* aller(
  o: Ouvrier,
  x: number,
  z: number,
  geste?: Geste,
): Programme {
  while (true) {
    const dx = x - o.pos.x;
    const dz = z - o.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.04) {
      o.pos.x = x;
      o.pos.z = z;
      return;
    }
    const dt: number = yield;
    o.geste = geste ?? (o.mains.length ? 'porter' : 'marche');
    const pas = Math.min(d, o.vitesse * dt);
    o.pos.x += (dx / d) * pas;
    o.pos.z += (dz / d) * pas;
    o.rot = amortirAngle(o.rot, Math.atan2(dx, dz), 12, dt);
  }
}

// Aller quelque part en file : on s'arrête si quelqu'un est juste devant soi, dans le sens de la marche
// (à moins de 0,8, dans un cône de 45 degrés). Sur un chemin à sens unique, c'est une file d'attente, sans face-à-face.
// Garde-fou : après deux secondes d'attente, on passe quand même, sans regarder pendant une seconde
// (rien ne doit bloquer la chaîne, et l'on ne rampe pas pas à pas). Sauf derrière quelqu'un qui attend son tour
// à un guichet (patient) : là, on fait la queue sans limite.
export function* allerEnFile(
  o: Ouvrier,
  x: number,
  z: number,
  autres: Ouvrier[],
  geste?: Geste,
  patient?: (a: Ouvrier) => boolean,
): Programme {
  let attente = 0;
  let force = 0;
  while (true) {
    const dx = x - o.pos.x;
    const dz = z - o.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.04) {
      o.pos.x = x;
      o.pos.z = z;
      return;
    }
    const dt: number = yield;
    const ux = dx / d,
      uz = dz / d;
    if (attente >= 2) {
      attente = 0;
      force = 1;
    }
    force = Math.max(0, force - dt);
    const devant =
      force <= 0
        ? autres.find((a) => {
            if (a === o || Math.abs(a.pos.y - o.pos.y) > 1) return false; // un autre étage (labos sur deux niveaux, 02/12)
            const rx = a.pos.x - o.pos.x,
              rz = a.pos.z - o.pos.z;
            const r = Math.hypot(rx, rz);
            return r > 1e-3 && r < 0.8 && (rx * ux + rz * uz) / r > 0.7;
          })
        : undefined;
    if (devant) {
      if (!patient?.(devant)) attente += dt;
      o.geste = o.mains.length ? 'attente' : 'repos';
      continue;
    }
    attente = 0;
    o.geste = geste ?? (o.mains.length ? 'porter' : 'marche');
    const pas = Math.min(d, o.vitesse * dt);
    o.pos.x += ux * pas;
    o.pos.z += uz * pas;
    o.rot = amortirAngle(o.rot, Math.atan2(dx, dz), 12, dt);
  }
}

// Fait avancer un programme tant que la condition d'arrêt est fausse ; rend true s'il a été interrompu.
export function* jusquA(
  arret: () => boolean,
  p: Programme,
): Generator<unknown, boolean, number> {
  let dt = 0;
  while (true) {
    if (arret()) return true;
    if (p.next(dt).done) return false;
    dt = yield;
  }
}

export function* allerPar(
  o: Ouvrier,
  points: [number, number][],
  geste?: Geste,
): Programme {
  for (const [x, z] of points) yield* aller(o, x, z, geste);
}

export function* attendre(
  o: Ouvrier,
  secondes: number,
  geste: Geste,
  angle?: number,
): Programme {
  let t = 0;
  o.geste = geste;
  while (t < secondes) {
    const dt: number = yield;
    t += dt;
    if (angle !== undefined) o.rot = amortirAngle(o.rot, angle, 9, dt);
  }
}

export function* attendreQue(
  o: Ouvrier,
  condition: () => boolean,
  geste: Geste,
  angle?: number,
): Programme {
  o.geste = geste;
  while (!condition()) {
    const dt: number = yield;
    if (angle !== undefined) o.rot = amortirAngle(o.rot, angle, 9, dt);
  }
}

// Si la donnée est celle qu'on suit : met à jour le récit de son voyage (et le lieu où la caméra doit être).
export function raconter(
  m: Monde,
  s: Signal | undefined,
  recit: string,
  etape?: Lieu,
  fini = false,
) {
  const v = m.suivi;
  if (!v || !s || v.signal !== s || v.fini) return;
  v.recit = recit;
  if (etape) v.etape = etape;
  if (fini) v.fini = true;
}

export function annoncer(
  m: Monde,
  o: Ouvrier,
  texte: string,
  ton: Ton = 'neutre',
  duree = 2.4,
) {
  o.annonce = { texte, ton, t: m.temps, duree };
}

export function prendreEnMain(o: Ouvrier, s: Signal) {
  s.porteur = o;
  s.pose = false;
  s.flotte = false;
  s.derive = undefined;
  s.trajet = undefined;
  o.mains.push(s);
}

// ---------- Trajets ----------

// Un trajet le long de points, à vitesse constante.
export function chemin(points: THREE.Vector3[]): Courbe {
  const p = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < points.length; i++)
    p.add(new THREE.LineCurve3(points[i - 1].clone(), points[i].clone()));
  return (k, cible) => cible.copy(p.getPointAt(Math.min(1, Math.max(0, k))));
}

// Une chute : ça accélère.
export function chute(de: THREE.Vector3, vers: THREE.Vector3): Courbe {
  const a = de.clone(),
    b = vers.clone();
  return (k, cible) => cible.lerpVectors(a, b, k * k);
}

export function echantillonner(
  c: THREE.Curve<THREE.Vector3>,
  n = 16,
): THREE.Vector3[] {
  return Array.from({ length: n + 1 }, (_, i) => c.getPoint(i / n));
}
