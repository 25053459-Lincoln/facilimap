import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/src/app.js';
import { loadConfig } from '../../backend/src/config.js';
import { openDatabase, openWriteDatabase } from '../../backend/src/database.js';
import {
  buildAdminFacilityVerifyUrl,
  fetchFacilityById,
  verifyAdminFacility,
} from '../js/api.js';
import { createAdminDashboard } from '../js/admin.js';
import { formatVerificationTimestamp } from '../js/detailModal.js';

const password = randomBytes(20).toString('hex');
const env = {
  ADMIN_EMAIL: 'admin@example.test',
  ADMIN_PASSWORD: password,
  JWT_SECRET: randomBytes(32).toString('hex'),
  ADMIN_USER_ID: 'seed-test-admin',
};

function makeFakeElement(initial = {}) {
  const listeners = new Map();
  const classSet = new Set(initial.classList ?? []);
  return {
    hidden: false,
    disabled: false,
    value: '',
    textContent: '',
    innerHTML: '',
    title: '',
    className: '',
    dataset: {},
    options: undefined,
    ...initial,
    classList: {
      add: (...names) => names.forEach((n) => classSet.add(n)),
      remove: (...names) => names.forEach((n) => classSet.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classSet.has(name)) classSet.delete(name);
          else classSet.add(name);
        } else if (force) classSet.add(name);
        else classSet.delete(name);
      },
      contains: (name) => classSet.has(name),
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    setAttribute() {},
    focus() {},
    async trigger(type, event = {}) {
      for (const fn of listeners.get(type) ?? []) {
        await fn(event);
      }
    },
  };
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

async function startBackendFixture(t, { writer = true } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'facilimap-t28-'));
  const filename = path.join(folder, 'seeded.db');
  execFileSync(
    process.execPath,
    [fileURLToPath(new URL('../../database/seed.cjs', import.meta.url)), filename]
  );
  const database = openDatabase(filename);
  const writeDatabase = writer ? openWriteDatabase(filename) : undefined;
  const server = createApp(loadConfig(env), { database, writeDatabase }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    writeDatabase?.close();
    database.close();
    rmSync(folder, { recursive: true, force: true });
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  return { baseUrl, database, writeDatabase };
}

function createDashboardElements() {
  return {
    userBadge: makeFakeElement(),
    openLoginBtn: makeFakeElement(),
    logoutBtn: makeFakeElement(),
    authGate: makeFakeElement(),
    gateLoginBtn: makeFakeElement(),
    workspace: makeFakeElement(),
    feedbackBanner: makeFakeElement(),
    kpiTotal: makeFakeElement(),
    kpiOperational: makeFakeElement(),
    kpiMaintenance: makeFakeElement(),
    kpiInactive: makeFakeElement(),
    searchInput: makeFakeElement(),
    filterCategory: makeFakeElement({ options: [] }),
    filterStatus: makeFakeElement(),
    refreshBtn: makeFakeElement(),
    addFacilityBtn: makeFakeElement(),
    tableBody: makeFakeElement(),
    tableEmpty: makeFakeElement(),
    loginModal: makeFakeElement({ hidden: true }),
    loginForm: makeFakeElement(),
    loginError: makeFakeElement(),
    loginEmail: makeFakeElement(),
    loginPassword: makeFakeElement(),
    loginCloseBtn: makeFakeElement(),
    loginCancelBtn: makeFakeElement(),
    loginSubmitBtn: makeFakeElement(),
    facilityModal: makeFakeElement({ hidden: true }),
    facilityModalTitle: makeFakeElement(),
    facilityForm: makeFakeElement(),
    facilityError: makeFakeElement(),
    fieldName: makeFakeElement(),
    fieldCategoryId: makeFakeElement({ options: [] }),
    fieldStatus: makeFakeElement(),
    fieldBuilding: makeFakeElement(),
    fieldFloor: makeFakeElement(),
    fieldLat: makeFakeElement(),
    fieldLng: makeFakeElement(),
    fieldHours: makeFakeElement(),
    facilityCloseBtn: makeFakeElement(),
    facilityCancelBtn: makeFakeElement(),
    facilitySubmitBtn: makeFakeElement(),
    facilityVerifyBox: makeFakeElement({ hidden: true }),
    facilityVerifiedStatus: makeFakeElement(),
    facilityVerifyHint: makeFakeElement(),
    facilityVerifyBtn: makeFakeElement(),
    deleteModal: makeFakeElement({ hidden: true }),
    deleteError: makeFakeElement(),
    deleteTargetLabel: makeFakeElement(),
    deleteCloseBtn: makeFakeElement(),
    deleteCancelBtn: makeFakeElement(),
    confirmDeleteBtn: makeFakeElement(),
  };
}

