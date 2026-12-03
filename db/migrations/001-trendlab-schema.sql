-- TrendLab : les résultats du pipeline Data, chargés au démarrage de l'API (ADR 0008).
-- Source : web/src/donnees/pipeline/{tendances,produits,coulisses}.json, le contrat avec la Data.
-- Appliquée par api/src/scripts/migrate.ts, dans une transaction, une seule fois (table schema_migrations).
-- Le score d'opportunité n'est pas stocké : l'API le calcule à partir des critères.
-- Les colonnes « position » gardent l'ordre des listes du contrat (première preuve, premier arôme...).

-- Un chargement des JSON : « les coulisses ». Une ligne par contenu différent (content_hash).
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  loaded_at timestamptz NOT NULL DEFAULT now(),
  content_hash text NOT NULL UNIQUE,
  origin text NOT NULL CHECK (origin IN ('pipeline', 'essai')),
  ai_model text NOT NULL,
  computed_on date NOT NULL,
  mention text NOT NULL,
  steps jsonb NOT NULL,
  sources jsonb NOT NULL,
  stats jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS trends (
  id text PRIMARY KEY,
  run_id bigint NOT NULL REFERENCES pipeline_runs (id) ON DELETE CASCADE,
  name text NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('durable', 'a-confirmer', 'buzz')),
  confidence numeric NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  phase text NOT NULL CHECK (phase IN ('emergence', 'croissance', 'maturite', 'declin')),
  score numeric NOT NULL CHECK (score BETWEEN -1 AND 1),
  color text NOT NULL,
  emblem jsonb NOT NULL,
  what_would_change text[] NOT NULL DEFAULT '{}',
  source_names text[] NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS trends_run_id_idx ON trends (run_id);

-- Une ligne par source dans « pourquoi ce verdict ».
CREATE TABLE IF NOT EXISTS trend_signals (
  trend_id text NOT NULL REFERENCES trends (id) ON DELETE CASCADE,
  position smallint NOT NULL,
  source text NOT NULL,
  label text NOT NULL,
  family text NOT NULL,
  value numeric NOT NULL,
  weight numeric NOT NULL,
  effective_weight numeric NOT NULL,
  confidence numeric NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  reason text NOT NULL,
  PRIMARY KEY (trend_id, position)
);
CREATE INDEX IF NOT EXISTS trend_signals_trend_id_idx ON trend_signals (trend_id);

CREATE TABLE IF NOT EXISTS products (
  id text PRIMARY KEY,
  run_id bigint NOT NULL REFERENCES pipeline_runs (id) ON DELETE CASCADE,
  name text NOT NULL,
  lab text NOT NULL,
  subcategory text NOT NULL,
  placement text NOT NULL CHECK (placement IN ('devant', 'fond-gauche', 'fond-droite')),
  differentiation text NOT NULL,
  -- Dans l'ordre : dynamique, diversité, crédibilité, potentiel Givaudan (sur 100)
  criteria int[] NOT NULL CHECK (
    cardinality(criteria) = 4 AND 0 <= ALL (criteria) AND 100 >= ALL (criteria)
  ),
  momentum numeric NOT NULL CHECK (momentum BETWEEN -1 AND 1),
  time_to_market text NOT NULL,
  ai_written boolean NOT NULL DEFAULT false,
  criteria_notes text[] NOT NULL DEFAULT '{}',
  actions text[] NOT NULL DEFAULT '{}',
  ingredients text[] NOT NULL DEFAULT '{}',
  -- Des objets { qui, produit, quand } dans le contrat : gardés tels quels
  competition jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS products_run_id_idx ON products (run_id);

-- Les tendances qui portent un produit (N-N).
CREATE TABLE IF NOT EXISTS product_trends (
  product_id text NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  trend_id text NOT NULL REFERENCES trends (id) ON DELETE CASCADE,
  position smallint NOT NULL,
  PRIMARY KEY (product_id, trend_id)
);
CREATE INDEX IF NOT EXISTS product_trends_product_id_idx ON product_trends (product_id);
CREATE INDEX IF NOT EXISTS product_trends_trend_id_idx ON product_trends (trend_id);

-- Le catalogue d'arômes est simulé (ADR 0007).
CREATE TABLE IF NOT EXISTS flavors (
  code text PRIMARY KEY,
  name text NOT NULL,
  color text NOT NULL,
  in_catalogue boolean NOT NULL,
  simulated boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS product_flavors (
  product_id text NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  flavor_code text NOT NULL REFERENCES flavors (code) ON DELETE CASCADE,
  position smallint NOT NULL,
  PRIMARY KEY (product_id, flavor_code)
);
CREATE INDEX IF NOT EXISTS product_flavors_product_id_idx ON product_flavors (product_id);
CREATE INDEX IF NOT EXISTS product_flavors_flavor_code_idx ON product_flavors (flavor_code);

-- Une preuve appartient à une tendance ou à un produit, jamais aux deux.
CREATE TABLE IF NOT EXISTS evidence (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trend_id text REFERENCES trends (id) ON DELETE CASCADE,
  product_id text REFERENCES products (id) ON DELETE CASCADE,
  position smallint NOT NULL,
  title text NOT NULL,
  source text NOT NULL,
  observed_on date NOT NULL,
  reliability int NOT NULL CHECK (reliability BETWEEN 0 AND 100),
  status text NOT NULL CHECK (status IN ('Retenu', 'À confirmer')),
  url text,
  excerpt text,
  CHECK ((trend_id IS NULL) <> (product_id IS NULL))
);
CREATE INDEX IF NOT EXISTS evidence_trend_id_idx ON evidence (trend_id);
CREATE INDEX IF NOT EXISTS evidence_product_id_idx ON evidence (product_id);

-- La courbe : 12 mois mesurés (measured), puis 6 mois prévus (forecast, low, high).
CREATE TABLE IF NOT EXISTS curve_points (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trend_id text REFERENCES trends (id) ON DELETE CASCADE,
  product_id text REFERENCES products (id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  measured numeric,
  forecast numeric,
  low numeric,
  high numeric,
  CHECK ((trend_id IS NULL) <> (product_id IS NULL)),
  -- Un mois est soit mesuré, soit prévu (avec sa zone)
  CHECK (
    (measured IS NOT NULL AND forecast IS NULL AND low IS NULL AND high IS NULL)
    OR (measured IS NULL AND forecast IS NOT NULL AND low IS NOT NULL AND high IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS curve_points_trend_id_idx ON curve_points (trend_id);
CREATE INDEX IF NOT EXISTS curve_points_product_id_idx ON curve_points (product_id);
CREATE UNIQUE INDEX IF NOT EXISTS curve_points_trend_month_key
  ON curve_points (trend_id, month) WHERE trend_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS curve_points_product_month_key
  ON curve_points (product_id, month) WHERE product_id IS NOT NULL;
