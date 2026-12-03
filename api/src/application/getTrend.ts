// Couche application : une tendance du dernier chargement du pipeline Data.
import {
  isValidTrendId,
  type PipelineRun,
  type Trend,
} from '../domain/trend.js';

/** Port de lecture d'une tendance, implémenté dans infrastructure/. */
export interface TrendReader {
  /** Le dernier chargement, ou null si aucun résultat n'est chargé. */
  latestRun(): Promise<PipelineRun | null>;
  findById(id: string): Promise<Trend | null>;
}

export type TrendResult =
  | { ok: true; run: PipelineRun; trend: Trend }
  | { ok: false; reason: 'not-loaded' | 'not-found' };

export async function getTrend(
  reader: TrendReader,
  id: string,
): Promise<TrendResult> {
  const run = await reader.latestRun();
  if (!run) return { ok: false, reason: 'not-loaded' };
  if (!isValidTrendId(id)) return { ok: false, reason: 'not-found' };

  const trend = await reader.findById(id);
  if (!trend) return { ok: false, reason: 'not-found' };
  return { ok: true, run, trend };
}