test('buildAdminFacilityVerifyUrl validates IDs and verifyAdminFacility stamps server UTC time', async (t) => {
  assert.throws(() => buildAdminFacilityVerifyUrl('http://localhost:3000/api', '0'));
  assert.throws(() => buildAdminFacilityVerifyUrl('http://localhost:3000/api', '012'));
  assert.throws(() => buildAdminFacilityVerifyUrl('http://localhost:3000/api', 'abc'));
  assert.equal(
    buildAdminFacilityVerifyUrl('http://localhost:3000/api/', 1012),
    'http://localhost:3000/api/admin/facilities/1012/verify'
  );

  await assert.rejects(
    () => verifyAdminFacility({ baseUrl: 'http://localhost:3000/api', token: '   ', facilityId: 1012 }),
    (err) => err.status === 401
  );

  const { baseUrl } = await startBackendFixture(t);
  await assert.rejects(
    () => verifyAdminFacility({ baseUrl, token: '', facilityId: 1012 }),
    (err) => err.status === 401
  );
  const loginRes = await fetch(`${baseUrl}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password }),
  });
  const { access_token: token } = await loginRes.json();

  const verified = await verifyAdminFacility({ baseUrl, token, facilityId: 1012 });
  assert.match(verified.last_verified_at, /^\d{4}-\d{2}-\d{2}T.*Z$/);
  assert.equal(verified.last_verified_by, 'seed-test-admin');

  const publicDetail = await fetchFacilityById({ baseUrl, facilityId: 1012 });
  assert.equal(publicDetail.last_verified_at, verified.last_verified_at);
  assert.equal(Object.hasOwn(publicDetail, 'last_verified_by'), false);
});

test('Admin Edit modal Verify Now stamps last_verified_at, preserves unsaved edits, and syncs public detail', async (t) => {
  const { baseUrl, writeDatabase } = await startBackendFixture(t);
  const els = createDashboardElements();
  let mutatedCalls = 0;

  const dashboard = createAdminDashboard({
    els,
    apiBaseUrl: baseUrl,
    getCategories: () => [
      { category_id: 1, name: 'Motorcycle Parking', icon_key: 'motorcycle_parking' },
      { category_id: 2, name: 'Water Dispenser', icon_key: 'water_dispenser' },
      { category_id: 3, name: 'Toilet', icon_key: 'toilet' },
    ],
    getFallbackFacilities: () => [],
    storage: makeMemoryStorage(),
    onFacilitiesMutated: async () => {
      mutatedCalls += 1;
    },
  });

  els.loginEmail.value = env.ADMIN_EMAIL;
  els.loginPassword.value = password;
  await dashboard.handleLoginSubmit({ preventDefault() {} });
  assert.equal(dashboard.isAuthenticated(), true);

  // Create mode hides Verify Now box and disables Verify button.
  dashboard.openFacilityModal('create');
  assert.equal(els.facilityVerifyBox.hidden, true);
  assert.equal(els.facilityVerifyBtn.disabled, true);
  dashboard.closeFacilityModal();

  // Edit mode shows Verify Now box with unverified state for seeded facility 1012.
  const targetFacility = (await (await fetch(`${baseUrl}/facilities/1012`)).json());
  assert.equal(targetFacility.last_verified_at, null);
  dashboard.openFacilityModal('edit', targetFacility);

  assert.equal(els.facilityVerifyBox.hidden, false);
  assert.equal(els.facilityVerifyBtn.disabled, false);
  assert.equal(els.facilityVerifiedStatus.textContent, 'Not yet verified');
  assert.match(els.facilityVerifyBox.className, /\bis-unverified\b/);

  // Simulate an unsaved edit in the form before clicking Verify Now.
  els.fieldBuilding.value = 'Block C Annex';

  await els.facilityVerifyBtn.trigger('click');

  const rowAfterVerify = writeDatabase
    .prepare('SELECT last_verified_at, last_verified_by FROM FACILITY WHERE facility_id = 1012')
    .get();
  assert.match(rowAfterVerify.last_verified_at, /^\d{4}-\d{2}-\d{2}T.*Z$/);
  assert.equal(rowAfterVerify.last_verified_by, 'seed-test-admin');

  // Unsaved form value stays intact while verification box and table update immediately.
  assert.equal(els.fieldBuilding.value, 'Block C Annex');
  assert.equal(els.facilityModal.hidden, false);
  assert.match(els.facilityVerifyBox.className, /\bis-verified\b/);
  const expectedText = formatVerificationTimestamp(rowAfterVerify.last_verified_at).text;
  assert.equal(els.facilityVerifiedStatus.textContent, `${expectedText} · by seed-test-admin`);
  assert.match(els.facilityVerifyHint.textContent, /Verified just now/);
  assert.ok(els.tableBody.innerHTML.includes(expectedText));
  assert.equal(mutatedCalls, 1);

  // Saving form edits via PUT preserves the newly stamped last_verified_at.
  await dashboard.handleFacilitySubmit({ preventDefault() {} });
  const afterPut = await fetchFacilityById({ baseUrl, facilityId: 1012 });
  assert.equal(afterPut.building, 'Block C Annex');
  assert.equal(afterPut.last_verified_at, rowAfterVerify.last_verified_at);
  assert.equal(mutatedCalls, 2);
});

test('Verify Now handles 401/403 revocation, 404/503 errors, and offline preview mode', async (t) => {
  const { baseUrl, writeDatabase } = await startBackendFixture(t);
  const els = createDashboardElements();
  const dashboard = createAdminDashboard({
    els,
    apiBaseUrl: baseUrl,
    getCategories: () => [{ category_id: 2, name: 'Water Dispenser', icon_key: 'water_dispenser' }],
    getFallbackFacilities: () => [
      { facility_id: 1012, category_id: 2, name: 'Offline Dispenser', latitude: 3.12, longitude: 101.65, status: 'operational', last_verified_at: null },
    ],
    storage: makeMemoryStorage(),
  });

  // 404 on missing facility keeps modal open and shows error banner.
  els.loginEmail.value = env.ADMIN_EMAIL;
  els.loginPassword.value = password;
  await dashboard.handleLoginSubmit({ preventDefault() {} });

  dashboard.openFacilityModal('edit', {
    facility_id: 999999,
    category_id: 2,
    name: 'Missing Facility',
    latitude: 3.12,
    longitude: 101.65,
    status: 'operational',
    last_verified_at: null,
  });
  await dashboard.handleVerifyFacility();
  assert.equal(els.facilityModal.hidden, false);
  assert.equal(els.facilityError.hidden, false);
  assert.match(els.facilityError.textContent, /not found/i);

  // 403 when admin role is revoked logs user out and opens login modal.
  writeDatabase.exec("UPDATE USER SET role = 'user' WHERE user_id = 'seed-test-admin'");
  await dashboard.handleVerifyFacility();
  assert.equal(dashboard.isAuthenticated(), false);
  assert.equal(els.facilityModal.hidden, true);
  assert.equal(els.loginModal.hidden, false);
});

test('Verify Now is disabled in offline preview mode', async () => {
  const els = createDashboardElements();
  const storage = makeMemoryStorage();
  storage.setItem(
    'facilimap_admin_session_v1',
    JSON.stringify({ accessToken: 'preview-token', user: { user_id: 'admin', role: 'admin' } })
  );
  const previewFacility = {
    facility_id: 1012,
    category_id: 2,
    name: 'Offline Dispenser',
    latitude: 3.12,
    longitude: 101.65,
    status: 'operational',
    last_verified_at: null,
  };
  const dashboard = createAdminDashboard({
    els,
    apiBaseUrl: 'http://127.0.0.1:1/api',
    getCategories: () => [{ category_id: 2, name: 'Water Dispenser', icon_key: 'water_dispenser' }],
    getFallbackFacilities: () => [previewFacility],
    storage,
  });

  await dashboard.loadFacilities();
  assert.equal(dashboard.getState().dataSource, 'preview');
  dashboard.openFacilityModal('edit', previewFacility);
  assert.equal(els.facilityVerifyBtn.disabled, true);
  await dashboard.handleVerifyFacility();
  assert.equal(els.facilityError.hidden, false);
  assert.match(els.facilityError.textContent, /live backend api/i);
});

test('index.html and app.js contain matching T28 Verify Now element IDs', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const appJs = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  for (const id of [
    'admin-facility-verify-box',
    'admin-facility-verified-status',
    'admin-facility-verify-hint',
    'admin-facility-verify-btn',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}" in frontend/index.html`);
    assert.ok(appJs.includes(`'${id}'`), `Missing getElementById('${id}') in frontend/js/app.js`);
  }
});
