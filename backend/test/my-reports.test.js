import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase, openWriteDatabase } from '../src/database.js';

async function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'facilimap-t33-'));
  const file = path.join(dir, 'test.db');
  execFileSync(process.execPath, [fileURLToPath(new URL('../../database/seed.cjs', import.meta.url)), file]);
  const database = openDatabase(file);
  const writer = openWriteDatabase(file);
  const app = createApp(loadConfig({ PHOTO_DIR: path.join(dir, 'photos') }), { database, writeDatabase: writer });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    writer.close(); database.close(); rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const token = randomUUID();
  const mine = (reporter = token, suffix = '') => fetch(`${base}/api/reports/mine${suffix}`,
    { headers: reporter ? { 'X-Reporter-Token': reporter } : {} });
  const post = (reporter, fields) => fetch(`${base}/api/reports`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Reporter-Token': reporter },
    body: JSON.stringify({ description: 'A broken tap', facility_id: 1012,
      latitude: 3.12835, longitude: 101.650219, pdpa_consent: true, ...fields }),
  });
  return { base, token, mine, post, writer };
}

test('valid unseen token gets an empty private list; missing or malformed token gets 401', async t => {
  const f = await fixture(t);
  const empty = await f.mine();
  assert.equal(empty.status, 200);
  assert.equal(empty.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await empty.json(), []);
  for (const token of [null, 'bad', '00000000-0000-0000-0000-000000000000']) {
    const response = await f.mine(token);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
});

test('only caller reports are returned with LEFT JOIN facility name and safe tracker fields', async t => {
  const f = await fixture(t);
  const other = randomUUID();
  const linked = await f.post(f.token);
  assert.equal(linked.status, 201);
  const linkedId = (await linked.json()).report_id;
  const unlinked = await f.post(f.token, { facility_id: null, custom_location: 'FCSIT walkway' });
  assert.equal(unlinked.status, 201);
  const unlinkedId = (await unlinked.json()).report_id;
  assert.equal((await f.post(other)).status, 201);
  f.writer.prepare("UPDATE ISSUE_REPORT SET status = 'resolved', photo_ref = 'private.jpg' WHERE report_id = ?").run(linkedId);

  const response = await f.mine(f.token.toUpperCase());
  assert.equal(response.status, 200);
  const rows = await response.json();
  assert.deepEqual(rows.map(row => row.report_id), [unlinkedId, linkedId]);
  assert.equal(rows[0].facility_name, null);
  assert.equal(rows[0].custom_location, 'FCSIT walkway');
  assert.equal(rows[0].has_photo, false);
  assert.equal(rows[1].facility_name, 'Block B L1 Water Dispenser');
  assert.equal(rows[1].status, 'resolved');
  assert.equal(rows[1].has_photo, true);
  assert.equal(rows[1].reported_lat, 3.12835);
  assert.ok(rows[1].created_at);
  assert.ok(!JSON.stringify(rows).includes(f.token));
  assert.ok(!JSON.stringify(rows).includes('private.jpg'));
  assert.deepEqual(await (await f.mine(other)).json().then(list => list.map(row => row.report_id)), [3]);
  assert.deepEqual(await (await f.mine(randomUUID())).json(), []);
});

test('unexpected query and missing database fail with JSON rather than exposing reports', async t => {
  const f = await fixture(t);
  const bad = await f.mine(f.token, '?all=true');
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get('cache-control'), 'private, no-store');
  const app = createApp(loadConfig({}), { database: null });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const missing = await fetch(`http://127.0.0.1:${server.address().port}/api/reports/mine`,
    { headers: { 'X-Reporter-Token': f.token } });
  assert.equal(missing.status, 503);
  assert.deepEqual(await missing.json(), { error: 'Database unavailable' });
});
