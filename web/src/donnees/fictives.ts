// Données de démonstration des trois versions du test utilisateur du 01/12 (v2 2D, v2 3D, v1 combinée).
// Une seule base pour les trois : les mêmes produits, les mêmes scores, les mêmes preuves, pour comparer les
// interfaces à égalité (adr D19). Tout est inventé (adr D10) : chiffres, titres, dates, scores, concurrence ;
// les ingrédients sont de vrais noms ; aucune marque réelle n'est citée. À l'écran : « Données fictives ».
// Les 7 segments reprennent ceux du site de Givaudan (retours de Flora sur le FigJam, 30/11) ; le labo du futur
// disparaît (« au bout du compte, ce qu'on veut savoir, c'est ce qu'on lance et quand ») : chaque produit porte
// l'étiquette « Sur étagère » (ses arômes existent déjà) ou « Nouvel arôme » (un arôme à développer).
//
// Depuis le 02/12 (branche feature/donnees-pipeline) : par défaut, l'écran montre les données du pipeline G18
// (depuis-pipeline.ts : tendances, produits, sources, étapes des coulisses), aux mêmes types. Les données inventées
// ci-dessous restent dans le fichier et s'affichent avec ?donnees=fictives dans l'adresse, pour comparer.
// Les segments (LABOS), les critères (CRITERES) et les calculs ne changent pas.

export type Verdict = 'durable' | 'buzz' | 'a-confirmer';
export type Phase = 'emergence' | 'croissance' | 'maturite' | 'declin';

import type { SpecEmbleme } from '../emblemes/modele';
import { PIPELINE } from './depuis-pipeline';
export type { SpecEmbleme };

// Les données affichées : celles du pipeline, sauf avec ?donnees=fictives dans l'adresse.
export type OrigineDonnees = 'pipeline' | 'fictives';
export const ORIGINE: OrigineDonnees =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('donnees') === 'fictives'
    ? 'fictives'
    : 'pipeline';
const DU_PIPELINE = ORIGINE === 'pipeline';

export interface Tendance {
  id: string;
  nom: string;
  embleme: SpecEmbleme;
  couleur: string; // la couleur de la tendance (cagettes, liquide du bécher) : pastel, loin du vert et de l'orange du verdict
  verdict: Verdict;
  confiance: number;
  phase: Phase;
  // Données du pipeline seulement (absentes des données inventées) : le détail du verdict.
  pourquoi?: LignePourquoi[]; // une ligne par source (« Pourquoi ce verdict »)
  ceQuiFeraitChanger?: string[];
  preuves?: Preuve[];
  courbe?: CourbeMesuree | null; // null : pas de courbe de recherches pour cette tendance
  sources?: string[]; // les noms courts des sources qui ont parlé de la tendance
  score?: number; // de -1 (buzz) à 1 (durable)
}
export interface LignePourquoi {
  source: string;
  libelle: string;
  famille: string;
  valeur: number;
  poids: number;
  poidsEffectif: number;
  confiance: number;
  raison: string;
}
// La courbe mesurée par le pipeline : 12 mois (AAAA-MM) de recherches Google, puis 6 mois prévus et leur zone à 80 %.
export interface CourbeMesuree {
  mois: string[];
  mesure: number[];
  prevu: number[];
  bas: number[];
  haut: number[];
}

export interface Arome {
  code: string;
  nom: string;
  couleur: string;
  catalogue: boolean; // déjà dans le catalogue (fictif) : sinon, un arôme à développer
}

export type EtapeChaine =
  'qualification' | 'brief' | 'developpement' | 'echantillon';
export const ETAPES_CHAINE: [EtapeChaine, string][] = [
  ['qualification', 'Qualification'],
  ['brief', 'Brief'],
  ['developpement', 'Développement'],
  ['echantillon', 'Échantillon'],
];
const SUITE: Record<EtapeChaine, string> = {
  qualification: 'le brief',
  brief: 'le développement',
  developpement: 'l’échantillon',
  echantillon: 'l’envoi aux clients',
};
export const apresValidation = (e: EtapeChaine) => SUITE[e];
export const versApresValidation = (e: EtapeChaine) =>
  SUITE[e].replace(/^le /, 'au ').replace(/^l’/, 'à l’');

// ---------- Les segments : un labo par segment ----------
// Les positions des labos sont dans batiment/plan.ts (la rue des labos, de la tour vers la gauche, dans cet ordre).
export type IdLaboPresent =
  | 'labo-boissons'
  | 'labo-laitiers'
  | 'labo-sucre'
  | 'labo-sale'
  | 'labo-snacks'
  | 'labo-complements'
  | 'labo-animal';
export type IdLabo = IdLaboPresent | 'futur';
export type EmblemeLabo =
  | 'gateau'
  | 'bouteille'
  | 'cornet'
  | 'sablier'
  | 'bol'
  | 'sachet'
  | 'gelule'
  | 'os';
export type Emballage = 'boite' | 'bouteille' | 'pot' | 'bocal'; // la forme des produits sur le rayon 3D
export type Pack =
  'bouteille' | 'pot' | 'boite' | 'bocal' | 'sachet' | 'flacon' | 'sac'; // la forme dessinée en 2D
export interface Labo {
  id: IdLabo;
  titre: string; // le nom du segment
  court: string;
  couleur: string;
  embleme: EmblemeLabo;
  emballage: Emballage;
  pack: Pack;
  horizon: 'court' | 'long';
  themes: string[]; // les thèmes cités par Givaudan pour ce segment : les sous-catégories
}
export const LABOS: (Labo & { id: IdLaboPresent })[] = [
  {
    id: 'labo-boissons',
    titre: 'Boissons',
    court: 'boissons',
    couleur: '#A8D7F1',
    embleme: 'bouteille',
    emballage: 'bouteille',
    pack: 'bouteille',
    horizon: 'court',
    themes: [
      'Jus prêts à boire',
      'Boissons gazeuses',
      'Eaux en bouteille',
      'Thés et infusions de plantes',
      'Boissons alcoolisées',
      'Boissons peu ou pas alcoolisées',
      'Boissons santé',
    ],
  },
  {
    id: 'labo-laitiers',
    titre: 'Produits laitiers et fromages',
    court: 'produits laitiers',
    couleur: '#5BA6FF',
    embleme: 'cornet',
    emballage: 'pot',
    pack: 'pot',
    horizon: 'court',
    themes: [
      'Boissons lactées',
      'Yaourts',
      'Glaces',
      'Desserts frais et instantanés',
      'Fromages frais à tartiner',
      'Pâtes à tartiner',
    ],
  },
  {
    id: 'labo-sucre',
    titre: 'Sucré',
    court: 'sucré',
    couleur: '#FED04A',
    embleme: 'gateau',
    emballage: 'boite',
    pack: 'boite',
    horizon: 'court',
    themes: [
      'Biscuits et crackers',
      'Céréales',
      'Gâteaux',
      'Desserts',
      'Chocolat',
      'Confiserie',
    ],
  },
  {
    id: 'labo-sale',
    titre: 'Salé et culinaire',
    court: 'salé et culinaire',
    couleur: '#EF7FA7',
    embleme: 'bol',
    emballage: 'bocal',
    pack: 'bocal',
    horizon: 'court',
    themes: [
      'Soupes et bouillons',
      'Plats préparés',
      'Sauces et dips',
      'Plats de nouilles',
      'Charcuteries et viandes transformées',
      'Alternatives végétales',
    ],
  },
  {
    id: 'labo-snacks',
    titre: 'Snacks',
    court: 'snacks',
    couleur: '#F96E33',
    embleme: 'sachet',
    emballage: 'boite',
    pack: 'sachet',
    horizon: 'court',
    themes: [
      'Chips et nachos',
      'Fruits à coque',
      'Snacks cuits au four ou soufflés',
      'Snacks « meilleurs pour la santé »',
    ],
  },
  {
    id: 'labo-complements',
    titre: 'Compléments et nutraceutiques',
    court: 'compléments',
    couleur: '#50CFBE',
    embleme: 'gelule',
    emballage: 'pot',
    pack: 'flacon',
    horizon: 'court',
    themes: [
      'Digestion et immunité',
      'Esprit et énergie',
      'Santé intime',
      'Santé physique',
    ],
  },
  {
    id: 'labo-animal',
    titre: 'Alimentation animale',
    court: 'alimentation animale',
    couleur: '#9687FD',
    embleme: 'os',
    emballage: 'boite',
    pack: 'sac',
    horizon: 'court',
    themes: ['Aliments pour chiens', 'Aliments pour chats'],
  },
];
// Gardé pour la compilation des pièces de la v2 qui le nomment ; il n'est plus construit (retours de Flora).
export const LABO_FUTUR: Labo = {
  id: 'futur',
  titre: 'Labo du futur',
  court: 'du futur',
  couleur: '#CDBFEC',
  embleme: 'sablier',
  emballage: 'bocal',
  pack: 'bocal',
  horizon: 'long',
  themes: [],
};
export const labo = (id: IdLaboPresent) => LABOS.find((l) => l.id === id)!;
export const identite = (id: IdLabo): Labo =>
  id === 'futur' ? LABO_FUTUR : labo(id);
