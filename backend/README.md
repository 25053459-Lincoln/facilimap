# T04 — Backend initialization

Selected stack: **Node.js + Express**, with **SQLite** planned for T05/T06.
Use Node.js 22.13+ or Node.js 24 (built-in SQLite is required). The repository's existing top-level folders are unchanged.

## Run locally

Open a terminal in `facilimap/backend`:

```sh
npm ci
```

Copy `.env.example` to `.env`:

- Windows PowerShell: `Copy-Item .env.example .env`
- Windows Command Prompt: `copy .env.example .env`
- macOS/Linux: `cp .env.example .env`

Before starting, initialize the database using T13 from the repository root:

```sh
node database/seed.cjs
```

T13 is PR #12. Merge it before integrating this task. If it is still pending,
its seed script can be run from its checkout against this checkout's absolute
`database/facilimap.db` path. Do not copy T13 files into this PR.
A custom `DB_PATH` must point at the same seeded file.

Then start the API from `backend/`:

```sh
npm run dev
```

For a regular run without file watching, use `npm start`.
Open http://localhost:3000/api/health in a browser. Expected HTTP 200:

```json
{"status":"ok"}
```

Stop the server with Ctrl+C. Run `npm test` for automated checks.
Tests use an automatically allocated local port and do not create a database.

## Environment settings

| Name | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | API listening port, 1–65535 |
| `DB_PATH` | `../database/facilimap.db` | Existing seeded SQLite file, resolved relative to `backend/` |
| `ADMIN_SECRET` | Empty | Reserved for later authentication; not used by the public health route |
| `CORS_ORIGIN` | `http://localhost:5173` | Exact allowed browser origin |

`.env` is loaded from `backend/` even if started from another directory.
Existing operating-system environment variables take precedence. No secrets or
database paths are returned by the API. The root `.gitignore` already excludes
real `.env` files and allows `.env.example`.

For Live Server, set `CORS_ORIGIN` to the actual frontend origin, for example
`http://127.0.0.1:5500`. `localhost` and `127.0.0.1` are different origins.
The frontend API base URL should be `http://localhost:3000/api` (adjust for `PORT`).
CORS controls browser access to responses; it is not authentication.

## Scope and next tasks

T04 provides the Express entry point, configuration loading/validation, CORS,
JSON parsing, health endpoint, JSON error responses and shutdown handling.
The health endpoint reports API liveness only, not database readiness.

T14 opens the existing SQLite database read-only using Node built-in SQLite.
The five-table schema, indexes and T13 seed are in `database/`. Authentication
and write endpoints remain separate tasks. API startup does not create or seed
a database; it fails with setup guidance if the file/schema cannot be opened.
Generate a private local `ADMIN_SECRET` before later authentication work, e.g.
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
Do not put that value in source control or send it in a review message.

Submit this task on a feature branch with a PR targeting `dev`; the team reviews
and merges it according to the root README.


## T14 — GET /api/facilities

Public read endpoint. Returns a JSON **array**, including `[]` for no matches.
Results are ordered by `facility_id` ascending. Filters combine with AND.

| Parameter | Accepted value | Behavior |
| --- | --- | --- |
| `category` | T07 icon key or positive integer category ID | Exact category match |
| `q` | Up to 200 characters after trimming | Literal substring of name, building, floor and category name |
| `status` | `operational`, `maintenance`, `inactive` | Exact lowercase status |

Omitted/blank filters are ignored; `category=all` and `status=all` are also ignored
for frontend chips. Without a status filter, all statuses (including inactive)
are returned. The client can choose a status explicitly. Unknown category IDs
return `[]`; unknown category keys, invalid statuses/IDs, repeated parameters,
unknown parameter names, NUL or oversized keywords return JSON 400.
SQLite's built-in `lower` is ASCII case-insensitive; non-ASCII text matches
literally without full Unicode case folding. `%`, `_`, quotes and backslashes
are ordinary search characters, not wildcards or SQL. SQL values are bound.

Examples:

```text
http://localhost:3000/api/facilities
http://localhost:3000/api/facilities?category=water_dispenser
http://localhost:3000/api/facilities?category=2&q=Block%20A&status=operational
```

Each item has `facility_id`, `category_id`, `category_name`, `icon_key`, `name`,
`building`, `floor`, `latitude`, `longitude`, `opening_hours`, `status`, and
`last_verified_at`. IDs and coordinates are JSON numbers. Nullable values remain
null; neither verification times nor opening hours are invented. T11 provenance
still applies to provisional coordinates. No user or report records are exposed.

Errors have `{ "error": "..." }`. Validation errors use 400; an app configured
without a database returns 503; unexpected query errors return a generic 500.
The normal server opens the database once at startup, fails fast for setup
errors and closes the connection on shutdown/listen errors. It does not expose
SQL details or filesystem paths in HTTP responses. `/api/health` stays a liveness
check. This read-only connection will need an explicit extension for later write
tasks; T14 introduces no authentication or write access.

### Frontend / downstream handoff

For T18, construct filters with `URLSearchParams`, check `response.ok`, then pass
`await response.json()` directly to `window.FaciliMapApp.setFacilities(rows)`.
Use `AbortController` or a request sequence number so stale search responses
cannot replace newer results. Frontend search/debounce wiring belongs to T18.

For T21, use SQL `facility_id` as the detail identifier; it is distinct from the
T12 source string ID. No `/api/facilities/:id` route is added in this task.
The explicit public field selection and database module are available for reuse.
T15's categories endpoint is documented below.

