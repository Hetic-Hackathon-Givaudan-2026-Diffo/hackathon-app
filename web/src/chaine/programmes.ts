import * as THREE from 'three';
import {
  auPoste,
  auPresent,
  CONCEPTS,
  dossier,
  labo,
  LABOS,
  lieuDeTravail,
  MOTIFS_ECART,
  PRODUITS,
  tendance,
  TENDANCES,
  type Concept,
  type IdLaboPresent,
  type Tendance,
} from '../donnees/fictives';
import {
  ALLEE_FUTUR,
  ATTENTE_FUTUR,
  DERRIERE_ATTENTE,
  EMPLACEMENTS,
  etagereFutur,
  LABO_FUTUR_X,
  placeFutur,
  placeInvite,
  PORTE_Z,
  versPlateauFutur,
  VOIE_DROITE_Z,
  VOIE_GAUCHE_Z,
  X_LABO,
  Y_LABO,
  Z_LABOS,
} from '../batiment/plan';
import { nuance } from '../style/palette';
import { MOT_VERDICT } from '../ui/mots';
import {
  aller,
  allerEnFile,
  annoncer,
  attendre,
  attendreQue,
  chemin,
  echantillonner,
  jusquA,
  Monde,
  Ouvrier,
  Pile,
  prendreEnMain,
  raconter,
  type Programme,
  type Signal,
} from './sim';
import * as D from './disposition';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const DUREE_CONCEPT = 9; // secondes : l'invité et son hôte préparent le concept ensemble
// Retour des Products (02/12) : un orbe reste noir jusqu'aux Juges, qui lui donnent la couleur du segment (labo) de sa tendance.
const NOIR = '#1E1C1A';
export const couleurDeTendance = (t?: Tendance) => {
  const l = t && lieuDeTravail(t);
  return l && l !== 'benne' && l !== 'futur' ? labo(l).couleur : SANS_TENDANCE;
};
const SANS_TENDANCE = '#B7B0A8';
const ECARTE = '#9C958D';
const angleVers = (o: Ouvrier, x: number, z: number) =>
  Math.atan2(x - o.pos.x, z - o.pos.z);
// La tour est pivotée (disposition.ts, monde) : ses ouvriers pensent dans le repère de la tour ; T() traduit un point,
// R() un angle, et enTour() lit la position d'un collègue dans ce repère.
const T = D.mondeXZ;
const R = (angle: number) => angle + D.ROT_TOUR;
const enTour = (o: Ouvrier) => D.versTour(o.pos);
const enMonde = (x: number, y: number, z: number): [number, number, number] => {
  const [a, b] = T(x, z);
  return [a, y, b];
};

// Le tapis roulant des Garde-fous : chaque paquet file vers la station la moins chargée et y attend son contrôle.
class Tapis {
  files: Signal[][] = D.STATIONS_G.map(() => []);
  // x : la position le long du tapis, dans le repère de la tour (la tour est pivotée, le tapis ne suit plus l'axe x du monde).
  enRoute: { s: Signal; x: number; cible: number; station: number | null }[] =
    [];
  private tour = 0;
  constructor(private versJuges: (s: Signal) => void) {}
  private y(s: Signal) {
    return D.TAPIS.y + s.taille / 2 + 0.03;
  }
  private placer(s: Signal, x: number) {
    s.pos.copy(D.monde(v(x, this.y(s), D.TAPIS.z)));
  }
  private charge(i: number) {
    return (
      this.files[i].length + this.enRoute.filter((e) => e.station === i).length
    );
  }
  poser(s: Signal) {
    s.pose = true;
    this.placer(s, D.TAPIS.x0);
    const n = D.STATIONS_G.length;
    let mieux = this.tour % n;
    for (let k = 1; k < n; k++) {
      const i = (this.tour + k) % n;
      if (this.charge(i) < this.charge(mieux)) mieux = i;
    }
    this.tour = mieux + 1;
    this.enRoute.push({
      s,
      x: D.TAPIS.x0,
      cible: D.STATIONS_G[mieux],
      station: mieux,
    });
  }
  reprendre(s: Signal, x: number) {
    s.pose = true;
    s.porteur = undefined;
    this.placer(s, x);
    this.enRoute.push({ s, x, cible: D.TAPIS.x1, station: null });
  }
  prendre(i: number) {
    const s = this.files[i].shift();
    this.ranger(i);
    return s;
  }
  private ranger(i: number) {
    const amont = Math.sign(D.TAPIS.x0 - D.TAPIS.x1);
    this.files[i].forEach((s, k) =>
      this.placer(s, D.STATIONS_G[i] + amont * k * 0.32),
    );
  }
  pas(dt: number) {
    for (const e of [...this.enRoute]) {
      const d = e.cible - e.x;
      e.x += Math.sign(d) * Math.min(Math.abs(d), 0.9 * dt);
      this.placer(e.s, e.x);
      if (Math.abs(e.cible - e.x) < 0.01) {
        this.enRoute.splice(this.enRoute.indexOf(e), 1);
        if (e.station !== null) {
          this.files[e.station].push(e.s);
          this.ranger(e.station);
        } else this.versJuges(e.s);
      }
    }
  }
}

// Ce que les Sentinelles reconnaissent : six dixièmes pour les tendances du présent, le reste pour le futur, les buzz,
// et une part de données qui ne parlent d'aucune tendance suivie. Chaque groupe se partage à parts égales.
const PARTS = { present: 0.6, futur: 0.18, buzz: 0.14, aucune: 0.08 };
const POIDS_TENDANCES: [Tendance | undefined, number][] = (() => {
  const groupe = (t: Tendance) =>
    t.verdict === 'buzz' ? 'buzz' : auPresent(t) ? 'present' : 'futur';
  const nb = { present: 0, futur: 0, buzz: 0 };
  TENDANCES.forEach((t) => nb[groupe(t)]++);
  // Test du 01/12 : plus de labo du futur ; sa part revient aux tendances des labos.
  const parts = nb.futur
    ? PARTS
    : { ...PARTS, present: PARTS.present + PARTS.futur, futur: 0 };
  return [
    ...TENDANCES.map((t): [Tendance, number] => [
      t,
      nb[groupe(t)] ? parts[groupe(t)] / nb[groupe(t)] : 0,
    ]),
    [undefined, parts.aucune],
  ];
})();

