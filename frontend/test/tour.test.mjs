import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOUR_STEPS, initGuidedTour } from '../js/tour.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('tour module exports 27-step TOUR_STEPS and initGuidedTour', () => {
  assert.equal(typeof initGuidedTour, 'function');
  assert.ok(Array.isArray(TOUR_STEPS));
  assert.equal(TOUR_STEPS.length, 27);
});

test('all guided tour target IDs and trigger button exist in index.html', () => {
  const required = [
    'id="tour-start-btn"',
    'id="search-input"',
    'id="search-clear-btn"',
    'id="category-chips"',
    'data-map-mode="2d"',
    'data-map-mode="3d"',
    'id="map-3d-stage"',
    'data-view-target="report"',
    'id="report-facility-select"',
    'id="report-description"',
    'id="report-pin-map"',
    'id="report-photo-input"',
    'id="report-pdpa-consent"',
    'id="btn-submit-report"',
    'data-view-target="my-reports"',
    'id="my-reports-list"',
    'data-view-target="admin"',
    'id="admin-login-form"',
    'id="admin-facilities-tbody"',
    'data-admin-tab="queue"',
  ];
  for (const needle of required) {
    assert.ok(html.includes(needle), `missing ${needle} in index.html`);
  }
});
