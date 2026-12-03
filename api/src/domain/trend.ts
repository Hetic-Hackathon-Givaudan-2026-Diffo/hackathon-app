// Couche domaine : les tendances du pipeline Data (ADR 0008), sans Express ni PostgreSQL.

export type TrendVerdict = 'durable' | 'a-confirmer' | 'buzz';

export type TrendPhase = 'emergence' | 'croissance' | 'maturite' | 'declin';

/** Le chargement du pipeline d'où viennent les tendances. */
export interface PipelineRun {
  /** Date du calcul, au format AAAA-MM-JJ. */
  computedOn: string;
  aiModel: string;
  origin: 'pipeline' | 'essai';
  /** Ce qui est réel et ce qui est simulé, à afficher tel quel. */
  mention: string;
}

export interface TrendSummary {
  id: string;
  name: string;
  verdict: TrendVerdict;
  /** De 0 à 1. */
  confidence: number;
  phase: TrendPhase;
  /** De -1 (buzz) à +1 (durable). */
  score: number;
}

/** Le vote d'une source, avec sa raison chiffrée. */
export interface TrendSignal {
  source: string;
  label: string;
  family: 'attention' | 'content';
  /** -1, 0 ou +1. */
  value: number;
  weight: number;
  effectiveWeight: number;
  confidence: number;
  reason: string;
}

export interface Evidence {
  title: string;
  source: string;
  /** Au format AAAA-MM-JJ. */
  date: string;
  /** De 0 à 100. */
  reliability: number;
  status: 'Retenu' | 'À confirmer';
  url: string | null;
  excerpt: string | null;
}

export interface Curve {
  /** Mois au format AAAA-MM. */
  measured: { month: string; value: number }[];
  forecast: { month: string; value: number; low: number; high: number }[];
}

export interface Trend extends TrendSummary {
  signals: TrendSignal[];
  whatWouldChange: string[];
  sources: string[];
  evidence: Evidence[];
  curve: Curve | null;
}

const TREND_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function isValidTrendId(id: string): boolean {
  return TREND_ID_PATTERN.test(id);
}

/** Du score le plus haut au plus bas, puis par nom. */
export function compareTrends(a: TrendSummary, b: TrendSummary): number {
  return b.score - a.score || a.name.localeCompare(b.name, 'fr');
}
