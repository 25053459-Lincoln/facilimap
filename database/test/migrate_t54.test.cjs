const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { migrateReportSchema } = require('../migrate_t54.cjs');

const schema = readFileSync(path.join(__dirname, '../schema.sql'), 'utf8');
const legacyReport = `CREATE TABLE ISSUE_REPORT (
    report_id INTEGER PRIMARY KEY,
    reporter_user_id TEXT NOT NULL REFERENCES "USER"(user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    facility_id INTEGER REFERENCES FACILITY(facility_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    description TEXT NOT NULL CHECK (length(trim(description)) > 0),
    latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    photo_ref TEXT,
    status TEXT NOT NULL CHECK (status IN ('pending', 'in_review', 'resolved', 'rejected')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);`;

function legacy(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(schema.replace(/CREATE TABLE ISSUE_REPORT \([\s\S]*?\n\);/, legacyReport));
  db.exec(`INSERT INTO USER VALUES ('reporter','user'), ('admin','admin');
    INSERT INTO CATEGORY VALUES (1,'Toilet','toilet');
    INSERT INTO FACILITY (facility_id, category_id, name, latitude, longitude, status)
      VALUES (1,1,'Test',3.12,101.65,'operational');
    INSERT INTO ISSUE_REPORT (report_id, reporter_user_id, facility_id, description,
      latitude, longitude, photo_ref, status, created_at)
      VALUES (77,'reporter',1,'Tap issue',3.21,101.78,'legacy.jpg','resolved','2026-11-01T00:00:00Z');
    INSERT INTO ADMIN_REVIEW_LOG (review_id, report_id, admin_user_id, previous_status, new_status)
      VALUES (55,77,'admin','pending','resolved');`);
  return db;
}

test('rebuild preserves report IDs, photos, coordinates, statuses and review history', t => {
  const db = legacy(t);
  assert.equal(migrateReportSchema(db), true);
  const row = db.prepare('SELECT * FROM ISSUE_REPORT WHERE report_id=77').get();
  assert.equal(row.reporter_user_id, 'reporter');
  assert.equal(row.reporter_token_hash, null);
  assert.equal(row.custom_location, null);
  assert.equal(row.reported_lat, 3.21);
  assert.equal(row.reported_lng, 101.78);
  assert.equal(row.photo_ref, 'legacy.jpg');
  assert.equal(row.status, 'resolved');
  assert.equal(row.created_at, '2026-11-01T00:00:00Z');
  assert.equal(db.prepare('SELECT report_id FROM ADMIN_REVIEW_LOG WHERE review_id=55').get().report_id, 77);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='index' AND name='idx_report_token_created'").get().n, 1);
  assert.equal(migrateReportSchema(db), false);
  db.prepare(`INSERT INTO ISSUE_REPORT
    (reporter_token_hash, description, reported_lat, reported_lng, status)
    VALUES (?, 'New report', 3.13, 101.65, 'pending')`).run('a'.repeat(64));
  assert.equal(db.prepare('SELECT count(*) n FROM ISSUE_REPORT').get().n, 2);
});

test('bad existing references abort and keep the original table and rows', t => {
  const db = legacy(t);
  db.exec(`PRAGMA foreign_keys=OFF;
    INSERT INTO ADMIN_REVIEW_LOG (report_id,admin_user_id,previous_status,new_status)
      VALUES (999,'admin','pending','resolved');
    PRAGMA foreign_keys=ON;`);
  assert.throws(() => migrateReportSchema(db), /foreign-key check failed/);
  assert.equal(db.prepare('SELECT latitude FROM ISSUE_REPORT WHERE report_id=77').get().latitude, 3.21);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='ISSUE_REPORT_t54'").get().n, 0);
});
