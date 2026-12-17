const { DatabaseSync } = require('node:sqlite');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');

const tableDefinition = readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
  .match(/CREATE TABLE ISSUE_REPORT \([\s\S]*?\n\);/);
if (!tableDefinition) throw new Error('Missing ISSUE_REPORT definition');
const reportIndexes = readFileSync(path.join(__dirname, 'indexes.sql'), 'utf8')
  .split('\n').filter(line => /^CREATE INDEX .* ON ISSUE_REPORT\(/.test(line));

function migrateReportSchema(db) {
  if (db.isTransaction) throw new Error('T54 migration must start outside a transaction');
  const columns = db.prepare('PRAGMA table_info(ISSUE_REPORT)').all();
  const names = new Set(columns.map(column => column.name));
  if (['reporter_token_hash', 'custom_location', 'reported_lat', 'reported_lng'].every(name => names.has(name))) {
    db.exec('PRAGMA foreign_keys = ON');
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Existing database has broken foreign keys');
    return false;
  }
  const old = ['report_id', 'reporter_user_id', 'facility_id', 'description', 'latitude',
    'longitude', 'photo_ref', 'status', 'created_at'];
  if (columns.length !== old.length || !old.every(name => names.has(name))) {
    throw new Error('Unknown ISSUE_REPORT schema; migration stopped without changes');
  }
  // SQLite cannot change the FK mode within a transaction. Keep the existing
  // review log while replacing the parent table, then validate every FK link.
  db.exec('PRAGMA foreign_keys = OFF');
  if (db.prepare('PRAGMA foreign_keys').get().foreign_keys !== 0) throw new Error('Cannot disable foreign keys');
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(tableDefinition[0].replace('CREATE TABLE ISSUE_REPORT (', 'CREATE TABLE ISSUE_REPORT_t54 ('));
      db.exec(`INSERT INTO ISSUE_REPORT_t54
        (report_id, reporter_user_id, reporter_token_hash, facility_id, custom_location,
         description, reported_lat, reported_lng, photo_ref, status, created_at)
        SELECT report_id, reporter_user_id, NULL, facility_id, NULL,
               description, latitude, longitude, photo_ref, status, created_at
        FROM ISSUE_REPORT`);
      db.exec('DROP TABLE ISSUE_REPORT');
      db.exec('ALTER TABLE ISSUE_REPORT_t54 RENAME TO ISSUE_REPORT');
      for (const statement of reportIndexes) db.exec(statement);
      if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('T54 foreign-key check failed');
      if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('T54 integrity check failed');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
    if (db.prepare('PRAGMA foreign_keys').get().foreign_keys !== 1) throw new Error('Cannot re-enable foreign keys');
  }
  return true;
}

if (require.main === module) {
  const filename = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'facilimap.db');
  if (process.argv.length > 3 || !existsSync(filename)) {
    console.error('Usage: node database/migrate_t54.cjs [existing-database-file]');
    process.exitCode = 1;
  } else {
    const db = new DatabaseSync(filename);
    try {
      console.log(migrateReportSchema(db) ? `T54 migration complete: ${filename}` : `T54 schema already present: ${filename}`);
    } catch (error) {
      console.error(`T54 migration failed: ${error.message}`);
      process.exitCode = 1;
    } finally { db.close(); }
  }
}

module.exports = { migrateReportSchema };
