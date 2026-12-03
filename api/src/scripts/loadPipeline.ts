// Charge les résultats du pipeline Data dans PostgreSQL (ADR 0008).
// Les trois JSON de PIPELINE_DIR sont le contrat avec la Data : ils sont lus tels quels, jamais modifiés.
// - Même contenu que le dernier chargement (hash SHA-256) : rien n'est fait, et le log le dit.
// - Sinon, en UNE transaction : les tables de données sont vidées, tout est inséré, puis la ligne pipeline_runs.
//   En cas d'erreur : ROLLBACK, la base garde le chargement précédent.
// Lancé au démarrage, après les migrations : `npm run load-pipeline -w api` en dev.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

// En dev, la configuration vient de api/.env ; en production, de l'hébergeur
try {
  process.loadEnvFile();
} catch {
  // Pas de .env : on garde l'environnement tel quel
}

// Le modèle d'IA qui a rédigé les textes, et la date du calcul : les mêmes valeurs que CACHE_IA dans
// web/src/combinee/FenetreProduit.tsx (réponses figées dans cache/opportunities/, ADR 0007).
// À changer ensemble si le pipeline est relancé avec un autre modèle ou à une autre date.
const AI_MODEL = 'qwen3:8b';
const COMPUTED_ON = '2026-12-02';

const PIPELINE_DIR = path.resolve(
  process.env.PIPELINE_DIR ?? '../web/src/donnees/pipeline',
);
const FILES = ['tendances.json', 'produits.json', 'coulisses.json'] as const;
// Le même verrou que les migrations : un chargement n'en croise pas un autre
const LOCK_KEY = 8_008_001;

// ---------- Le contrat (noms de champs de la Data) ----------

interface RawEvidence {
  titre: string;
  source: string;
  date: string;
  fiabilite: number;
  statut: string;
  lien?: string;
  extrait?: string;
}
interface RawCurve {
  mois: string[];
  mesure: number[];
  prevu: number[];
  bas: number[];
  haut: number[];
}
interface RawSignal {
  source: string;
  libelle: string;
  famille: string;
  valeur: number;
  poids: number;
  poidsEffectif: number;
  confiance: number;
  raison: string;
}
interface RawTrend {
  id: string;
  nom: string;
  embleme: Record<string, unknown>;
  couleur: string;
  verdict: string;
  confiance: number;
  phase: string;
  score: number;
  pourquoi: RawSignal[];
  ceQuiFeraitChanger?: string[];
  preuves: RawEvidence[];
  courbe?: RawCurve | null;
  sources?: string[];
}
interface RawFlavor {
  code: string;
  nom: string;
  couleur: string;
  catalogue: boolean;
}
interface RawProduct {
  id: string;
  nom: string;
  labo: string;
  sousCategorie: string;
  emplacement: string;
  tendances: string[];
  aromes: RawFlavor[];
  ingredients: string[];
  differenciation: string;
  concurrence: unknown[];
  criteres: number[];
  elan: number;
  delai: string;
  preuves: RawEvidence[];
  actions: string[];
  courbe?: RawCurve | null;
  redigeParIA?: boolean;
  notesCriteres?: string[];
}
interface RawBackstage {
  origine: string;
  mention: string;
  etapes: unknown[];
  sources: unknown[];
  chiffres: Record<string, unknown>;
}

// ---------- Validation des champs obligatoires, avant toute écriture ----------

type Kind = 'string' | 'number' | 'boolean' | 'array' | 'object';

function isKind(value: unknown, kind: Kind): boolean {
  if (kind === 'array') return Array.isArray(value);
  if (kind === 'object')
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  if (kind === 'number')
    return typeof value === 'number' && Number.isFinite(value);
  if (kind === 'string') return typeof value === 'string' && value !== '';
  return typeof value === kind;
}

class Checker {
  readonly errors: string[] = [];

  /** Le champ doit exister et avoir le bon type (une chaîne vide compte comme absente). */
  field(item: unknown, key: string, kind: Kind, where: string): void {
    const value = (item as Record<string, unknown> | null)?.[key];
    if (!isKind(value, kind))
      this.errors.push(
        `${where} : champ « ${key} » absent ou pas de type ${kind}`,
      );
  }

  /** Le champ peut manquer, mais s'il est là, il doit avoir le bon type. */
  optional(item: unknown, key: string, kind: Kind, where: string): void {
    const value = (item as Record<string, unknown> | null)?.[key];
    if (value !== undefined && value !== null && !isKind(value, kind))
      this.errors.push(`${where} : champ « ${key} » pas de type ${kind}`);
  }

