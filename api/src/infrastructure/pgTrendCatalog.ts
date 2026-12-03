// Couche infrastructure : la liste des tendances du dernier chargement du pipeline Data.
import type pg from 'pg';
import type { TrendCatalog } from '../application/listTrends.js';
import type {
  TrendPhase,
  TrendSummary,
  TrendVerdict,
} from '../domain/trend.js';
import { findLatestRun } from './pgPipelineRun.js';

interface SummaryRow {
  id: string;
  name: string;
  verdict: TrendVerdict;
  // NUMERIC arrive en texte depuis pg
  confidence: string;
  phase: TrendPhase;
  score: string;
}

// Seules les tendances du dernier chargement sont lues ; le tri est fait par le domaine.
const LIST_QUERY = `
  SELECT t.id, t.name, t.verdict, t.confidence, t.phase, t.score
  FROM trends t
  WHERE t.run_id = (SELECT max(id) FROM pipeline_runs)`;

export function createPgTrendCatalog(db: pg.Pool): TrendCatalog {
  return {
    async latestRun() {
      return (await findLatestRun(db))?.run ?? null;
    },

    async list() {
      const { rows } = await db.query<SummaryRow>(LIST_QUERY);
      return rows.map((row): TrendSummary => ({
        id: row.id,
        name: row.name,
        verdict: row.verdict,
        confidence: Number(row.confidence),
        phase: row.phase,
        score: Number(row.score),
      }));
    },
  };
}
