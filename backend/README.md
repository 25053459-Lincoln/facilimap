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

T13 is integrated into `dev`. A custom `DB_PATH` must point at the same seeded file.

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
Tests use automatically allocated local ports and isolated test databases; they do not change your local project database.

## Environment settings

| Name | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | API listening port, 1–65535 |
| `DB_PATH` | `../database/facilimap.db` | Existing seeded SQLite file, resolved relative to `backend/` |
| `ADMIN_EMAIL` | Empty | Single configured administrator login email |
| `ADMIN_USER_ID` | Empty | Existing SQLite USER with role `admin` |
| `ADMIN_PASSWORD` / `ADMIN_PASSWORD_HASH` | Empty | Exactly one password source; see T25 below |
| `JWT_SECRET` | Empty | Random private signing key, at least 32 bytes |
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
The five-table schema, indexes and T13 seed are in `database/`. T25 authentication
is documented below; write endpoints remain separate tasks. API startup does not create or seed
a database; it fails with setup guidance if the file/schema cannot be opened.
`ADMIN_SECRET` was an unused T04 placeholder and has been replaced by T25
settings. Do not put credentials in source control or send them in review messages.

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

## T25 — Admin JWT authentication and CORS

The current USER schema stores IDs and roles, not passwords or emails. T25 uses
one environment-configured administrator mapped to an **existing** admin USER.
It does not create/promote accounts or change the schema. Public facilities,
categories, details and health routes remain public. Report-user authentication
is separate: allowing `X-Reporter-Token` in CORS does not validate that token.

### Local setup (Windows CMD)

From the project root:

```bat
node database/seed.cjs
cd backend
npm ci
if not exist .env copy .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
notepad .env
```

In `.env`, set your own `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ characters), and paste
the generated random value into `JWT_SECRET`. Set
`ADMIN_USER_ID=seed-test-admin` for the local T13 seed. Keep
`ADMIN_PASSWORD_HASH` empty when using `ADMIN_PASSWORD`. Quote your password in
`.env`, especially if it contains `#`. Set `CORS_ORIGIN` to the actual frontend
origin (e.g. `http://127.0.0.1:5500`, without a trailing slash). Save, then run:

```bat
npm test
npm start
```

All auth settings blank permits public-only **development** use; admin requests
return 503. Partial/invalid settings stop startup. `NODE_ENV=production` requires
complete credentials. A configured ID that is missing or has role `user` also
stops startup. Use an explicitly provisioned admin ID for a real deployment.
Never commit `.env`, tokens, password hashes or database files. Use HTTPS when
accessing the service outside local development.

The password is salted and hashed once at startup with Node scrypt
(N=32768, r=8, p=3, 32-byte key), then checked asynchronously with a constant-time
comparison. Alternatively, an operator can generate a hash using exported
`hashPassword()` in `src/password.js` and supply `ADMIN_PASSWORD_HASH` alone.
Its format is `scrypt-v1:<16-byte salt hex>:<32-byte key hex>`; the fixed parameters
are part of that version. Neither option stores plaintext passwords in SQLite.

### API contract for T27

| Request | Input | Success |
| --- | --- | --- |
| `POST /api/admin/login` | JSON `{ "email": "...", "password": "..." }` | 200 with token and user |
| `GET /api/admin/me` | `Authorization: Bearer <access_token>` | 200 `{ "user": { "user_id": "...", "role": "admin" } }` |
| `POST /api/admin/logout` | Same Authorization header | 204, no response body |

Login response:

```json
{
  "access_token": "<JWT>",
  "token_type": "Bearer",
  "expires_in": 3600,
  "user": { "user_id": "seed-test-admin", "role": "admin" }
}
```

Email matching trims whitespace and ignores case; password matching is exact.
Login accepts only the two JSON fields and no query parameters. Missing/invalid
fields return 400, malformed JSON 400, bodies over 100 KB 413, and non-JSON bodies
415. Wrong email/password share the same generic 401 response. Every admin
response has `Cache-Control: no-store`.

JWTs use HS256 only, issuer `facilimap`, audience `facilimap-admin`, subject set to
the configured USER ID, and a unique session ID. Lifetime is one hour. All guarded
requests require a currently active session and recheck the database admin role.
Invalid/expired/revoked tokens return 401; a removed/demoted admin returns 403.
Logout invalidates that token immediately; other sessions remain valid. A repeat
logout with the revoked token returns 401, which the frontend can treat as already
signed out. Never call `response.json()` on the 204 response.

