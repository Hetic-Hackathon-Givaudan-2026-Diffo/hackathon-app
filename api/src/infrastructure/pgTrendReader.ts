// Couche infrastructure : une tendance du dernier chargement, avec ses signaux, ses preuves et sa courbe.
// Requêtes paramétrées uniquement : l'id n'est jamais concaténé au SQL.
import type pg from 'pg';
import type { TrendReader } from '../application/getTrend.js';
import type {
  Curve,
  Evidence,
  Trend,
  TrendPhase,
  TrendSignal,
  TrendVerdict,
} from '../domain/trend.js';
import { findLatestRun } from './pgPipelineRun.js';

// NUMERIC arrive en texte depuis pg
interface TrendRow {
  id: string;
  name: string;
  verdict: TrendVerdict;
  confidence: string;
  phase: TrendPhase;
  score: string;
  what_would_change: string[];
  source_names: string[];
}

interface SignalRow {
  source: string;
  label: string;
  family: TrendSignal['family'];
  value: string;
  weight: string;
  effective_weight: string;
  confidence: string;
  reason: string;
}

interface EvidenceRow {
  title: string;
  source: string;
  date: string;
  reliability: number;
  status: Evidence['status'];
  url: string | null;
  excerpt: string | null;
}

interface CurveRow {
  month: string;
  measured: string | null;
  forecast: string | null;
  low: string | null;
  high: string | null;
}

const TREND_QUERY = `
  SELECT id, name, verdict, confidence, phase, score, what_would_change, source_names
  FROM trends
  WHERE id = $1 AND run_id = (SELECT max(id) FROM pipeline_runs)`;

const SIGNALS_QUERY = `
  SELECT source, label, family, value, weight, effective_weight, confidence, reason
  FROM trend_signals
  WHERE trend_id = $1
  ORDER BY position`;

// to_char évite la conversion de DATE en Date JavaScript, sensible au fuseau.
const EVIDENCE_QUERY = `
  SELECT title, source, to_char(observed_on, 'YYYY-MM-DD') AS date,
         reliability, status, url, excerpt
  FROM evidence
  WHERE trend_id = $1
  ORDER BY position`;

const CURVE_QUERY = `
  SELECT to_char(month, 'YYYY-MM') AS month, measured, forecast, low, high
  FROM curve_points
  WHERE trend_id = $1
  ORDER BY month`;

/** Un mois est soit mesuré, soit prévu avec sa zone (contrainte de la table). */
function toCurve(rows: CurveRow[]): Curve | null {
  if (rows.length === 0) return null;
  const curve: Curve = { measured: [], forecast: [] };
  for (const row of rows) {
    if (row.measured !== null) {
      curve.measured.push({ month: row.month, value: Number(row.measured) });
    } else {
      curve.forecast.push({
        month: row.month,
        value: Number(row.forecast),
        low: Number(row.low),
        high: Number(row.high),
      });
    }
  }
  return curve;
}

export function createPgTrendReader(db: pg.Pool): TrendReader {
  return {
    async latestRun() {
      return (await findLatestRun(db))?.run ?? null;
    },

    async findById(id) {
      const { rows } = await db.query<TrendRow>(TREND_QUERY, [id]);
      const row = rows[0];
      if (!row) return null;

      const [signals, evidence, curve] = await Promise.all([
        db.query<SignalRow>(SIGNALS_QUERY, [id]),
        db.query<EvidenceRow>(EVIDENCE_QUERY, [id]),
        db.query<CurveRow>(CURVE_QUERY, [id]),
      ]);

      const trend: Trend = {
        id: row.id,
        name: row.name,
        verdict: row.verdict,
        confidence: Number(row.confidence),
        phase: row.phase,
        score: Number(row.score),
        signals: signals.rows.map((signal): TrendSignal => ({
          source: signal.source,
          label: signal.label,
          family: signal.family,
          value: Number(signal.value),
          weight: Number(signal.weight),
          effectiveWeight: Number(signal.effective_weight),
          confidence: Number(signal.confidence),
          reason: signal.reason,
        })),
        whatWouldChange: row.what_would_change,
        sources: row.source_names,
        evidence: evidence.rows.map((item): Evidence => ({
          title: item.title,
          source: item.source,
          date: item.date,
          reliability: item.reliability,
          status: item.status,
          url: item.url,
          excerpt: item.excerpt,
        })),
        curve: toCurve(curve.rows),
      };
      return trend;
    },
  };
}
