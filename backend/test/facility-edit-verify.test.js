import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase, openWriteDatabase } from '../src/database.js';

const password = randomBytes(20).toString('hex');
const env = { ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD: password,
  JWT_SECRET: randomBytes(32).toString('hex'), ADMIN_USER_ID: 'seed-test-admin' };
const payload = { category_id: 2, name: 'Block C water point', building: 'Block C',
  floor: 'Level 2', latitude: 3.12, longitude: 101.65,
  opening_hours: '08:00–18:00', status: 'maintenance' };

async function fixture(t, { writer = true } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'facilimap-t23-'));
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
  const request = (route, { method = 'GET', body, auth = token, contentType } = {}) => fetch(base + route, {
    method,
    headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      ...(contentType ? { 'Content-Type': contentType } : {}) },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
  const edit = (id, value = payload, overrides = {}) => request(`/api/admin/facilities/${id}`,
    { method: 'PUT', contentType: 'application/json', body: value, ...overrides });
  const verify = (id, overrides = {}) => request(`/api/admin/facilities/${id}/verify`,
    { method: 'POST', ...overrides });
  return { database, writeDatabase, base, request, edit, verify, token };
}

test('PUT replaces editable fields, preserves verification and returns current public detail', async t => {
  const f = await fixture(t);
  const verified = await f.verify(1012);
  assert.equal(verified.status, 200);
  assert.equal(verified.headers.get('cache-control'), 'no-store');
  const initial = await verified.json();
  assert.match(initial.last_verified_at, /^\d{4}-\d{2}-\d{2}T.*Z$/);
  assert.equal(initial.last_verified_by, 'seed-test-admin');
  assert.equal(f.writeDatabase.prepare('SELECT last_verified_by FROM FACILITY WHERE facility_id=1012').get().last_verified_by,
    'seed-test-admin');
  const changed = await f.edit(1012, payload);
  assert.equal(changed.status, 200);
  const detail = await changed.json();
  assert.equal(detail.name, payload.name);
  assert.equal(detail.category_id, 2);
  assert.equal(detail.status, 'maintenance');
  assert.equal(detail.last_verified_at, initial.last_verified_at);
  assert.equal(Object.hasOwn(detail, 'last_verified_by'), false); // Public detail contract remains private.
  assert.deepEqual(await (await f.request('/api/facilities/1012', { auth: null })).json(), detail);
  const list = await (await f.request('/api/facilities?category=2&status=maintenance')).json();
  assert.ok(list.some(row => row.facility_id === 1012));
  const cleared = await f.edit(1012, { category_id: 3, name: 'Renamed', latitude: 0,
    longitude: 0, status: 'inactive' });
  assert.equal(cleared.status, 200);
  assert.equal((await cleared.json()).building, null);
  assert.equal(f.writeDatabase.prepare('SELECT last_verified_at,last_verified_by FROM FACILITY WHERE facility_id=1012').get().last_verified_at,
    initial.last_verified_at);
  assert.equal(f.writeDatabase.prepare('SELECT last_verified_by FROM FACILITY WHERE facility_id=1012').get().last_verified_by,
    'seed-test-admin');
  assert.deepEqual(f.writeDatabase.prepare('PRAGMA foreign_key_check').all(), []);
});

test('verify uses JWT actor and server time; refuses user input and missing facilities', async t => {
  const f = await fixture(t);
  assert.equal((await f.verify(999999)).status, 404);
  assert.equal((await f.verify('bad')).status, 400);
  for (const body of [{ last_verified_at: '2000-01-01' }, { user_id: 'seed-test-user' }, [], null]) {
    const res = await f.verify(1012, { body, contentType: 'application/json' });
    assert.equal(res.status, 400);
  }
  assert.equal((await f.verify(1012, { body: 'admin=other', contentType: 'text/plain' })).status, 415);
  assert.equal((await f.verify(1012, { body: '{oops', contentType: 'application/json' })).status, 400);
  assert.equal(f.writeDatabase.prepare('SELECT last_verified_at FROM FACILITY WHERE facility_id=1012').get().last_verified_at, null);
  const success = await f.verify(1012, { body: {}, contentType: 'application/json' });
  assert.equal(success.status, 200);
  const result = await success.json();
  assert.equal(result.last_verified_by, 'seed-test-admin');
  assert.ok(Math.abs(Date.now() - Date.parse(result.last_verified_at)) < 10000);
  assert.equal((await (await f.request('/api/facilities/1012', { auth: null })).json()).last_verified_at,
    result.last_verified_at);
});