class Convoyeur {
  items: { s: Signal; d: number }[] = [];
  private chemin = new THREE.CurvePath<THREE.Vector3>();
  private longueur: number;
  constructor(
    points: THREE.Vector3[],
    private vitesse: number,
    private arrivee: (s: Signal) => void,
  ) {
    for (let i = 1; i < points.length; i++)
      this.chemin.add(
        new THREE.LineCurve3(points[i - 1].clone(), points[i].clone()),
      );
    this.longueur = this.chemin.getLength();
  }
  // Poser une donnée sur les rails, à une distance du départ (le Mineur la pose devant sa veine).
  poser(s: Signal, d: number) {
    s.pose = true;
    s.porteur = undefined;
    s.wagon = true;
    this.items.push({ s, d: Math.max(0, d) });
  }
  private tangente = new THREE.Vector3();
  pas(dt: number) {
    for (const it of [...this.items]) {
      it.d += this.vitesse * dt;
      if (it.d >= this.longueur) {
        this.items.splice(this.items.indexOf(it), 1);
        it.s.wagon = false;
        this.arrivee(it.s);
        continue;
      }
      const u = it.d / this.longueur;
      this.chemin.getPointAt(u, it.s.pos);
      this.chemin.getTangentAt(u, this.tangente);
      it.s.cap = Math.atan2(-this.tangente.z, this.tangente.x);
      it.s.pos.y += it.s.taille / 2 + 0.12; // posée dans le wagonnet
    }
  }
}

function choisirTendance(m: Monde): Tendance | undefined {
  const poids = POIDS_TENDANCES;
  let r = m.rand();
  for (const [t, p] of poids) {
    if ((r -= p) <= 0) return t;
  }
  return undefined;
}

const MOTIFS_TIRES = MOTIFS_ECART.filter((x) => x.motif !== 'Hors sujet');
function choisirMotif(m: Monde): string {
  let r = m.rand() * MOTIFS_TIRES.reduce((a, x) => a + x.nombre, 0);
  for (const x of MOTIFS_TIRES) if ((r -= x.nombre) <= 0) return x.motif;
  return MOTIFS_TIRES[0].motif;
}
const MOTIF_COURT: Record<string, string> = {
  Doublons: 'doublon',
  'Hors sujet': 'hors sujet',
  'Source non vérifiable': 'source douteuse',
  'Publicité déguisée': 'publicité',
};

