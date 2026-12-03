# FaciliMap Frontend (`/frontend`)

Static HTML/CSS/ES-module frontend for **T10 (Frontend & Leaflet Base)**, **T16 (Leaflet Map at FCSIT)**, **T17 (Custom Category Pins)**, **T18 (Live Keyword Search)**, and **T19 (Category Filter Chips)**, aligned with the T09 wireframes and T07/T08/T14/T15 specifications.

## Structure
- `index.html` — Semantic app shell (navbar, debounced search bar, dynamic T07 category chips, Leaflet map stage + toolbar + live coordinate readout + pin legend, detail modal shell, mobile bottom sheet & tab bar).
- `css/styles.css` — Responsive stylesheet supporting desktop split layout (`1440px`), custom SVG category pins, chip count badges, search match highlights, and mobile collapsible bottom sheet (`375px`, zero horizontal overflow).
- `js/config.js` — Shared `FACILIMAP_CONFIG` (`apiBaseUrl`, FCSIT UM center `[3.1282, 101.6506]`, campus `maxBounds`, OpenStreetMap tile URL & attribution, and T07 categories).
- `js/api.js` — `T14` & `T15` REST client (`buildFacilitiesUrl`, `fetchFacilities`, `buildCategoriesUrl`, `fetchCategories`, `sanitizeSearchQuery`).
- `js/filters.js` — Dynamic category filter chips (`renderCategoryChips`, `computeFallbackCategories`) synced with `GET /api/categories` counts, toggle-to-All behavior, and keyboard arrow navigation.
- `js/map.js` — Dedicated Leaflet map module (`createCampusMap`): initializes OSM tiles, metric scale bar, FCSIT focus circle & center marker, `facilityLayer` group, `centerOnFcsit()`, and `locateUser()`.
- `js/pins.js` — Custom category pin renderer (`CATEGORY_PIN_REGISTRY`, `createCategoryDivIcon`, `getMarkerAccessibleName`, `highlightKeywordHtml`, `renderFacilityPins`) for `motorcycle_parking`, `water_dispenser`, and `toilet`.
- `js/sampleFacilities.js` — Offline fallback preview FCSIT facility records matching T08 `FACILITY` + `CATEGORY` fields when the backend server is stopped.
- `js/app.js` — Application bootstrap wiring `220ms` debounced live keyword search (`AbortController` cancellation), dynamic category chips, view switching, card/pin selection sync, and `window.FaciliMapApp`.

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
