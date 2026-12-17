import { Router, json } from 'express';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from './errors.js';
import { hashPassword, verifyPassword } from './password.js';

const issuer = 'facilimap';
const audience = 'facilimap-admin';
const tokenLifetime = 3600;
const maxSessions = 100;

export function createAdminAuth(config, database, { now = Date.now } = {}) {
  const router = Router();
  const sessions = new Map();
  const settings = config.auth;
  const passwordHash = settings && (settings.passwordHash || hashPassword(settings.password));
  const findUser = () => database.prepare('SELECT user_id, role FROM USER WHERE user_id = ?').get(settings.userId);
  if (settings && database && findUser()?.role !== 'admin') {
    throw new Error('ADMIN_USER_ID must reference an existing admin USER. Run the seed or provision the admin first.');
  }

  function available() {
    if (!settings || !database) throw new HttpError(503, 'Admin authentication unavailable');
  }

  function pruneSessions() {
    const seconds = Math.floor(now() / 1000);
    for (const [id, session] of sessions) if (session.exp <= seconds) sessions.delete(id);
  }

  // Reuse for every T22/T27/T34 admin route. Never trust a client-supplied role/user ID.
  function requireAdmin(req, res, next) {
    if (!res.getHeader('Cache-Control')) res.set('Cache-Control', 'no-store');
    try {
      available();
      pruneSessions();
      const header = req.get('Authorization') || '';
      const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header);
      if (!match || header.length > 4096) throw new HttpError(401, 'Invalid or expired access token');
      let claims;
      try {
        claims = jwt.verify(match[1], settings.jwtSecret, {
          algorithms: ['HS256'], issuer, audience, clockTimestamp: Math.floor(now() / 1000),
        });
      } catch { throw new HttpError(401, 'Invalid or expired access token'); }
      const session = sessions.get(claims.jti);
      if (!session || claims.sub !== settings.userId || session.sub !== claims.sub ||
          claims.exp !== session.exp || claims.role !== 'admin') {
        throw new HttpError(401, 'Invalid or expired access token');
      }
      const user = findUser();
      if (!user || user.role !== 'admin') {
        sessions.delete(claims.jti);
        throw new HttpError(403, 'Admin access required');
      }
      req.auth = Object.freeze({ userId: user.user_id, role: user.role, sessionId: claims.jti });
      next();
    } catch (error) {
      if (error.status === 401) res.set('WWW-Authenticate', 'Bearer');
      next(error);
    }
  }

  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Direct connections only: forwarded headers are ignored while trust proxy is false.
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    handler: (_req, _res, next) => next(new HttpError(429, 'Too many login attempts. Try again later.')),
  });

  router.post('/login', loginLimiter, json({ limit: '100kb' }), async (req, res) => {
    available();
    if (!req.is('application/json')) throw new HttpError(415, 'Use application/json');
    if (Object.keys(req.query).length || !req.body || Array.isArray(req.body) ||
        Object.keys(req.body).some(key => !['email', 'password'].includes(key)) ||
        typeof req.body.email !== 'string' || typeof req.body.password !== 'string' ||
        !req.body.email.trim() || req.body.email.length > 254 ||
        !req.body.password || Buffer.byteLength(req.body.password) > 1024) {
      throw new HttpError(400, 'Provide email and password only');
    }
    // Hash check also runs for an unknown email to avoid a fast account-existence signal.
    const validPassword = await verifyPassword(req.body.password, passwordHash);
    if (!validPassword || req.body.email.trim().toLowerCase() !== settings.email) {
      throw new HttpError(401, 'Invalid email or password');
    }
    const user = findUser();
    if (!user || user.role !== 'admin') throw new HttpError(403, 'Admin access required');
    pruneSessions();
    if (sessions.size >= maxSessions) throw new HttpError(429, 'Too many active sessions. Log out or wait for expiry.');
    const iat = Math.floor(now() / 1000);
    const jti = randomUUID();
    const accessToken = jwt.sign({ role: 'admin', iat }, settings.jwtSecret, {
      algorithm: 'HS256', issuer, audience, subject: user.user_id, jwtid: jti, expiresIn: tokenLifetime,
    });
    sessions.set(jti, { sub: user.user_id, exp: iat + tokenLifetime });
    res.json({ access_token: accessToken, token_type: 'Bearer', expires_in: tokenLifetime,
      user: { user_id: user.user_id, role: user.role } });
  });

  router.get('/me', requireAdmin, (req, res) => {
    res.json({ user: { user_id: req.auth.userId, role: req.auth.role } });
  });
  router.post('/logout', requireAdmin, (req, res) => {
    sessions.delete(req.auth.sessionId);
    res.status(204).end();
  });
  return { router, requireAdmin };
}
