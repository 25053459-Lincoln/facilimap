import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOUR_STEPS, initGuidedTour } from '../js/tour.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('tour module exports TOUR_STEPS and initGuidedTour', () => {
  assert.equal(typeof initGuidedTour, 'function');
  assert.ok(Array.isArray(TOUR_STEPS));
  assert.equal(TOUR_STEPS.length, 7);
});

test('all guided tour target IDs and trigger button exist in index.html', () => {
  assert.ok(html.includes('id="tour-start-btn"'), 'missing #tour-start-btn in index.html');
  assert.ok(html.includes('id="facility-list"'), 'missing #facility-list');
  assert.ok(html.includes('id="map-3d-stage"'), 'missing #map-3d-stage');
  assert.ok(html.includes('id="floorplan-3d-frame"'), 'missing #floorplan-3d-frame');
  assert.ok(html.includes('data-view-target="report"'), 'missing report nav target');
  assert.ok(html.includes('id="btn-submit-report"'), 'missing #btn-submit-report');
  assert.ok(html.includes('data-view-target="my-reports"'), 'missing my-reports nav target');
  assert.ok(html.includes('data-view-target="admin"'), 'missing admin nav target');
  assert.ok(html.includes('id="admin-login-submit-btn"'), 'missing #admin-login-submit-btn');
  assert.ok(html.includes('data-admin-tab="queue"'), 'missing queue admin tab');
});
