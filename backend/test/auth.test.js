import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { createAdminAuth } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { errorHandler, HttpError } from '../src/errors.js';
import { hashPassword, verifyPassword } from '../src/password.js';

const password = randomBytes(20).toString('hex');
const hash = hashPassword(password);
const env = { ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD_HASH: hash,
  JWT_SECRET: randomBytes(32).toString('hex'), ADMIN_USER_ID: 'test-admin' };
const credentials = { email: env.ADMIN_EMAIL, password };

async function fixture(t, { config = loadConfig(env), clock, available = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO USER VALUES ('test-admin','admin'),('test-user','user');");
  let app;
  if (clock) {
    app = express();
    const auth = createAdminAuth(config, db, { now: clock });
    app.use('/api/admin', auth.router);
    app.get('/protected', auth.requireAdmin, (req, res) => res.json(req.auth));
    app.use(errorHandler);
  } else app = createApp(config, available ? { database: db } : {});
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (path, options) => fetch(base + path, options);
  const login = (body = credentials, headers = {}) => request('/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const authorized = (token, path = '/api/admin/me', method = 'GET') => request(path, {
    method, headers: { Authorization: `Bearer ${token}` },
  });
  return { db, request, login, authorized };
}

async function tokenFrom(f) {
  const response = await f.login();
  assert.equal(response.status, 200);
  return (await response.json()).access_token;
}

test('salted password hashes verify passwords and fail closed on configuration errors', async () => {
  assert.notEqual(hashPassword(password), hash);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword('wrong-password', hash), false);
  await assert.rejects(verifyPassword(password, 'not-a-hash'), /configuration/);
  assert.equal(loadConfig({}).auth, null);
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /ADMIN_EMAIL/);
  const invalid = [
    { ADMIN_EMAIL: 'bad' }, { ADMIN_PASSWORD_HASH: '' }, { JWT_SECRET: 'short' },
    { ADMIN_USER_ID: '' }, { ADMIN_PASSWORD_HASH: 'bad' }, { ADMIN_PASSWORD: password },
    { ADMIN_PASSWORD_HASH: '', ADMIN_PASSWORD: 'short' },
  ];
  for (const override of invalid) assert.throws(() => loadConfig({ ...env, ...override }));
  assert.equal(loadConfig({ ...env, ADMIN_EMAIL: ' ADMIN@EXAMPLE.TEST ' }).auth.email, credentials.email);
});

test('login issues bounded JWTs; logout revokes only that session; new instance rejects old sessions', async t => {
  const f = await fixture(t);
  const response = await f.login({ email: ' ADMIN@EXAMPLE.TEST ', password });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['access_token', 'expires_in', 'token_type', 'user']);
  assert.equal(body.token_type, 'Bearer');
  assert.equal(body.expires_in, 3600);
  assert.deepEqual(body.user, { user_id: 'test-admin', role: 'admin' });
  const claims = jwt.verify(body.access_token, env.JWT_SECRET, {
    algorithms: ['HS256'], issuer: 'facilimap', audience: 'facilimap-admin',
  });
  assert.equal(claims.exp - claims.iat, 3600);
  assert.equal(claims.sub, 'test-admin');
  assert.ok(claims.jti);
  const me = await f.authorized(body.access_token);
  assert.deepEqual(await me.json(), { user: body.user });
  const otherToken = await tokenFrom(f);
  const logout = await f.authorized(body.access_token, '/api/admin/logout', 'POST');
  assert.equal(logout.status, 204);
  assert.equal(await logout.text(), '');
  const revoked = await f.authorized(body.access_token);
  assert.equal(revoked.status, 401);
  assert.equal(revoked.headers.get('www-authenticate'), 'Bearer');
  assert.equal((await f.authorized(body.access_token, '/api/admin/logout', 'POST')).status, 401);
  assert.equal((await f.authorized(otherToken)).status, 200);
  const restarted = await fixture(t);
  assert.equal((await restarted.authorized(otherToken)).status, 401);
});

test('plaintext environment configuration hashes once and supports login without database credentials', async t => {
  const config = loadConfig({ ...env, ADMIN_PASSWORD_HASH: '', ADMIN_PASSWORD: password });
  const f = await fixture(t, { config });
  assert.equal((await f.login()).status, 200);
  assert.deepEqual(f.db.prepare('PRAGMA table_info(USER)').all().map(row => row.name), ['user_id', 'role']);
});

test('unknown email and wrong password share a generic response; missing config/database returns 503', async t => {
  const f = await fixture(t);
  for (const body of [{ ...credentials, email: 'other@example.test' }, { ...credentials, password: 'wrong' }]) {
    const response = await f.login(body);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Invalid email or password' });
  }
  for (const options of [{ config: loadConfig({}) }, { available: false }]) {
    const disabled = await fixture(t, options);
    assert.equal((await disabled.login()).status, 503);
    assert.equal((await disabled.request('/api/admin/me')).status, 503);
    assert.equal((await disabled.request('/api/health')).status, 200);
  }
});

