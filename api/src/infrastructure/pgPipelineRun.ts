// Couche infrastructure : le dernier chargement du pipeline Data (table pipeline_runs, ADR 0008).
// Le même choix que api/src/scripts/loadPipeline.ts : le dernier chargement est celui de plus grand id.
import type pg from 'pg';
import type { PipelineRun } from '../domain/trend.js';

interface RunRow {
  id: string;
  computed_on: string;
  ai_model: string;
  origin: PipelineRun['origin'];
  mention: string;
}

// to_char évite la conversion de DATE en Date JavaScript, sensible au fuseau.
const LATEST_RUN_QUERY = `
  SELECT id, to_char(computed_on, 'YYYY-MM-DD') AS computed_on,
         ai_model, origin, mention
  FROM pipeline_runs
  ORDER BY id DESC
  LIMIT 1`;

/** Le dernier chargement et son id en base, ou null si rien n'est chargé. */
export async function findLatestRun(
  db: pg.Pool,
): Promise<{ id: string; run: PipelineRun } | null> {
  const { rows } = await db.query<RunRow>(LATEST_RUN_QUERY);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    run: {
      computedOn: row.computed_on,
      aiModel: row.ai_model,
      origin: row.origin,
      mention: row.mention,
    },
  };
}
