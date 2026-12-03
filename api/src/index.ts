import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import path from 'node:path';
import pg from 'pg';
import { createPgTrendCatalog } from './infrastructure/pgTrendCatalog.js';
import { createPgTrendReader } from './infrastructure/pgTrendReader.js';
import { createPgTubeCatalog } from './infrastructure/pgTubeCatalog.js';
import { createPgTubeReader } from './infrastructure/pgTubeReader.js';
import { createTrendsRouter } from './routes/trends.js';
import { createTubesRouter } from './routes/tubes.js';

// En dev, la configuration vient de api/.env ; en production, de l'hébergeur
try {
  process.loadEnvFile();
} catch {
  // Pas de .env : on garde l'environnement tel quel
}

const { DATABASE_URL, STATIC_DIR } = process.env;
const PORT = Number(process.env.PORT ?? 3000);

const db = new pg.Pool({ connectionString: DATABASE_URL });
// Sans cet écouteur, une connexion inactive coupée par la base fait planter Node
db.on('error', (error) => {
  console.error('Base de données', error);
});

const app = express();
app.use(express.json());

app.get('/api/health', async (_req, res) => {
  try {
    const { rows } = await db.query('SELECT version()');
    res.json({ status: 'ok', db: rows[0].version });
  } catch (error) {
    console.error('GET /api/health', error);
    res.status(503).json({ erreur: 'La base de données ne répond pas' });
  }
});

app.use(createTubesRouter(createPgTubeReader(db), createPgTubeCatalog(db)));
app.use(createTrendsRouter(createPgTrendReader(db), createPgTrendCatalog(db)));

// Toute adresse /api inconnue suit le schéma Erreur ; les autres restent au front
app.use('/api', (req, res) => {
  res
    .status(404)
    .json({ erreur: `Route inconnue : ${req.method} ${req.originalUrl}` });
});

// En production, l'API sert aussi le front construit (voir Dockerfile).
// En dev, STATIC_DIR n'est pas défini : Vite sert le front sur le port 5173.
if (STATIC_DIR) {
  const staticDir = path.resolve(STATIC_DIR);
  app.use(express.static(staticDir));
  // Le front lit l'adresse (/tubes/:slug) : un rechargement renvoie index.html
  app.get(/^\/(?!api(?:\/|$))/, (_req, res) => {
    res.sendFile(path.join(staticDir, 'index.html'));
  });
}

/** Code HTTP 4xx porté par une erreur Express (JSON mal formé, corps trop gros). */
function clientStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' && status >= 400 && status < 500
    ? status
    : null;
}

// Toute erreur non prévue suit le schéma Erreur de openapi.yaml
app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = clientStatus(error);
  if (status !== null) {
    res.status(status).json({ erreur: 'Requête invalide' });
    return;
  }
  console.error(`${req.method} ${req.originalUrl}`, error);
  res.status(500).json({ erreur: "Erreur interne de l'API" });
});

// Sans adresse, Node écoute sur toutes les interfaces : joignable hors du conteneur
app.listen(PORT, () => console.log(`API sur http://localhost:${PORT}`));