test('bad login payloads use shared JSON errors, with no credentials echoed', async t => {
  const f = await fixture(t);
  for (const body of [{}, [], { ...credentials, role: 'admin' }, { email: {}, password },
    { ...credentials, password: 'x'.repeat(1025) }]) {
    const response = await f.login(body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'Provide email and password only' });
  }
  for (const [contentType, body, expected] of [
    ['application/json', '{broken', 400], ['application/json', JSON.stringify('x'.repeat(110000)), 413],
    ['text/plain', 'email=admin&password=hidden', 415],
  ]) {
    const response = await f.request('/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': contentType }, body,
    });
    assert.equal(response.status, expected);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Object.keys(await response.json()), ['error']);
  }
});

test('JWT tampering, wrong algorithm/issuer/audience, unknown sessions and missing tokens are rejected', async t => {
  const f = await fixture(t);
  const token = await tokenFrom(f);
  const original = jwt.decode(token);
  const signed = (changes, algorithm = 'HS256') => jwt.sign({ ...original, ...changes }, env.JWT_SECRET, { algorithm });
  const badTokens = [undefined, 'garbage', token.slice(0, -10) + '0000000000',
    signed({}, 'HS384'), signed({ iss: 'other' }), signed({ aud: 'other' }),
    signed({ sub: 'test-user' }), signed({ role: 'user' }), signed({ jti: 'unknown' }),
    signed({ exp: Math.floor(Date.now() / 1000) - 1 }),
    jwt.sign(original, '', { algorithm: 'none' }),
  ];
  for (const bad of badTokens) {
    const response = await f.authorized(bad);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Invalid or expired access token' });
  }
  assert.equal((await f.authorized(token)).status, 200);
});

test('shared guard checks current database role; no implicit admin promotion; database errors are sanitized', async t => {
  const f = await fixture(t);
  assert.throws(() => createAdminAuth(loadConfig({ ...env, ADMIN_USER_ID: 'test-user' }), f.db), /existing admin/);
  assert.throws(() => createAdminAuth(loadConfig({ ...env, ADMIN_USER_ID: 'missing' }), f.db), /existing admin/);
  const token = await tokenFrom(f);
  f.db.exec("UPDATE USER SET role='user' WHERE user_id='test-admin'");
  assert.equal((await f.authorized(token)).status, 403);
  assert.equal((await f.login()).status, 403);
  f.db.exec("UPDATE USER SET role='admin' WHERE user_id='test-admin'");
  assert.equal((await f.authorized(token)).status, 401);
  const fresh = await tokenFrom(f);
  f.db.exec('DROP TABLE USER');
  const failure = await f.authorized(fresh);
  assert.equal(failure.status, 500);
  assert.deepEqual(await failure.json(), { error: 'Internal server error' });
});

test('guard can protect downstream routes and enforces actual token expiry', async t => {
  let current = Date.now();
  const f = await fixture(t, { clock: () => current });
  const token = await tokenFrom(f);
  const protectedResponse = await f.authorized(token, '/protected');
  assert.equal(protectedResponse.status, 200);
  assert.deepEqual(await protectedResponse.json(), {
    userId: 'test-admin', role: 'admin', sessionId: jwt.decode(token).jti,
  });
  current += 3600 * 1000;
  assert.equal((await f.authorized(token, '/protected')).status, 401);
  assert.equal((await f.authorized(await tokenFrom(f), '/protected')).status, 200);
});

test('login limit includes malformed attempts and ignores forged forwarded IPs; public reads stay available', async t => {
  const f = await fixture(t);
  for (let i = 0; i < 10; i++) {
    const response = await f.request('/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `192.0.2.${i}` }, body: '{bad',
    });
    assert.equal(response.status, 400);
  }
  const limited = await f.login();
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.ok(limited.headers.get('ratelimit'));
  assert.deepEqual(await limited.json(), { error: 'Too many login attempts. Try again later.' });
  assert.equal((await f.request('/api/health')).status, 200);
});

test('CORS permits admin and reporter-token headers only for the configured origin; JSON middleware is reusable', async t => {
  const f = await fixture(t);
  const headers = { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization,content-type,x-reporter-token' };
  const preflight = await f.request('/api/admin/login', { method: 'OPTIONS', headers });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), headers.Origin);
  assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
  assert.match(preflight.headers.get('access-control-allow-headers'), /X-Reporter-Token/i);
  assert.match(preflight.headers.get('access-control-allow-methods'), /DELETE/);
  const denied = await f.request('/api/admin/me', { headers: { Origin: 'https://other.example' } });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  // T43 can reuse the exported handler without exposing arbitrary Error messages.
  for (const [error, status, message] of [[new HttpError(409, 'Conflict'), 409, 'Conflict'],
    [new Error('private SQL and secret'), 500, 'Internal server error']]) {
    const res = { status(value) { assert.equal(value, status); return this; },
      json(body) { assert.deepEqual(body, { error: message }); } };
    errorHandler(error, {}, res, () => assert.fail('unexpected next'));
  }
});