  rule(ok: boolean, message: string): void {
    if (!ok) this.errors.push(message);
  }
}

function checkEvidence(c: Checker, list: unknown, where: string): void {
  if (!Array.isArray(list)) return;
  list.forEach((e, i) => {
    const w = `${where}, preuve ${i + 1}`;
    c.field(e, 'titre', 'string', w);
    c.field(e, 'source', 'string', w);
    c.field(e, 'date', 'string', w);
    c.field(e, 'fiabilite', 'number', w);
    c.field(e, 'statut', 'string', w);
    c.optional(e, 'lien', 'string', w);
    c.optional(e, 'extrait', 'string', w);
  });
}

function checkCurve(c: Checker, curve: unknown, where: string): void {
  if (curve === undefined || curve === null) return;
  const w = `${where}, courbe`;
  for (const key of ['mois', 'mesure', 'prevu', 'bas', 'haut'])
    c.field(curve, key, 'array', w);
  const k = curve as RawCurve;
  if (![k.mois, k.mesure, k.prevu, k.bas, k.haut].every(Array.isArray)) return;
  c.rule(
    k.mois.length === k.mesure.length && k.mois.length > 0,
    `${w} : autant de mois que de mesures attendus`,
  );
  c.rule(
    k.prevu.length === k.bas.length && k.prevu.length === k.haut.length,
    `${w} : prévu, bas et haut doivent avoir la même longueur`,
  );
  c.rule(
    k.mois.every((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m)),
    `${w} : mois au format AAAA-MM attendus`,
  );
}

function validate(
  trends: unknown,
  products: unknown,
  backstage: unknown,
): { trends: RawTrend[]; products: RawProduct[]; backstage: RawBackstage } {
  const c = new Checker();
  c.rule(Array.isArray(trends), 'tendances.json : une liste est attendue');
  c.rule(Array.isArray(products), 'produits.json : une liste est attendue');
  c.rule(isKind(backstage, 'object'), 'coulisses.json : un objet est attendu');
  if (c.errors.length) throw new Error(c.errors.join('\n'));

  const trendIds = new Set<string>();
  (trends as unknown[]).forEach((t, i) => {
    const w = `tendances.json, tendance ${i + 1} (${(t as RawTrend)?.id ?? '?'})`;
    for (const [key, kind] of [
      ['id', 'string'],
      ['nom', 'string'],
      ['embleme', 'object'],
      ['couleur', 'string'],
      ['verdict', 'string'],
      ['confiance', 'number'],
      ['phase', 'string'],
      ['score', 'number'],
      ['pourquoi', 'array'],
      ['preuves', 'array'],
    ] as const)
      c.field(t, key, kind, w);
    c.optional(t, 'ceQuiFeraitChanger', 'array', w);
    c.optional(t, 'sources', 'array', w);
    const trend = t as RawTrend;
    c.rule(!trendIds.has(trend?.id), `${w} : id en double`);
    trendIds.add(trend?.id);
    if (Array.isArray(trend?.pourquoi))
      trend.pourquoi.forEach((s, j) => {
        const ws = `${w}, signal ${j + 1}`;
        for (const key of ['source', 'libelle', 'famille', 'raison'])
          c.field(s, key, 'string', ws);
        for (const key of ['valeur', 'poids', 'poidsEffectif', 'confiance'])
          c.field(s, key, 'number', ws);
      });
    checkEvidence(c, trend?.preuves, w);
    checkCurve(c, trend?.courbe, w);
  });

  const productIds = new Set<string>();
  const flavorNames = new Map<string, string>();
  (products as unknown[]).forEach((p, i) => {
    const w = `produits.json, produit ${i + 1} (${(p as RawProduct)?.id ?? '?'})`;
    for (const [key, kind] of [
      ['id', 'string'],
      ['nom', 'string'],
      ['labo', 'string'],
      ['sousCategorie', 'string'],
      ['emplacement', 'string'],
      ['tendances', 'array'],
      ['aromes', 'array'],
      ['ingredients', 'array'],
      ['differenciation', 'string'],
      ['concurrence', 'array'],
      ['criteres', 'array'],
      ['elan', 'number'],
      ['delai', 'string'],
      ['preuves', 'array'],
      ['actions', 'array'],
    ] as const)
      c.field(p, key, kind, w);
    c.optional(p, 'redigeParIA', 'boolean', w);
    c.optional(p, 'notesCriteres', 'array', w);
    const product = p as RawProduct;
    c.rule(!productIds.has(product?.id), `${w} : id en double`);
    productIds.add(product?.id);
    if (Array.isArray(product?.criteres))
      c.rule(
        product.criteres.length === 4 &&
          product.criteres.every(
            (v) => Number.isInteger(v) && v >= 0 && v <= 100,
          ),
        `${w} : 4 critères entiers de 0 à 100 attendus`,
      );
    if (Array.isArray(product?.tendances))
      product.tendances.forEach((id) =>
        c.rule(trendIds.has(id), `${w} : tendance inconnue « ${id} »`),
      );
    if (Array.isArray(product?.aromes))
      product.aromes.forEach((a, j) => {
        const wa = `${w}, arôme ${j + 1}`;
        for (const key of ['code', 'nom', 'couleur'])
          c.field(a, key, 'string', wa);
        c.field(a, 'catalogue', 'boolean', wa);
        const known = flavorNames.get(a?.code);
        c.rule(
          known === undefined || known === a?.nom,
          `${wa} : le code ${a?.code} porte deux noms différents`,
        );
        if (a?.code) flavorNames.set(a.code, a.nom);
      });
    checkEvidence(c, product?.preuves, w);
    checkCurve(c, product?.courbe, w);
  });

  for (const [key, kind] of [
    ['origine', 'string'],
    ['mention', 'string'],
    ['etapes', 'array'],
    ['sources', 'array'],
    ['chiffres', 'object'],
  ] as const)
    c.field(backstage, key, kind, 'coulisses.json');

  if (c.errors.length)
    throw new Error(
      `${c.errors.length} problème(s) dans les JSON du pipeline :\n- ${c.errors.join('\n- ')}`,
    );
  return {
    trends: trends as RawTrend[],
    products: products as RawProduct[],
    backstage: backstage as RawBackstage,
  };
}

