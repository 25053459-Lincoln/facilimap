import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminReportPhotoUrl, buildFacilitiesUrl, buildReportPayload, isAllowedReportTransition,
  submitIssueReport,
} from '../js/api.js';
import { createReportFormController } from '../js/reportForm.js';
import { mergeLiveFacilityStatuses } from '../js/floorplan3dData.js';

const reporterToken = '12345678-1234-4123-8123-123456789abc';

test('general reports include their location in JSON and photo multipart requests', async () => {
  const report = { facility_id: null, custom_location: 'Block B Level 2 corridor',
    description: 'Broken tap', latitude: 3.128, longitude: 101.65, pdpaConsent: true };
  assert.throws(() => buildReportPayload({ ...report, custom_location: '  ' }), /location label/);
  assert.throws(() => buildReportPayload({ ...report, custom_location: 'bad\nlabel' }), /location label/);
  assert.equal(buildReportPayload(report).custom_location, report.custom_location);
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ report_id: 1, status: 'pending' }), {
      status: 201, headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    await submitIssueReport({ baseUrl: 'http://localhost:3000/api', reporterToken, report });
    assert.equal(calls[0].url, 'http://localhost:3000/api/reports');
    assert.equal(JSON.parse(calls[0].options.body).custom_location, report.custom_location);
    const photo = new File(['jpeg bytes'], 'test.jpg', { type: 'image/jpeg' });
    await submitIssueReport({ baseUrl: 'http://localhost:3000/api', reporterToken,
      report, photoFile: photo });
    assert.equal(calls[1].options.body.get('custom_location'), report.custom_location);
    assert.equal(calls[1].options.body.get('photo').name, 'test.jpg');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('admin photo URL uses the protected canonical route; UI transitions match the server', () => {
  const base = 'http://localhost:3000/api';
  assert.equal(buildAdminReportPhotoUrl(base, { reportId: 7 }), `${base}/reports/7/photo`);
  assert.equal(buildAdminReportPhotoUrl(base, { reportId: 7, photoRef: '/api/admin/reports/7/photo' }),
    `${base}/reports/7/photo`);
  assert.equal(isAllowedReportTransition('pending', 'resolved'), false);
  assert.equal(isAllowedReportTransition('pending', 'in_review'), true);
});

test('public list defaults to active while admin can explicitly include inactive', () => {
  const base = 'http://localhost:3000/api';
  assert.equal(buildFacilitiesUrl(base), `${base}/facilities`);
  assert.equal(buildFacilitiesUrl(base, { status: 'all' }), `${base}/facilities?status=all`);
});

function element(initial = {}) {
  const handlers = new Map();
  return {
    value: '', hidden: false, disabled: false, checked: false, textContent: '', innerHTML: '',
    ...initial,
    addEventListener(event, callback) { handlers.set(event, callback); },
    dispatch(event) { handlers.get(event)?.({ target: this }); },
  };
}

test('invalid optional photo can be cleared and general location enables submission', () => {
  const els = {
    facilitySelect: element({ value: '1001', options: [] }),
    locationField: element({ hidden: true }), customLocationInput: element(),
    descriptionInput: element({ value: 'Broken tap' }),
    latInput: element(), lngInput: element(), pdpaConsent: element({ checked: true }),
    photoInput: element(), photoError: element({ hidden: true }),
    photoPreviewWrap: element({ hidden: true }), photoPreviewImg: element(),
    photoClearBtn: element({ hidden: true }), submitBtn: element(),
  };
  const controller = createReportFormController({ els,
    storage: { getItem: () => reporterToken, setItem() {} },
    cryptoObj: { randomUUID: () => reporterToken },
    defaultCenter: [3.128, 101.65] });
  assert.equal(els.submitBtn.disabled, false);
  assert.equal(controller.handlePhotoChange({ name: 'notes.txt', type: 'text/plain', size: 50 }), false);
  assert.equal(els.photoPreviewWrap.hidden, true);
  assert.equal(els.photoClearBtn.hidden, false);
  assert.equal(els.submitBtn.disabled, true);
  els.photoClearBtn.dispatch('click');
  assert.equal(els.photoError.hidden, true);
  assert.equal(els.photoClearBtn.hidden, true);
  assert.equal(els.submitBtn.disabled, false);

  els.facilitySelect.value = '';
  els.facilitySelect.dispatch('change');
  assert.equal(els.locationField.hidden, false);
  assert.equal(els.submitBtn.disabled, true);
  els.customLocationInput.value = 'Block A corridor';
  els.customLocationInput.dispatch('input');
  assert.equal(els.submitBtn.disabled, false);
});

test('3D uses successful public API rows as the visible set and retains offline preview', () => {
  const staticNodes = [
    { facility_id: 1001, seedId: 'a', name: 'Active Toilet', category: 'toilet' },
    { facility_id: 1002, seedId: 'b', name: 'Inactive Toilet', category: 'toilet' },
  ];
  const liveRows = [{ facility_id: 1001, name: 'Active Toilet', status: 'operational',
    icon_key: 'toilet' }];
  assert.deepEqual(mergeLiveFacilityStatuses(staticNodes, liveRows, { authoritative: true })
    .nodes.map((node) => node.facility_id), [1001]);
  assert.deepEqual(mergeLiveFacilityStatuses(staticNodes, [], { authoritative: true }).nodes, []);
  assert.equal(mergeLiveFacilityStatuses(staticNodes, []).nodes.length, 2);
});