export type Emplacement = 'devant' | 'fond-gauche' | 'fond-droite';

// ---------- Les tendances ----------
// Les tendances inventées du test du 01/12 (affichées avec ?donnees=fictives).
export const TENDANCES_FICTIVES: Tendance[] = [
  // Boissons
  {
    id: 'yuzu',
    nom: 'Yuzu',
    embleme: {
      type: 'fruit-rond',
      couleur: '#E8C33A',
      picots: 0.35,
      feuille: true,
      aplati: 0.92,
    },
    couleur: '#F3DC85',
    verdict: 'durable',
    confiance: 0.78,
    phase: 'croissance',
  },
  {
    id: 'hibiscus',
    nom: 'Hibiscus',
    embleme: {
      type: 'fleur',
      couleur: '#B8324A',
      coeur: '#F1D27A',
      petales: 5,
    },
    couleur: '#E7C1D9',
    verdict: 'durable',
    confiance: 0.67,
    phase: 'croissance',
  },
  {
    id: 'litchi-rose',
    nom: 'Litchi-rose',
    embleme: {
      type: 'fruit-rond',
      couleur: '#C8475A',
      picots: 1,
      aplati: 1.05,
    },
    couleur: '#F2B8C6',
    verdict: 'a-confirmer',
    confiance: 0.52,
    phase: 'emergence',
  },
  // Produits laitiers et fromages
  {
    id: 'skyr',
    nom: 'Skyr',
    embleme: { type: 'pot', couleur: '#F7F4EE', couvercle: '#6FA0C8' },
    couleur: '#BFDDF2',
    verdict: 'durable',
    confiance: 0.76,
    phase: 'maturite',
  },
  {
    id: 'sesame-noir',
    nom: 'Sésame noir',
    embleme: { type: 'fruit-rond', couleur: '#2F2B28', picots: 0.6 },
    couleur: '#D5D0CA',
    verdict: 'durable',
    confiance: 0.69,
    phase: 'croissance',
  },
  {
    id: 'caramel-beurre-sale',
    nom: 'Caramel au beurre salé',
    embleme: { type: 'pot', couleur: '#C68A4A', couvercle: '#8C5A2B' },
    couleur: '#EAD7C8',
    verdict: 'durable',
    confiance: 0.71,
    phase: 'maturite',
  },
  // Sucré
  {
    id: 'pistache',
    nom: 'Pistache',
    embleme: { type: 'fichier', nom: 'pistache' },
    couleur: '#C9DC9A',
    verdict: 'durable',
    confiance: 0.74,
    phase: 'maturite',
  },
  {
    id: 'yuzu-patisserie',
    nom: 'Yuzu en pâtisserie',
    embleme: {
      type: 'fruit-rond',
      couleur: '#E8C33A',
      picots: 0.35,
      feuille: true,
      aplati: 0.92,
    },
    couleur: '#F6E3A1',
    verdict: 'durable',
    confiance: 0.78,
    phase: 'croissance',
  },
  {
    id: 'miso-sucre-sale',
    nom: 'Miso sucré-salé',
    embleme: { type: 'pot', couleur: '#B07A3E', couvercle: '#6B4E37' },
    couleur: '#D2B9A3',
    verdict: 'durable',
    confiance: 0.66,
    phase: 'croissance',
  },
  {
    id: 'ube',
    nom: 'Ube',
    embleme: {
      type: 'fruit-rond',
      couleur: '#7A4F9E',
      picots: 0.15,
      aplati: 1.25,
    },
    couleur: '#CFC3EE',
    verdict: 'durable',
    confiance: 0.61,
    phase: 'croissance',
  },
  // Salé et culinaire
  {
    id: 'gochujang',
    nom: 'Gochujang',
    embleme: { type: 'pot', couleur: '#B8322A', couvercle: '#3A3633' },
    couleur: '#F0C2B8',
    verdict: 'durable',
    confiance: 0.73,
    phase: 'croissance',
  },
  {
    id: 'zaatar',
    nom: 'Za’atar',
    embleme: { type: 'feuilles', couleur: '#7A8A4A', nombre: 5 },
    couleur: '#DCE3BE',
    verdict: 'durable',
    confiance: 0.68,
    phase: 'croissance',
  },
  {
    id: 'umami-champignons',
    nom: 'Umami des champignons',
    embleme: { type: 'graine', couleur: '#8A6A4A', allonge: 1, fente: false },
    couleur: '#E3D5C4',
    verdict: 'durable',
    confiance: 0.64,
    phase: 'maturite',
  },
  // Snacks
  {
    id: 'miel-pimente',
    nom: 'Miel pimenté',
    embleme: { type: 'pot', couleur: '#E0A030', couvercle: '#B8322A' },
    couleur: '#F5DDA8',
    verdict: 'durable',
    confiance: 0.7,
    phase: 'croissance',
  },
  {
    id: 'algues',
    nom: 'Algues',
    embleme: { type: 'feuilles', couleur: '#2F5A3A', nombre: 4 },
    couleur: '#C6DDD2',
    verdict: 'a-confirmer',
    confiance: 0.51,
    phase: 'emergence',
  },
  {
    id: 'cornichon',
    nom: 'Cornichon',
    embleme: {
      type: 'fruit-rond',
      couleur: '#6A8A3A',
      picots: 0.8,
      aplati: 1.25,
    },
    couleur: '#D6E4B4',
    verdict: 'a-confirmer',
    confiance: 0.55,
    phase: 'croissance',
  },
  // Compléments et nutraceutiques
  {
    id: 'plantes-apaisantes',
    nom: 'Plantes apaisantes',
    embleme: {
      type: 'fleur',
      couleur: '#F4F0DE',
      coeur: '#E2C85A',
      petales: 8,
    },
    couleur: '#E6E1F2',
    verdict: 'durable',
    confiance: 0.66,
    phase: 'croissance',
  },
  {
    id: 'gingembre',
    nom: 'Gingembre',
    embleme: { type: 'fruit-rond', couleur: '#C9A46A', picots: 1, aplati: 0.7 },
    couleur: '#E8D3A9',
    verdict: 'durable',
    confiance: 0.72,
    phase: 'maturite',
  },
  {
    id: 'champignons-fonctionnels',
    nom: 'Champignons fonctionnels',
    embleme: { type: 'graine', couleur: '#C9B08A', allonge: 1.2, fente: false },
    couleur: '#EDE2CF',
    verdict: 'a-confirmer',
    confiance: 0.53,
    phase: 'emergence',
  },
  // Alimentation animale
  {
    id: 'repas-humanises',
    nom: 'Repas « comme à la maison »',
    embleme: { type: 'pot', couleur: '#E8A25A', couvercle: '#6B4E37' },
    couleur: '#F2D9C0',
    verdict: 'durable',
    confiance: 0.71,
    phase: 'croissance',
  },
  {
    id: 'beurre-cacahuete',
    nom: 'Beurre de cacahuète',
    embleme: { type: 'pot', couleur: '#C08A4A', couvercle: '#B8322A' },
    couleur: '#EBD2B3',
    verdict: 'durable',
    confiance: 0.69,
    phase: 'maturite',
  },
  {
    id: 'proteines-insectes',
    nom: 'Protéines d’insectes',
    embleme: { type: 'graine', couleur: '#5A4A3A', allonge: 2.2, fente: true },
    couleur: '#DDD3C6',
    verdict: 'a-confirmer',
    confiance: 0.47,
    phase: 'emergence',
  },
  // Buzz : leurs preuves partent à la benne
  {
    id: 'bonbon-lyophilise',
    nom: 'Bonbon lyophilisé',
    embleme: { type: 'bonbon', couleur: '#E86A9A', rayure: '#7FC8E8' },
    couleur: '#F5D5E0',
    verdict: 'buzz',
    confiance: 0.81,
    phase: 'declin',
  },
  {
    id: 'cafe-nuage',
    nom: 'Café nuage glacé',
    embleme: { type: 'tasse', couleur: '#DCE6EE', dessus: '#FFFFFF' },
    couleur: '#E3E3E6',
    verdict: 'buzz',
    confiance: 0.77,
    phase: 'declin',
  },
  {
    id: 'pain-nuage',
    nom: 'Pain nuage',
    embleme: { type: 'fruit-rond', couleur: '#FBF3E6', aplati: 0.6 },
    couleur: '#F0E6D6',
    verdict: 'buzz',
    confiance: 0.84,
    phase: 'declin',
  },
];
export const TENDANCES: Tendance[] = DU_PIPELINE
  ? PIPELINE.tendances
  : TENDANCES_FICTIVES;