test('both routes require a live admin token before any modification', async t => {
  const f = await fixture(t);
  assert.equal((await f.edit(1012, payload, { auth: null })).status, 401);
  assert.equal((await f.verify(1012, { auth: null })).status, 401);
  assert.equal((await f.edit(1012, payload, { auth: 'garbage' })).status, 401);
  const secondLogin = await f.request('/api/admin/login', { method: 'POST', auth: null,
    contentType: 'application/json', body: { email: env.ADMIN_EMAIL, password } });
  assert.equal(secondLogin.status, 200);
  const secondToken = (await secondLogin.json()).access_token;
  f.writeDatabase.exec("UPDATE USER SET role='user' WHERE user_id='seed-test-admin'");
  assert.equal((await f.edit(1012)).status, 403);
  assert.equal((await f.verify(1012, { auth: secondToken })).status, 403);
  assert.equal((await f.verify(1012)).status, 401); // The rejected session was revoked.
  assert.equal(f.writeDatabase.prepare('SELECT last_verified_at FROM FACILITY WHERE facility_id=1012').get().last_verified_at, null);
  assert.notEqual(f.writeDatabase.prepare('SELECT name FROM FACILITY WHERE facility_id=1012').get().name, payload.name);
});

test('bad PUT inputs and IDs do not mutate seeded data', async t => {
  const f = await fixture(t);
  for (const id of ['0', '01', 'abc', '9007199254740992']) {
    assert.equal((await f.edit(id)).status, 400);
    assert.equal((await f.verify(id)).status, 400);
  }
  assert.equal((await f.edit(999999)).status, 404);
  for (const value of [{ ...payload, category_id: 999 }, { ...payload, latitude: 91 },
    { ...payload, last_verified_at: '2026-12-09T00:00:00Z' },
    { ...payload, last_verified_by: 'seed-test-admin' }, { ...payload, facility_id: 1012 },
    { ...payload, name: '' }, { ...payload, status: 'broken' },
    { name: 'patch' }, []]) {
    const res = await f.edit(1012, value);
    assert.equal(res.status, 400, JSON.stringify(value));
    assert.deepEqual(Object.keys(await res.json()), ['error']);
  }
  for (const route of ['/api/admin/facilities/1012?x=1', '/api/admin/facilities/1012/verify?x=1']) {
    assert.equal((await f.request(route, { method: route.includes('verify') ? 'POST' : 'PUT',
      body: {}, contentType: 'application/json' })).status, 400);
  }
  assert.equal((await f.edit(1012, '{broken')).status, 400);
  assert.equal((await f.edit(1012, 'x'.repeat(110000))).status, 413);
  assert.equal((await f.edit(1012, 'a=b', { contentType: 'text/plain' })).status, 415);
  assert.notEqual(f.writeDatabase.prepare('SELECT name FROM FACILITY WHERE facility_id=1012').get().name, payload.name);
});

test('failed post-write lookup rolls back PUT and verification', async t => {
  const f = await fixture(t);
  const original = f.writeDatabase.prepare('SELECT name,last_verified_at FROM FACILITY WHERE facility_id=1012').get();
  f.writeDatabase.exec('DROP TABLE ISSUE_REPORT');
  for (const res of [await f.edit(1012), await f.verify(1012)]) {
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'Internal server error' });
  }
  assert.deepEqual(f.writeDatabase.prepare('SELECT name,last_verified_at FROM FACILITY WHERE facility_id=1012').get(), original);
});

test('existing T13 database gains verifier column without losing rows or timestamps', t => {
  const folder = mkdtempSync(path.join(tmpdir(), 'facilimap-legacy-t23-'));
  const filename = path.join(folder, 'old.db');
  const schema = readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8');
  const old = new DatabaseSync(filename);
  old.exec(schema.replace(/,\s*last_verified_by TEXT REFERENCES "USER"\(user_id\) ON DELETE RESTRICT ON UPDATE RESTRICT/, ''));
  old.exec("INSERT INTO CATEGORY (category_id,name,icon_key) VALUES (2,'Water Dispenser','water_dispenser');");
  old.exec("INSERT INTO USER (user_id,role) VALUES ('seed-test-admin','admin');");
  old.exec("INSERT INTO FACILITY (facility_id,category_id,name,latitude,longitude,status,last_verified_at) VALUES (1012,2,'Existing',3,101,'operational','2026-12-08T12:00:00Z');");
  old.close();
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (let i = 0; i < 2; i++) {
    const db = openWriteDatabase(filename);
    assert.deepEqual({ ...db.prepare('SELECT name,last_verified_at,last_verified_by FROM FACILITY WHERE facility_id=1012').get() },
      { name: 'Existing', last_verified_at: '2026-12-08T12:00:00Z', last_verified_by: null });
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    assert.throws(() => db.exec("UPDATE FACILITY SET last_verified_by='missing' WHERE facility_id=1012"), /FOREIGN KEY/);
    db.close();
  }
});

test('missing writer fails with JSON 503', async t => {
  const f = await fixture(t, { writer: false });
  assert.equal((await f.edit(1012)).status, 503);
  assert.equal((await f.verify(1012)).status, 503);
});
