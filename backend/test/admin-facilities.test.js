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

const password = randomBytes(16).toString('hex');
const env = { ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD: password,
  JWT_SECRET: randomBytes(32).toString('hex'), ADMIN_USER_ID: 'seed-test-admin' };
const draft = { category_id: 2, name: 'New water point', building: 'Block C', floor: 'Level 1',
  latitude: 3.125, longitude: 101.65, opening_hours: '08:00–18:00', status: 'maintenance' };

async function fixture(t, { auth = true, writer = true } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'facilimap-t22-'));
  const filename = path.join(folder, 'seeded.db');
  execFileSync(process.execPath, [fileURLToPath(new URL('../../database/seed.cjs', import.meta.url)), filename]);
  const database = openDatabase(filename);
  const writeDatabase = writer ? openWriteDatabase(filename) : undefined;
  const server = createApp(loadConfig(auth ? env : {}), { database, writeDatabase }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    writeDatabase?.close(); database.close(); rmSync(folder, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/admin/login`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password }) });
  const token = login.status === 200 ? (await login.json()).access_token : null;
  const post = (body, suffix = '') => fetch(`${base}/api/admin/facilities${suffix}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { database, writeDatabase, base, post, token };
}

test('admin creates facility visible in detail, filtered list and category count', async t => {
  const f = await fixture(t);
  const response = await f.post(draft);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const created = await response.json();
  assert.equal(response.headers.get('location'), `/api/facilities/${created.facility_id}`);
  assert.ok(created.facility_id > 1014);
  assert.deepEqual(created, { facility_id: created.facility_id, category_id: 2,
    category_name: 'Water Dispenser', icon_key: 'water_dispenser',
    name: draft.name, building: draft.building, floor: draft.floor, latitude: draft.latitude,
    longitude: draft.longitude, opening_hours: draft.opening_hours, status: draft.status,
    last_verified_at: null, report_count: 0 });
  assert.deepEqual(await (await fetch(f.base + response.headers.get('location'))).json(), created);
  const filtered = await (await fetch(`${f.base}/api/facilities?category=water_dispenser&status=maintenance`)).json();
  assert.ok(filtered.some(row => row.facility_id === created.facility_id));
  const categories = await (await fetch(`${f.base}/api/categories`)).json();
  assert.equal(categories.find(row => row.category_id === 2).facility_count, 7);
  assert.deepEqual(f.writeDatabase.prepare('PRAGMA foreign_key_check').all(), []);
});

test('optional fields are null and client cannot set ID or verification time', async t => {
  const f = await fixture(t);
  const created = await f.post({ category_id: 3, name: '  South toilet  ', latitude: 0,
    longitude: -180, status: 'inactive' });
  assert.equal(created.status, 201);
  const body = await created.json();
  assert.equal(body.name, 'South toilet');
  for (const key of ['building', 'floor', 'opening_hours', 'last_verified_at']) assert.equal(body[key], null);
  for (const forbidden of [{ facility_id: 9999 }, { last_verified_at: '2026-01-01' },
    { verified_by: 'seed-test-admin' }]) assert.equal((await f.post({ ...draft, ...forbidden })).status, 400);
  assert.equal(f.writeDatabase.prepare('SELECT count(*) AS n FROM FACILITY').get().n, 15);
});

test('authentication is mandatory and live role revocation prevents writes', async t => {
  const f = await fixture(t);
  const unauth = await fetch(`${f.base}/api/admin/facilities`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) });
  assert.equal(unauth.status, 401);
  f.writeDatabase.exec("UPDATE USER SET role='user' WHERE user_id='seed-test-admin'");
  assert.equal((await f.post(draft)).status, 403);
  assert.equal(f.writeDatabase.prepare('SELECT count(*) AS n FROM FACILITY').get().n, 14);
  const disabled = await fixture(t, { auth: false });
  assert.equal((await disabled.post(draft)).status, 503);
});

test('invalid fields and unknown categories fail without writing', async t => {
  const f = await fixture(t);
  const invalid = [{}, [], null, { ...draft, category_id: 999 },
    { ...draft, category_id: '2' }, { ...draft, name: '  ' },
    { ...draft, name: 'a'.repeat(201) }, { ...draft, name: 'line\nbreak' },
    { ...draft, latitude: '3.12' }, { ...draft, latitude: 91 },
    { ...draft, longitude: -181 }, { ...draft, status: 'pending' },
    { ...draft, status: undefined }, { ...draft, building: 2 },
    { ...draft, floor: 'bad\u0000text' }, { ...draft, opening_hours: 'x'.repeat(201) }];
  for (const item of invalid) {
    const res = await f.post(item);
    assert.equal(res.status, 400, JSON.stringify(item));
    assert.deepEqual(Object.keys(await res.json()), ['error']);
  }
  assert.equal(f.writeDatabase.prepare('SELECT count(*) AS n FROM FACILITY').get().n, 14);
});

test('body parsing, method and query validation use safe JSON errors', async t => {
  const f = await fixture(t);
  for (const [type, body, expected] of [
    ['application/json', '{bad', 400],
    ['application/json', JSON.stringify({ ...draft, name: 'x'.repeat(110000) }), 413],
    ['text/plain', 'name=point', 415],
  ]) {
    const res = await fetch(`${f.base}/api/admin/facilities`, { method: 'POST',
      headers: { Authorization: `Bearer ${f.token}`, 'Content-Type': type }, body });
    assert.equal(res.status, expected);
    assert.deepEqual(Object.keys(await res.json()), ['error']);
  }
  assert.equal((await f.post(draft, '?unexpected=1')).status, 400);
  assert.equal(f.writeDatabase.prepare('SELECT count(*) AS n FROM FACILITY').get().n, 14);
});

test('missing or broken writer returns sanitized errors', async t => {
  const unavailable = await fixture(t, { writer: false });
  assert.equal((await unavailable.post(draft)).status, 503);
  const f = await fixture(t);
  // INSERT succeeds, then the detail projection fails; the transaction must roll back.
  f.writeDatabase.exec('DROP TABLE ISSUE_REPORT');
  const res = await f.post(draft);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'Internal server error' });
  assert.equal(f.writeDatabase.prepare('SELECT count(*) AS n FROM FACILITY').get().n, 14);
});