// ---------- Les produits : les opportunités ----------
// Le score d'opportunité reprend les quatre critères du prototype TrendLab de l'équipe (provisoires) :
// dynamique des signaux 30 %, diversité des sources 20 %, crédibilité des signaux 25 %, potentiel Givaudan 25 %.
export const CRITERES: { nom: string; poids: number; dit: string }[] = [
  {
    nom: 'Dynamique des signaux',
    poids: 0.3,
    dit: 'les signaux montent-ils, et à quelle vitesse',
  },
  {
    nom: 'Diversité des sources',
    poids: 0.2,
    dit: 'combien de familles de sources et de pays en parlent',
  },
  {
    nom: 'Crédibilité des signaux',
    poids: 0.25,
    dit: 'la part des signaux fiables et récents',
  },
  {
    nom: 'Potentiel Givaudan',
    poids: 0.25,
    dit: 'la proximité avec les arômes et savoir-faire déjà maîtrisés',
  },
];

export type Statut = 'Retenu' | 'À confirmer';
export interface Preuve {
  titre: string;
  source: string; // le nom court d'une source ouverte (SOURCES)
  date: string; // AAAA-MM-JJ
  fiabilite: number; // en %
  statut: Statut;
  lien?: string; // pipeline : l'adresse de la source, ouverte dans un nouvel onglet
  extrait?: string; // pipeline : une citation courte (un commentaire, une phrase d'article)
}

export interface Produit {
  id: string;
  nom: string;
  labo: IdLaboPresent;
  sousCategorie: string;
  emplacement: Emplacement;
  tendances: string[];
  aromes: Arome[];
  ingredients: string[];
  differenciation: string;
  concurrence: { qui: string; produit: string; quand: string }[];
  criteres: [number, number, number, number]; // sur 100, dans l'ordre de CRITERES
  scoreOpportunite: number; // calculé à partir des critères
  elan: number; // de -1 (recul) à 1 (accélération) : la forme de la courbe
  delai: string; // l'estimation du temps de mise sur le marché
  preuves: Preuve[];
  actions: string[];
  // Gardés pour les pièces 3D de la v2 (rayon, bouton « Valider »)
  etape: EtapeChaine;
  decisions: string[];
  composition: { part: string; points: number; sur: number }[];
  // Données du pipeline seulement : la courbe de la tendance (null : pas de courbe), les textes écrits par une IA,
  // et une phrase par critère qui dit comment la note a été calculée.
  courbe?: CourbeMesuree | null;
  redigeParIA?: boolean;
  notesCriteres?: string[];
}

export type Brut = Omit<
  Produit,
  'scoreOpportunite' | 'decisions' | 'composition' | 'etape'
>;
const score = (c: Brut['criteres']) =>
  Math.round(c.reduce((s, v, i) => s + v * CRITERES[i].poids, 0));
const fini = (p: Brut): Produit => ({
  ...p,
  scoreOpportunite: score(p.criteres),
  etape: 'qualification',
  decisions: p.actions,
  composition: p.criteres.map((v, i) => ({
    part: CRITERES[i].nom,
    points: Math.round(v * CRITERES[i].poids),
    sur: Math.round(CRITERES[i].poids * 100),
  })),
});

const A = (
  code: string,
  nom: string,
  couleur: string,
  catalogue = true,
): Arome => ({ code, nom, couleur, catalogue });

