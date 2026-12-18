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
  db.exec(`PRAGMA foreign_keys=ON;
    INSERT INTO USER VALUES ('admin','admin');
    INSERT INTO ISSUE_REPORT (report_id,reporter_token_hash,custom_location,description,
      reported_lat,reported_lng,status)
      VALUES (1,'${'a'.repeat(64)}','FCSIT','Broken tap',3.1,101.6,'pending');`);
  const app = createApp(loadConfig({ ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: 'test-admin-password-123', JWT_SECRET: 'a'.repeat(40), ADMIN_USER_ID: 'admin' }),
  { database: db, writeDatabase: db });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(base + '/api/admin/login', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.test', password: 'test-admin-password-123' }) });
  assert.equal(login.status, 200);
  const token = (await login.json()).access_token;
  const patch = (status, { id = '1', auth = token, body = { status }, query = '' } = {}) =>
    fetch(`${base}/api/admin/reports/${id}/status${query}`, { method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      body: JSON.stringify(body) });
  return { db, patch, base, token };
}

test('Submitted to Verified to Resolved records JWT actor and ordered history', async t => {
  const f = await fixture(t);
  const first = await f.patch('Verified');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.equal((await first.json()).status, 'in_review');
  const second = await f.patch('resolved');
  assert.equal(second.status, 200);
  const result = await second.json();
  assert.equal(result.status, 'resolved');
  assert.deepEqual(result.review_logs.map(row => [row.admin_user_id, row.previous_status, row.new_status]),
    [['admin', 'pending', 'in_review'], ['admin', 'in_review', 'resolved']]);
  assert.ok(result.review_logs.every(row => row.reviewed_at));
  const queue = await fetch(f.base + '/api/admin/reports',
    { headers: { Authorization: `Bearer ${f.token}` } });
  assert.deepEqual((await queue.json())[0].review_logs, result.review_logs);
});

test('invalid transitions return 409 without changing status or history', async t => {
  const f = await fixture(t);
  for (const status of ['resolved', 'pending']) assert.equal((await f.patch(status)).status, 409);
  assert.equal((await f.patch('rejected')).status, 200);
  for (const status of ['in_review', 'resolved', 'rejected']) {
    assert.equal((await f.patch(status)).status, 409);
  }
  assert.equal(f.db.prepare('SELECT status FROM ISSUE_REPORT WHERE report_id=1').get().status, 'rejected');
  assert.equal(f.db.prepare('SELECT count(*) n FROM ADMIN_REVIEW_LOG').get().n, 1);
});

test('auth, validation, missing report and failed log insert are safe', async t => {
  const f = await fixture(t);
  assert.equal((await f.patch('in_review', { auth: null })).status, 401);
  assert.equal((await f.patch('in_review', { id: '00' })).status, 400);
  assert.equal((await f.patch('in_review', { id: '99' })).status, 404);
  assert.equal((await f.patch('in_review', { query: '?x=1' })).status, 400);
  assert.equal((await f.patch('invalid')).status, 400);
  assert.equal((await f.patch('in_review', { body: { status: 'in_review', admin_user_id: 'admin' } })).status, 400);
  f.db.exec(`CREATE TRIGGER reject_review BEFORE INSERT ON ADMIN_REVIEW_LOG
    BEGIN SELECT RAISE(FAIL, 'injected failure'); END;`);
  assert.equal((await f.patch('in_review')).status, 500);
  assert.equal(f.db.prepare('SELECT status FROM ISSUE_REPORT WHERE report_id=1').get().status, 'pending');
  assert.equal(f.db.prepare('SELECT count(*) n FROM ADMIN_REVIEW_LOG').get().n, 0);
});
