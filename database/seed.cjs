const { DatabaseSync } = require('node:sqlite');
const { readFileSync, mkdirSync } = require('node:fs');
const path = require('node:path');

const categories = [
  ['Motorcycle Parking', 'motorcycle_parking'],
  ['Water Dispenser', 'water_dispenser'],
  ['Toilet', 'toilet'],
];
// Stable mapping from T12 source IDs to SQL INTEGER keys. Never renumber these.
const facilityIds = Object.freeze({
  't-a1': 1001, 't-a2': 1002, 't-a3': 1003, 't-b1': 1004,
  't-b1-central': 1005, 't-b2': 1006, 't-b3': 1007, 'w-a1': 1008,
  'mp-a-back': 1009, 'w-a2': 1010, 'w-a3': 1011, 'w-b1': 1012,
  'w-b2': 1013, 'w-b3': 1014,
});
// Stable mapping from T29 edge-state fixtures to SQL INTEGER keys (9001-9005).
const edgeFacilityIds = Object.freeze({
  't29-unverified': 9001,
  't29-maintenance': 9002,
  't29-inactive': 9003,
  't29-minimal': 9004,
  't29-report-target': 9005,
});
const allFacilityIds = Object.freeze({ ...facilityIds, ...edgeFacilityIds });
function readFacilities() {
  return JSON.parse(readFileSync(path.join(__dirname, 'seed_facilities.json'), 'utf8'));
}
function readEdgeFacilities() {
  return JSON.parse(readFileSync(path.join(__dirname, 'seed_edge_facilities.json'), 'utf8'));
}
function validate(rows, allowedIds = facilityIds) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('Facility seed must be a nonempty array.');
  const seen = new Set();
  for (const row of rows) {
    if (!row || !Object.hasOwn(allowedIds, row.id) || seen.has(row.id)) {
      throw new Error('Unknown or duplicate facility seed ID. Update the stable ID mapping for new facilities.');
    }
    seen.add(row.id);
    if (!categories.some(([, key]) => key === row.category)) throw new Error(`Unknown category for ${row.id}`);
    if (typeof row.name !== 'string' || !row.name.trim()) throw new Error(`Invalid name for ${row.id}`);
    for (const [key, limit] of [['latitude', 90], ['longitude', 180]]) {
      if (!Number.isFinite(row[key]) || Math.abs(row[key]) > limit) throw new Error(`Invalid ${key} for ${row.id}`);
    }
    for (const key of ['building', 'floor', 'opening_hours']) {
      if (row[key] !== null && typeof row[key] !== 'string') throw new Error(`Invalid ${key} for ${row.id}`);
    }
    if (!['operational', 'maintenance', 'inactive'].includes(row.status)) throw new Error(`Invalid status for ${row.id}`);
  }
}
function seedDatabase(db, rows, { includeEdge = false } = {}) {
  const allowedIds = includeEdge ? allFacilityIds : facilityIds;
  const seedRows = rows === undefined
    ? (includeEdge ? [...readFacilities(), ...readEdgeFacilities()] : readFacilities())
    : rows;
  validate(seedRows, allowedIds);
  if (db.isTransaction) throw new Error('Seed must run outside an existing transaction.');
  db.exec('PRAGMA foreign_keys = ON');
  if (db.prepare('PRAGMA foreign_keys').get().foreign_keys !== 1) throw new Error('Foreign keys must be enabled.');
  const result = { categoriesInserted: 0, usersInserted: 0, facilitiesInserted: 0, facilitiesSkipped: 0 };
  db.exec('BEGIN IMMEDIATE');
  try {
    const categoryIds = new Map();
    for (const [name, key] of categories) {
      let category = db.prepare('SELECT * FROM CATEGORY WHERE icon_key=?').get(key);
      if (category && category.name !== name) throw new Error(`Category label conflict: ${key}`);
      if (!category) {
        const inserted = db.prepare('INSERT INTO CATEGORY (name, icon_key) VALUES (?, ?)').run(name, key);
        category = { category_id: inserted.lastInsertRowid };
        result.categoriesInserted++;
      }
      categoryIds.set(key, category.category_id);
    }
    for (const [id, role] of [['seed-test-user', 'user'], ['seed-test-admin', 'admin']]) {
      const existing = db.prepare('SELECT role FROM "USER" WHERE user_id=?').get(id);
      if (existing && existing.role !== role) throw new Error(`Test identity role conflict: ${id}`);
      if (!existing) {
        db.prepare('INSERT INTO "USER" (user_id, role) VALUES (?, ?)').run(id, role);
        result.usersInserted++;
      }
    }
    const insert = db.prepare(`INSERT INTO FACILITY
      (facility_id, category_id, name, building, floor, latitude, longitude, opening_hours, status, last_verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`);
    for (const row of seedRows) {
      const id = allowedIds[row.id];
      const categoryId = categoryIds.get(row.category);
      const existing = db.prepare('SELECT name, category_id FROM FACILITY WHERE facility_id=?').get(id);
      if (existing) {
        if (existing.name !== row.name || existing.category_id !== Number(categoryId)) {
          throw new Error(`Facility ID conflict: ${row.id} -> ${id}. No records overwritten.`);
        }
        result.facilitiesSkipped++;
        continue;
      }
      insert.run(id, categoryId, row.name, row.building, row.floor, row.latitude, row.longitude, row.opening_hours, row.status);
      result.facilitiesInserted++;
    }
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Foreign-key check failed.');
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
function parseCliArgs(args) {
  let includeEdge = false;
  let dbArg;
  for (const arg of args) {
    if (arg === '--edge') {
      if (includeEdge) throw new Error('Usage: node database/seed.cjs [--edge] [database-file]');
      includeEdge = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}. Usage: node database/seed.cjs [--edge] [database-file]`);
    } else if (dbArg === undefined) {
      dbArg = arg;
    } else {
      throw new Error('Usage: node database/seed.cjs [--edge] [database-file]');
    }
  }
  return { includeEdge, dbArg };
}
function run(args) {
  const { includeEdge, dbArg } = parseCliArgs(args);
  const filename = dbArg ? path.resolve(dbArg) : path.join(__dirname, 'facilimap.db');
  const rows = includeEdge ? [...readFacilities(), ...readEdgeFacilities()] : readFacilities();
  validate(rows, includeEdge ? allFacilityIds : facilityIds);
  mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    const count = db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().n;
    if (count === 0) {
      db.exec(readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
      db.exec(readFileSync(path.join(__dirname, 'indexes.sql'), 'utf8'));
    }
    const result = seedDatabase(db, rows, { includeEdge });
    console.log(`Seed complete: ${filename}`);
    console.log(JSON.stringify(result));
    console.log('Coordinates include provisional estimates; no verification timestamps were generated.');
  } finally { db.close(); }
}
module.exports = { seedDatabase, readFacilities, readEdgeFacilities, facilityIds, edgeFacilityIds };
if (require.main === module) {
  try { run(process.argv.slice(2)); }
  catch (error) { console.error(`Seed failed: ${error.message}`); process.exitCode = 1; }
}