### Verification checklist

- Seed using T13; run `npm ci` and `npm test` in `backend/`.
- Start with `npm start`; unfiltered seed data returns 14 rows.
- Category keys and equivalent IDs agree; combined filters narrow results.
- Empty/no-match searches, quotes and wildcard characters behave as documented.
- Invalid/repeated filters return 400; database failures do not leak SQL details.
- Stop with Ctrl+C; no local `.env`, database binaries or node_modules are committed.


## T15 — GET /api/categories

Public read endpoint with no query parameters. Returns a JSON array ordered by
`category_id` ascending. Example with the current T13 seed:

```json
[
  {"category_id":1,"name":"Motorcycle Parking","icon_key":"motorcycle_parking","facility_count":1},
  {"category_id":2,"name":"Water Dispenser","icon_key":"water_dispenser","facility_count":6},
  {"category_id":3,"name":"Toilet","icon_key":"toilet","facility_count":7}
]
```

Names and icon keys come from CATEGORY. IDs and counts are JSON numbers.
Counts include **all facility statuses**, matching T14 without a status filter.
They are global category totals, not counts of the current keyword/status search.
Categories with no facilities remain present with `facility_count: 0`; no
categories returns `[]`. Counts are queried on each request, not hard-coded.
The API returns the T07 icon key, not SVG/HTML, a URL or a new icon definition.

Unsupported query parameters return JSON 400. A missing injected database
returns 503; unexpected database errors return a generic 500. Error bodies use
`{"error":"..."}` as with T14. Normal startup requires a seeded database.

### T19 integration checklist

- Fetch `/api/categories`, check `response.ok`, then read the response array.
- Render labels as text from `name`; render icons using the existing frontend
  icon-key mapping and its fallback for unknown keys.
- Use numeric `category_id` for chip selection and request
  `/api/facilities?category=<id>` through `URLSearchParams`.
- Keep zero-count categories visible; handle an empty list and failed requests.
- An "All" chip can sum `facility_count`; its unfiltered seed total is 14.
- If keyword/status filters are active, label these counts as category totals
  or calculate visible counts separately. Do not imply they reflect that search.

### Implementation and verification

T15 adds `src/categories.js`, mounts the route in `src/app.js`, and adds
`test/categories.test.js`. It reuses T14's read-only SQLite connection and
introduces no dependency, migration or frontend change.

After T13 and T14 are integrated, run from the repository root:

```sh
node database/seed.cjs
cd backend
npm ci
npm test
npm start
```

Open `http://localhost:3000/api/categories`. With an unchanged seed, counts
are 1 / 6 / 7 and sum to the 14 rows from `/api/facilities`. Tests cover empty
categories/database, updated counts/labels, all statuses and JSON error cases.
This branch builds on T14; merge order is T13 (#12), T14 (#13), then T15 into
`dev`. Until T14 merges, a comparison against `dev` also includes T14 changes.

## T21 — GET /api/facilities/:id

Public detail endpoint for T26. Use the numeric `facility_id` returned by T14
(e.g. `/api/facilities/1012`), not the T12 source string ID or a category ID.
Returns one JSON **object**, with all T14 fields plus numeric `report_count`.
The existing nullable fields, including `last_verified_at`, remain null when
unknown. T26 should display "Not yet verified" for a null verification time.
All facility statuses can be retrieved, consistent with the T14 default list.

`report_count` is the total number of ISSUE_REPORT rows linked to this facility
across pending, in_review, resolved and rejected statuses. It is not an open-issue
count. Unlinked reports and reports for other facilities are excluded. Multiple
admin review events do not increase the count. Counts are queried per request;
no reports gives 0. No report text, photo references or user identities are exposed.
Fresh T13 seed data contains no reports, so all seeded details return 0.

IDs must be positive safe integers written as decimal digits without leading
zeros. Invalid IDs return 400, a valid ID with no facility returns 404. Query
parameters are not supported (400). Missing database injection returns 503;
unexpected database errors return a generic 500. Errors use `{"error":"..."}`.

Implementation: `src/facilities.js` shares the explicit public field list with
T14 and binds the ID in SQL. `src/app.js` validates the path and mounts the route.
`test/facility-detail.test.js` covers nullable/verified details, status visibility,
report counts, unrelated reports, multiple review events, invalid/missing IDs,
private field exclusion and database failures. No schema, dependency or framework
change is needed. Existing report-facility indexes support the count query.

### Run locally (Windows CMD)

From the project root, using Node.js 24 or 22.13+:

```bat
node database/seed.cjs
cd backend
npm ci
if not exist .env copy .env.example .env
npm test
npm start
```

With the unchanged T13 seed, open `/api/facilities/1012`: expect Block B L1 Water
Dispenser, `last_verified_at: null` and `report_count: 0`. `/api/facilities/999999`
returns 404; `/api/facilities/abc` returns 400. T14 list and T15 category responses
retain their existing contracts. Tests use isolated databases, not local data.

### T26 handoff checklist

- Read `facility_id` from the selected T14 row and fetch `/api/facilities/<id>`.
- Handle loading, 404 and other non-OK responses before rendering the object.
- Cancel/ignore stale requests when selection changes or the modal closes.
- Render name/building/floor/opening hours as text; handle nullable values.
- Display `last_verified_at` only when present and show `report_count` as total
  reports, not unresolved issues. Use `icon_key` with the existing icon mapping.
- This endpoint requires no login; submitting reports remains a separate,
  authenticated task. Keep report content and identities out of this public modal.
