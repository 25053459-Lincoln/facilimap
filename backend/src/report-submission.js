import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { HttpError } from './errors.js';
import { hashReporterToken } from './report-media.js';
import { hasControlCharacters } from './input.js';

const allowedFields = new Set(['facility_id', 'custom_location', 'description',
  'latitude', 'longitude', 'reported_lat', 'reported_lng', 'pdpa_consent']);

export function reporterToken(req, _res, next) {
  const hash = hashReporterToken(req.get('X-Reporter-Token'));
  if (!hash) return next(new HttpError(401, 'Valid X-Reporter-Token required'));
  req.reporterTokenHash = hash;
  next();
}

// A token can be rotated; retain an independent IP ceiling. Both stores are
// per-process, like T25's admin login limiter.
export function createReportLimiters() {
  const options = {
    windowMs: 15 * 60 * 1000,
    standardHeaders: 'draft-8', legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    handler: (_req, _res, next) => next(new HttpError(429, 'Too many reports. Try again later.')),
  };
  return {
    byIp: rateLimit({ ...options, limit: 30,
      keyGenerator: req => ipKeyGenerator(req.ip ?? req.socket.remoteAddress),
    }),
    byToken: rateLimit({ ...options, limit: 10,
      keyGenerator: req => req.reporterTokenHash,
    }),
  };
}

function coordinate(value, name, limit, fromMultipart) {
  if (fromMultipart ? typeof value !== 'string' || !value.trim() : typeof value !== 'number') {
    throw new HttpError(400, `${name} must be a valid coordinate`);
  }
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > limit) {
    throw new HttpError(400, `${name} must be a valid coordinate`);
  }
  return number;
}

export function parseReportInput(body, { multipart = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !allowedFields.has(key))) {
    throw new HttpError(400, 'Invalid report fields');
  }
  const facility = body.facility_id;
  let facilityId = null;
  if (facility !== undefined && facility !== null && facility !== '') {
    const text = String(facility);
    facilityId = Number(text);
    if (!/^[1-9]\d*$/.test(text) || !Number.isSafeInteger(facilityId)) {
      throw new HttpError(400, 'facility_id must be a positive integer');
    }
  }
  let customLocation = null;
  if (body.custom_location !== undefined && body.custom_location !== null) {
    if (typeof body.custom_location !== 'string' ||
        hasControlCharacters(body.custom_location)) {
      throw new HttpError(400, 'Invalid custom_location');
    }
    customLocation = body.custom_location.trim() || null;
    if (customLocation && customLocation.length > 200) throw new HttpError(400, 'custom_location is too long');
  }
  if (!facilityId && !customLocation) throw new HttpError(400, 'Provide facility_id or custom_location');
  if (typeof body.description !== 'string' || !body.description.trim() ||
      body.description.trim().length > 1000 || hasControlCharacters(body.description)) {
    throw new HttpError(400, 'Description must be 1–1000 characters');
  }
  const hasLegacy = body.latitude !== undefined || body.longitude !== undefined;
  const hasNew = body.reported_lat !== undefined || body.reported_lng !== undefined;
  if (hasLegacy === hasNew) throw new HttpError(400, 'Provide one complete coordinate pair');
  const lat = coordinate(hasLegacy ? body.latitude : body.reported_lat, 'reported_lat', 90, multipart);
  const lng = coordinate(hasLegacy ? body.longitude : body.reported_lng, 'reported_lng', 180, multipart);
  if (body.pdpa_consent !== (multipart ? 'true' : true)) {
    throw new HttpError(400, 'PDPA consent is required');
  }
  return { facilityId, customLocation, description: body.description.trim(), reportedLat: lat, reportedLng: lng };
}

export function insertReport(db, input, tokenHash, photoRef) {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (input.facilityId && !db.prepare('SELECT 1 FROM FACILITY WHERE facility_id = ?').get(input.facilityId)) {
      throw new HttpError(400, 'Unknown facility_id');
    }
    const result = db.prepare(`INSERT INTO ISSUE_REPORT
      (reporter_token_hash, facility_id, custom_location, description,
       reported_lat, reported_lng, photo_ref, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`).run(tokenHash, input.facilityId,
      input.customLocation, input.description, input.reportedLat, input.reportedLng, photoRef);
    const row = db.prepare(`SELECT report_id, facility_id, custom_location, description,
      reported_lat, reported_lng, status, created_at, photo_ref IS NOT NULL AS has_photo
      FROM ISSUE_REPORT WHERE report_id = ?`).get(result.lastInsertRowid);
    if (!row) throw new Error('Inserted report not found');
    db.exec('COMMIT');
    return { ...row, has_photo: Boolean(row.has_photo) };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
