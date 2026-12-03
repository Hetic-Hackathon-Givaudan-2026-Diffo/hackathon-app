// Applique dans l'ordre les migrations SQL de db/migrations/ qui ne l'ont pas encore été (ADR 0008).
// Chacune tourne dans sa propre transaction et n'est notée dans schema_migrations que si elle a réussi.
// Lancé au démarrage, avant le chargement du pipeline : `npm run migrate -w api` en dev.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

// En dev, la configuration vient de api/.env ; en production, de l'hébergeur
try {
  process.loadEnvFile();
} catch {
  // Pas de .env : on garde l'environnement tel quel
}

const MIGRATIONS_DIR = path.resolve(
  process.env.MIGRATIONS_DIR ?? '../db/migrations',
);
// Verrou consultatif : deux instances qui démarrent ensemble ne migrent pas en même temps
const LOCK_KEY = 8_008_001;

async function migrate(): Promise<void> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((file) => file.endsWith('.sql'))
      .sort();
    const { rows } = await client.query<{ name: string }>(
      'SELECT name FROM schema_migrations',
    );
    const applied = new Set(rows.map((row) => row.name));
    const pending = files.filter((file) => !applied.has(file));

    if (pending.length === 0) {
      console.log(
        `Migrations : rien à appliquer (${files.length} déjà appliquée(s))`,
      );
      return;
    }

    for (const file of pending) {
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [
          file,
        ]);
        await client.query('COMMIT');
        console.log(`Migration appliquée : ${file}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(
          `migration ${file} annulée, la base est inchangée : ${(error as Error).message}`,
          { cause: error },
        );
      }
    }
  } finally {
    await client
      .query('SELECT pg_advisory_unlock($1)', [LOCK_KEY])
      .catch(() => undefined);
    await client.end();
  }
}

migrate().catch((error: unknown) => {
  console.error(
    'Migrations en échec :',
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
