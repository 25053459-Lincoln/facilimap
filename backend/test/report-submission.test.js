import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase, openWriteDatabase } from '../src/database.js';
import { hashReporterToken, MAX_REPORT_PHOTO_BYTES } from '../src/report-media.js';

async function fixture(t, { env = {}, writable = true } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'facilimap-t32-'));
  const dbFile = path.join(dir, 'test.db');
  const media = path.join(dir, 'photos');
  execFileSync(process.execPath, [fileURLToPath(new URL('../../database/seed.cjs', import.meta.url)), dbFile]);
  const database = openDatabase(dbFile);
  const writer = writable ? openWriteDatabase(dbFile) : null;
  const app = createApp(loadConfig({ PHOTO_DIR: media, ...env }), { database, writeDatabase: writer });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    writer?.close(); database.close(); rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const token = randomUUID();
  const post = (body, { reporter = token, headers = {}, url = '/api/reports' } = {}) => fetch(base + url, {
    method: 'POST', headers: { ...(reporter ? { 'X-Reporter-Token': reporter } : {}), ...headers,
      ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  return { base, token, post, writer, media };
}

const payload = { facility_id: 1012, description: 'Tap is broken', latitude: 3.12835,
  longitude: 101.650219, pdpa_consent: true };

test('JSON report stores only token hash, submitted pin, pending status and updates facility count', async t => {
  const f = await fixture(t);
  const response = await f.post(payload);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const result = await response.json();
  assert.equal(result.report_id, 1);
  assert.equal(result.status, 'pending');
  assert.equal(result.has_photo, false);
  assert.equal(result.reported_lat, payload.latitude);
  assert.equal(result.reported_lng, payload.longitude);
  assert.ok(!JSON.stringify(result).includes(f.token));
  const record = f.writer.prepare('SELECT * FROM ISSUE_REPORT WHERE report_id=1').get();
  assert.equal(record.reporter_user_id, null);
  assert.equal(record.reporter_token_hash, hashReporterToken(f.token));
  assert.equal(record.photo_ref, null);
  assert.equal(record.facility_id, 1012);
  assert.equal((await (await fetch(`${f.base}/api/facilities/1012`)).json()).report_count, 1);
  assert.deepEqual(f.writer.prepare('PRAGMA foreign_key_check').all(), []);
});

test('multipart JPEG is private, EXIF-free and readable only by owner or admin', async t => {
  const f = await fixture(t, { env: { ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: 'test-admin-password-123', JWT_SECRET: 'a'.repeat(40), ADMIN_USER_ID: 'seed-test-admin' } });
  const jpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#3388cc' } })
    .jpeg().withExif({ IFD0: { Copyright: 'private' } }).toBuffer();
  const form = new FormData();
  for (const [key, value] of Object.entries(payload)) form.append(key, String(value));
  form.append('photo', new Blob([jpeg], { type: 'image/jpeg' }), 'evidence.jpg');
  const response = await f.post(form);
  assert.equal(response.status, 201);
  const report = await response.json();
  assert.equal(report.has_photo, true);
  const stored = f.writer.prepare('SELECT photo_ref FROM ISSUE_REPORT WHERE report_id=?').get(report.report_id).photo_ref;
  assert.match(stored, /^[0-9a-f-]+\.jpg$/);
  const photoUrl = `${f.base}/api/reports/${report.report_id}/photo`;
  const owner = await fetch(photoUrl, { headers: { 'X-Reporter-Token': f.token } });
  assert.equal(owner.status, 200);
  assert.equal(owner.headers.get('cache-control'), 'private, no-store');
  assert.equal(owner.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await sharp(Buffer.from(await owner.arrayBuffer())).metadata()).exif, undefined);
  assert.equal((await fetch(photoUrl, { headers: { 'X-Reporter-Token': randomUUID() } })).status, 404);
  const login = await fetch(`${f.base}/api/admin/login`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.test', password: 'test-admin-password-123' }) });
  const jwt = (await login.json()).access_token;
  assert.equal((await fetch(photoUrl, { headers: { Authorization: `Bearer ${jwt}` } })).status, 200);
});

test('general report requires custom_location, accepts new coordinate names, validates fields and consent', async t => {
  const f = await fixture(t);
  const general = { ...payload, facility_id: null, custom_location: 'FCSIT Block B Level 2',
    reported_lat: 3.13, reported_lng: 101.65 };
  delete general.latitude; delete general.longitude;
  const ok = await f.post(general);
  assert.equal(ok.status, 201);
  assert.equal((await ok.json()).custom_location, general.custom_location);
  for (const changes of [
    { facility_id: null }, { facility_id: 999999 }, { latitude: 91 },
    { longitude: '101.1' }, { pdpa_consent: false }, { description: ' ' },
    { description: 'a'.repeat(1001) }, { photo_ref: '../secret' },
    { reporter_user_id: 'seed-test-user' }, { reported_lat: 3.1 },
  ]) {
    const response = await f.post({ ...payload, ...changes }, { reporter: randomUUID() });
    assert.equal(response.status, 400, JSON.stringify(changes).slice(0, 100));
  }
  assert.equal(f.writer.prepare('SELECT count(*) n FROM ISSUE_REPORT').get().n, 1);
});

test('bad tokens return 401; malformed images and failed DB writes leave no photos', async t => {
  const f = await fixture(t);
  for (const reporter of [null, 'invalid', '00000000-0000-0000-0000-000000000000']) {
    assert.equal((await f.post(payload, { reporter })).status, 401);
  }
  const form = new FormData();
  for (const [key, value] of Object.entries(payload)) form.append(key, String(value));
  form.append('photo', new Blob([Buffer.from('<svg/>')], { type: 'image/png' }), 'bad.png');
  assert.equal((await f.post(form)).status, 415);
  const large = new FormData();
  for (const [key, value] of Object.entries(payload)) large.append(key, String(value));
  large.append('photo', new Blob([Buffer.alloc(MAX_REPORT_PHOTO_BYTES + 1)], { type: 'image/png' }), 'bad.png');
  assert.equal((await f.post(large)).status, 413);
  const jpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
  const invalidFacility = new FormData();
  for (const [key, value] of Object.entries({ ...payload, facility_id: 999999 })) invalidFacility.append(key, String(value));
  invalidFacility.append('photo', new Blob([jpeg], { type: 'image/jpeg' }), 'ok.jpg');
  assert.equal((await f.post(invalidFacility)).status, 400);
  assert.deepEqual(readdirSync(f.media), []);
  assert.equal(f.writer.prepare('SELECT count(*) n FROM ISSUE_REPORT').get().n, 0);
  assert.equal((await f.post(payload, { url: '/api/reports?x=1' })).status, 400);
});

test('independent token and IP ceilings include malformed attempts and ignore forged forwarded IPs', async t => {
  const f = await fixture(t);
  for (let i = 0; i < 10; i++) assert.equal((await f.post(payload)).status, 201);
  const limited = await f.post(payload);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  const rotating = await f.post(payload, { reporter: randomUUID() });
  assert.equal(rotating.status, 201);
  for (let i = 0; i < 18; i++) {
    const response = await f.post(payload, { reporter: 'broken', headers: { 'X-Forwarded-For': `198.51.100.${i}` } });
    assert.equal(response.status, 401);
  }
  assert.equal((await f.post(payload, { reporter: randomUUID(), headers: { 'X-Forwarded-For': '203.0.113.10' } })).status, 429);
  assert.equal(f.writer.prepare('SELECT count(*) n FROM ISSUE_REPORT').get().n, 11);
});

test('trusted proxy list is explicit and malformed configuration is rejected', async t => {
  for (const value of ['true', '1', '0.0.0.0/0', 'garbage']) {
    assert.throws(() => loadConfig({ TRUSTED_PROXY_IPS: value }), /TRUSTED_PROXY_IPS/);
  }
  const f = await fixture(t, { env: { TRUSTED_PROXY_IPS: '127.0.0.1/32' } });
  const response = await f.post(payload, { headers: { 'X-Forwarded-For': '203.0.113.25' } });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).report_id, 1);
});

test('unsupported content type and unavailable writer do not create reports', async t => {
  const f = await fixture(t);
  const text = await fetch(`${f.base}/api/reports`, { method: 'POST',
    headers: { 'X-Reporter-Token': f.token, 'Content-Type': 'text/plain' }, body: 'report' });
  assert.equal(text.status, 415);
  const noWriter = await fixture(t, { writable: false });
  assert.equal((await noWriter.post(payload)).status, 503);
  assert.equal(f.writer.prepare('SELECT count(*) n FROM ISSUE_REPORT').get().n, 0);
});
