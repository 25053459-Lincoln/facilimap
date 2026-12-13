# T45 · FaciliMap End-to-End Test Cases

Phase 1 covers Modules 01–02. The December 13 regression below adds checks for the integrated report form and 3D fallback. Complete the server-side reporting cases after T54 and T35. Run the complete suite on `dev` during T46.

## Setup

- Use a disposable database seeded by T13. Start the API and frontend as described in their READMEs. Confirm the map says `Live API · OSM` before running data-backed tests.
- Load the T29 fixtures or create equivalent test records through the admin UI when available. Use one maintenance facility and one inactive facility with unique names. Check the fixture's verification time before testing.
- Record the commit, test date, browser, viewport, and dataset. Reset filters, records, and test accounts to their expected starting state between cases.

## Phase 1 · Modules 01–02

| ID | Scenario | Steps | Expected result |
| --- | --- | --- | --- |
| E2E-01 | Load the 2D map and seed | Open Map with All selected. Compare category chips, facility cards, pin types, and the map center against the seed. | On the baseline 14-record dataset, there are 14 visible records: 1 parking area, 6 dispensers, and 7 toilets. Pins use the matching category icons and the map opens centered on FCSIT with OSM attribution. |
| E2E-02 | Find a facility in under 60 seconds | Start with an unfiltered map. Start a timer when entering `Block A L1 Toilet`. Open the matching result, then open View Details. Stop when its details are visible. | The map pin, card, and details identify the same toilet in Block A, Level 1. Record the elapsed time. It must be under 60 seconds. |
| E2E-03 | Combine a category filter with live search | Select Water Dispenser. Search for `Block B L2 Water Dispenser`. Clear the query, then select All. | The list and pins go from 6 dispensers to 1, back to 6 after clearing the query, and back to 14 after selecting All on the baseline seed. |
| E2E-04 | Recover from an empty search | Select Water Dispenser, search for `zz-t45-no-such-facility`, then clear the query. | A no-results message appears. Clearing the query restores the dispenser list and markers without a reload and leaves the filter selected. |
| E2E-05 | Check that inactive facilities stay out of the default view | In a disposable database with an inactive T29 fixture, open All, search for the fixture name, and inspect its category count. | The inactive fixture is excluded from the default public list and pins and does not increase the public category count, as specified by T14/T15. Record the list and count separately. |
| E2E-06 | Check a facility's detail and verification state | Select `Block A L1 Toilet` from the facility list, open View Details in its map popup, and compare its name, category, status, location, hours, coordinates, and verification time with the seeded record. | Values agree with the selected facility. A null `last_verified_at` displays as Pending or Unverified. |
| E2E-07 | Switch between the 2D map and 3D floor plan | Open the 3D view from the 2D map, locate the relevant facility or its floor, then return to 2D using the app controls. | The 3D view opens without leaving the app and the return control restores a usable 2D map. If the handoff communicates the selected facility, the intended facility remains selected. |
| E2E-08 | Create a maintenance facility | In the admin UI, create a test dispenser with category, building, floor, coordinates, opening hours, and Maintenance status. Refresh the admin list and open the facility from the public map. | Exactly one record is created. The values and Maintenance status persist, and the card and details agree. |
| E2E-09 | Edit facility details | As an administrator, edit the building, floor, or hours of the disposable fixture. Save, refresh, and find it from the public map. | The same facility record contains the updated values in both views, with its identity and unchanged fields preserved. |
| E2E-10 | Verify a facility | Record the fixture's existing verification time. Click Verify Now as an administrator. Reload the admin view and open the public detail. | The verification time is set or advances and persists across reload. The admin and public views show the same instant, allowing for display formatting. |

## Phase 2 · Reporting and review

| ID | Scenario | Steps | Expected result |
| --- | --- | --- | --- |
| E2E-11 | Prefill the facility and adjust the report location | Open a facility detail and choose Report an Issue with this Facility. Check the linked facility and coordinates. Tap a different point on the report map and check the coordinate fields again. | The linked facility starts as the selected facility. The coordinates start at that facility and update to the newly selected point without changing the linked facility. |
| E2E-12 | Require consent before submitting | Fill the description and coordinates. Check the Submit Issue Report button before selecting consent, after selecting it, and after clearing it. | Submit is disabled, enabled, then disabled again. Record form gating separately from server-side submission. |
| E2E-13 | Fall back to 2D reporting from 3D | Open the 3D floor plan and wait for it to load. Choose Report Facility Issue. | The app returns to the 2D map and opens issue pin placement with an explanation of the switch. |

After T35, turn this checklist into runnable cases using the integrated API contract, the T54 data model, and the approved user flow.