// ---------- Écriture ----------

/** « 2026-11 » décalé de k mois, en date du premier du mois : « 2026-12-01 », puis « 2027-01-01 ». */
function monthDate(yearMonth: string, k = 0): string {
  const [year, month] = yearMonth.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + k, 1)).toISOString().slice(0, 10);
}

type Owner = { trendId: string } | { productId: string };
const ownerIds = (owner: Owner) =>
  'trendId' in owner ? [owner.trendId, null] : [null, owner.productId];

async function insertEvidence(
  client: pg.ClientBase,
  owner: Owner,
  list: RawEvidence[],
): Promise<void> {
  for (const [position, e] of list.entries()) {
    await client.query(
      `INSERT INTO evidence (trend_id, product_id, position, title, source, observed_on,
                             reliability, status, url, excerpt)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        ...ownerIds(owner),
        position,
        e.titre,
        e.source,
        e.date,
        e.fiabilite,
        e.statut,
        e.lien ?? null,
        e.extrait ?? null,
      ],
    );
  }
}

async function insertCurve(
  client: pg.ClientBase,
  owner: Owner,
  curve: RawCurve | null | undefined,
): Promise<void> {
  if (!curve) return;
  for (const [i, month] of curve.mois.entries()) {
    await client.query(
      `INSERT INTO curve_points (trend_id, product_id, month, measured)
       VALUES ($1, $2, $3, $4)`,
      [...ownerIds(owner), monthDate(month), curve.mesure[i]],
    );
  }
  const last = curve.mois[curve.mois.length - 1];
  for (const [k, forecast] of curve.prevu.entries()) {
    await client.query(
      `INSERT INTO curve_points (trend_id, product_id, month, forecast, low, high)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        ...ownerIds(owner),
        monthDate(last, k + 1),
        forecast,
        curve.bas[k],
        curve.haut[k],
      ],
    );
  }
}

