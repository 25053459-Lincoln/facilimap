import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { errorHandler, HttpError } from '../src/errors.js';
import { parseReportInput } from '../src/report-submission.js';
import { parseNewFacility } from '../src/admin-facilities.js';

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('shared handler emits JSON for public error statuses, hides unexpected details and disables caching', async t => {
  const app = express();
  for (const status of [400, 401, 403, 404, 409, 413, 415, 429]) {
    app.get(`/status-${status}`, () => { throw new HttpError(status, `Safe ${status}`); });
  }
  app.get('/crash', () => { throw new Error('private SQL path and secret'); });
  app.get('/invalid-url', () => { throw new URIError('raw URL detail'); });
  app.use(errorHandler);
  const base = await serve(t, app);
  for (const status of [400, 401, 403, 404, 409, 413, 415, 429]) {
    const response = await fetch(`${base}/status-${status}`);
    assert.equal(response.status, status);
    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: `Safe ${status}` });
  }
  const crash = await fetch(`${base}/crash`);
  assert.equal(crash.status, 500);
  assert.deepEqual(await crash.json(), { error: 'Internal server error' });
  assert.equal(crash.headers.get('cache-control'), 'no-store');
  const malformed = await fetch(`${base}/invalid-url`);
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: 'Invalid URL encoding' });
});

test('real public routes use the same JSON envelope and do not leak database exceptions', async t => {
  const brokenDb = { prepare() { throw new Error('SQL table path /secret'); } };
  const base = await serve(t, createApp(loadConfig({}), { database: brokenDb }));
  for (const [url, status] of [['/api/facilities?q=water%0A', 400],
    ['/api/facilities?category=%0Awater_dispenser', 400],
    ['/api/facilities?status=broken', 400], ['/api/facilities/0', 400],
    ['/api/categories?unexpected=1', 400], ['/api/facilities', 500],
    ['/api/missing', 404]]) {
    const response = await fetch(base + url);
    assert.equal(response.status, status, url);
    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const payload = await response.json();
    assert.deepEqual(Object.keys(payload), ['error']);
    assert.ok(!payload.error.includes('/secret'));
  }
});

test('report and facility text reject controls before persistence while allowing printable Unicode', () => {
  const report = { facility_id: 1, description: '水龙头损坏', latitude: 3.1,
    longitude: 101.6, pdpa_consent: true };
  assert.equal(parseReportInput(report).description, '水龙头损坏');
  assert.throws(() => parseReportInput({ ...report, description: 'bad\nline' }),
    error => error.status === 400);
  assert.throws(() => parseReportInput({ ...report, custom_location: 'bad\u007flabel' }),
    error => error.status === 400);
  const facility = { category_id: 1, name: '饮水机', latitude: 3.1,
    longitude: 101.6, status: 'operational' };
  assert.equal(parseNewFacility(facility).name, '饮水机');
  assert.throws(() => parseNewFacility({ ...facility, building: 'Block\rB' }),
    error => error.status === 400);
});
