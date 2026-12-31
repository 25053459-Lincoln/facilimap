import assert from 'node:assert/strict';
import test from 'node:test';
import { isNetworkError } from '../js/demoStore.js';
import { buildReportPayload, fetchMyReports } from '../js/api.js';

test('offline preview does not swallow invalid reports or server responses', () => {
  let invalidReport;
  try {
    buildReportPayload({ description: '', pdpaConsent: true });
  } catch (error) {
    invalidReport = error;
  }

  assert.ok(invalidReport);
  assert.equal(isNetworkError(invalidReport), false);
  assert.equal(isNetworkError(new Error('Unexpected response format')), false);
  assert.equal(isNetworkError(Object.assign(new TypeError('Failed to fetch'), { status: 500 })), false);
  assert.equal(isNetworkError(new TypeError('A local UI error')), false);
});

test('only a failed fetch is marked as offline', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch');
  });

  await assert.rejects(
    fetchMyReports({ baseUrl: 'http://localhost:3000/api', reporterToken: 'test-token' }),
    error => isNetworkError(error) && error.cause?.message === 'Failed to fetch'
  );
});
