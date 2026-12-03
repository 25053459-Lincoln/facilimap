import express from 'express';
import cors from 'cors';
import { listCategories } from './categories.js';
import { getFacilityById, listFacilities, parseFacilityFilters } from './facilities.js';

export function createApp(config, { database } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  app.use(cors({
    origin(origin, callback) {
      callback(null, origin === config.corsOrigin);
    },
  }));
  app.use(express.json({ limit: '100kb' }));

  // Liveness only: this route does not check database readiness.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/facilities', (req, res) => {
    let filters;
    try { filters = parseFacilityFilters(req.query); }
    catch (error) { return res.status(400).json({ error: error.message }); }
    if (!database) return res.status(503).json({ error: 'Database unavailable' });
    return res.json(listFacilities(database, filters));
  });

  app.get('/api/facilities/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id)) {
      return res.status(400).json({ error: 'id must be a positive safe integer without leading zeros.' });
    }
    if (Object.keys(req.query).length) {
      return res.status(400).json({ error: 'This endpoint does not accept query parameters.' });
    }
    if (!database) return res.status(503).json({ error: 'Database unavailable' });
    const facility = getFacilityById(database, id);
    if (!facility) return res.status(404).json({ error: 'Facility not found' });
    return res.json(facility);
  });

  app.get('/api/categories', (req, res) => {
    if (Object.keys(req.query).length) {
      return res.status(400).json({ error: 'This endpoint does not accept query parameters.' });
    }
    if (!database) return res.status(503).json({ error: 'Database unavailable' });
    return res.json(listCategories(database));
  });

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body too large' });
    }
    return res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}