async function loadPipeline(): Promise<void> {
  const contents = await Promise.all(
    FILES.map((file) => readFile(path.join(PIPELINE_DIR, file), 'utf8')),
  );
  // Le hash couvre les trois fichiers, chacun précédé de son nom
  const hash = createHash('sha256');
  FILES.forEach((file, i) => hash.update(`${file}\n${contents[i]}\n`));
  const contentHash = hash.digest('hex');

  const parse = (i: number): unknown => {
    try {
      return JSON.parse(contents[i]);
    } catch (error) {
      throw new Error(`${FILES[i]} n'est pas un JSON valide`, {
        cause: error,
      });
    }
  };
  const data = validate(parse(0), parse(1), parse(2));

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN');
    try {
      // Le verrou d'abord, puis la comparaison : deux instances qui démarrent ensemble ne chargent qu'une fois
      await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
      const latest = await client.query<{ content_hash: string }>(
        'SELECT content_hash FROM pipeline_runs ORDER BY id DESC LIMIT 1',
      );
      if (latest.rows[0]?.content_hash === contentHash) {
        await client.query('COMMIT');
        console.log(
          `Pipeline : déjà chargé (hash ${contentHash.slice(0, 12)}), rien à faire`,
        );
        return;
      }

      // Vide les tables de données ; les tables liées suivent (CASCADE). pipeline_runs garde l'historique.
      await client.query('TRUNCATE trends, products, flavors CASCADE');
      // Un ancien chargement du même contenu (retour à un calcul précédent) laisse la place au nouveau
      await client.query('DELETE FROM pipeline_runs WHERE content_hash = $1', [
        contentHash,
      ]);
      const run = await client.query<{ id: string }>(
        `INSERT INTO pipeline_runs (content_hash, origin, ai_model, computed_on, mention,
                                    steps, sources, stats)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          contentHash,
          data.backstage.origine,
          AI_MODEL,
          COMPUTED_ON,
          data.backstage.mention,
          JSON.stringify(data.backstage.etapes),
          JSON.stringify(data.backstage.sources),
          JSON.stringify(data.backstage.chiffres),
        ],
      );
      const runId = run.rows[0].id;

      for (const t of data.trends) {
        await client.query(
          `INSERT INTO trends (id, run_id, name, verdict, confidence, phase, score, color,
                               emblem, what_would_change, source_names)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            t.id,
            runId,
            t.nom,
            t.verdict,
            t.confiance,
            t.phase,
            t.score,
            t.couleur,
            JSON.stringify(t.embleme),
            t.ceQuiFeraitChanger ?? [],
            t.sources ?? [],
          ],
        );
        for (const [position, s] of t.pourquoi.entries()) {
          await client.query(
            `INSERT INTO trend_signals (trend_id, position, source, label, family, value,
                                        weight, effective_weight, confidence, reason)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              t.id,
              position,
              s.source,
              s.libelle,
              s.famille,
              s.valeur,
              s.poids,
              s.poidsEffectif,
              s.confiance,
              s.raison,
            ],
          );
        }
        await insertEvidence(client, { trendId: t.id }, t.preuves);
        await insertCurve(client, { trendId: t.id }, t.courbe);
      }

      for (const p of data.products) {
        await client.query(
          `INSERT INTO products (id, run_id, name, lab, subcategory, placement, differentiation,
                                 criteria, momentum, time_to_market, ai_written, criteria_notes,
                                 actions, ingredients, competition)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            p.id,
            runId,
            p.nom,
            p.labo,
            p.sousCategorie,
            p.emplacement,
            p.differenciation,
            p.criteres,
            p.elan,
            p.delai,
            p.redigeParIA ?? false,
            p.notesCriteres ?? [],
            p.actions,
            p.ingredients,
            JSON.stringify(p.concurrence),
          ],
        );
        for (const [position, trendId] of p.tendances.entries()) {
          await client.query(
            'INSERT INTO product_trends (product_id, trend_id, position) VALUES ($1, $2, $3)',
            [p.id, trendId, position],
          );
        }
        for (const [position, a] of p.aromes.entries()) {
          await client.query(
            `INSERT INTO flavors (code, name, color, in_catalogue)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (code) DO NOTHING`,
            [a.code, a.nom, a.couleur, a.catalogue],
          );
          await client.query(
            'INSERT INTO product_flavors (product_id, flavor_code, position) VALUES ($1, $2, $3)',
            [p.id, a.code, position],
          );
        }
        await insertEvidence(client, { productId: p.id }, p.preuves);
        await insertCurve(client, { productId: p.id }, p.courbe);
      }

      await client.query('COMMIT');
      console.log(
        `Pipeline chargé (hash ${contentHash.slice(0, 12)}) : ${data.trends.length} tendances, ${data.products.length} produits`,
      );
    } catch (error) {
      await client.query('ROLLBACK');
      throw new Error(
        `chargement annulé, la base garde le chargement précédent : ${(error as Error).message}`,
        { cause: error },
      );
    }
  } finally {
    await client.end();
  }
}

loadPipeline().catch((error: unknown) => {
  console.error(
    'Chargement du pipeline en échec :',
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
