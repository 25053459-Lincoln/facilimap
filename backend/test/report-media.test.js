import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdtempSync, readdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase, openWriteDatabase } from '../src/database.js';
import { hashReporterToken, parseReportMultipart, readReportPhoto, removeReportPhoto,
  storeReportPhoto, MAX_REPORT_PHOTO_BYTES } from '../src/report-media.js';

const token = randomUUID();
const photo = sharp({ create: { width: 2, height: 2, channels: 3, background: '#aa3366' } });
const image = () => photo.clone().jpeg().withExif({ IFD0: { Copyright: 'private camera info' } }).toBuffer();

test('decodes magic bytes, removes EXIF, bounds size and removes failed temporary files', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'facilimap-photo-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = await image();
  const saved = await storeReportPhoto(Readable.from([input]), { mimeType: 'image/jpeg', directory: dir });
  assert.match(saved.photoRef, /^[a-f0-9-]+\.jpg$/);
  assert.equal(saved.mimeType, 'image/jpeg');
  const output = await readReportPhoto(saved.photoRef, dir);
  assert.equal((await sharp(output.bytes).metadata()).exif, undefined);
  assert.equal(readdirSync(dir).length, 1);
  await removeReportPhoto(saved.photoRef, dir);
  assert.deepEqual(readdirSync(dir), []);

  for (const [data, mimeType, status] of [
    [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/png', 415],
    [input.subarray(0, 24), 'image/jpeg', 415],
    [input, 'image/png', 415],
    [Buffer.alloc(MAX_REPORT_PHOTO_BYTES + 1, 0), 'image/png', 413],
  ]) {
    await assert.rejects(storeReportPhoto(Readable.from([data]), { mimeType, directory: dir }),
      error => error.status === status);
    assert.deepEqual(readdirSync(dir), []);
  }
  await assert.rejects(readReportPhoto('../database/schema.sql', dir), error => error.status === 404);
});

test('multipart parser provides the T32 form contract and cleans up rejected uploads', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'facilimap-multipart-'));
  const { default: express } = await import('express');
  const app = express();
  app.post('/upload', async (req, res) => {
    try {
      const result = await parseReportMultipart(req, { directory: dir });
      res.json(result);
    } catch (error) { res.status(error.status ?? 500).json({ error: error.message }); }
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); rmSync(dir, { recursive: true, force: true }); });
  const url = `http://127.0.0.1:${server.address().port}/upload`;
  const body = new FormData();
  body.append('description', 'Tap broken');
  body.append('photo', new Blob([await image()], { type: 'image/jpeg' }), 'photo.jpg');
  const response = await fetch(url, { method: 'POST', body });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.fields.description, 'Tap broken');
  assert.equal(result.photo.mimeType, 'image/jpeg');
  await removeReportPhoto(result.photo.photoRef, dir);

  const bad = new FormData();
  bad.append('photo', new Blob([Buffer.from('<svg/>')], { type: 'image/png' }), 'fake.png');
  assert.equal((await fetch(url, { method: 'POST', body: bad })).status, 415);
  assert.deepEqual(readdirSync(dir), []);
  const tooLarge = new FormData();
  tooLarge.append('photo', new Blob([Buffer.alloc(MAX_REPORT_PHOTO_BYTES + 1)], { type: 'image/png' }), 'large.png');
  assert.equal((await fetch(url, { method: 'POST', body: tooLarge })).status, 413);
  assert.deepEqual(readdirSync(dir), []);
});

test('photo endpoint permits owner or live admin and hides missing or other owners', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'facilimap-auth-media-'));
  const filename = path.join(dir, 'seeded.db');
  const media = path.join(dir, 'media');
  execFileSync(process.execPath, [fileURLToPath(new URL('../../database/seed.cjs', import.meta.url)), filename]);
  const writer = openWriteDatabase(filename);
  const stored = await storeReportPhoto(Readable.from([await image()]), { mimeType: 'image/jpeg', directory: media });
  const hash = hashReporterToken(token);
  assert.match(hash, /^[a-f0-9]{64}$/);
  writer.prepare(`INSERT INTO ISSUE_REPORT
    (facility_id, description, reported_lat, reported_lng, status, photo_ref, reporter_token_hash)
    VALUES (1012, 'Damaged tap', 3.12, 101.65, 'pending', ?, ?)`).run(stored.photoRef, hash);
  const reportId = writer.prepare('SELECT report_id FROM ISSUE_REPORT LIMIT 1').get().report_id;
  const password = randomBytes(20).toString('hex');
  const config = loadConfig({ ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD: password,
    JWT_SECRET: randomBytes(32).toString('hex'), ADMIN_USER_ID: 'seed-test-admin', PHOTO_DIR: media });
  const database = openDatabase(filename);
  const server = createApp(config, { database, writeDatabase: writer }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    database.close(); writer.close(); rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const url = `${base}/api/reports/${reportId}/photo`;
  const owner = await fetch(url, { headers: { 'X-Reporter-Token': token } });
  assert.equal(owner.status, 200);
  assert.equal(owner.headers.get('content-type'), 'image/jpeg');
  assert.equal(owner.headers.get('cache-control'), 'private, no-store');
  assert.equal(owner.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await owner.arrayBuffer()), readFileSync(path.join(media, stored.photoRef)));
  for (const other of [null, randomUUID(), 'malformed']) {
    const res = await fetch(url, { headers: other ? { 'X-Reporter-Token': other } : {} });
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  }
  assert.equal((await fetch(`${base}/api/reports/999999/photo`, { headers: { 'X-Reporter-Token': token } })).status, 404);
  assert.equal((await fetch(`${url}?x=1`, { headers: { 'X-Reporter-Token': token } })).status, 400);
  const login = await fetch(`${base}/api/admin/login`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.test', password }) });
  const jwt = (await login.json()).access_token;
  const adminPhoto = await fetch(url, { headers: { Authorization: `Bearer ${jwt}` } });
  assert.equal(adminPhoto.status, 200);
  assert.equal(adminPhoto.headers.get('cache-control'), 'private, no-store');
  assert.equal((await fetch(url, { headers: { Authorization: 'Bearer invalid', 'X-Reporter-Token': token } })).status, 401);
  writer.exec("UPDATE USER SET role='user' WHERE user_id='seed-test-admin'");
  assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${jwt}` } })).status, 403);
});

test('photo endpoint fails closed until T54 owner-hash migration is applied', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'facilimap-legacy-media-'));
  const filename = path.join(dir, 'seeded.db');
  execFileSync(process.execPath, [fileURLToPath(new URL('../../database/seed.cjs', import.meta.url)), filename]);
  const legacy = openWriteDatabase(filename);
  legacy.exec('DROP TABLE ADMIN_REVIEW_LOG; DROP TABLE ISSUE_REPORT; CREATE TABLE ISSUE_REPORT (report_id INTEGER PRIMARY KEY, photo_ref TEXT)');
  legacy.close();
  const database = openDatabase(filename);
  const server = createApp(loadConfig({ PHOTO_DIR: path.join(dir, 'media') }), { database }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); database.close(); rmSync(dir, { recursive: true, force: true }); });
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/reports/1/photo`,
    { headers: { 'X-Reporter-Token': token } });
  assert.equal(res.status, 503);
});
