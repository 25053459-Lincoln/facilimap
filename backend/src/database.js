import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';

// T14 reads the seeded database; it never creates or seeds a file implicitly.
export function openDatabase(filename) {
  const db = new DatabaseSync(filename, { readOnly: true });
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    db.prepare(`SELECT f.facility_id, f.category_id, f.name, f.building, f.floor,
      f.latitude, f.longitude, f.opening_hours, f.status, f.last_verified_at,
      c.name, c.icon_key FROM FACILITY f JOIN CATEGORY c USING(category_id) LIMIT 0`).all();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

// T22 writes through a separate connection; the public read connection stays read-only.
export function openWriteDatabase(filename) {
  if (!existsSync(filename)) throw new Error('Seeded database does not exist.');
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    db.prepare('SELECT facility_id FROM FACILITY LIMIT 0').all();
    db.prepare('SELECT category_id FROM CATEGORY LIMIT 0').all();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
