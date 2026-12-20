import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/database.js';

async function fixture(t, withDatabase = true) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  db.exec(`INSERT INTO CATEGORY VALUES (1,'Motorcycle Parking','motorcycle_parking'),
    (2,'Water Dispenser','water_dispenser'),(3,'Toilet','toilet');`);
  const source = JSON.parse(readFileSync(new URL('../../database/seed_facilities.json', import.meta.url), 'utf8'));
  const ids = { motorcycle_parking: 1, water_dispenser: 2, toilet: 3 };
  const insert = db.prepare(`INSERT INTO FACILITY
    (category_id,name,building,floor,latitude,longitude,opening_hours,status)
    VALUES (?,?,?,?,?,?,?,?)`);
  for (const row of source) insert.run(ids[row.category], row.name, row.building, row.floor, row.latitude, row.longitude, row.opening_hours, row.status);
  db.exec("UPDATE FACILITY SET status='maintenance' WHERE facility_id=1; UPDATE FACILITY SET status='inactive' WHERE facility_id=2");
  const server = createApp(loadConfig({}), withDatabase ? { database: db } : {}).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const get = async (query='') => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/facilities${query}`);
    return { status: r.status, body: await r.json() };
  };
  return { db, get };
}
test('unfiltered list matches frontend fields, stable order and nullable values', async t => {
  const { get } = await fixture(t);
  const r = await get(); assert.equal(r.status, 200); assert.equal(r.body.length, 13);
  assert.deepEqual(r.body.map(x=>x.facility_id), Array.from({length:14}, (_,i)=>i+1).filter(id=>id!==2));
  assert.deepEqual(Object.keys(r.body[0]).sort(), ['facility_id','category_id','category_name','icon_key','name','building','floor','latitude','longitude','opening_hours','status','last_verified_at'].sort());
  assert.equal(typeof r.body[0].latitude, 'number');
  assert.equal(r.body[0].last_verified_at, null); assert.equal(r.body[0].opening_hours, null);
});
test('category key/ID, status, keyword and combined filters', async t => {
  const { get } = await fixture(t);
  const key = await get('?category=water_dispenser');
  assert.equal(key.body.length, 6); assert.deepEqual(key.body, (await get('?category=2')).body);
  assert.equal((await get('?category=toilet')).body.length, 6);
  assert.equal((await get('?status=maintenance')).body.length, 1);
  assert.equal((await get('?status=inactive')).body.length, 1);
  assert.equal((await get('?status=operational')).body.length, 12);
  assert.equal((await get('?q=BLOCK%20A')).body.length, 6);
  assert.equal((await get('?q=water%20dispenser')).body.length, 6);
  assert.equal((await get('?q=Level%202&category=water_dispenser&status=operational')).body.length, 2);
  assert.equal((await get('?category=all&status=all&q=%20')).body.length, 14);
  assert.equal((await get('?category=&status=&q=')).body.length, 13);
  assert.equal((await get('?status=all')).body.length, 14);
  assert.equal((await get('?category=toilet&status=all')).body.length, 7);
  assert.equal((await get('?category=toilet')).body.length, 6);
  for (const query of ['?category=999','?q=unmatched','?category=water_dispenser&status=inactive']) {
    const r = await get(query); assert.equal(r.status, 200); assert.deepEqual(r.body, []);
  }
});
test('keywords are bound literal text, including SQL and wildcard characters', async t => {
  const { db, get } = await fixture(t);
  db.exec(`UPDATE FACILITY SET name='100%_Clean' WHERE facility_id=1`);
  assert.equal((await get('?q=%25_')).body.length, 1);
  assert.deepEqual((await get('?q='+encodeURIComponent("' OR 1=1 --"))).body, []);
  assert.equal((await get('?q='+encodeURIComponent("Women's"))).body.length, 0);
  assert.equal((await get('?q='+encodeURIComponent("Women's")+'&status=all')).body.length, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM FACILITY').get().n, 14);
});
test('bad filters return JSON 400, not SQL errors or unfiltered data', async t => {
  const { get } = await fixture(t);
  for (const q of ['?category=unknown','?category=-1','?category=1.5','?category=9007199254740992',
    '?status=Operational','?q=a&q=b','?category=1&category=2','?status=inactive&status=operational',
    '?category[]=toilet','?unknown=a','?q=%00','?q='+ 'x'.repeat(201)]) {
    const r = await get(q); assert.equal(r.status, 400, q); assert.equal(typeof r.body.error, 'string');
  }
});
test('unavailable database returns 503; unexpected SQL errors are sanitized', async t => {
  const unavailable = await fixture(t, false);
  assert.equal((await unavailable.get()).status, 503);
  const { db, get } = await fixture(t);
  db.exec('DROP TABLE FACILITY');
  const r = await get(); assert.equal(r.status, 500);
  assert.deepEqual(r.body, { error: 'Internal server error' });
});
test('database connection fails on missing/schema-less files and enforces read-only access', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'facilimap-api-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,'test.db');
  assert.throws(()=>openDatabase(file)); assert.equal(existsSync(file), false);
  const writable = new DatabaseSync(file);
  assert.throws(()=>openDatabase(file));
  writable.exec(readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  writable.close();
  const db = openDatabase(file);
  try {
    assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
    assert.throws(()=>db.exec("INSERT INTO CATEGORY VALUES(1,'Test','test')"), /readonly/);
  } finally { db.close(); }
});
