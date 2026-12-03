// Couche application : la liste des tendances du dernier chargement du pipeline Data.
import {
  compareTrends,
  type PipelineRun,
  type TrendSummary,
} from '../domain/trend.js';

/** Port de lecture de la liste, implémenté dans infrastructure/. */
export interface TrendCatalog {
  /** Le dernier chargement, ou null si aucun résultat n'est chargé. */
  latestRun(): Promise<PipelineRun | null>;
  list(): Promise<TrendSummary[]>;
}

export type TrendListResult =
  | { ok: true; run: PipelineRun; trends: TrendSummary[] }
  | { ok: false; reason: 'not-loaded' };

export async function listTrends(
  catalog: TrendCatalog,
): Promise<TrendListResult> {
  const run = await catalog.latestRun();
  if (!run) return { ok: false, reason: 'not-loaded' };

  const trends = await catalog.list();
  return { ok: true, run, trends: [...trends].sort(compareTrends) };
}
