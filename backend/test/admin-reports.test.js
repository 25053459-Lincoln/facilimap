import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

async function fixture(t) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  db.exec(`INSERT INTO USER VALUES ('seed-test-admin','admin'),('old-user','user');
    INSERT INTO CATEGORY VALUES (1,'Toilet','toilet');
    INSERT INTO FACILITY(facility_id,category_id,name,latitude,longitude,status)
      VALUES (101,1,'FCSIT Toilet',3.1,101.6,'operational');`);
  const insert = db.prepare(`INSERT INTO ISSUE_REPORT
    (report_id,reporter_user_id,reporter_token_hash,facility_id,custom_location,
     description,reported_lat,reported_lng,photo_ref,status,created_at)
    VALUES (?, ?, ?, ?, ?, ?, 3.1, 101.6, ?, ?, ?)`);
  insert.run(1, null, 'a'.repeat(64), 101, null, 'Leak', 'secret.jpg', 'pending', '2026-12-01T00:00:00Z');
  insert.run(2, null, 'b'.repeat(64), null, 'FCSIT walkway', 'Broken light', null, 'in_review', '2026-12-02T00:00:00Z');
  insert.run(3, 'old-user', null, 101, null, 'Old report', null, 'resolved', '2026-12-03T00:00:00Z');
  insert.run(4, null, 'c'.repeat(64), null, 'Stairs', 'Unsafe', null, 'rejected', '2026-12-04T00:00:00Z');
  db.prepare(`INSERT INTO ADMIN_REVIEW_LOG
    (report_id,admin_user_id,previous_status,new_status,reviewed_at)
    VALUES (2,'seed-test-admin','pending','in_review','2026-12-02T01:00:00Z')`).run();
  const config = loadConfig({ ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: 'test-admin-password-123', JWT_SECRET: 'a'.repeat(40), ADMIN_USER_ID: 'seed-test-admin' });
  const app = createApp(config, { database: db });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/admin/login`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.test', password: 'test-admin-password-123' }) });
  assert.equal(login.status, 200);
  const token = (await login.json()).access_token;
  const get = (suffix = '', bearer = token) => fetch(`${base}/api/admin/reports${suffix}`,
    { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} });
  return { get, db };
}

test('admin list includes all statuses, null facility, audit log and frontend fields without private hashes', async t => {
  const f = await fixture(t);
  const response = await f.get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const rows = await response.json();
  assert.deepEqual(rows.map(row => row.report_id), [4, 3, 2, 1]);
  assert.equal(rows[2].facility_name, null);
  assert.equal(rows[2].custom_location, 'FCSIT walkway');
  assert.equal(rows[2].review_logs[0].admin_user_id, 'seed-test-admin');
  assert.equal(rows[0].review_logs.length, 0);
  assert.equal(rows[3].facility_name, 'FCSIT Toilet');
  assert.equal(rows[3].latitude, rows[3].reported_lat);
  assert.equal(rows[3].has_photo, true);
  assert.ok(!JSON.stringify(rows).includes('secret.jpg'));
  assert.ok(!JSON.stringify(rows).includes('a'.repeat(64)));
});

test('display and canonical status filters agree; bad filters fail closed', async t => {
  const f = await fixture(t);
  for (const [filter, id] of Object.entries({ Submitted: 1, pending: 1, Verified: 2,
    in_review: 2, Resolved: 3, Rejected: 4 })) {
    const response = await f.get(`?status=${filter}`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).map(row => row.report_id), [id]);
  }
  for (const filter of ['?status=unknown', '?status=pending&status=resolved', '?q=x']) {
    assert.equal((await f.get(filter)).status, 400);
  }
  f.db.prepare('DELETE FROM ADMIN_REVIEW_LOG').run();
  f.db.prepare('DELETE FROM ISSUE_REPORT').run();
  assert.deepEqual(await (await f.get()).json(), []);
});

test('JWT admin is required and revoked roles cannot list reports', async t => {
  const f = await fixture(t);
  assert.equal((await f.get('', null)).status, 401);
  assert.equal((await f.get('', 'invalid')).status, 401);
  f.db.prepare("UPDATE USER SET role='user' WHERE user_id='seed-test-admin'").run();
  assert.equal((await f.get()).status, 403);
});