const BRUTS: Brut[] = [
  // ---- Boissons ----
  {
    id: 'limonade-yuzu',
    nom: 'Limonade au yuzu',
    labo: 'labo-boissons',
    sousCategorie: 'Boissons gazeuses',
    emplacement: 'devant',
    tendances: ['yuzu'],
    aromes: [
      A('AR-YUZ-0087', 'Zeste de yuzu', '#EBCB4F'),
      A('AR-CIT-0145', 'Citron vert', '#A8C66C'),
    ],
    ingredients: [
      'Jus de yuzu',
      'Eau gazeuse',
      'Sucre de canne',
      'Jus de citron vert',
    ],
    differenciation:
      'Une limonade peu sucrée au goût d’agrume rare : les limonades suivies restent au citron ou à l’orange.',
    concurrence: [
      {
        qui: 'Une marque de sodas bio',
        produit: 'Limonade citron-gingembre',
        quand: 'il y a 7 mois',
      },
      {
        qui: 'Une chaîne de cafés',
        produit: 'Boisson glacée au yuzu, en boutique',
        quand: 'il y a 3 mois',
      },
    ],
    criteres: [82, 74, 80, 76],
    elan: 0.6,
    delai: '1 à 2 mois',
    preuves: [
      {
        titre: 'Le yuzu entre dans les boissons froides des chaînes de cafés',
        source: 'Presse',
        date: '2026-11-18',
        fiabilite: 86,
        statut: 'Retenu',
      },
      {
        titre: 'Recherches « limonade yuzu » en hausse dans quatre pays',
        source: 'Google Trends',
        date: '2026-11-09',
        fiabilite: 81,
        statut: 'Retenu',
      },
      {
        titre: 'Trois boissons au yuzu ajoutées en rayon en six mois',
        source: 'Open Food Facts',
        date: '2026-10-22',
        fiabilite: 77,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Proposer la formule à deux clients boissons cette semaine',
      'Préparer un échantillon peu sucré',
      'Vérifier le coût du jus de yuzu en grand volume',
    ],
  },
  {
    id: 'the-hibiscus',
    nom: 'Thé glacé à l’hibiscus',
    labo: 'labo-boissons',
    sousCategorie: 'Thés et infusions de plantes',
    emplacement: 'fond-gauche',
    tendances: ['hibiscus'],
    aromes: [
      A('AR-HIB-0077', 'Fleur d’hibiscus', '#B8324A'),
      A('AR-GRE-0102', 'Grenade', '#9E2B3C'),
    ],
    ingredients: [
      'Infusion d’hibiscus',
      'Eau',
      'Sucre de canne',
      'Jus de citron',
    ],
    differenciation:
      'Une couleur rouge naturelle, sans colorant ajouté : un argument que les thés glacés suivis ne mettent pas en avant.',
    concurrence: [
      {
        qui: 'Une marque d’infusions',
        produit: 'Infusion hibiscus chaude',
        quand: 'il y a 2 ans',
      },
      {
        qui: 'Une marque de thés glacés',
        produit: 'Thé glacé fruits rouges',
        quand: 'il y a 5 mois',
      },
    ],
    criteres: [70, 66, 74, 72],
    elan: 0.3,
    delai: '2 à 3 mois',
    preuves: [
      {
        titre: 'L’hibiscus passe des infusions aux boissons froides',
        source: 'Open Food Facts',
        date: '2026-10-30',
        fiabilite: 79,
        statut: 'Retenu',
      },
      {
        titre:
          'Les recherches montent chaque été, un peu plus haut chaque année',
        source: 'Google Trends',
        date: '2026-09-15',
        fiabilite: 74,
        statut: 'Retenu',
      },
      {
        titre: 'Un sirop d’hibiscus cité dans un salon des boissons',
        source: 'Presse',
        date: '2026-11-04',
        fiabilite: 63,
        statut: 'À confirmer',
      },
    ],
    actions: [
      'Vérifier la stabilité de la couleur à la lumière',
      'Préparer un échantillon pour un client distributeur',
    ],
  },
  {
    id: 'petillant-litchi-rose',
    nom: 'Boisson pétillante litchi-rose',
    labo: 'labo-boissons',
    sousCategorie: 'Boissons peu ou pas alcoolisées',
    emplacement: 'fond-droite',
    tendances: ['litchi-rose'],
    aromes: [
      A('AR-LIT-0201', 'Litchi', '#F2C4CC'),
      A('AR-ROS-0009', 'Rose de Damas', '#D97A93', false),
    ],
    ingredients: [
      'Pulpe de litchi',
      'Eau de rose',
      'Eau gazeuse',
      'Sucre de canne',
    ],
    differenciation:
      'Un goût floral pour les adultes, sans alcool : presque aucun lancement suivi n’associe le litchi et la rose.',
    concurrence: [
      {
        qui: 'Une marque de boissons asiatiques',
        produit: 'Soda au litchi',
        quand: 'il y a 1 an',
      },
    ],
    criteres: [72, 58, 54, 56],
    elan: 0.7,
    delai: '6 à 9 mois',
    preuves: [
      {
        titre:
          'Recherches « litchi rose » en hausse dans quatre pays à la fois',
        source: 'Google Trends',
        date: '2026-11-12',
        fiabilite: 72,
        statut: 'Retenu',
      },
      {
        titre: 'La presse en parle en boissons, en pâtisserie et en beauté',
        source: 'GDELT',
        date: '2026-11-02',
        fiabilite: 70,
        statut: 'Retenu',
      },
      {
        titre: 'Vues de l’article « Litchi » en hausse',
        source: 'Wikipédia',
        date: '2026-10-19',
        fiabilite: 61,
        statut: 'À confirmer',
      },
    ],
    actions: [
      'Développer l’arôme rose (absent du catalogue)',
      'Revoir le score dans trois mois avant d’ouvrir un brief',
    ],
  },
  // ---- Produits laitiers et fromages ----
  {
    id: 'skyr-fraise',
    nom: 'Skyr à la fraise, peu sucré',
    labo: 'labo-laitiers',
    sousCategorie: 'Yaourts',
    emplacement: 'devant',
    tendances: ['skyr'],
    aromes: [
      A('AR-FRA-0505', 'Fraise des bois', '#D8475A'),
      A('AR-CRE-0118', 'Crème fraîche', '#F2EAD8'),
    ],
    ingredients: ['Skyr', 'Purée de fraise', 'Sucre', 'Pectine'],
    differenciation:
      'Un skyr aux fruits avec moitié moins de sucre : les skyrs suivis restent très sucrés.',
    concurrence: [
      {
        qui: 'Une marque laitière nordique',
        produit: 'Skyr à la vanille',
        quand: 'il y a 1 an',
      },
      {
        qui: 'Une marque de distributeur',
        produit: 'Skyr aux fruits rouges',
        quand: 'il y a 2 mois',
      },
    ],
    criteres: [76, 78, 84, 82],
    elan: 0.2,
    delai: '1 mois',
    preuves: [
      {
        titre: 'Le skyr est au rayon frais de la plupart des enseignes',
        source: 'Open Food Facts',
        date: '2026-11-20',
        fiabilite: 90,
        statut: 'Retenu',
      },
      {
        titre:
          'Les produits riches en protéines continuent de gagner des parts',
        source: 'Presse',
        date: '2026-11-06',
        fiabilite: 84,
        statut: 'Retenu',
      },
      {
        titre: 'Recherches « skyr peu sucré » en hausse régulière',
        source: 'Google Trends',
        date: '2026-10-14',
        fiabilite: 78,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Envoyer un échantillon aux deux clients laitiers',
      'Confirmer la tenue de l’arôme fraise sur trois semaines',
    ],
  },
  {
    id: 'glace-sesame-noir',
    nom: 'Glace au sésame noir',
    labo: 'labo-laitiers',
    sousCategorie: 'Glaces',
    emplacement: 'fond-gauche',
    tendances: ['sesame-noir'],
    aromes: [
      A('AR-SES-0133', 'Sésame noir torréfié', '#5A524C', false),
      A('AR-VAN-0021', 'Vanille douce', '#E8D9B0'),
    ],
    ingredients: [
      'Pâte de sésame noir',
      'Lait entier',
      'Crème',
      'Sucre',
      'Sel',
    ],
    differenciation:
      'Le sésame noir sort des desserts asiatiques : les glaces de grande surface suivies ne le proposent presque jamais.',
    concurrence: [
      {
        qui: 'Un glacier artisanal vendu en ligne',
        produit: 'Glace au sésame noir, en petite série',
        quand: 'il y a 6 mois',
      },
      {
        qui: 'Une marque de desserts asiatiques',
        produit: 'Mochi au sésame noir',
        quand: 'il y a 4 mois',
      },
    ],
    criteres: [74, 68, 70, 62],
    elan: 0.4,
    delai: '4 à 6 mois',
    preuves: [
      {
        titre:
          'Les recherches montent régulièrement depuis trois ans, sans pic',
        source: 'Google Trends',
        date: '2026-11-03',
        fiabilite: 80,
        statut: 'Retenu',
      },
      {
        titre:
          'Des desserts au sésame noir à la carte de chaînes de cafés en Europe',
        source: 'Presse',
        date: '2026-10-27',
        fiabilite: 76,
        statut: 'Retenu',
      },
      {
        titre: 'Deux glaces au sésame noir ajoutées en rayon',
        source: 'Open Food Facts',
        date: '2026-09-29',
        fiabilite: 66,
        statut: 'À confirmer',
      },
    ],
    actions: [
      'Développer l’arôme sésame noir torréfié',
      'Tester la couleur grise auprès de deux clients glaciers',
    ],
  },
  {
    id: 'yaourt-caramel',
    nom: 'Yaourt au caramel au beurre salé',
    labo: 'labo-laitiers',
    sousCategorie: 'Yaourts',
    emplacement: 'fond-droite',
    tendances: ['caramel-beurre-sale'],
    aromes: [
      A('AR-CAR-0260', 'Caramel au beurre salé', '#C68A4A'),
      A('AR-FLE-0012', 'Fleur de sel', '#EDEDE6'),
    ],
    ingredients: [
      'Lait entier',
      'Ferments lactiques',
      'Caramel',
      'Beurre',
      'Sel',
    ],
    differenciation:
      'Un goût installé en France, encore rare en yaourt à l’étranger : un produit à exporter.',
    concurrence: [
      {
        qui: 'Une marque laitière française',
        produit: 'Crème dessert caramel',
        quand: 'il y a 2 ans',
      },
      {
        qui: 'Une marque de glaces',
        produit: 'Glace caramel au beurre salé',
        quand: 'il y a 1 an',
      },
    ],
    criteres: [52, 58, 70, 74],
    elan: -0.2,
    delai: '1 à 2 mois',
    preuves: [
      {
        titre: 'Un intérêt stable depuis des années, sans pic',
        source: 'Google Trends',
        date: '2026-11-10',
        fiabilite: 82,
        statut: 'Retenu',
      },
      {
        titre: 'Le caramel au beurre salé gagne les lancements à l’étranger',
        source: 'Open Food Facts',
        date: '2026-10-08',
        fiabilite: 71,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Identifier deux clients à l’export',
      'Vérifier le goût du caramel après fermentation',
    ],
  },
  // ---- Sucré ----
  {
    id: 'tartelette-pistache-yuzu',
    nom: 'Tartelette pistache et yuzu',
    labo: 'labo-sucre',
    sousCategorie: 'Gâteaux',
    emplacement: 'devant',
    tendances: ['pistache', 'yuzu-patisserie'],
    aromes: [
      A('AR-PIS-0412', 'Pistache grillée', '#A9C46A'),
      A('AR-YUZ-0087', 'Zeste de yuzu', '#EBCB4F'),
      A('AR-BEU-0210', 'Beurre noisette', '#C99A62'),
    ],
    ingredients: [
      'Pâte de pistache',
      'Jus de yuzu',
      'Beurre',
      'Sucre de canne',
      'Farine de blé',
    ],
    differenciation:
      'Le couple pistache et yuzu : une tendance installée, portée par une tendance qui monte. Les lancements suivis proposent la pistache seule ou le yuzu seul, jamais les deux.',
    concurrence: [
      {
        qui: 'Une marque de pâtisserie surgelée',
        produit: 'Tartelette à la pistache',
        quand: 'il y a 8 mois',
      },
      {
        qui: 'Un industriel du biscuit',
        produit: 'Sablé au yuzu',
        quand: 'il y a 3 mois',
      },
    ],
    criteres: [86, 80, 84, 80],
    elan: 0.5,
    delai: '1 à 2 mois',
    preuves: [
      {
        titre: 'Les pâtissiers misent sur le yuzu : dix enseignes en un an',
        source: 'Presse',
        date: '2026-11-21',
        fiabilite: 88,
        statut: 'Retenu',
      },
      {
        titre:
          'Dans la presse mondiale, le yuzu reste avec les tendances qui tiennent',
        source: 'GDELT',
        date: '2026-11-08',
        fiabilite: 83,
        statut: 'Retenu',
      },
      {
        titre: 'Le prix de la pistache monte : la demande gagne la biscuiterie',
        source: 'Banque mondiale',
        date: '2026-10-31',
        fiabilite: 79,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Ouvrir un brief cette semaine pour trois clients pâtissiers',
      'Sécuriser la pâte de pistache avant la hausse des prix',
      'Vérifier que l’arôme yuzu tient à la cuisson',
    ],
  },
  {
    id: 'cookie-miso',
    nom: 'Cookie au miso et chocolat',
    labo: 'labo-sucre',
    sousCategorie: 'Biscuits et crackers',
    emplacement: 'fond-gauche',
    tendances: ['miso-sucre-sale'],
    aromes: [
      A('AR-MIS-0058', 'Miso blanc', '#C9A66B', false),
      A('AR-CHO-0301', 'Chocolat noir', '#5A3A2A'),
    ],
    ingredients: [
      'Pâte de miso blanc',
      'Chocolat noir',
      'Beurre',
      'Sucre brun',
      'Farine de blé',
    ],
    differenciation:
      'Le sucré-salé au miso existe chez les pâtissiers de chef ; aucun biscuit de grande surface suivi ne le propose encore.',
    concurrence: [
      {
        qui: 'Une pâtisserie de chef',
        produit: 'Cookie miso, en boutique',
        quand: 'il y a 1 an',
      },
      {
        qui: 'Une marque de biscuits',
        produit: 'Cookie caramel salé',
        quand: 'il y a 6 mois',
      },
    ],
    criteres: [70, 64, 68, 64],
    elan: 0.3,
    delai: '4 à 6 mois',
    preuves: [
      {
        titre: 'Le miso sort de la cuisine salée : desserts, cookies, caramels',
        source: 'Presse',
        date: '2026-11-05',
        fiabilite: 78,
        statut: 'Retenu',
      },
      {
        titre: 'Recherches « cookie miso » plus hautes chaque hiver',
        source: 'Google Trends',
        date: '2026-10-25',
        fiabilite: 73,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Développer l’arôme miso blanc pour biscuit',
      'Doser le miso pour un goût lisible sans être salé',
    ],
  },
  {
    id: 'financier-ube',
    nom: 'Financier à l’ube',
    labo: 'labo-sucre',
    sousCategorie: 'Gâteaux',
    emplacement: 'fond-droite',
    tendances: ['ube'],
    aromes: [
      A('AR-UBE-0019', 'Igname violette', '#8E6BB8', false),
      A('AR-VAN-0021', 'Vanille douce', '#E8D9B0'),
    ],
    ingredients: [
      'Purée d’igname violette',
      'Poudre d’amande',
      'Beurre',
      'Blancs d’œufs',
      'Sucre',
    ],
    differenciation:
      'La couleur violette attire en rayon ; l’ube suivi se trouve en glace, presque jamais en gâteau.',
    concurrence: [
      {
        qui: 'Une marque de desserts asiatiques',
        produit: 'Glace à l’ube',
        quand: 'il y a 9 mois',
      },
      {
        qui: 'Une chaîne de cafés',
        produit: 'Latte à l’ube',
        quand: 'il y a 4 mois',
      },
    ],
    criteres: [64, 62, 58, 60],
    elan: 0.2,
    delai: '6 à 9 mois',
    preuves: [
      {
        titre: 'Des lancements à l’ube dans plusieurs pays, surtout en glaces',
        source: 'Open Food Facts',
        date: '2026-10-18',
        fiabilite: 74,
        statut: 'Retenu',
      },
      {
        titre: 'Une tradition ancienne redécouverte, pas un produit inventé',
        source: 'Wikipédia',
        date: '2026-09-30',
        fiabilite: 70,
        statut: 'Retenu',
      },
      {
        titre: 'Un pic de vidéos autour de la couleur violette',
        source: 'GDELT',
        date: '2026-11-11',
        fiabilite: 58,
        statut: 'À confirmer',
      },
    ],
    actions: [
      'Vérifier que la couleur tient à la cuisson',
      'Trouver une purée d’ube régulière',
    ],
  },
  // ---- Salé et culinaire ----
  {
    id: 'sauce-gochujang',
    nom: 'Sauce gochujang et miel',
    labo: 'labo-sale',
    sousCategorie: 'Sauces et dips',
    emplacement: 'devant',
    tendances: ['gochujang'],
    aromes: [
      A('AR-GOC-0044', 'Piment fermenté', '#B8322A', false),
      A('AR-MIE-0310', 'Miel de fleurs', '#E0A030'),
    ],
    ingredients: [
      'Pâte de piment fermentée',
      'Miel',
      'Sauce soja',
      'Ail',
      'Vinaigre de riz',
    ],
    differenciation:
      'Le piment coréen adouci au miel, pour les plats du quotidien : les sauces suivies restent très piquantes ou très sucrées.',
    concurrence: [
      {
        qui: 'Une marque de sauces asiatiques',
        produit: 'Sauce piquante coréenne',
        quand: 'il y a 10 mois',
      },
      {
        qui: 'Une chaîne de restauration rapide',
        produit: 'Poulet sauce coréenne, en édition limitée',
        quand: 'il y a 2 mois',
      },
    ],
    criteres: [84, 76, 78, 66],
    elan: 0.6,
    delai: '4 à 6 mois',
    preuves: [
      {
        titre: 'La cuisine coréenne entre dans les plats préparés européens',
        source: 'Presse',
        date: '2026-11-16',
        fiabilite: 84,
        statut: 'Retenu',
      },
      {
        titre: 'Recherches « gochujang » en hausse dans six pays',
        source: 'Google Trends',
        date: '2026-11-01',
        fiabilite: 80,
        statut: 'Retenu',
      },
      {
        titre: 'Cinq sauces au gochujang ajoutées en rayon cette année',
        source: 'Open Food Facts',
        date: '2026-10-12',
        fiabilite: 75,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Développer l’arôme piment fermenté (absent du catalogue)',
      'Présenter la piste à deux clients de plats préparés',
    ],
  },
  {
    id: 'houmous-zaatar',
    nom: 'Houmous au za’atar',
    labo: 'labo-sale',
    sousCategorie: 'Sauces et dips',
    emplacement: 'fond-gauche',
    tendances: ['zaatar'],
    aromes: [
      A('AR-ZAA-0076', 'Za’atar', '#7A8A4A'),
      A('AR-CIT-0145', 'Citron vert', '#A8C66C'),
    ],
    ingredients: [
      'Pois chiches',
      'Tahini',
      'Thym',
      'Sumac',
      'Graines de sésame',
      'Huile d’olive',
    ],
    differenciation:
      'Un mélange d’épices installé au Proche-Orient, rare dans les houmous de grande surface suivis.',
    concurrence: [
      {
        qui: 'Une marque de traiteur',
        produit: 'Houmous aux poivrons',
        quand: 'il y a 1 an',
      },
    ],
    criteres: [70, 70, 72, 76],
    elan: 0.3,
    delai: '1 à 2 mois',
    preuves: [
      {
        titre:
          'Le za’atar apparaît dans les rubriques cuisine de la presse européenne',
        source: 'GDELT',
        date: '2026-11-07',
        fiabilite: 79,
        statut: 'Retenu',
      },
      {
        titre: 'Recherches « za’atar » en hausse régulière depuis deux ans',
        source: 'Google Trends',
        date: '2026-10-20',
        fiabilite: 75,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Proposer la formule à un client traiteur',
      'Vérifier la tenue du sumac en conserve',
    ],
  },
  {
    id: 'bouillon-champignons',
    nom: 'Bouillon umami aux champignons',
    labo: 'labo-sale',
    sousCategorie: 'Soupes et bouillons',
    emplacement: 'fond-droite',
    tendances: ['umami-champignons'],
    aromes: [
      A('AR-CHA-0188', 'Champignon shiitake', '#8A6A4A'),
      A('AR-ALG-0031', 'Algue kombu', '#3F5A44'),
    ],
    ingredients: [
      'Champignons shiitake',
      'Algue kombu',
      'Oignon',
      'Sel',
      'Poivre',
    ],
    differenciation:
      'Un bouillon végétal au goût profond : les bouillons végétaux suivis manquent de rondeur.',
    concurrence: [
      {
        qui: 'Une marque de bouillons',
        produit: 'Bouillon de légumes bio',
        quand: 'il y a 2 ans',
      },
      {
        qui: 'Une marque de soupes',
        produit: 'Soupe miso instantanée',
        quand: 'il y a 8 mois',
      },
    ],
    criteres: [50, 60, 66, 70],
    elan: -0.1,
    delai: '1 à 2 mois',
    preuves: [
      {
        titre: 'Les champignons gagnent les plats végétaux pour leur goût',
        source: 'Presse',
        date: '2026-10-29',
        fiabilite: 77,
        statut: 'Retenu',
      },
      {
        titre: 'Un intérêt stable pour « umami », sans pic',
        source: 'Google Trends',
        date: '2026-09-22',
        fiabilite: 72,
        statut: 'Retenu',
      },
    ],
    actions: ['Garder en veille et relire le score chaque mois'],
  },
  // ---- Snacks ----
  {
    id: 'popcorn-miel-pimente',
    nom: 'Pop-corn au miel pimenté',
    labo: 'labo-snacks',
    sousCategorie: 'Snacks cuits au four ou soufflés',
    emplacement: 'devant',
    tendances: ['miel-pimente'],
    aromes: [
      A('AR-MIE-0310', 'Miel de fleurs', '#E0A030'),
      A('AR-PIM-0412', 'Piment doux fumé', '#C0503A', false),
    ],
    ingredients: [
      'Maïs à éclater',
      'Miel',
      'Piment',
      'Huile de tournesol',
      'Sel',
    ],
    differenciation:
      'Le sucré-piquant gagne les pizzas et les sauces ; les snacks soufflés suivis ne l’ont pas encore.',
    concurrence: [
      {
        qui: 'Une marque de snacks',
        produit: 'Chips au miel',
        quand: 'il y a 1 an',
      },
      {
        qui: 'Une chaîne de pizzerias',
        produit: 'Pizza au miel pimenté',
        quand: 'il y a 3 mois',
      },
    ],
    criteres: [80, 72, 74, 64],
    elan: 0.5,
    delai: '4 à 6 mois',
    preuves: [
      {
        titre: 'Le miel pimenté passe des pizzerias aux sauces en rayon',
        source: 'Presse',
        date: '2026-11-14',
        fiabilite: 83,
        statut: 'Retenu',
      },
      {
        titre: 'Recherches « miel pimenté » multipliées par trois en deux ans',
        source: 'Google Trends',
        date: '2026-10-28',
        fiabilite: 78,
        statut: 'Retenu',
      },
      {
        titre: 'Quatre produits au miel pimenté ajoutés en rayon',
        source: 'Open Food Facts',
        date: '2026-10-05',
        fiabilite: 69,
        statut: 'À confirmer',
      },
    ],
    actions: [
      'Développer l’arôme piment doux fumé',
      'Présenter la piste à un client de snacks soufflés',
    ],
  },
  {
    id: 'chips-cornichon',
    nom: 'Chips saveur cornichon et aneth',
    labo: 'labo-snacks',
    sousCategorie: 'Chips et nachos',
    emplacement: 'fond-gauche',
    tendances: ['cornichon'],
    aromes: [
      A('AR-COR-0057', 'Cornichon aigre-doux', '#6A8A3A'),
      A('AR-ANE-0023', 'Aneth', '#8FB06A'),
    ],
    ingredients: [
      'Pommes de terre',
      'Huile de tournesol',
      'Vinaigre',
      'Aneth',
      'Sel',
    ],
    differenciation:
      'Un goût acide et frais, rare dans les chips suivies en Europe.',
    concurrence: [
      {
        qui: 'Une marque de chips nord-américaine',
        produit: 'Chips au cornichon',
        quand: 'il y a 2 ans',
      },
    ],
    criteres: [66, 54, 56, 66],
    elan: 0.4,
    delai: '1 à 2 mois',
    preuves: [
      {
        titre:
          'Le cornichon s’invite dans des boissons, des glaces et des snacks',
        source: 'Presse',
        date: '2026-11-10',
        fiabilite: 71,
        statut: 'Retenu',
      },
      {
        titre: 'Un pic de recherches cet été, encore à confirmer',
        source: 'Google Trends',
        date: '2026-08-21',
        fiabilite: 62,
        statut: 'À confirmer',
      },
      {
        titre: 'Deux chips au cornichon ajoutées en rayon en Europe',
        source: 'Open Food Facts',
        date: '2026-10-02',
        fiabilite: 68,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Qualifier le signal : vérifier que l’intérêt tient hors de l’été',
    ],
  },
  {
    id: 'chips-algues',
    nom: 'Chips de lentilles aux algues',
    labo: 'labo-snacks',
    sousCategorie: 'Snacks « meilleurs pour la santé »',
    emplacement: 'fond-droite',
    tendances: ['algues'],
    aromes: [
      A('AR-ALG-0031', 'Algue kombu', '#3F5A44'),
      A('AR-SEL-0004', 'Sel marin', '#E8E6E0'),
    ],
    ingredients: [
      'Farine de lentilles',
      'Algue nori',
      'Huile de colza',
      'Sel marin',
    ],
    differenciation:
      'Une chips riche en protéines au goût marin : les chips de légumineuses suivies restent nature ou au paprika.',
    concurrence: [
      {
        qui: 'Une marque de snacks asiatiques',
        produit: 'Feuilles de nori grillées',
        quand: 'il y a 3 ans',
      },
    ],
    criteres: [58, 50, 52, 56],
    elan: 0.3,
    delai: '6 à 9 mois',
    preuves: [
      {
        titre: 'Les algues citées comme protéine d’avenir',
        source: 'GDELT',
        date: '2026-10-24',
        fiabilite: 66,
        statut: 'Retenu',
      },
      {
        titre: 'Peu de produits en rayon pour l’instant',
        source: 'Open Food Facts',
        date: '2026-10-09',
        fiabilite: 60,
        statut: 'À confirmer',
      },
    ],
    actions: ['Garder en veille et relire le score chaque mois'],
  },
  // ---- Compléments et nutraceutiques ----
  {
    id: 'shot-gingembre-curcuma',
    nom: 'Shot digestion gingembre et curcuma',
    labo: 'labo-complements',
    sousCategorie: 'Digestion et immunité',
    emplacement: 'devant',
    tendances: ['gingembre'],
    aromes: [
      A('AR-GIN-0233', 'Gingembre frais', '#D9B76A'),
      A('AR-CUR-0071', 'Curcuma', '#E0A52A'),
    ],
    ingredients: [
      'Jus de gingembre',
      'Curcuma',
      'Jus de citron',
      'Poivre noir',
    ],
    differenciation:
      'Un shot au goût moins brûlant : les shots suivis sont très piquants, ce qui freine le rachat.',
    concurrence: [
      {
        qui: 'Une marque de shots',
        produit: 'Shot gingembre et citron',
        quand: 'il y a 3 mois',
      },
      {
        qui: 'Une marque de boissons bio',
        produit: 'Boisson au curcuma',
        quand: 'il y a 1 an',
      },
    ],
    criteres: [72, 70, 76, 78],
    elan: 0.2,
    delai: '1 mois',
    preuves: [
      {
        titre: 'Les shots fonctionnels gagnent le rayon frais',
        source: 'Presse',
        date: '2026-11-13',
        fiabilite: 82,
        statut: 'Retenu',
      },
      {
        titre: 'Un intérêt installé pour le gingembre, sans pic',
        source: 'Google Trends',
        date: '2026-10-16',
        fiabilite: 79,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Proposer la formule à un client de compléments',
      'Doser le piquant du gingembre',
    ],
  },
  {
    id: 'gommes-sommeil',
    nom: 'Gommes sommeil camomille et lavande',
    labo: 'labo-complements',
    sousCategorie: 'Esprit et énergie',
    emplacement: 'fond-gauche',
    tendances: ['plantes-apaisantes'],
    aromes: [
      A('AR-CAM-0015', 'Camomille', '#F1E6A8'),
      A('AR-LAV-0039', 'Lavande', '#9A87C8'),
    ],
    ingredients: [
      'Extrait de camomille',
      'Extrait de lavande',
      'Pectine',
      'Sucre de canne',
    ],
    differenciation:
      'Un goût floral doux qui masque l’amertume des extraits de plantes, mieux que les gommes suivies.',
    concurrence: [
      {
        qui: 'Une marque de compléments',
        produit: 'Gommes à la mélatonine',
        quand: 'il y a 1 an',
      },
    ],
    criteres: [66, 62, 70, 72],
    elan: 0.3,
    delai: '2 à 3 mois',
    preuves: [
      {
        titre:
          'Les gommes à mâcher dépassent les gélules chez les jeunes adultes',
        source: 'Presse',
        date: '2026-11-03',
        fiabilite: 80,
        statut: 'Retenu',
      },
      {
        titre: 'Recherches « tisane sommeil » plus hautes chaque hiver',
        source: 'Google Trends',
        date: '2026-10-11',
        fiabilite: 71,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Tester le masquage de l’amertume avec deux dosages',
      'Présenter la piste à un client de compléments',
    ],
  },
  {
    id: 'cafe-champignons',
    nom: 'Café aux champignons fonctionnels',
    labo: 'labo-complements',
    sousCategorie: 'Esprit et énergie',
    emplacement: 'fond-droite',
    tendances: ['champignons-fonctionnels'],
    aromes: [
      A('AR-CAF-0002', 'Café torréfié', '#6B4226'),
      A('AR-CHA-0190', 'Champignon doux', '#C9B08A', false),
    ],
    ingredients: ['Café soluble', 'Poudre de champignon', 'Cacao maigre'],
    differenciation:
      'Un café où le goût terreux du champignon ne se sent pas : c’est le premier reproche fait aux produits suivis.',
    concurrence: [
      {
        qui: 'Une jeune marque en ligne',
        produit: 'Mélange café et champignons',
        quand: 'il y a 1 an',
      },
    ],
    criteres: [62, 48, 50, 52],
    elan: 0.4,
    delai: '9 à 12 mois',
    preuves: [
      {
        titre:
          'Les champignons « pour la concentration » en hausse dans la presse',
        source: 'GDELT',
        date: '2026-11-06',
        fiabilite: 64,
        statut: 'Retenu',
      },
      {
        titre: 'Des allégations de santé encore discutées',
        source: 'Presse',
        date: '2026-10-21',
        fiabilite: 61,
        statut: 'À confirmer',
      },
    ],
    actions: ['Ne pas engager de ressources avant un score au-dessus de 60'],
  },
  // ---- Alimentation animale ----
  {
    id: 'croquettes-saumon',
    nom: 'Croquettes saumon et patate douce',
    labo: 'labo-animal',
    sousCategorie: 'Aliments pour chiens',
    emplacement: 'devant',
    tendances: ['repas-humanises'],
    aromes: [
      A('AR-SAU-0120', 'Saumon grillé', '#E58E6E'),
      A('AR-PAT-0044', 'Patate douce rôtie', '#E0A25A'),
    ],
    ingredients: ['Saumon', 'Patate douce', 'Pois', 'Huile de saumon'],
    differenciation:
      'Une recette qui ressemble à un plat de la maison : les croquettes suivies parlent encore de nutrition, pas de goût.',
    concurrence: [
      {
        qui: 'Une marque d’aliments pour chiens',
        produit: 'Croquettes poulet et riz',
        quand: 'il y a 1 an',
      },
    ],
    criteres: [74, 70, 76, 74],
    elan: 0.3,
    delai: '2 à 3 mois',
    preuves: [
      {
        titre: 'Les propriétaires veulent des repas « comme les leurs »',
        source: 'Presse',
        date: '2026-11-17',
        fiabilite: 83,
        statut: 'Retenu',
      },
      {
        titre: 'Six recettes « façon cuisine » ajoutées en rayon',
        source: 'Open Food Facts',
        date: '2026-10-26',
        fiabilite: 76,
        statut: 'Retenu',
      },
    ],
    actions: [
      'Proposer la formule à deux clients d’aliments pour animaux',
      'Vérifier l’appétence auprès d’un panel de chiens',
    ],
  },
  {
    id: 'friandises-cacahuete',
    nom: 'Friandises chien cacahuète et banane',
    labo: 'labo-animal',
    sousCategorie: 'Aliments pour chiens',
    emplacement: 'fond-gauche',
    tendances: ['beurre-cacahuete'],
    aromes: [
      A('AR-CAC-0066', 'Cacahuète grillée', '#C08A4A'),
      A('AR-BAN-0027', 'Banane mûre', '#F0D36A'),
    ],
    ingredients: ['Beurre de cacahuète sans sel', 'Banane', 'Flocons d’avoine'],
    differenciation:
      'Un goût que les propriétaires connaissent et partagent : peu de friandises suivies l’associent à la banane.',
    concurrence: [
      {
        qui: 'Une marque de friandises',
        produit: 'Biscuits pour chien au poulet',
        quand: 'il y a 2 ans',
      },
    ],
    criteres: [64, 64, 70, 72],
    elan: 0.1,
    delai: '1 à 2 mois',
    preuves: [
      {
        titre: 'Le beurre de cacahuète, friandise préférée des propriétaires',
        source: 'Presse',
        date: '2026-10-30',
        fiabilite: 78,
        statut: 'Retenu',
      },
      {
        titre: 'Un intérêt stable, sans pic',
        source: 'Google Trends',
        date: '2026-10-04',
        fiabilite: 74,
        statut: 'Retenu',
      },
    ],
    actions: ['Proposer la formule à un client de friandises'],
  },
  {
    id: 'patee-insectes',
    nom: 'Pâtée chat aux protéines d’insectes',
    labo: 'labo-animal',
    sousCategorie: 'Aliments pour chats',
    emplacement: 'fond-droite',
    tendances: ['proteines-insectes'],
    aromes: [
      A('AR-VOL-0091', 'Volaille rôtie', '#D9A06A'),
      A('AR-INS-0003', 'Note grillée de masquage', '#8A7A60', false),
    ],
    ingredients: [
      'Farine d’insectes',
      'Volaille',
      'Bouillon',
      'Huile de poisson',
    ],
    differenciation:
      'Une protéine plus sobre en ressources, au goût masqué : les pâtées suivies aux insectes sont peu appréciées.',
    concurrence: [
      {
        qui: 'Une jeune marque en ligne',
        produit: 'Croquettes aux insectes',
        quand: 'il y a 2 ans',
      },
    ],
    criteres: [52, 46, 48, 50],
    elan: 0,
    delai: '9 à 12 mois',
    preuves: [
      {
        titre: 'Les protéines d’insectes citées pour l’alimentation animale',
        source: 'GDELT',
        date: '2026-10-15',
        fiabilite: 62,
        statut: 'Retenu',
      },
      {
        titre: 'Peu de lancements, des retours de goût mitigés',
        source: 'Open Food Facts',
        date: '2026-09-18',
        fiabilite: 58,
        statut: 'À confirmer',
      },
    ],
    actions: ['Garder en veille passive, sans investissement pour l’instant'],
  },
];

// Les produits inventés (?donnees=fictives) ; le présentoir y prend l'objet d'un segment qui n'a aucun produit.
export const PRODUITS_FICTIFS: Produit[] = BRUTS.map(fini);
export const PRODUITS: Produit[] = DU_PIPELINE
  ? PIPELINE.bruts.filter((p) => LABOS.some((l) => l.id === p.labo)).map(fini)
  : PRODUITS_FICTIFS;
// Un labo 3D n'a que trois établis (devant, fond à gauche, fond à droite). Si le pipeline donne plus de trois produits
// à un labo, seul le premier de chaque emplacement y a son poste et son chimiste ; tous restent sur l'étagère du bas.
export const auPoste = (p: Produit) =>
  PRODUITS.find((x) => x.labo === p.labo && x.emplacement === p.emplacement) ===
  p;

// L'étiquette de Flora : un produit dont tous les arômes sont au catalogue est « sur étagère » (formule rapide) ;
// sinon, il demande un « nouvel arôme ».
export type Etiquette = 'etagere' | 'nouvel-arome';
export const etiquette = (p: Produit): Etiquette =>
  p.aromes.every((a) => a.catalogue) ? 'etagere' : 'nouvel-arome';
export const MOT_ETIQUETTE: Record<Etiquette, string> = {
  etagere: 'Sur étagère',
  'nouvel-arome': 'Nouvel arôme',
};

// L'aiguillage à la sortie de l'analyse : un buzz part à la benne ; sinon, la preuve rejoint le labo du segment
// de son produit.
export type LieuTravail = IdLaboPresent | 'futur' | 'benne';
export function lieuDeTravail(t: Tendance): LieuTravail {
  if (t.verdict === 'buzz') return 'benne';
  return (
    PRODUITS.find((p) => auPoste(p) && p.tendances.includes(t.id))?.labo ??
    'benne'
  );
}
export const auPresent = (t: Tendance) => {
  const l = lieuDeTravail(t);
  return l !== 'futur' && l !== 'benne';
};

// ---------- Gardés pour les pièces de la v2 (panneaux du verdict) ----------
export const VARIABLES: { id: string; nom: string; question: string }[] = [
  {
    id: 'V1',
    nom: 'Vitesse de montée',
    question: 'à quelle vitesse le terme grimpe',
  },
  {
    id: 'V2',
    nom: 'Régularité',
    question: 'une montée mois après mois, ou d’un coup',
  },
  {
    id: 'V3',
    nom: 'Ancienneté',
    question: 'depuis combien de temps le terme existe avant de monter',
  },
  {
    id: 'V4',
    nom: 'Sources ensemble',
    question: 'combien de familles de sources montent en même temps',
  },
  {
    id: 'V5',
    nom: 'Adoption en produits',
    question: 'combien de marques et de catégories lancent des produits',
  },
  {
    id: 'V6',
    nom: 'Diffusion',
    question: 'dans combien de langues ou de pays, et à quel rythme',
  },
  {
    id: 'V7',
    nom: 'Tenue à 3 mois',
    question: 'le niveau tient-il trois mois après la date de décision',
  },
];
export type Note = -1 | 0 | 1;
export interface Argument {
  texte: string;
  source: string;
  verifie?: string;
}
export interface Raisons {
  notes: Note[];
  gardeFou?: string;
  arguments: Argument[];
  basculerait: string;
}
export const RAISONS: Record<string, Raisons> = {};
export const PREUVE_PILOTE = {
  titre: 'Pas encore prouvé : une piste sur dix cas passés',
  texte:
    'Pilote du 12/11 sur dix tendances passées : trois mois après le premier bond, les buzz ne gardaient que 5 à 13 % de leur niveau, contre 74 % en médiane pour les tendances durables. Le rejeu de vingt cas reste à faire par Data.',
  source: 'rapport 4, pilote chiffré',
};

// ---------- Les sources et le traitement ----------
export type Forme = 'sphere' | 'cube' | 'cone' | 'boite' | 'journal' | 'piece';
export const NOM_FORME: Record<Forme, string> = {
  sphere: 'une sphère',
  cube: 'un cube',
  cone: 'un cône',
  boite: 'une boîte',
  journal: 'un journal plié',
  piece: 'une pièce',
};
export interface Source {
  nom: string;
  court: string;
  forme: Forme;
  pourquoi: string;
  regle: string;
  volumeJour: number;
}
// Les sources inventées (?donnees=fictives). Celles du pipeline : GDELT (sphère), Google Trends (cône), YouTube (cube).
export const SOURCES_FICTIVES: Source[] = [
  {
    nom: 'GDELT (presse mondiale)',
    court: 'GDELT',
    forme: 'sphere',
    pourquoi: 'le globe : la presse du monde entier',
    regle: 'API publique',
    volumeJour: 5200,
  },
  {
    nom: 'Wikipédia (vues des articles)',
    court: 'Wikipédia',
    forme: 'cube',
    pourquoi: 'le bloc de l’encyclopédie',
    regle: 'API publique',
    volumeJour: 2100,
  },
  {
    nom: 'Google Trends',
    court: 'Google Trends',
    forme: 'cone',
    pourquoi: 'la flèche des recherches qui montent',
    regle: 'export fait à la main',
    volumeJour: 1800,
  },
  {
    nom: 'Open Food Facts',
    court: 'Open Food Facts',
    forme: 'boite',
    pourquoi: 'le produit en rayon',
    regle: 'API publique',
    volumeJour: 1400,
  },
  {
    nom: 'Presse agroalimentaire',
    court: 'Presse',
    forme: 'journal',
    pourquoi: 'le journal plié',
    regle: 'flux publiés par les titres',
    volumeJour: 1300,
  },
  {
    nom: 'Banque mondiale et FAO',
    court: 'Banque mondiale',
    forme: 'piece',
    pourquoi: 'la pièce : un prix',
    regle: 'prix publiés chaque mois',
    volumeJour: 600,
  },
];
export const SOURCES: Source[] = DU_PIPELINE
  ? PIPELINE.sources
  : SOURCES_FICTIVES;
export const formeDe = (court?: string): Forme =>
  SOURCES.find((s) => s.court === court)?.forme ?? 'cube';
export const NOM_SOURCE: Record<string, string> = Object.fromEntries(
  SOURCES.map((s) => [s.court, s.nom]),
);

// Les quatre étapes du traitement (l'équipe, 30/11 : les signaux, les arbres de décision, les IA entraînées, le calcul),
// dites sans jargon. Dans l'usine, chaque étape a sa place : la mine, les deux premiers étages de la tour, le dernier
// étage, puis les labos.
export type IdEtage = 'mine' | 'sentinelles' | 'garde-fous' | 'juges';
export interface EtapeTraitement {
  numero: number;
  nom: string;
  phrase: string; // une phrase, pas plus
  chiffre: string; // la statistique du jour
}
export const ETAPES_FICTIVES: EtapeTraitement[] = [
  {
    numero: 1,
    nom: 'Les signaux',
    phrase:
      'Chaque jour, on récolte articles, recherches, lancements et prix, dans des sources ouvertes.',
    chiffre: '12 400 signaux par jour',
  },
  {
    numero: 2,
    nom: 'Le tri',
    phrase:
      'Des règles simples rangent chaque signal sous sa tendance et écartent le bruit.',
    chiffre: '12 400 → 640 gardés',
  },
  {
    numero: 3,
    nom: 'L’analyse',
    phrase:
      'Des IA entraînées sur des tendances passées disent : buzz ou tendance durable.',
    chiffre: `640 → ${TENDANCES_FICTIVES.length} tendances jugées`,
  },
  {
    numero: 4,
    nom: 'Le score',
    phrase:
      'Le calcul : chaque produit reçoit une note sur 100 et une recommandation.',
    chiffre: `${PRODUITS_FICTIFS.length} produits notés`,
  },
];
// Pipeline : les vrais chiffres (données lues, commentaires et articles, tendances jugées, produits notés).
export const ETAPES_TRAITEMENT: EtapeTraitement[] = DU_PIPELINE
  ? PIPELINE.etapes
  : ETAPES_FICTIVES;
// La ligne discrète de la fiche produit (pipeline seulement) : ce qui est réel, ce qui est simulé.
export const MENTION_DONNEES: string | null = DU_PIPELINE
  ? PIPELINE.mention
  : null;
// Où se joue chaque étape dans l'usine.
export const ETAPE_DU_LIEU: Partial<Record<string, number>> = {
  mine: 1,
  sentinelles: 2,
  'garde-fous': 2,
  juges: 3,
  benne: 2,
};

export interface Etage {
  id: IdEtage;
  equipe: string;
  role: string;
  methode: string;
  entrees: number;
  uniteEntree: string;
  sorties: number;
  uniteSortie: string;
}
export const ETAGES: Etage[] = [
  {
    id: 'mine',
    equipe: 'Les signaux',
    role: 'on récolte, là où c’est permis',
    methode: ETAPES_TRAITEMENT[0].phrase,
    entrees: 12400,
    uniteEntree: 'signaux récoltés par jour',
    sorties: 12400,
    uniteSortie: 'signaux transmis',
  },
  {
    id: 'sentinelles',
    equipe: 'La classification',
    role: 'chaque signal sous sa tendance',
    methode:
      'Des règles simples lisent chaque signal, le rangent sous une tendance suivie et regroupent ceux qui disent la même chose.',
    entrees: 12400,
    uniteEntree: 'signaux lus',
    sorties: 3100,
    uniteSortie: 'signaux regroupés',
  },
  {
    id: 'garde-fous',
    equipe: 'Le centre de tri',
    role: 'le bruit, avec sa raison',
    methode:
      'Des règles simples écartent les doublons, les sources douteuses, le hors sujet et la publicité déguisée. Chaque rejet garde sa raison.',
    entrees: 3100,
    uniteEntree: 'signaux reçus',
    sorties: 640,
    uniteSortie: 'signaux gardés',
  },
  {
    id: 'juges',
    equipe: 'L’analyse',
    role: 'buzz ou tendance durable',
    methode: ETAPES_TRAITEMENT[2].phrase,
    entrees: 640,
    uniteEntree: 'signaux examinés',
    sorties: TENDANCES.length,
    uniteSortie: 'tendances jugées',
  },
];

export const RATTACHEMENTS: {
  donnee: string;
  source: string;
  tendance: string;
}[] = [
  {
    donnee: '« Les pâtissiers misent sur le yuzu »',
    source: 'Presse agroalimentaire',
    tendance: 'yuzu-patisserie',
  },
  {
    donnee: 'Recherches « gochujang » en hausse',
    source: 'Google Trends',
    tendance: 'gochujang',
  },
  {
    donnee: 'Article « Litchi » : vues en hausse',
    source: 'Wikipédia',
    tendance: 'litchi-rose',
  },
  {
    donnee: 'Nouvelle sauce au miel pimenté en rayon',
    source: 'Open Food Facts',
    tendance: 'miel-pimente',
  },
];
export const MOTIFS_ECART: { motif: string; nombre: number }[] = [
  { motif: 'Doublons', nombre: 1320 },
  { motif: 'Hors sujet', nombre: 640 },
  { motif: 'Source non vérifiable', nombre: 310 },
  { motif: 'Publicité déguisée', nombre: 190 },
];
export const REPARTITION_JUGES: { verdict: Verdict; nombre: number }[] = (
  ['durable', 'a-confirmer', 'buzz'] as Verdict[]
).map((verdict) => ({
  verdict,
  nombre: TENDANCES.filter((t) => t.verdict === verdict).length,
}));
export const ECARTES_PAR_JOUR = MOTIFS_ECART.reduce((a, m) => a + m.nombre, 0);
export const BUZZ_PAR_JOUR = REPARTITION_JUGES.find(
  (r) => r.verdict === 'buzz',
)!.nombre;
export const REJETS: {
  par: 'Garde-fou' | 'Juge';
  motif: string;
  detail: string;
}[] = [
  {
    par: 'Garde-fou',
    motif: 'Doublon',
    detail: '« Pistache : la folie continue », repris par 14 sites',
  },
  {
    par: 'Garde-fou',
    motif: 'Hors sujet',
    detail: '« matcha » employé pour une couleur de peinture',
  },
  {
    par: 'Juge',
    motif: 'Buzz',
    detail: 'Bonbon lyophilisé : un pic de vues, aucune adoption en rayon',
  },
  {
    par: 'Juge',
    motif: 'Buzz',
    detail:
      'Café nuage glacé : un pic en deux semaines, porté par une seule vidéo',
  },
];

// ---------- Le labo du futur : retiré (retours de Flora, 30/11) ----------
export interface Dossier {
  tendance: string;
  horizon: string;
  impact: { titre: string; texte: string }[];
  ingredients: string[];
}
export const DOSSIERS: Dossier[] = [];
export interface Concept {
  id: string;
  hote: string;
  invite: string;
  nom: string;
  pourquoi: string;
  ingredients: string[];
}
export const CONCEPTS: Concept[] = [];
export const conceptsDe = (hote: string) =>
  CONCEPTS.filter((c) => c.hote === hote);

export const tendance = (id: string): Tendance => {
  const t = TENDANCES.find((x) => x.id === id);
  if (!t) throw new Error(`Tendance inconnue : ${id}`);
  return t;
};
export const dossier = (id: string): Dossier | undefined =>
  DOSSIERS.find((d) => d.tendance === id);
export const produit = (id: string): Produit => {
  const p = PRODUITS.find((x) => x.id === id);
  if (!p) throw new Error(`Produit inconnu : ${id}`);
  return p;
};
