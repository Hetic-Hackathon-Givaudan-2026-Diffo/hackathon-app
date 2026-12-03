// Couche routes : HTTP uniquement, d'après openapi.yaml
// (GET /api/trends et GET /api/trends/{id}).
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { getTrend, type TrendReader } from '../application/getTrend.js';
import { listTrends, type TrendCatalog } from '../application/listTrends.js';

// Le texte de PipelineIndisponible dans openapi.yaml
const NOT_LOADED = 'Les résultats du pipeline Data ne sont pas chargés';

export function createTrendsRouter(
  reader: TrendReader,
  catalog: TrendCatalog,
): Router {
  const router = Router();

  router.get('/api/trends', async (_req, res) => {
    const result = await listTrends(catalog);
    if (!result.ok) {
      res.status(503).json({ erreur: NOT_LOADED });
      return;
    }

    res.json({ run: result.run, trends: result.trends });
  });

  router.get('/api/trends/:id', async (req, res) => {
    const { id } = req.params;
    const result = await getTrend(reader, id);
    if (!result.ok) {
      if (result.reason === 'not-loaded') {
        res.status(503).json({ erreur: NOT_LOADED });
      } else {
        res.status(404).json({ erreur: `Tendance introuvable : ${id}` });
      }
      return;
    }

    res.json({ ...result.trend, run: result.run });
  });

  // Toute autre erreur suit le schéma Erreur (503 dans openapi.yaml)
  router.use(
    (error: unknown, req: Request, res: Response, next: NextFunction) => {
      if (res.headersSent) {
        next(error);
        return;
      }
      console.error(`GET ${req.path}`, error);
      res.status(503).json({ erreur: 'La base de données ne répond pas' });
    },
  );

  return router;
}