- Submit a report with a dragged pin and verify the saved position. Cover submission with and without the optional photo.
- Confirm the required consent step, valid photo upload, and recovery from an unsupported file.
- Verify normal reporter and admin access to the appropriate report and photo views. Cover the documented 401, 403, and 404 outcomes in the test environment.
- Verify the allowed review transitions, the 409 outcome for an invalid transition, and consistency between report status and the review log.
- Cover the documented 413, 415, and 429 responses, soft deletion, and persistence after restart.

## December 6 smoke check on `dev`

Commit `8f3c44535d4f4811426692241c07f67f8634a737`, local Chromium browser, real API, T13 seed. This is a partial run.

| Case | Result | Observed |
| --- | --- | --- |
| E2E-01 | Pass | Live API, 14 records and pins, counts of 1 / 6 / 7, FCSIT center, and OSM attribution were visible. |
| E2E-02 | Not run | A complete, timed keyword-to-details run is still needed. |
| E2E-03 | Pass | Water Dispenser showed 6. Keyword search narrowed the list and map to 1. Clearing the search restored 6 and All restored 14. |
| E2E-04 | Pass | A no-match message appeared and clearing the query restored results without a reload. |
| E2E-05 | Needs triage | The current API suite expects the unfiltered list and category counts to include inactive facilities. That conflicts with the tracker requirements for T14/T15. Re-run the public UI against a disposable inactive fixture when validating this behavior. |
| E2E-06 | Pass | The Block A L1 Toilet detail showed Toilet, Operational, Block A, Level 1, opening hours, coordinates, and Pending verification. |
| E2E-07–10 | Not run | The integrated 3D and admin workflows were outside this smoke run. |

The existing backend suite passed 16/16. The schema and seed suites passed 11/11. These automated counts are separate from the browser results above.

## December 13 regression on `dev`

Commit `97e335f5489a02d1c1aad071669981e2f875f8b2`, local Chromium, real API, disposable T13 database. The backend suite passed 42/42 and the schema and seed suites passed 11/11.

| Case | Result | Observed |
| --- | --- | --- |
| E2E-02 | Automated smoke passed | Keyword entry through the Block A L1 Toilet detail dialog took 0.428 seconds in this scripted run. Record a separate human lookup time for the 60-second target. |
| E2E-05 | API check failed | After marking a fixture toilet inactive in the disposable database, the unfiltered facility API still returned it. The Toilet category count stayed at 7. T14/T15 specify excluding inactive facilities from these defaults. The fixture was restored after the check. [Issue #27](https://github.com/YJ0310/facilimap/issues/27) |
| E2E-06 | Pass | The upgraded detail dialog displayed the expected location and hours, Pending verification, and zero reports for facility 1001. |
| E2E-07 | Partially run | The 3D floor plan loaded in its iframe. The reporting action returned to a usable 2D map. The direct Back to 2D control and selection handoff were outside this run. |
| E2E-08–10 | API coverage passed | Existing integration tests covered facility creation, updates, and verification. The admin browser flows were outside this run. |
| E2E-11 | Partially run | Facility 1001 was prefilled. Tapping the embedded map changed the coordinates from `3.12813, 101.65054` to `3.12835, 101.65114`. The linked facility was checked before moving the pin. |
| E2E-12 | Pass | With valid text and a location, the button followed disabled → enabled → disabled as consent was selected and cleared. |
| E2E-13 | Pass | Report Facility Issue in 3D switched to 2D and showed the pin-placement prompt. |
| Server-side reporting | Blocked | The current `dev` app has no report submission route, and the T54 report schema and T35 review flow are still pending. |

### December 13 admin browser follow-up

Same `dev` commit, tested with a fresh disposable SQLite database and a local admin account. The follow-up uses a synthetic dispenser, facility 1015.

| Case | Result | Evidence |
| --- | --- | --- |
| E2E-08 | Pass | Created a Water Dispenser in Maintenance status with Block A, Level 1, coordinates `3.12821, 101.65048`, and hours `08:00 - 18:00`. After reload, the admin list contained exactly one matching record. The public map detail showed the same ID, fields, and status. |
| E2E-09 | Pass | Saved Block B, Level 2, and hours `09:00 - 17:00`. The admin list after reload and the public detail showed the updated values. Facility ID 1015, coordinates, category, and Maintenance status were retained. |
| E2E-10 | Blocked in browser | The admin row offered Edit and Deactivate, and the edit dialog offered Save Changes. Neither offered a Verify Now control. The standard local admin verification API set `last_verified_at` from null to `2026-12-13T04:53:34.837Z`. After reload, both the admin list and signed-out public detail showed `2026-12-13 04:53 UTC`. Re-run the button flow after the UI action is available. |

## T46 run notes

Record Pass, Fail, or Blocked for each case. For Fail or Blocked, include the actual result, reproduction steps or missing prerequisite, and evidence. Link GitHub Issues for confirmed bugs and include elapsed seconds for E2E-02.

| Case ID | Result | Actual result or blocker | Evidence / issue |
| --- | --- | --- | --- |
| | | | |