**Single-process Sprint 1 deployment:** active sessions and rate limits are held
in memory. Restarting the API logs everyone out. Do not run multiple workers or
instances without adding a shared session/rate-limit store. The server admits at
most 100 active sessions; expired sessions are pruned. There are no refresh tokens.
Store the bearer token in frontend memory and clear it on logout/401; a page
reload can require login again. Do not put tokens in URLs or browser logs.

### Rate limiting, CORS and shared errors

Login allows 10 attempts per client IP per 15 minutes, including successful and
malformed attempts. Additional attempts return 429 with `Retry-After` seconds and
RateLimit headers. Public reads and authenticated logout are not login-limited.
The app explicitly uses `trust proxy=false`: forwarded IP headers cannot bypass
this limit. Behind a reverse proxy, clients will share the proxy's IP limit until
the deployment's trusted proxy topology is explicitly configured. Do not simply
set `trust proxy=true`.

CORS permits only `CORS_ORIGIN`, with methods GET/POST/PUT/PATCH/DELETE/OPTIONS and
headers `Content-Type`, `Authorization`, `X-Reporter-Token`. It exposes
`Retry-After`; no cookies or credentialed CORS are used. A disallowed origin gets
no CORS permission, not an authentication bypass. Direct HTTP clients must still
pass the admin guard.

All errors use the existing `{ "error": "message" }` envelope. `src/errors.js`
exports `HttpError`, `notFound`, and `errorHandler` for T43. Expected errors may
use `throw new HttpError(409, '...')`; unexpected exceptions return a generic 500
without SQL details, stack traces, credentials or filesystem paths. Mount the
error handler after routes. Express 5 forwards rejected async handlers to it.

### T22 / T27 / T34 integration checklist

- Add future admin routes in `createApp()` before `notFound` and `errorHandler`,
  using `auth.requireAdmin`. The guard is also available as
  `app.locals.requireAdmin`; separate routers can receive it as a dependency.
- Obtain the acting user from `req.auth.userId`, never from request body or headers.
  `req.auth` also contains `role` and `sessionId`.
- T22/T34 use the same guard; T27 sends `Authorization: Bearer ...` on admin calls,
  handles 400/401/403/429/503, and clears local login state after logout.
- Keep frontend Origin consistent with `CORS_ORIGIN`. Display errors as plain text.
- SQLite remains read-only for existing public APIs. T22 must explicitly provide
  its write connection/transaction handling; T25 does not add write permissions.

Example placement inside `createApp`, when implementing T34:

```js
app.get('/api/admin/reports', auth.requireAdmin, (req, res) => {
  // Fetch permitted records using req.auth.userId; implement this in T34.
});
```

### Manual smoke check

With `npm start` running, open a **second** CMD window:

```bat
curl.exe -i http://localhost:3000/api/admin/me
```

Expect 401. To check a full login/logout without typing passwords in shell history,
use the browser developer console on your allowed frontend origin:

