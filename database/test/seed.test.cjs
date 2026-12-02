const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');
const { seedDatabase, readFacilities, facilityIds } = require('../seed.cjs');
function database(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(join(__dirname, '../schema.sql'), 'utf8'));
  db.exec(readFileSync(join(__dirname, '../indexes.sql'), 'utf8'));
  return db;
}
test('T12 dataset seeds exact categories, 14 facilities and two identities without verification claims', t => {
  const db = database(t);
  assert.deepEqual(seedDatabase(db), { categoriesInserted: 3, usersInserted: 2, facilitiesInserted: 14, facilitiesSkipped: 0 });
  for (const source of readFacilities()) {
    const row = db.prepare('SELECT f.*, c.icon_key FROM FACILITY f JOIN CATEGORY c USING(category_id) WHERE facility_id=?').get(facilityIds[source.id]);
    for (const key of ['name','building','floor','latitude','longitude','opening_hours','status']) assert.equal(row[key], source[key]);
    assert.equal(row.icon_key, source.category);
    assert.equal(row.last_verified_at, null);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM "USER"').get().n, 2);
  assert.equal(db.prepare('SELECT count(*) n FROM ISSUE_REPORT').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM ADMIN_REVIEW_LOG').get().n, 0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
});
test('repeat run preserves admin edits and resolves existing category IDs', t => {
  const db = database(t);
  db.exec("INSERT INTO CATEGORY VALUES (42, 'Toilet', 'toilet')");
  seedDatabase(db);
  db.exec("UPDATE FACILITY SET status='maintenance', latitude=3.1, last_verified_at='2026-12-02T00:00:00Z' WHERE facility_id=1001");
  assert.deepEqual(seedDatabase(db), { categoriesInserted: 0, usersInserted: 0, facilitiesInserted: 0, facilitiesSkipped: 14 });
  const row = db.prepare('SELECT * FROM FACILITY WHERE facility_id=1001').get();
  assert.equal(row.category_id, 42);
  assert.equal(row.status, 'maintenance');
  assert.equal(row.latitude, 3.1);
  assert.equal(row.last_verified_at, '2026-12-02T00:00:00Z');
});
test('invalid input is rejected before writes', t => {
  const db = database(t);
  for (const change of [{ category: 'unknown' }, { latitude: null }, { status: 'Operational' }, { id: 'unknown' }, { name: '' }]) {
    const rows = readFacilities(); Object.assign(rows[0], change);
    assert.throws(() => seedDatabase(db, rows));
  }
  const rows = readFacilities(); rows.push(rows[0]);
  assert.throws(() => seedDatabase(db, rows), /duplicate/);
  assert.equal(db.prepare('SELECT count(*) n FROM CATEGORY').get().n, 0);
});
test('identity role conflict rolls back without promoting an existing user', t => {
  const db = database(t);
  db.exec(`INSERT INTO "USER" VALUES ('seed-test-admin', 'user')`);
  assert.throws(() => seedDatabase(db), /role conflict/);
  assert.equal(db.prepare('SELECT count(*) n FROM CATEGORY').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM "USER"').get().n, 1);
});
test('late facility collision rolls back earlier inserts', t => {
  const db = database(t);
  db.exec(`INSERT INTO CATEGORY VALUES (40, 'Other', 'other');
    INSERT INTO FACILITY (facility_id, category_id, name, latitude, longitude, status)
    VALUES (1014, 40, 'Unrelated facility', 0, 0, 'operational')`);
  assert.throws(() => seedDatabase(db), /Facility ID conflict/);
  assert.equal(db.prepare('SELECT count(*) n FROM FACILITY').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM CATEGORY').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM "USER"').get().n, 0);
});
test('CLI initializes a fresh file from any cwd and can run twice', t => {
  const dir = mkdtempSync(join(tmpdir(), 'facilimap-seed-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (let i=0; i<2; i++) {
    const run = spawnSync(process.execPath, [join(__dirname, '../seed.cjs'), join(dir, 'test.db')], { cwd: dir, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
  }
  const db = new DatabaseSync(join(dir, 'test.db'));
  try { assert.equal(db.prepare('SELECT count(*) n FROM FACILITY').get().n, 14); }
  finally { db.close(); }
});
