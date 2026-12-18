import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

async function fixture(t, available = true) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  db.exec(`INSERT INTO CATEGORY VALUES (2,'Water Dispenser','water_dispenser');
    INSERT INTO FACILITY (facility_id,category_id,name,latitude,longitude,status)
    VALUES (1001,2,'Test water',3.12,101.65,'operational'),(1002,2,'Other water',3.13,101.66,'inactive');
    INSERT INTO USER VALUES ('test-user','user'),('test-admin','admin');`);
  const server = createApp(loadConfig({}), available ? { database: db } : {}).listen(0,'127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const get = async (suffix = '/1001') => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/facilities${suffix}`);
    return { status: response.status, body: await response.json() };
  };
  return { db, get };
}

test('detail preserves all list fields and nulls, and returns an object with zero reports', async t => {
  const { db, get } = await fixture(t);
  const detail = await get();
  assert.equal(detail.status, 200);
  const { report_count, ...fields } = detail.body;
  assert.equal(report_count, 0);
  assert.deepEqual(fields, (await get('')).body[0]);
  assert.equal(fields.last_verified_at, null);
  assert.equal(fields.opening_hours, null);
  assert.equal(fields.building, null);
  db.exec("UPDATE FACILITY SET last_verified_at='2026-12-01T10:00:00Z', opening_hours='08:00-18:00', status='maintenance' WHERE facility_id=1001");
  const updated = (await get()).body;
  assert.equal(updated.last_verified_at, '2026-12-01T10:00:00Z');
  assert.equal(updated.opening_hours, '08:00-18:00');
  assert.equal(updated.status, 'maintenance');
  assert.equal((await get('/1002')).body.status, 'inactive');
});

test('report count includes every status only for this facility, without counting review events', async t => {
  const { db, get } = await fixture(t);
  const insert = db.prepare(`INSERT INTO ISSUE_REPORT
    (reporter_user_id,facility_id,description,reported_lat,reported_lng,status,photo_ref)
    VALUES ('test-user',?,'Private report',3,101,?,'private/photo.jpg')`);
  for (const status of ['pending','in_review','resolved','rejected']) insert.run(1001,status);
  insert.run(1002,'pending'); insert.run(null,'pending');
  db.exec(`INSERT INTO ADMIN_REVIEW_LOG (report_id,admin_user_id,previous_status,new_status)
    VALUES (1,'test-admin','pending','in_review'),(1,'test-admin','in_review','resolved');`);
  const detail = (await get()).body;
  assert.equal(detail.report_count,4);
  assert.equal((await get('/1002')).body.report_count,1);
  const { report_count, ...fields } = detail;
  assert.deepEqual(fields,(await get('')).body[0]);
  assert.ok(!JSON.stringify(detail).includes('Private report'));
  assert.ok(!JSON.stringify(detail).includes('test-user'));
  assert.ok(!JSON.stringify(detail).includes('private/photo.jpg'));
  insert.run(1001,'pending');
  assert.equal((await get()).body.report_count,5);
});

test('invalid IDs and unsupported queries return 400; missing valid ID returns 404', async t => {
  const { get } = await fixture(t);
  for (const id of ['0','-1','1.5','1e3','001001','abc','9007199254740992',"1001 OR 1=1",' 1001']) {
    const result = await get('/'+encodeURIComponent(id));
    assert.equal(result.status,400,id);
    assert.equal(typeof result.body.error,'string');
  }
  assert.equal((await get('/1001?q=a')).status,400);
  const missing = await get('/999999');
  assert.equal(missing.status,404);
  assert.deepEqual(missing.body,{error:'Facility not found'});
});

test('detail handles unavailable and broken databases without exposing SQL', async t => {
  const unavailable = await fixture(t,false);
  assert.equal((await unavailable.get()).status,503);
  const { db, get } = await fixture(t);
  db.exec('DROP TABLE ADMIN_REVIEW_LOG; DROP TABLE ISSUE_REPORT;');
  const result = await get();
  assert.equal(result.status,500);
  assert.deepEqual(result.body,{error:'Internal server error'});
});
