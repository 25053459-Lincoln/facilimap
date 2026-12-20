import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase, openWriteDatabase } from '../src/database.js';

const password = randomBytes(20).toString('hex');
const env = { ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD: password,
  JWT_SECRET: randomBytes(32).toString('hex'), ADMIN_USER_ID: 'seed-test-admin' };

async function fixture(t, { writer = true } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'facilimap-t24-'));
  const filename = path.join(folder, 'seeded.db');
  execFileSync(process.execPath, [fileURLToPath(new URL('../../database/seed.cjs', import.meta.url)), filename]);
  const database = openDatabase(filename);
  const writeDatabase = writer ? openWriteDatabase(filename) : undefined;
  const server = createApp(loadConfig(env), { database, writeDatabase }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    writeDatabase?.close(); database.close(); rmSync(folder, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/admin/login`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password }) });
  assert.equal(login.status, 200);
  const token = (await login.json()).access_token;
  const request = (route, { method = 'GET', auth = token, body, contentType } = {}) => fetch(base + route, {
    method,
    headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      ...(contentType ? { 'Content-Type': contentType } : {}) },
    ...(body === undefined ? {} : { body }),
  });
  const remove = (id, options) => request(`/api/admin/facilities/${id}`, { method: 'DELETE', ...options });
  return { database, writeDatabase, request, remove };
}

test('DELETE marks facility inactive, retains linked report and verification metadata, and can be repeated', async t => {
  const f = await fixture(t);
  f.writeDatabase.prepare(`INSERT INTO ISSUE_REPORT
    (reporter_user_id, facility_id, description, reported_lat, reported_lng, status)
    VALUES ('seed-test-user', 1012, 'Water dispenser issue', 3.12, 101.65, 'pending')`).run();
  const verified = await f.request('/api/admin/facilities/1012/verify', { method: 'POST' });
  assert.equal(verified.status, 200);
  const verifiedAt = (await verified.json()).last_verified_at;
  const before = f.writeDatabase.prepare('SELECT COUNT(*) AS count FROM FACILITY').get().count;

  const response = await f.remove(1012);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const detail = await response.json();
  assert.equal(detail.facility_id, 1012);
  assert.equal(detail.status, 'inactive');
  assert.equal(detail.report_count, 1);
  assert.equal(detail.last_verified_at, verifiedAt);
  assert.equal(f.writeDatabase.prepare('SELECT COUNT(*) AS count FROM FACILITY').get().count, before);
  assert.deepEqual({ ...f.writeDatabase.prepare('SELECT facility_id, last_verified_at, last_verified_by FROM FACILITY WHERE facility_id=1012').get() },
    { facility_id: 1012, last_verified_at: verifiedAt, last_verified_by: 'seed-test-admin' });
  assert.equal(f.writeDatabase.prepare('SELECT facility_id FROM ISSUE_REPORT WHERE facility_id=1012').get().facility_id, 1012);
  assert.deepEqual(f.writeDatabase.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal((await (await f.request('/api/facilities/1012', { auth: null })).json()).status, 'inactive');
  assert.equal((await (await f.request('/api/facilities?status=inactive', { auth: null })).json())
    .some(row => row.facility_id === 1012), true);
  assert.equal((await (await f.request('/api/facilities', { auth: null })).json())
    .some(row => row.facility_id === 1012), false);
  assert.equal((await (await f.request('/api/facilities?status=all', { auth: null })).json())
    .some(row => row.facility_id === 1012), true);
  assert.equal((await (await f.request('/api/categories', { auth: null })).json())
    .find(row => row.icon_key === 'water_dispenser').facility_count, 5);

  const again = await f.remove(1012);
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), detail);
});

test('DELETE requires a live admin token and rejects bad IDs, query strings and bodies', async t => {
  const f = await fixture(t);
  assert.equal((await f.remove(1012, { auth: null })).status, 401);
  assert.equal((await f.remove(1012, { auth: 'invalid' })).status, 401);
  for (const id of ['0', '01', 'abc', '9007199254740992']) {
    assert.equal((await f.remove(id)).status, 400);
  }
  assert.equal((await f.remove(999999)).status, 404);
  assert.equal((await f.request('/api/admin/facilities/1012?x=1', { method: 'DELETE' })).status, 400);
  assert.equal((await f.remove(1012, { body: '{}', contentType: 'application/json' })).status, 400);
  assert.equal((await f.remove(1012, { body: 'ignored', contentType: 'text/plain' })).status, 400);
  assert.equal(f.writeDatabase.prepare('SELECT status FROM FACILITY WHERE facility_id=1012').get().status, 'operational');
  f.writeDatabase.exec("UPDATE USER SET role='user' WHERE user_id='seed-test-admin'");
  assert.equal((await f.remove(1012)).status, 403);
  assert.equal(f.writeDatabase.prepare('SELECT status FROM FACILITY WHERE facility_id=1012').get().status, 'operational');
});

test('failed response lookup rolls back status update; missing writer gives 503', async t => {
  const f = await fixture(t);
  f.writeDatabase.exec('DROP TABLE ISSUE_REPORT');
  const failure = await f.remove(1012);
  assert.equal(failure.status, 500);
  assert.deepEqual(await failure.json(), { error: 'Internal server error' });
  assert.equal(f.writeDatabase.prepare('SELECT status FROM FACILITY WHERE facility_id=1012').get().status, 'operational');

  const noWriter = await fixture(t, { writer: false });
  assert.equal((await noWriter.remove(1012)).status, 503);
});
