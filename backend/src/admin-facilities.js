import { HttpError } from './errors.js';
import { getFacilityById } from './facilities.js';

const fields = ['category_id', 'name', 'building', 'floor', 'latitude', 'longitude', 'opening_hours', 'status'];
const statuses = new Set(['operational', 'maintenance', 'inactive']);

function optionalText(value, label) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > 200 || value.includes('\0')) {
    throw new HttpError(400, `${label} must be text of at most 200 characters or null`);
  }
  const trimmed = value.trim();
  if (trimmed && /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new HttpError(400, `${label} contains control characters`);
  }
  return trimmed || null;
}

export function parseNewFacility(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !fields.includes(key))) {
    throw new HttpError(400, 'Provide only supported facility fields');
  }
  const categoryId = body.category_id;
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
    throw new HttpError(400, 'category_id must be a positive integer');
  }
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 200 ||
      /[\u0000-\u001f\u007f]/.test(body.name)) {
    throw new HttpError(400, 'name must be nonempty text of at most 200 characters');
  }
  for (const [name, minimum, maximum] of [['latitude', -90, 90], ['longitude', -180, 180]]) {
    if (typeof body[name] !== 'number' || !Number.isFinite(body[name]) ||
        body[name] < minimum || body[name] > maximum) {
      throw new HttpError(400, `${name} must be a number from ${minimum} to ${maximum}`);
    }
  }
  if (!statuses.has(body.status)) {
    throw new HttpError(400, 'status must be operational, maintenance or inactive');
  }
  return {
    categoryId, name: body.name.trim(), building: optionalText(body.building, 'building'),
    floor: optionalText(body.floor, 'floor'), latitude: body.latitude,
    longitude: body.longitude, openingHours: optionalText(body.opening_hours, 'opening_hours'),
    status: body.status,
  };
}

export function createFacility(writeDatabase, input) {
  writeDatabase.exec('BEGIN IMMEDIATE');
  try {
    // Pre-check gives a useful validation error; SQLite's FK is still the final guard.
    if (!writeDatabase.prepare('SELECT 1 FROM CATEGORY WHERE category_id = ?').get(input.categoryId)) {
      throw new HttpError(400, 'category_id does not exist');
    }
    const row = writeDatabase.prepare(`INSERT INTO FACILITY
      (category_id, name, building, floor, latitude, longitude, opening_hours, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING facility_id`).get(
      input.categoryId, input.name, input.building, input.floor, input.latitude,
      input.longitude, input.openingHours, input.status,
    );
    const facility = getFacilityById(writeDatabase, Number(row.facility_id));
    if (!facility) throw new Error('New facility could not be read');
    writeDatabase.exec('COMMIT');
    return facility;
  } catch (error) {
    writeDatabase.exec('ROLLBACK');
    throw error;
  }
}
