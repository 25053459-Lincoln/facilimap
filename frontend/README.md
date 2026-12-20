# FaciliMap Frontend (`/frontend`)

Static HTML/CSS/ES-module frontend for **T10 (Frontend & Leaflet Base)**, **T16 (Leaflet Map at FCSIT)**, **T17 (Custom Category Pins)**, **T18 (Live Keyword Search)**, **T19 (Category Filter Chips)**, **T26 (Facility Detail Modal)**, **T27 (Admin Login & CRUD Table)**, **T28 (Verify Now)**, **T36 (Report Form & PDPA Notice)**, **T37 (Draggable Pin — 2D Fallback)**, **T39 (Admin Review Queue UI)**, **T51 (2D / 3D View Switcher)**, **T53 (3D Pins & Path Routing)**, and **T44 (Mobile 375px & 3D Touch)**, aligned with the T09 wireframes and T07/T08/T14/T15/T21/T22/T23/T25 specifications.

## Structure
- `index.html` — Semantic app shell (navbar, debounced search bar with loading spinner, dynamic T07 category chips, 2D/3D switcher, Leaflet map stage + 2D pin placement bar + toolbar + live coordinate readout + pin legend, lazy 3D floorplan iframe + spinner + fallback, Facility Detail modal/sheet, Screen 3 Issue Report Form + embedded 2D draggable pin map + PDPA 2010 notice, Screen 4 Admin Portal + Review Queue + JWT login/CRUD/Verify/soft-delete/photo preview modals + table loading/empty reset controls, mobile bottom sheet & tab bar).
- `3d-floorplan.html` — Interactive Three.js 3D FCSIT floorplan (`T20` / `T53` / `T44`), featuring all 14 static facility nodes linked to live `/api/facilities` status by `facility_id`, category filters, preset 3D path routing across floors & bridges, permanent non-evacuation disclaimer banner, 1-finger/2-finger touch pan & pinch zoom controls with campus target clamping, scene loading spinner, and empty pin filter notice.
- `css/styles.css` — Responsive stylesheet supporting desktop split layout (`1440px`), 2-column Detail Modal (`720px`), 2D/3D mode switcher & overlays, reusable loading spinners (`.spinner-ring`), Screen 3 Report Form + 2D draggable pin + PDPA box + photo preview, Admin KPI strip + responsive stacked CRUD table + Review Queue cards (`375px`), custom SVG category pins, chip count badges, search match highlights, `prefers-reduced-motion` support, and mobile `375px` layout (`overflow-x: clip`, `100dvh`, `safe-area-inset-bottom`, `44px+` touch targets).
- `js/config.js` — Shared `FACILIMAP_CONFIG` (`apiBaseUrl`, `floorplan3dUrl`, FCSIT UM center `[3.1282, 101.6506]`, campus `maxBounds`, OpenStreetMap tile URL & attribution, and T07 categories).
- `js/viewSwitcher.js` — 2D/3D switcher module (`MAP_MODES`, `normalizeMapMode`, `detectWebGLSupport`, `createMapViewSwitcher`) managing lazy iframe loading, loading/error/WebGL-unavailable overlays, `postMessage` synchronization, and fallback to the 2D Leaflet backup.
- `js/floorplan3dData.js` — T53 3D floorplan data & wayfinding module (`STATIC_3D_FACILITY_NODES`, `NON_EVACUATION_DISCLAIMER`, `mergeLiveFacilityStatuses`, `PRESET_3D_ROUTES`, `findShortest3DPath`, `findRouteToFacility`).
- `js/api.js` — `T14`, `T15`, `T21`, `T25`, `T22`–`T24`, `T31`–`T36`, and `T39` REST client (`buildFacilitiesUrl`, `fetchFacilities`, `buildCategoriesUrl`, `fetchCategories`, `buildFacilityDetailUrl`, `fetchFacilityById`, `loginAdmin`, `fetchAdminMe`, `logoutAdmin`, `buildAdminFacilityPayload`, `createAdminFacility`, `updateAdminFacility`, `softDeleteAdminFacility`, `verifyAdminFacility`, `validateReportPhoto`, `buildReportPayload`, `submitIssueReport`, `fetchAdminReports`, `updateAdminReportStatus`, `fetchAdminReportPhotoBlob`, `isAllowedReportTransition`).
- `js/reportForm.js` — Issue Report Form & PDPA 2010 controller (`generateUuidV4` with LAN HTTP `crypto.getRandomValues` fallback, `getOrCreateReporterToken`, `createReportFormController`) handling anonymous token storage, photo preview + `revokeObjectURL` cleanup, coordinate prefill/drafts (`reported_lat`/`reported_lng`), and form submission.
- `js/reportPin.js` — Draggable 2D Leaflet marker controllers (`normalizeReportedCoords`, `saveReportedPinDraft`, `loadReportedPinDraft`, `createEmbeddedReportPinMap`, `createMainMapPinPlacement`) supporting embedded Screen 3 dragging/tapping and automatic 3D-to-2D pin placement fallback.
- `js/admin.js` — Admin Portal controller (`createAdminDashboard`, `computeAdminKpis`, `filterAdminFacilities`, `normalizeFacilityStatus`) implementing JWT session persistence (`sessionStorage`), auth gate + login modal, facility CRUD + Verify Now form modal, and soft-delete confirmation modal.
- `js/reviewQueue.js` — Admin Review Queue controller (`createAdminReviewQueue`, `computeQueueCounts`, `filterReviewQueueReports`, `getAllowedReportActions`, `normalizeReportStatus`) providing XSS-safe citizen report rendering, JWT Blob photo preview with `revokeObjectURL`, and server-aligned Verify / Resolve / Reject transitions.
- `js/filters.js` — Dynamic category filter chips (`renderCategoryChips`, `computeFallbackCategories`) synced with `GET /api/categories` counts, toggle-to-All behavior, and keyboard arrow navigation.
- `js/detailModal.js` — Facility Detail modal/mobile sheet (`createFacilityDetailModal`, `formatVerificationTimestamp`, `buildDirectionsUrl`, `buildReportCountSummary`) wired to `GET /api/facilities/:id`, coordinate copy, Google Maps directions, `?facility=<id>` deep linking, and Report Issue handoff.
- `js/map.js` — Dedicated Leaflet map module (`createCampusMap`): initializes OSM tiles, metric scale bar, FCSIT focus circle & center marker, `facilityLayer` group, `centerOnFcsit()`, and `locateUser()`.
- `js/pins.js` — Custom category pin renderer (`CATEGORY_PIN_REGISTRY`, `createCategoryDivIcon`, `getMarkerAccessibleName`, `highlightKeywordHtml`, `renderFacilityPins`) for `motorcycle_parking`, `water_dispenser`, and `toilet`.
- `js/sampleFacilities.js` — Offline fallback preview FCSIT facility records matching T08 `FACILITY` + `CATEGORY` fields when the backend server is stopped.
- `js/app.js` — Application bootstrap wiring `220ms` debounced live keyword search (`AbortController` cancellation), dynamic category chips, facility detail modal with deep links, view switching, and `window.FaciliMapApp`.

## Run Locally
Start the backend API (`http://localhost:3000/api`) and serve `/frontend` over HTTP:
```bash
cd frontend
npx serve -l 5173
```
Or with Python:
```bash
python -m http.server 5173 --directory frontend
```
Then open `http://localhost:5173`.

## T47 QA fixes

With the seeded backend running, confirm the public list and 3D pins omit an
inactive facility while the admin table includes it. A general area report
requires a location label; selecting an invalid photo shows an error and a
working **Remove Photo** button. Admin review photos load through
`GET /api/reports/:id/photo` with the admin bearer token. On a 375px screen,
the map's Report button leaves the 3D Controls button tappable.

Run `node --test frontend/test/*.test.mjs` at the repository root for the
automated frontend checks; visually verify the 375px layout in a browser.