export function creerMonde(): Monde {
  const m = new Monde();
  const bacMC = new Pile(D.BAC_MC_MONDE, 3, 0.2);
  const bacS = new Pile(D.BAC_S_MONDE, 3, 0.2);
  // Les cagettes (0,3 de large, 0,2 de profondeur) se rangent côte à côte sans se chevaucher.
  const entreeJ = new Pile(D.ENTREE_J_MONDE, 2, 0.34, 0.26);
  const plateaux = Object.fromEntries(
    LABOS.map((l) => [l.id, new Pile(D.plateauPresent(l.id), 2, 0.34, 0.26)]),
  ) as Record<IdLaboPresent, Pile>;
  const plateauF = new Pile(D.PLATEAU_FUTUR, 2, 0.34, 0.26);
  const banc = new Pile(D.BANC_ATTENTE, 1, 0.3, 0.2); // au bout du banc des dossiers : les preuves des tendances en attente
  const benne = new Pile(D.PILE_BENNE, 4, 0.34, 0.25);
  // Ce qu'un ouvrier a déjà promis d'aller chercher : les autres ne se déplacent pas pour rien.
  const reserves = { bacS: 0 };

  const jeterBenne = (s: Signal) => {
    benne.ajouter(s);
    if (benne.items.length > 48) {
      const vieux = benne.items.shift()!;
      m.retirer(vieux);
      benne.ranger();
    }
  };

  const tapis = new Tapis((s) => {
    s.pose = false;
    raconter(m, s, 'Il tombe chez les Juges.', 'juges');
    const pts = [
      s.pos.clone(),
      ...[
        v(D.TAPIS.x1, s.pos.y, D.CHUTE_GJ.z),
        v(D.CHUTE_GJ.x, D.G.y + 0.2, D.CHUTE_GJ.z),
        v(D.CHUTE_GJ.x, D.J.y + 0.2, D.CHUTE_GJ.z),
      ].map(D.monde),
    ];
    m.envoyer(s, chemin(pts), 1.8, () => entreeJ.ajouter(s));
  });

  // ---- La mine (v2) : une veine par source ouverte, un Mineur par veine ----
  // « Suivre un signal » : une donnée neuve affleure dans une veine ; le Mineur de cette veine la prend au coup de pioche
  // suivant, et la caméra l'accompagne jusqu'au bout. La veine est tirée au hasard, au poids du volume de chaque source.
  const totalPoids = D.VEINES.reduce((a, b) => a + b.poids, 0);
  const attenteSuivi: { veine: number; s: Signal } = {
    veine: -1,
    s: undefined as unknown as Signal,
  };
  const affleurer = (i: number): Signal => {
    const veine = D.VEINES[i];
    const s = m.creer(
      D.mondeMine(
        v(
          veine.x + (m.rand() - 0.5) * 0.5,
          0.35 + m.rand() * 0.9,
          D.Z_VEINE + 0.08,
        ),
      ),
      NOIR,
      0.13,
    );
    s.source = veine.court;
    s.pose = true;
    return s;
  };
  let suivisValides = 0;
  m.lancerSuivi = (valide) => {
    let r = m.rand() * totalPoids;
    const i = Math.max(
      0,
      D.VEINES.findIndex((b) => (r -= b.poids) <= 0),
    );
    const s = affleurer(i);
    attenteSuivi.veine = i;
    attenteSuivi.s = s;
    const recit = valide
      ? `Une donnée affleure dans la veine ${s.source} : un orbe noir, encore brut. On la suit jusqu'au bout de la chaîne.`
      : `Une donnée affleure dans la veine ${s.source} (un orbe noir), prise au hasard : la plupart sont écartées en route.`;
    m.suivi = { signal: s, recit, etape: 'mine', fini: false, valide };
  };
  // Le sort d'une donnée suivie « valide » : une tendance qui travaille dans un labo, tour à tour le présent et le futur,
  // pour qu'on voie les deux fins. C'est une aide à la démonstration, dite comme telle dans vision.md.
  // Sans aucune tendance au travail dans un labo (aucun produit), la donnée suivie prend une tendance au hasard.
  const tendanceValide = (): Tendance | undefined => {
    const auFutur =
      suivisValides++ % 2 === 1 &&
      TENDANCES.some((t) => lieuDeTravail(t) === 'futur');
    const choix = TENDANCES.filter((t) =>
      auFutur ? lieuDeTravail(t) === 'futur' : auPresent(t),
    );
    return choix.length
      ? choix[Math.floor(m.rand() * choix.length)]
      : choisirTendance(m);
  };
  const suivie = (s?: Signal) =>
    !!s && !!m.suivi && !m.suivi.fini && m.suivi.signal === s;

  // ---- Le monte-charge : il hisse la récolte en haut de la tour ----
  const courbeMC = chemin(D.CHEMIN_MC);
  m.taches.push(
    (function* (): Programme {
      let attente = 0;
      while (true) {
        const dt: number = yield;
        attente -= dt;
        if (attente > 0 || !bacMC.items.length) continue;
        attente = 0.3;
        const s = bacMC.prendre()!;
        raconter(
          m,
          s,
          'Le monte-charge la hisse en haut de la tour de tri.',
          'sentinelles',
        );
        s.nacelle = true;
        m.envoyer(s, courbeMC, 4.2, () => {
          s.nacelle = false;
          bacS.ajouter(s);
          raconter(m, s, 'Elle attend dans le bac des Sentinelles.');
        });
        m.stats.montes++;
      }
    })(),
  );

  m.taches.push(
    (function* (): Programme {
      while (true) tapis.pas(yield);
    })(),
  );

  // Les rails : les wagonnets portent chaque donnée de sa veine au bac du monte-charge.
  const rails = new Convoyeur(D.RAILS, 1.5, (s) => {
    bacMC.ajouter(s);
    raconter(
      m,
      s,
      'Le wagonnet sort de la mine et la dépose au pied du monte-charge.',
    );
  });
  m.taches.push(
    (function* (): Programme {
      while (true) rails.pas(yield);
    })(),
  );
  // On ne pioche plus quand l'aval déborde : rails, monte-charge et bac des Sentinelles.
  const placeEnHaut = () =>
    rails.items.length + bacMC.items.length + bacS.items.length < 34;

  // ---- Les Mineurs (collecte légale) : chacun pioche dans sa veine et pose la donnée dans un wagonnet ----
  // Ils ne bougent que d'avant en arrière, entre leur veine et les rails : personne ne se croise.
  // Une grosse source (GDELT) se pioche plus vite qu'une petite (Banque mondiale et FAO).
  const maxPoids = Math.max(...D.VEINES.map((b) => b.poids));
  D.VEINES.forEach((veine, i) => {
    m.ajouterOuvrier(
      new Ouvrier(
        `collecteur-${i}`,
        'collecteur',
        ((p) => [p.x, p.y, p.z] as [number, number, number])(
          D.mondeMine(v(veine.x, D.SOL, D.Z_MINEUR)),
        ),
        'mine',
      ),
      function* (m, o): Programme {
        o.vitesse = 1.6;
        const coup = 2.6 + 3.0 * (1 - veine.poids / maxPoids);
        const suiviIci = () =>
          attenteSuivi.veine === i &&
          !!m.suivi &&
          m.suivi.signal === attenteSuivi.s &&
          !m.suivi.fini;
        while (true) {
          yield* aller(o, ...D.mondeMineXZ(veine.x, D.Z_MINEUR));
          yield* attendreQue(
            o,
            () => placeEnHaut() || suiviIci(),
            'repos',
            D.angleMine(Math.PI),
          );
          yield* attendre(
            o,
            suiviIci() ? 0.9 : coup,
            'marteau',
            D.angleMine(Math.PI),
          );
          let s: Signal;
          if (suiviIci()) {
            s = attenteSuivi.s;
            attenteSuivi.veine = -1;
          } else s = affleurer(i);
          prendreEnMain(o, s);
          raconter(
            m,
            s,
            `Un Mineur l'extrait de la veine ${veine.court}, avec sa date, et la pose dans un wagonnet.`,
          );
          m.stats.recoltes++;
          yield* aller(o, ...D.mondeMineXZ(veine.x, D.Z_ABORD_RAIL));
          yield* attendre(o, 0.4, 'porter', D.angleMine(0));
          o.mains.pop();
          rails.poser(s, D.RAIL_DEPART_X - veine.x);
        }
      },
    );
  });

  // ---- Les Sentinelles : elles lisent les données et en regroupent trois en un paquet étiqueté ----
  // Une boucle à sens unique (disposition.ts) : du bureau, l'allée de l'aller le long du mur ; en passant, la cagette lancée
  // dans la chute, puis trois données prises au bac ; retour par l'allée juste derrière les bureaux. On attend la personne devant soi.
  const sentinelles: Ouvrier[] = [];
  const libresBacS = () => bacS.items.length - reserves.bacS;
  D.BUREAUX_S.forEach((bx, i) => {
    const o = new Ouvrier(
      `sentinelle-${i}`,
      'sentinelle',
      enMonde(bx, D.S.y, D.POSTE_S_Z),
      'sentinelles',
    );
    sentinelles.push(o);
    m.ajouterOuvrier(o, function* (m, o): Programme {
      o.vitesse = 2.3; // six bureaux en ligne : les plus éloignés du bac ont du chemin
      const marcher = (x: number, z: number) =>
        allerEnFile(o, ...T(x, z), sentinelles);
      const allerT = (x: number, z: number) => aller(o, ...T(x, z));
      // On ne part de son bureau que si les deux allées sont libres à sa hauteur : l'allée du retour (on arrive de la droite)
      // et l'allée de l'aller (on arrive de la gauche). On attend à son bureau, sans gêner personne.
      const dans = (a: Ouvrier, z: number, de: number, a_: number) => {
        const [ax, az] = enTour(a);
        return (
          a !== o && Math.abs(az - z) < 0.45 && ax > bx + de && ax < bx + a_
        );
      };
      const peutPartir = () =>
        !sentinelles.some(
          (a) =>
            dans(a, D.Z_RETOUR_S, -0.9, 1.7) || dans(a, D.Z_ALLER_S, -1.7, 0.9),
        );
      // Le tour : lancer la cagette (s'il y en a une), prendre trois données (réservées d'avance, ou libres en passant), rentrer.
      const tour = function* (dejaReservees: boolean): Programme {
        yield* attendreQue(
          o,
          peutPartir,
          o.mains.length ? 'attente' : 'guet',
          R(0),
        );
        yield* allerT(bx, D.Z_RETOUR_S);
        yield* allerT(bx, D.Z_ALLER_S);
        const p = o.mains[0];
        if (p) {
          yield* marcher(...D.LANCER_S);
          yield* attendre(
            o,
            0.35,
            'porter',
            angleVers(o, ...T(D.CHUTE_SG.x, D.CHUTE_SG.z)),
          );
          o.mains.pop();
          raconter(
            m,
            p,
            'Elle lance l’orbe dans la chute, par-dessus l’allée du retour : direction les Garde-fous.',
            'garde-fous',
          );
          const haut = v(
            (D.LANCER_S[0] + D.CHUTE_SG.x) / 2,
            D.S.y + 1.5,
            (D.LANCER_S[1] + D.CHUTE_SG.z) / 2,
          );
          m.envoyer(
            p,
            chemin([
              p.pos.clone(),
              ...[
                haut,
                v(D.CHUTE_SG.x, D.S.y + 0.35, D.CHUTE_SG.z),
                v(D.CHUTE_SG.x, D.TAPIS.y + 0.15, D.CHUTE_SG.z),
              ].map(D.monde),
            ]),
            1.4,
            () => tapis.poser(p),
          );
        }
        yield* marcher(...D.ABORD_BAC_S);
        let prises = dejaReservees;
        if (!prises && libresBacS() >= 3) {
          reserves.bacS += 3;
          prises = true;
        }
        if (prises) {
          yield* attendre(
            o,
            0.35,
            'ramasser',
            angleVers(o, D.BAC_S_MONDE.x, D.BAC_S_MONDE.z),
          );
          reserves.bacS -= 3;
          prendreEnMain(o, bacS.prendre((x) => suivie(x)) ?? bacS.prendre()!);
          for (let k = 0; k < 2; k++) prendreEnMain(o, bacS.prendre()!);
          raconter(
            m,
            o.mains[0],
            'Une Sentinelle la prend au bac, avec deux autres données, et rentre à son bureau.',
          );
        }
        yield* marcher(...D.SORTIE_BAC_S);
        yield* marcher(bx, D.Z_RETOUR_S);
        yield* allerT(bx, D.POSTE_S_Z);
      };
      while (true) {
        if (!o.mains.length) {
          yield* attendreQue(o, () => libresBacS() >= 3, 'guet', R(0));
          reserves.bacS += 3;
          yield* tour(true);
          if (!o.mains.length) continue;
        }
        raconter(
          m,
          o.mains[0],
          'À son bureau, elle la lit, avec les deux autres.',
        );
        yield* attendre(o, 2.0, 'lecture', R(0));
        const suiviIci = o.mains.some((x) => suivie(x));
        const sources = o.mains.map((x) => x.source ?? '');
        for (const s of o.mains) m.retirer(s);
        o.mains = [];
        const valide = suiviIci && m.suivi!.valide;
        const t = valide ? tendanceValide() : choisirTendance(m);
        const p = m.creer(o.pos, NOIR, 0.2);
        p.sources = sources;
        p.tendance = t?.id;
        p.rejete = !valide && (!t || m.rand() < 0.25);
        p.motif = !t ? 'Hors sujet' : p.rejete ? choisirMotif(m) : undefined;
        prendreEnMain(o, p);
        annoncer(m, o, t ? t.nom : 'Aucune tendance suivie');
        if (suiviIci) {
          m.suivi!.signal = p;
          const k = new Set(sources).size;
          const ensemble =
            k > 1
              ? ` Elles viennent de ${k === 2 ? 'deux' : 'trois'} sources différentes : c'est ce que mesure la variable « Sources ensemble ».`
              : '';
          raconter(
            m,
            p,
            t
              ? `Elle les réunit en un orbe : « ${t.nom} ». Il reste noir jusqu’aux Juges.${ensemble}`
              : 'Aucune tendance suivie n’y correspond : l’orbe reste gris.',
          );
        }
        m.stats.regroupes++;
        yield* attendre(o, 0.5, 'lecture', R(0));
        yield* tour(false);
      }
    });
  });

  // ---- Les Garde-fous : ils contrôlent chaque paquet ; un rejet part à la gouttière, puis à la benne ----
  D.STATIONS_G.forEach((sx, i) => {
    m.ajouterOuvrier(
      new Ouvrier(
        `garde-${i}`,
        'garde-fou',
        enMonde(sx, D.G.y, D.POSTE_G_Z),
        'garde-fous',
      ),
      function* (m, o): Programme {
        while (true) {
          yield* attendreQue(o, () => tapis.files[i].length > 0, 'repos', R(0));
          const s = tapis.prendre(i)!;
          prendreEnMain(o, s);
          raconter(
            m,
            s,
            'Un Garde-fou l’examine : doublon, source douteuse, hors sujet, publicité ?',
          );
          yield* attendre(o, 1.8, 'lecture', R(0));
          yield* attendre(o, 1.2, 'tampon', R(0));
          if (s.rejete) {
            annoncer(
              m,
              o,
              `Écarté : ${MOTIF_COURT[s.motif ?? ''] ?? 'hors sujet'}`,
              'ecarte',
            );
            yield* attendre(o, 0.45, 'porter', R(Math.PI));
            o.mains.pop();
            s.couleur.set(ECARTE);
            m.stats.ecartes++;
            const pts = [
              s.pos.clone(),
              D.monde(v(sx, D.GOUTTIERE.y + 0.12, D.GOUTTIERE.z)),
              D.monde(v(D.GOUTTIERE.x1, D.GOUTTIERE.y, D.GOUTTIERE.z)),
              ...echantillonner(D.TUYAU_REJET, 14).slice(1),
              D.PILE_BENNE.clone(),
            ];
            const motif = MOTIF_COURT[s.motif ?? ''] ?? 'hors sujet';
            raconter(
              m,
              s,
              `Écarté : ${motif}. Il part à la benne, avec sa raison.`,
              'benne',
            );
            m.envoyer(s, chemin(pts), 3.4, () => {
              jeterBenne(s);
              raconter(
                m,
                s,
                `Fin du voyage : écarté (${motif}) et rangé à la benne avec sa raison. Rien ne se perd, tout se relit.`,
                undefined,
                true,
              );
            });
            yield* attendre(o, 0.35, 'repos', R(0));
          } else {
            annoncer(m, o, 'Gardé');
            raconter(m, s, 'Gardé : il repart sur le tapis, vers les Juges.');
            o.mains.pop();
            tapis.reprendre(s, sx);
            m.stats.gardes++;
          }
        }
      },
    );
  });

  // ---- Les Juges : ils examinent, frappent du marteau, et portent le paquet au bon tuyau ----
  // Un anneau à sens unique autour de la tribune (disposition.ts, ANNEAU_J) : on prend un paquet à l'entrée, on le juge
  // à son poste, on le dépose à sa sortie en continuant le tour, et l'on revient à l'entrée. On attend la personne devant soi.
  const juges: Ouvrier[] = [];
  const A = D.ANNEAU_J;
  const aLEntree = new Set<Ouvrier>(); // qui attend un paquet au coin de l'entrée : il ne gêne pas ceux qui repartent
  D.POSTES_J.forEach(([hx, hz], i) => {
    const o = new Ouvrier(`juge-${i}`, 'juge', enMonde(hx, D.J.y, hz), 'juges');
    juges.push(o);
    m.ajouterOuvrier(o, function* (m, o): Programme {
      o.vitesse = 2.4;
      const marcher = (x: number, z: number) =>
        allerEnFile(o, ...T(x, z), juges, undefined, (a) => aLEntree.has(a));
      const fondLibre = () =>
        !juges.some((a) => {
          const [ax, az] = enTour(a);
          return (
            a !== o &&
            !aLEntree.has(a) &&
            Math.abs(az - A.zFond) < 0.45 &&
            ax > hx - 1.6 &&
            ax < hx + 0.9
          );
        });
      const deposer = function* (bouche: THREE.Vector3): Programme {
        yield* attendre(
          o,
          0.3,
          'porter',
          angleVers(o, ...T(bouche.x, bouche.z)),
        );
        o.mains.pop();
      };
      // Au départ, il est à son poste, les mains vides : il rejoint l'anneau et fait le tour jusqu'à l'entrée.
      yield* attendreQue(o, fondLibre, 'repos', R(0));
      yield* marcher(hx, A.zFond);
      yield* marcher(A.xD, A.zFond);
      yield* marcher(A.xD, A.zAvant);
      yield* marcher(A.xG, A.zAvant);
      while (true) {
        // Dès qu'il revient vers l'entrée, il fait partie de la file : ceux qui arrivent derrière lui patientent
        // au lieu de passer en force (v2 : quand les paquets se font attendre, trois Juges pouvaient se serrer au coin).
        aLEntree.add(o);
        yield* marcher(...D.ABORD_ENTREE_J);
        yield* attendreQue(
          o,
          () => entreeJ.items.length > 0,
          'repos',
          R(-Math.PI / 2),
        );
        aLEntree.delete(o);
        yield* attendre(o, 0.3, 'ramasser', R(-Math.PI / 2));
        const s = entreeJ.prendre((x) => suivie(x)) ?? entreeJ.prendre();
        if (!s) continue;
        prendreEnMain(o, s);
        raconter(
          m,
          s,
          'Un Juge le prend et l’emporte à son poste, le long du mur des dossiers.',
        );
        yield* marcher(hx, A.zFond);
        yield* marcher(hx, hz);
        yield* attendre(o, 1.6, 'marteau', R(0));
        const t = TENDANCES.find((x) => x.id === s.tendance);
        const verdict = t?.verdict ?? 'buzz';
        s.couleur.set(couleurDeTendance(t)); // un buzz ne va dans aucun labo : il reste gris
        annoncer(
          m,
          o,
          `${t?.nom ?? 'Sans tendance'} : ${MOT_VERDICT[verdict].toLowerCase()}`,
          verdict,
        );
        if (t) {
          m.preuves[t.id] = (m.preuves[t.id] ?? 0) + 1;
          m.dernierePreuve[t.id] = m.temps;
          raconter(
            m,
            s,
            `Il rejoint le dossier de « ${t.nom} » sur le mur : ${m.preuves[t.id]} preuves. Verdict de la tendance : ${MOT_VERDICT[verdict].toLowerCase()}, confiance ${Math.round(t.confiance * 100)} %. L’orbe prend la couleur de son segment.`,
          );
        }
        m.stats.juges++;
        const lieu = t ? lieuDeTravail(t) : 'benne';
        const cle =
          lieu === 'benne' ? 'buzz' : lieu === 'futur' ? 'futur' : 'present';
        const sortie = D.SORTIES_J[cle];
        // Le tour, dans le sens de l'anneau, jusqu'à la sortie du paquet : le coin du fond (buzz), le côté droit (futur),
        // ou le côté gauche après l'allée de devant (présent).
        yield* attendreQue(o, fondLibre, 'attente', R(0));
        yield* marcher(hx, A.zFond);
        yield* marcher(A.xD, A.zFond);
        if (cle !== 'buzz') {
          yield* marcher(
            ...(cle === 'futur'
              ? sortie.abord
              : ([A.xD, A.zAvant] as [number, number])),
          );
          if (cle === 'present') {
            yield* marcher(A.xG, A.zAvant);
            yield* marcher(...sortie.abord);
          }
        }
        yield* deposer(sortie.bouche);
        const debut = [s.pos.clone(), D.monde(sortie.bouche)];
        if (lieu !== 'futur' && lieu !== 'benne') {
          // Vers un labo du présent : le tuyau direct, ou la conduite du fond puis la descente du labo.
          const pts = [...debut, ...D.trajetVersLabo(lieu).slice(1)];
          const longueur = pts.reduce(
            (a, p, k) => (k ? a + p.distanceTo(pts[k - 1]) : 0),
            0,
          );
          raconter(
            m,
            s,
            `La preuve descend au ${labo(lieu).titre.toLowerCase()}, où « ${t?.nom} » entre dans un produit en préparation.`,
            lieu,
          );
          m.envoyer(s, chemin(pts), Math.max(4, longueur / 3.2), () =>
            plateaux[lieu].ajouter(s),
          );
          m.stats.present++;
        } else if (cle === 'futur') {
          // Acceptée, la tendance travaille à un poste : le plateau. En attente : la dérivation jusqu'au banc de la salle d'attente.
          if (t && m.acceptes.has(t.id)) {
            raconter(
              m,
              s,
              `La preuve descend au labo du futur, où « ${t.nom} » est étudiée à long terme.`,
              'futur',
            );
            m.envoyer(
              s,
              chemin([
                ...debut,
                ...echantillonner(D.TUYAU_FUTUR, 20).slice(1),
                v(D.RECEPTION_FUTUR.x, 0.9, D.RECEPTION_FUTUR.z),
                D.PLATEAU_FUTUR.clone().setY(0.2),
              ]),
              5,
              () => plateauF.ajouter(s),
            );
          } else {
            raconter(
              m,
              s,
              `La preuve descend au labo du futur, jusqu'au banc où le dossier « ${t?.nom} » attend votre décision.`,
              'futur',
            );
            m.envoyer(s, chemin(D.trajetVersBanc(debut)), 6, () => {
              if (!t || !m.acceptes.has(t.id)) return banc.ajouter(s);
              // Acceptée pendant le voyage : la preuve rejoint son travail.
              m.retirer(s);
              m.versements[t.id] = m.temps;
              raconter(
                m,
                s,
                `Fin du voyage : « ${t.nom} » a été acceptée entre-temps ; la preuve rejoint son poste.`,
                undefined,
                true,
              );
            });
          }
          m.stats.futur++;
        } else {
          raconter(m, s, 'Buzz : la preuve part à la benne.', 'benne');
          m.envoyer(
            s,
            chemin([
              ...debut,
              ...echantillonner(D.TUYAU_BUZZ, 16).slice(1),
              D.PILE_BENNE.clone(),
            ]),
            3.2,
            () => {
              jeterBenne(s);
              raconter(
                m,
                s,
                `Fin du voyage : « ${t?.nom} » est un buzz. La preuve est rangée à la benne, avec sa raison.`,
                undefined,
                true,
              );
            },
          );
          m.stats.buzz++;
        }
        // Finir le tour jusqu'à l'entrée : par le côté droit et l'allée de devant (le présent y est déjà).
        if (cle !== 'present') {
          yield* marcher(A.xD, A.zAvant);
          yield* marcher(A.xG, A.zAvant);
        }
      }
    });
  });

  // ---- La rue des labos (plan.ts, TROTTOIR) : deux voies à sens unique sur le trottoir ----
  // On n'entre dans une voie, ou on ne la traverse, que si elle est libre à sa hauteur, du côté d'où vient le passage
  // (voie de gauche : on vient de la droite ; voie de droite : on vient de la gauche). Dans une voie, on suit en file.
  const chimistes: Ouvrier[] = [];
  const voieLibre = (o: Ouvrier, x: number, z: number) =>
    !chimistes.some((a) => {
      if (a === o || Math.abs(a.pos.z - z) > 0.45) return false;
      return z === VOIE_DROITE_Z
        ? a.pos.x > x - 1.7 && a.pos.x < x + 0.9
        : a.pos.x > x - 0.9 && a.pos.x < x + 1.7;
    });
  // Traverser jusqu'à versZ, à la hauteur x, en attendant que les voies à franchir soient libres.
  const traverser = function* (
    o: Ouvrier,
    x: number,
    versZ: number,
  ): Programme {
    const z0 = o.pos.z;
    const voies = [VOIE_GAUCHE_Z, VOIE_DROITE_Z].filter(
      (z) => (z - z0) * (z - versZ) <= 0,
    );
    yield* attendreQue(
      o,
      () => voies.every((z) => voieLibre(o, x, z)),
      o.mains.length ? 'attente' : 'repos',
    );
    yield* aller(o, x, versZ);
  };
  // Le passage du plateau : un seul chimiste à la fois va au plateau de son labo (le couloir est étroit, et chacun
  // revient par où il est venu) ; il y prend d'un coup toutes ses preuves. Les autres attendent leur tour à leur poste.
  const passage = new Map<string, Ouvrier>();
  const passageLibre = (cle: string, o: Ouvrier) =>
    !passage.has(cle) || passage.get(cle) === o;
  const futures = TENDANCES.filter((t) => lieuDeTravail(t) === 'futur');
  const XF = (x: number) => LABO_FUTUR_X + x;
  const visiteEnCours = (hote: string) =>
    CONCEPTS.some(
      (c) => c.hote === hote && m.concepts[c.id]?.etat === 'prepare',
    );

  // ---- Le labo du présent : un poste par produit ; le chimiste de la tendance va chercher son paquet et le verse dans le bécher ----
  // Entre deux preuves, il va chercher un arôme à l'étagère du catalogue et le verse : l'aval travaille sans cesse,
  // même quand les preuves se font attendre (finitions du 13/11). Invité au labo du futur, il y va par la rue.
  // Données du pipeline : un poste par établi (auPoste) ; une même tendance peut porter deux produits, d'où un identifiant
  // de chimiste par produit et par tendance.
  PRODUITS.filter(auPoste).forEach((produit) =>
    produit.tendances.forEach((id, i) => {
      const x0 = X_LABO[produit.labo];
      const poste = EMPLACEMENTS[produit.emplacement];
      const plateau = plateaux[produit.labo];
      const z0 = Z_LABOS;
      const L = (pts: [number, number][]) =>
        pts.map(([x, z]) => [x0 + x, z0 + z] as [number, number]);
      const home: [number, number] = [
        x0 + poste.x + (i - (produit.tendances.length - 1) / 2) * 0.95,
        z0 + poste.z - 0.95,
      ];
      // Devant : on rejoint le couloir de derrière (z -0,6) à sa propre hauteur, pour ne pas couper par la place du voisin.
      const couloir: [number, number][] =
        produit.emplacement === 'devant'
          ? [
              [home[0], z0 - 0.6],
              [x0 + 1.9, z0 - 0.6],
            ]
          : [];
      const versPlateau = couloir.length ? couloir : L(poste.chemin);
      const versEtagere =
        produit.emplacement === 'devant' && i > 0 ? [] : L(poste.etagere);
      const versPorte = couloir.length
        ? [...couloir, [x0 + 2.0, PORTE_Z] as [number, number]]
        : L(poste.porte);
      const abord = D.abordPlateauPresent(produit.labo);
      const titreLabo = labo(produit.labo).titre.toLowerCase();
      const o = new Ouvrier(
        `chimiste-${produit.id}-${id}`,
        'chimiste',
        [home[0], Y_LABO[produit.labo], home[1]],
        produit.labo,
        id,
      );
      o.labo = produit.labo;
      chimistes.push(o);
      m.ajouterOuvrier(o, function* (m, o): Programme {
        o.tenue = 'blouse';
        o.vitesse = 1.2;
        const marcher = (x: number, z: number) =>
          allerEnFile(o, x, z, chimistes);
        const parcourir = function* (pts: [number, number][]): Programme {
          for (const [x, z] of pts) yield* marcher(x, z);
        };
        const invitation = () =>
          CONCEPTS.find(
            (c) => c.invite === id && m.concepts[c.id]?.etat === 'appele',
          );
        const aMoi = () => plateau.items.some((s) => s.tendance === id);

        // L'invitation : par la porte et la rue jusqu'au labo du futur, à côté de son hôte ; le concept s'y prépare ; retour.
        const visite = function* (c: Concept): Programme {
          const etat = m.concepts[c.id];
          etat.etat = 'en-route';
          etat.t = m.temps;
          const iH = futures.findIndex((t) => t.id === c.hote);
          const [px, , pz] = placeInvite(iH);
          const xAllee = XF(ALLEE_FUTUR);
          annoncer(m, o, `Appelé au labo du futur : ${tendance(c.hote).nom}`);
          o.vitesse = 2.2;
          yield* parcourir(versPorte);
          yield* traverser(o, x0 + 2.0, VOIE_DROITE_Z);
          yield* marcher(xAllee, VOIE_DROITE_Z);
          yield* traverser(o, xAllee, PORTE_Z);
          o.lieu = 'futur';
          o.visite = c.hote;
          yield* marcher(xAllee, pz);
          yield* marcher(XF(px), pz);
          o.vitesse = 1.2;
          etat.etat = 'prepare';
          etat.t = m.temps;
          yield* attendre(o, DUREE_CONCEPT, 'travail', 0);
          etat.etat = 'pret';
          etat.t = m.temps;
          m.versements[c.id] = m.temps;
          annoncer(m, o, `Nouveau concept : ${c.nom}`, 'neutre', 3.2);
          yield* attendre(o, 1.2, 'repos', 0);
          o.vitesse = 2.2;
          yield* marcher(xAllee, pz);
          yield* marcher(xAllee, PORTE_Z);
          yield* traverser(o, xAllee, VOIE_GAUCHE_Z);
          o.lieu = produit.labo;
          o.visite = undefined;
          yield* marcher(x0 + 2.0, VOIE_GAUCHE_Z);
          yield* marcher(x0 + 2.0, PORTE_Z);
          yield* parcourir([...versPorte.slice(0, -1).reverse(), home]);
          o.vitesse = 1.2;
        };

        let course = m.temps + 2 + m.rand() * 10;
        while (true) {
          yield* marcher(...home);
          const aChercher = () => aMoi() && passageLibre(produit.labo, o);
          yield* attendreQue(
            o,
            () => aChercher() || m.temps > course || !!invitation(),
            'travail',
            0,
          );
          const c = invitation();
          if (c) {
            yield* visite(c);
            continue;
          }
          if (aChercher()) {
            passage.set(produit.labo, o);
            yield* parcourir([...versPlateau, abord]);
            yield* attendre(
              o,
              0.45,
              'ramasser',
              angleVers(o, plateau.point.x, plateau.point.z),
            );
            for (
              let s = plateau.prendre((x) => x.tendance === id);
              s;
              s = plateau.prendre((x) => x.tendance === id)
            ) {
              prendreEnMain(o, s);
              raconter(
                m,
                s,
                `Un chimiste du ${titreLabo} vient la chercher pour « ${produit.nom} ».`,
              );
            }
            yield* parcourir([...[...versPlateau].reverse(), home]);
            passage.delete(produit.labo);
            yield* attendre(o, 1.0, 'verser', 0);
            const n = o.mains.length;
            for (const s of o.mains) {
              raconter(
                m,
                s,
                `Fin du voyage : versée dans « ${produit.nom} », qui avance avec ${n > 1 ? `${n} preuves` : 'une preuve'} de plus. En face, sur le rayon du labo, il attend votre validation.`,
                undefined,
                true,
              );
              m.retirer(s);
            }
            o.mains = [];
            m.versements[produit.id] = m.temps;
            continue;
          }
          // Un arôme du catalogue (fictif), pris à l'étagère et versé dans le bécher.
          course = m.temps + 7 + m.rand() * 9;
          yield* parcourir(versEtagere);
          if (versEtagere.length)
            yield* attendre(
              o,
              0.8,
              'lecture',
              produit.emplacement === 'devant' ? -Math.PI / 2 : Math.PI,
            );
          else yield* attendre(o, 0.8, 'ramasser', 0); // au porte-tubes de son établi
          const a =
            produit.aromes[Math.floor(m.rand() * produit.aromes.length)];
          const f = m.creer(o.pos, a.couleur, 0.11);
          f.forme = 'boite';
          prendreEnMain(o, f);
          annoncer(m, o, `${a.nom}, du catalogue`, 'neutre', 2);
          yield* parcourir([...versEtagere.slice(0, -1).reverse(), home]);
          yield* attendre(o, 1.0, 'verser', 0);
          o.mains.pop();
          m.retirer(f);
          m.versements[produit.id] = m.temps;
        }
      });
    }),
  );

  // ---- Le labo du futur : en attente, le chimiste remplit son dossier ; accepté, il rejoint un poste ----
  futures.forEach((t, i) => {
    // Tout en coordonnées du monde : x du labo + x local (plan.ts). Quatre postes en deux rangées, une allée au milieu,
    // un passage à gauche vers le plateau ; la salle d'attente devant, le long du banc.
    // Pour aller au plateau, on sort de la file par le trottoir : vers la gauche par la voie de gauche, retour par la voie de droite.
    const attente: [number, number] = [
      XF(ATTENTE_FUTUR[i][0]),
      ATTENTE_FUTUR[i][2],
    ];
    const p = placeFutur(i, true);
    const poste: [number, number] = [XF(p[0]), p[2]];
    const rangee = p[2]; // derrière son établi : -2.35 (fond) ou -0.15 (devant)
    const versPlateauPoste = versPlateauFutur(i).map(
      ([x, z]) => [XF(x), z] as [number, number],
    );
    const versEtagere = etagereFutur(i).map(
      ([x, z]) => [XF(x), z] as [number, number],
    );
    const ingredients = dossier(t.id)?.ingredients ?? [];
    const o = new Ouvrier(
      `chimiste-${t.id}`,
      'chimiste',
      [attente[0], 0, attente[1]],
      'futur',
      t.id,
    );
    o.labo = 'futur';
    chimistes.push(o);
    m.ajouterOuvrier(o, function* (m, o): Programme {
      o.tenue = 'blouse';
      o.vitesse = 1.2;
      const marcher = (x: number, z: number) => allerEnFile(o, x, z, chimistes);
      const parcourir = function* (pts: [number, number][]): Programme {
        for (const [x, z] of pts) yield* marcher(x, z);
      };
      const accepte = () => m.acceptes.has(t.id);
      // En attente de travail, il tient le dossier de la tendance posé sur le banc derrière lui (v2 : les chimistes ne sont
      // plus des tendances). Chaque course (prendre une preuve, la classer au dossier) s'interrompt dès la décision :
      // le clic sur « Accepter la tendance » doit se voir tout de suite.
      while (!accepte()) {
        yield* jusquA(
          accepte,
          (function* (): Programme {
            yield* aller(o, ...attente);
            yield* attendreQue(
              o,
              () => banc.items.some((s) => s.tendance === t.id),
              'attente',
              0,
            );
            // Il prend la preuve au bout du banc et la classe dans le dossier posé devant lui.
            yield* attendre(
              o,
              0.5,
              'ramasser',
              angleVers(o, banc.point.x, banc.point.z),
            );
            const s = banc.prendre((x) => x.tendance === t.id);
            if (!s) return;
            prendreEnMain(o, s); // en main tout de suite : interrompu, il l'emporte au lieu de la laisser en l'air
            raconter(
              m,
              s,
              `Un chimiste du labo du futur la prend et la classe dans le dossier « ${t.nom} ».`,
            );
            yield* attendre(o, 0.8, 'ramasser', 0); // il classe la preuve dans le dossier, devant lui
            o.mains.pop();
            m.retirer(s);
            m.dossiers[t.id] = (m.dossiers[t.id] ?? 0) + 1;
            m.versements[`dossier-${t.id}`] = m.temps;
            const n = m.dossiers[t.id];
            raconter(
              m,
              s,
              `Fin du voyage : rangée dans le dossier de « ${t.nom} » (${n} preuve${n > 1 ? 's' : ''}), qui attend votre décision.`,
              undefined,
              true,
            );
          })(),
        );
      }
      // Acceptée : il emporte le dossier et se dépêche vers un poste libre par l'allée du milieu ;
      // s'il portait une preuve, il l'emporte et la verse.
      annoncer(m, o, `${t.nom} : au travail`);
      o.vitesse = 1.7;
      // Ses preuves restées sur le banc : il les emporte. Puis il passe derrière la file, rejoint l'allée et son poste.
      for (
        let s = banc.prendre((x) => x.tendance === t.id);
        s;
        s = banc.prendre((x) => x.tendance === t.id)
      )
        prendreEnMain(o, s);
      const allee = XF(ALLEE_FUTUR);
      yield* parcourir([
        [o.pos.x, DERRIERE_ATTENTE],
        [allee, DERRIERE_ATTENTE],
        [allee, rangee],
        poste,
      ]);
      o.vitesse = 1.2;
      if (o.mains.length) {
        yield* attendre(o, 1.0, 'verser', 0);
        for (const s of o.mains) m.retirer(s);
        o.mains = [];
        m.versements[t.id] = m.temps;
      }
      yield* attendre(o, 0.6, 'repos', 0);
      // Au travail : il va chercher ses preuves, et entre deux, prépare ses ingrédients (vrais noms) pris à l'étagère.
      // Pendant la visite d'un invité, il reste à son établi avec lui.
      let course = m.temps + 3 + m.rand() * 6;
      const aMoi = () => plateauF.items.some((s) => s.tendance === t.id);
      while (true) {
        yield* marcher(...poste);
        const aChercher = () => aMoi() && passageLibre('futur', o);
        yield* attendreQue(
          o,
          () => !visiteEnCours(t.id) && (aChercher() || m.temps > course),
          'travail',
          0,
        );
        if (aChercher()) {
          passage.set('futur', o);
          yield* parcourir(versPlateauPoste);
          yield* attendre(
            o,
            0.45,
            'ramasser',
            angleVers(o, D.PLATEAU_FUTUR.x, D.PLATEAU_FUTUR.z),
          );
          for (
            let s = plateauF.prendre((x) => x.tendance === t.id);
            s;
            s = plateauF.prendre((x) => x.tendance === t.id)
          ) {
            prendreEnMain(o, s);
            raconter(
              m,
              s,
              `Un chimiste du labo du futur vient la chercher pour le projet « ${t.nom} ».`,
            );
          }
          yield* parcourir([...versPlateauPoste.slice(0, -1).reverse(), poste]);
          passage.delete('futur');
          yield* attendre(o, 1.0, 'verser', 0);
          for (const s of o.mains) {
            raconter(
              m,
              s,
              `Fin du voyage : versée au projet « ${t.nom} », au labo du futur.`,
              undefined,
              true,
            );
            m.retirer(s);
          }
          o.mains = [];
          m.versements[t.id] = m.temps;
          continue;
        }
        course = m.temps + 7 + m.rand() * 8;
        if (!ingredients.length) continue;
        yield* parcourir(versEtagere);
        yield* attendre(o, 0.8, 'lecture', Math.PI);
        const f = m.creer(o.pos, nuance(t.couleur, -0.25), 0.11);
        f.forme = 'boite';
        prendreEnMain(o, f);
        annoncer(
          m,
          o,
          ingredients[Math.floor(m.rand() * ingredients.length)],
          'neutre',
          2,
        );
        yield* parcourir([...versEtagere.slice(0, -1).reverse(), poste]);
        yield* attendre(o, 1.0, 'verser', 0);
        o.mains.pop();
        m.retirer(f);
        m.versements[t.id] = m.temps;
      }
    });
  });

  // Rodage : on fait tourner l'usine deux minutes avant l'ouverture, pour qu'elle soit déjà en marche.
  for (let i = 0; i < 3600; i++) m.pas(1 / 30);
  return m;
}

// Une seule usine pour toute l'application.
export const monde = creerMonde();
(globalThis as unknown as { __monde?: Monde }).__monde = monde;
