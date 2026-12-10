import express from 'express';
import cors from 'cors';
import { createAdminAuth } from './auth.js';
import { createFacility, parseNewFacility } from './admin-facilities.js';
import { errorHandler, HttpError, notFound } from './errors.js';
import { listCategories } from './categories.js';
import { getFacilityById, listFacilities, parseFacilityFilters } from './facilities.js';

export function createApp(config, { database, writeDatabase } = {}) {
  const app = express();
  const auth = createAdminAuth(config, database);
  app.locals.requireAdmin = auth.requireAdmin;
  app.set('trust proxy', false);
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  app.use(cors({
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Reporter-Token'],
    exposedHeaders: ['Retry-After'],
    origin(origin, callback) {
      callback(null, origin === config.corsOrigin);
    },
  }));
  // Login throttling runs before its JSON parser, including malformed attempts.
  app.use('/api/admin', auth.router);
  app.post('/api/admin/facilities', auth.requireAdmin, express.json({ limit: '100kb' }), (req, res) => {
    if (!writeDatabase || !database) throw new HttpError(503, 'Database unavailable');
    if (!req.is('application/json')) throw new HttpError(415, 'Use application/json');
    if (Object.keys(req.query).length) throw new HttpError(400, 'This endpoint does not accept query parameters');
    const input = parseNewFacility(req.body);
    const facility = createFacility(writeDatabase, input);
    res.location(`/api/facilities/${facility.facility_id}`).status(201).json(facility);
  });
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

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