```js
const api = 'http://localhost:3000/api';
const login = await fetch(`${api}/admin/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: prompt('Admin email'), password: prompt('Admin password') })
});
if (!login.ok) throw new Error((await login.json()).error);
let session = await login.json();
let headers = { Authorization: `Bearer ${session.access_token}` };
console.log('me:', (await fetch(`${api}/admin/me`, { headers })).status); // 200
console.log('logout:', (await fetch(`${api}/admin/logout`, { method: 'POST', headers })).status); // 204
console.log('revoked:', (await fetch(`${api}/admin/me`, { headers })).status); // 401
session = null;
headers = null;
```

The temporary browser prompt displays the password; use it privately for local
testing only. T27 should use a password input. Automated checks in
`test/auth.test.js` cover password/hash configuration, valid/bad login, session
revocation/expiry/restart, signed-token tampering, live role changes, shared errors,
malformed-payload throttling, forwarded-IP spoofing and CORS preflight. Existing
T14/T15/T21 tests must keep passing.

## T22 — POST /api/admin/facilities

Creates a FACILITY through an authenticated admin session. T25 PR #20 must be
merged before this feature branch is reviewed or merged. The normal server opens
an additional SQLite write connection with foreign keys enabled while the
existing public connection stays read-only. Startup refuses a missing or
schema-less database; run T13 seed first. A failed insert/response lookup rolls
back, so a 500 cannot leave a partially created facility.

Send `Authorization: Bearer <access_token>` from T25 login and JSON:

```json
{
  "category_id": 2,
  "name": "New water dispenser",
  "building": "Block C",
  "floor": "Level 1",
  "latitude": 3.125,
  "longitude": 101.65,
  "opening_hours": "08:00–18:00",
  "status": "operational"
}
```

`category_id` is a positive integer from `GET /api/categories`; the category
must already exist. `name` (nonempty, up to 200 characters), numeric `latitude`
(−90..90), numeric `longitude` (−180..180), and `status` (`operational`,
`maintenance`, `inactive`) are required. `building`, `floor` and
`opening_hours` are optional text up to 200 characters, stored as null if
omitted, blank or explicitly null. Names and optional text are trimmed; control
characters are rejected. No query parameters or extra JSON fields are allowed.
The server allocates `facility_id`; the request cannot set `last_verified_at`.
New facilities remain unverified until T23/T28 verification.

HTTP 201 returns the full T21 detail object, including `category_name`,
`icon_key`, `last_verified_at: null`, `report_count: 0` and a `Location` header
`/api/facilities/<facility_id>`. Use that ID for T23 editing/verification and
T27 selection. Public T14 list, T15 category counts and T21 detail reflect the
new record immediately. The endpoint returns JSON `{ "error": "..." }` on
failure: 400 invalid input or nonexistent category, 401 missing/invalid token,
403 demoted admin, 413 oversized JSON, 415 non-JSON body, 503 missing writer,
and generic 500 on unexpected database errors. Auth errors are checked before
request body parsing. Do not retry a POST blindly after a network timeout;
check the facility list first to avoid creating a duplicate.

Local setup uses the **T22 branch** from the fork, which includes the still-open
T25 changes. On Windows CMD, from the repository root:

```bat
node database/seed.cjs
cd backend
npm ci
if not exist .env copy .env.example .env
npm test
npm start
```

Set your own local T25 admin values in `.env` before starting (see T25 section
above). `ADMIN_USER_ID=seed-test-admin` matches the seeded test admin. In the
T27 frontend, send the JWT via Authorization, display server validation errors
as text and use the returned `facility_id` rather than a guessed ID. For T23,
reuse the same `auth.requireAdmin` guard and writer; its edit and verification
rules are a separate task. T22 does not create its own category or assert an
unverified facility has been visited in person.

## T23 — Edit and verify facilities

Requires the T25 admin login and the T22 writable database. Both routes use
`Authorization: Bearer <access_token>`, have `Cache-Control: no-store` and reject
query parameters. The path ID is the positive decimal `facility_id` from T14/T22;
no leading zeros. Missing facilities return 404.

`PUT /api/admin/facilities/:id` is a **full replacement of editable fields**.
Send JSON with the same required/optional fields and validation as T22 POST.
Omitted optional `building`, `floor` and `opening_hours` are cleared to null.
`facility_id`, `last_verified_at`, `last_verified_by` and other extra fields are
rejected (400); ordinary editing never changes either verification field.
Success returns 200 with the current T21 public detail object.

`POST /api/admin/facilities/:id/verify` records the server's current UTC time
in `last_verified_at` and the authenticated JWT subject in `last_verified_by`.
Send no body or an empty JSON object `{}`. Client-supplied identity/timestamp and
all other fields are rejected (400). Success returns 200 with the public T21
detail fields **plus** `last_verified_by`, for the admin interface only. The
public list/detail continue to expose the timestamp without the verifier ID.
Repeating the action records the new time and current actor; this endpoint
should be called only after the administrator has actually verified the facility.
Provisional seed coordinates remain provisional until checked on site.

Both writes use a transaction: invalid category returns 400, authentication
failures 401/403, malformed/oversized/non-JSON PUT bodies 400/413/415, missing
writer 503, and unexpected database errors a generic JSON 500. The write is
rolled back if the detail response cannot be constructed. Use T25's live token
and do not accept an actor from the request body.

### Existing database upgrade and local verification

Fresh T13 databases have the nullable `FACILITY.last_verified_by` foreign key to
`USER.user_id`. When the T23 server first opens an older T13 database, it adds
that column inside a transaction. Existing rows and `last_verified_at` values
stay intact; their unknown verifier is null. Make a backup before first startup
if local edits matter. This is an additive database migration, with the original
five tables and Node/Express/SQLite stack unchanged.

From the T23 branch, run `node database/seed.cjs` at the repository root, then
`cd backend`, `npm ci`, `npm test`, and `npm start`. Configure the local T25
credentials in `backend/.env` as described above. `node --test database/test/*.test.cjs`
at the root checks database constraints. Test the login with T25, then issue a
PUT using a complete JSON facility object and call verify with the token. Read
`/api/facilities/<id>` to check the new details/time. The automated tests use
temporary databases and exercise an older-schema migration; they do not change
your normal local database.

For T27, send the complete edit form to PUT and use returned `facility_id` and
detail fields; handle 400/401/403/404/503. For T28, attach the JWT, call POST
`/verify` only on a deliberate “Verify Now” action, show the returned time and
never allow the client to choose it. T24 can update `status` through its own
inactive route without touching verification metadata. Merge order for these
stacked branches is T25 PR #20, T22 PR #21, then T23 into `dev`.

## T24 — Soft-delete a facility

`DELETE /api/admin/facilities/:id` requires the T25 admin Bearer token and a
positive decimal facility ID without leading zeros. It sets only
`FACILITY.status = 'inactive'`: the facility row, linked issue reports,
`last_verified_at` and `last_verified_by` remain intact. A repeat DELETE is
safe and returns the same current detail. On success the response is HTTP 200
with the T21 facility detail JSON (`status: "inactive"`, including
`report_count`) and `Cache-Control: no-store`. The route accepts no query
parameters or request body.

Errors use JSON `{ "error": "..." }`: 400 invalid ID, query or body; 401 no
valid token; 403 admin role removed; 404 nonexistent facility; 503 missing
write connection; generic 500 if SQLite fails. The transaction rolls back if
the result cannot be read. The endpoint never runs a SQL DELETE, so existing
`ISSUE_REPORT.facility_id` references remain valid.

From the T24 branch, run `node database/seed.cjs` at the repository root,
then `cd backend`, `npm ci`, `npm test`, and `npm start`. Configure your local
T25 credentials in `backend/.env`, log in through `POST /api/admin/login`, and
send DELETE with `Authorization: Bearer <access_token>`. Read
`GET /api/facilities/<id>` afterwards to check `status: "inactive"` and the
unchanged report count. Automated tests create temporary databases, so they
do not edit your local seed file. T14's unfiltered list and T15's category
counts still include inactive records; T27 should use the explicit
`?status=operational` filter if its view must exclude them. Whether public
views should hide inactive facilities by default is a separate product choice.

This branch builds on T23. Merge the stacked PRs in order: T25 #20, T22 #21,
T23 #22, then T24 into `dev` after review.

## T31 — Report photo processing and private media

T31 prepares the multipart photo handler for T32's `POST /api/reports` and
exposes `GET /api/reports/:id/photo`. The accompanying T54 migration adds
`ISSUE_REPORT.reporter_token_hash`, which must contain the lowercase hex SHA-256
hash of the T36 UUID v4 reporter token. Run the T54 migration before starting
the API with a pre-existing database. If an old table is used, photo reads fail
closed with 503.

T32 can call `parseReportMultipart(req, { directory: config.photoDirectory })`
for `multipart/form-data`; it returns `{ fields, photo }`, where `photo` is null
or `{ photoRef, mimeType, size }`. For JSON reports without a photo, T32 uses
its normal JSON parser. `storeReportPhoto` accepts only JPEG/PNG bytes with a
matching declared MIME type. The incoming file may be at most 5 MiB; the
decoded image is re-encoded with no EXIF or other source metadata. Encoded
output is also limited to 5 MiB. Invalid/spoofed/undecodable images return
415; oversize input/output returns 413. Temporary files are removed on failure.
T32 must call `removeReportPhoto(photo.photoRef, config.photoDirectory)` if its
report validation/INSERT/transaction fails after multipart parsing, and store
only `photo.photoRef` in `ISSUE_REPORT.photo_ref`. The directory defaults to
`../private-uploads`, outside the frontend and ignored by git; use persistent,
non-public storage in deployment. Never expose it via static middleware.

For private reads, the requester supplies either `X-Reporter-Token: <the same
UUID v4 token used to submit the report>` or `Authorization: Bearer <admin JWT>`.
The former is hashed and compared to the stored owner hash; the latter uses
T25's live admin session and current role check. A different reporter, absent
photo, unknown ID, or missing file yields 404. Invalid admin JWTs yield 401;
removed admin roles yield 403. Success streams JPEG/PNG with
`Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.
Clients should fetch this endpoint as a Blob with the relevant header, then
revoke the object URL after displaying it (T38/T39). Do not put a token in a
URL or a public `<img src>`.

Run `npm ci && npm test` inside `backend/`, and
`node --test database/test/*.test.cjs` from
the repository root. Automated media tests use temporary databases and photo
directories. T31 adds no report creation endpoint; T32 integrates this handler.

## T32 — POST issue reports

`POST /api/reports` accepts `application/json` without a photo or
`multipart/form-data` with one optional `photo`. Pass the persistent T36 UUID v4
in `X-Reporter-Token`; a missing or malformed token returns JSON 401. The raw
token is never stored. The API stores its SHA-256 hash for T33 ownership checks.
Set `pdpa_consent` to JSON `true` or multipart string `true`.

Required fields are `description` (1–1000 characters), a valid reported pin
(`latitude`/`longitude` as currently sent by T36, or
`reported_lat`/`reported_lng`), and **either** a positive `facility_id` or a
nonempty `custom_location` (max 200 characters). Do not submit both coordinate
name pairs. Facility IDs must exist; `custom_location` may accompany a facility
ID. The API writes `reported_lat`/`reported_lng`, `pending` status, optional
private `photo_ref`, and a server timestamp. A 201 response contains
`report_id`, submitted fields, `status`, `created_at`, and `has_photo`; it does
not return the token hash or storage path. T33 can query by the hash of the
same `X-Reporter-Token`, and T36 can display the returned `report_id`/`status`.

Each Node process permits up to 30 attempts per IP and 10 per valid reporter
token per 15 minutes; 429 includes `Retry-After`. Invalid-token attempts count
against the IP limit. The default direct connection ignores forged
`X-Forwarded-For`. Only when running behind a known reverse proxy, put its
specific IP/CIDR in `TRUSTED_PROXY_IPS` in `backend/.env` and ensure that proxy
overwrites forwarding headers. Never use a blanket `trust proxy: true`. In-memory
limits reset after a Node restart and require shared storage if the deployment
uses multiple Node processes.

From the repository root, run `node database/seed.cjs` for a fresh DB, or back
up and run `node database/migrate_t54.cjs` for an existing old DB. Then from
`backend/` run `npm ci`, `npm test`, `npm start`. Example JSON request:

```sh
curl -i -X POST http://localhost:3000/api/reports \
  -H "Content-Type: application/json" \
  -H "X-Reporter-Token: <your-persistent-UUID-v4>" \
  -d '{"facility_id":1012,"description":"Tap is broken","latitude":3.12835,"longitude":101.650219,"pdpa_consent":true}'
```

T36 currently sends `facility_id: null` for its General FCSIT option, but has
no `custom_location` input. Its owner should add a location label and pass it
as `custom_location` in JSON or multipart; until then, general reports return
400. Linked facility reports work with the existing T36 payload. T36's
reporter-token generator should also remove its `Math.random()` fallback so a
security-sensitive token is never generated without a cryptographic source.

## T33 — My reports

`GET /api/reports/mine` requires the same UUID v4 `X-Reporter-Token` used for
`POST /api/reports`. It hashes the token before querying and returns a JSON
array containing only that token's reports. A valid token with no reports gets
`200 []`; a missing or malformed token gets JSON 401. Query parameters are not
accepted. Responses use `Cache-Control: private, no-store`.

Each row includes `report_id`, `facility_id`, nullable `facility_name` (from a
LEFT JOIN), `custom_location`, `description`, `reported_lat`, `reported_lng`,
`status`, `created_at`, and boolean `has_photo`. Rows are newest first, with
`report_id` breaking timestamp ties. No raw token, token hash, storage path or
other reporter's records are exposed. T38 can fetch a photo for a row with
`has_photo: true` using `GET /api/reports/:id/photo` and the same token header;
it should create and later revoke a Blob URL. Keep the token in the header,
never in a URL. The API returns 503 until the T54 migration is present.

After seeding or migrating the database, run `npm ci`, `npm test`, and
`npm start` from `backend/`. With the token you used when submitting:

```sh
curl -i http://localhost:3000/api/reports/mine \
  -H 'X-Reporter-Token: <same-persistent-UUID-v4>'
```

T33 is based on T32. Review and merge the prerequisite T54/T31/T32 commits
into `dev` before merging T33; compare the PR files after each merge.

## T34 — Admin report queue

`GET /api/admin/reports` requires a live T25 admin JWT in the `Authorization:
Bearer <token>` header. The optional `?status=` filter accepts database values
`pending`, `in_review`, `resolved`, `rejected` and the task's display labels
`Submitted` (= pending) and `Verified` (= in_review), case-insensitively.
Unknown or repeated parameters get JSON 400. Authentication is checked before
report data is read. The response uses `Cache-Control: no-store`.

The result is a newest-first JSON array. Its LEFT JOIN includes general reports
whose `facility_id` is null. Each row includes facility name/building/floor,
custom location, both `reported_lat`/`reported_lng` and legacy
`latitude`/`longitude` coordinate names for T39, canonical status, timestamp,
boolean `has_photo`, and ordered `review_logs` for T35. It does not expose
`reporter_token_hash` or the private photo storage reference. T39 should fetch
photos with its admin JWT via `GET /api/reports/:id/photo`.

After configuring `backend/.env` and seeding or migrating the database, run
`npm ci`, `npm test`, and `npm start` from `backend/`. Log in via
`POST /api/admin/login`, then request `/api/admin/reports?status=Submitted`
with the returned Bearer token. A missing/invalid JWT returns 401; a revoked
admin role returns 403. This branch builds on T33 and includes its prerequisite
commits until they reach `dev`.

## T35 — Admin report status transitions

`PATCH /api/admin/reports/:id/status` requires a live T25 admin Bearer JWT and
JSON `{ "status": "in_review" }` (also accepts the display label `Verified`).
Only `pending` (Submitted) to `in_review` (Verified) or `rejected`, and
`in_review` to `resolved` or `rejected` are allowed. Same-state, skipped, and
final-state changes return JSON 409. Invalid IDs or input return 400; missing
reports return 404. The authenticated JWT user ID, never a supplied actor ID,
is recorded in `ADMIN_REVIEW_LOG`.

The status update and audit insert run in one SQLite `BEGIN IMMEDIATE`
transaction, with rollback if either fails. The response includes `report_id`,
canonical `status`, and full ordered `review_logs` so T39 can update its queue
without losing the audit history. A missing write connection returns 503.
The admin route uses `Cache-Control: no-store`.

Run `npm ci`, `npm test`, then `npm start` in `backend/` after seeding/migrating.
With an admin JWT, submit a JSON PATCH to
`/api/admin/reports/<id>/status`, then fetch `/api/admin/reports` to check the
status and new log. This branch builds on T34; review and merge T32 #35,
T33 #36 and T34 #37 before T35, then refresh its changed-file list.

## T43 — API errors and input sanitization

All API failures use a JSON object with one `error` string and an appropriate
HTTP status: 400 for invalid fields/JSON, 401 for missing or invalid credentials,
403 for a valid credential without admin permission, 404 for unknown resources
or another reporter's photo, 409 for invalid report status transitions, 413
for oversized bodies/photos, 415 for unsupported content/photo types, 429 for
rate limits, and a generic 500 for unexpected server/SQLite errors. The API
also uses 503 when its configured database or required migration is unavailable.
Errors carry `Cache-Control: no-store`; private report responses retain
`private, no-store`, including errors. Internal paths, SQL messages, stack
traces and credentials must not appear in responses.

Text inputs for facility records, report descriptions/locations and facility
keyword search reject ASCII control characters (including NUL, newline and
DEL). Printable Unicode is allowed. Existing field length, enum and SQL
parameter binding checks still apply. The shared error handler is the only
place that formats exceptions; public facility routes now pass validation and
database exceptions through it. This keeps T46 QA responses consistent.

From the repository root, check the database suite; from `backend/`, install
locked dependencies and run the API suite:

```sh
node --test database/test/*.test.cjs
cd backend
npm ci
npm test
```

With a seeded database, run `npm start` from `backend/` and try a valid
`/api/facilities`, `/api/categories`, and malformed
`/api/facilities?q=bad%0A`. The malformed request should be 400 JSON; an
unexpected database failure must instead be 500 with a generic message.
For T46, also check admin 401/403/429, report 409/413/415 and private photo
404 against the existing route tests. Tests use temporary databases and do
not alter the local seeded file. No database migration or new dependency is
required for T43.
