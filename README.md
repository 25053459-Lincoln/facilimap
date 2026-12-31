# FaciliMap

**Campus Facility Finder & Issue Reporter for FCSIT, Universiti Malaya**  
Built by **Spirit Systems (OCC 3)** — WIA2006 Systems Analysis and Design.

FaciliMap helps students and staff quickly locate essential campus facilities around FCSIT (Motorcycle Parking, Water Dispenser, and Toilet), inspect real-time verification timestamps, and submit facility issue reports with photo evidence.

---

## Repository Structure

```text
facilimap/
├── frontend/     # Interactive Leaflet.js map UI, search/filter, detail modal, report & admin views
├── backend/      # Node.js/Express REST API + upload & auth middleware
├── database/     # SQLite 5-table schema, constraints/indexes, and seed data scripts
├── docs/         # Master Data Dictionary, 4-screen wireframes, PDPA & QA documentation
├── .gitignore
└── README.md
```

---

## Port Configuration

| Service | Default Port | Local URL | Notes |
|---|---|---|---|
| **Frontend** | `5173` (or `5500` Live Server) | `http://localhost:5173` | Static HTML/CSS/JS + Leaflet.js + OSM tiles |
| **Backend API** | `3000` (Express) | `http://localhost:3000/api` | Configured via `PORT` in `backend/.env` |
| **Database** | File-based (SQLite) | `database/facilimap.db` | Local SQLite file (gitignored; generated via schema + seed) |

> Make sure `CORS_ORIGIN` in `backend/.env` matches your frontend origin (e.g., `http://localhost:5173` or `http://127.0.0.1:5500`), and set `FACILIMAP_CONFIG.apiBaseUrl` in `frontend/js/config.js` to the active backend URL if needed.

---

## Local Setup Steps

### 1. Clone the Repository
```bash
git clone https://github.com/YJ0310/facilimap.git
cd facilimap
git checkout dev
```

### 2. Database Setup
Use Node.js 22.13+ or 24. From the repository root, create the local SQLite file and seed the FCSIT facilities:

```bash
node database/seed.cjs
node --test database/test/*.test.cjs
```

New databases already use the T54 schema. For an existing database created before T54, back it up and follow the migration steps in [database/README.md](database/README.md).

### 3. Backend Setup (`/backend`)
1. Copy `backend/.env.example` to `backend/.env` (on Windows Command Prompt, from the repository root: `copy backend\.env.example backend\.env`).
2. Set `DB_PATH=../database/facilimap.db` and `CORS_ORIGIN` to the exact frontend origin. For admin login, configure `ADMIN_EMAIL`, `ADMIN_USER_ID`, one of `ADMIN_PASSWORD` / `ADMIN_PASSWORD_HASH`, and `JWT_SECRET` as described in the template. Keep `.env` private.
3. From `backend/`, install and test dependencies, then start the server:
   ```bash
   npm ci
   npm test
   npm start
   ```
4. Check `http://localhost:3000/api/health` in a browser.

### 4. Frontend Setup (`/frontend`)
1. In a second terminal from the repository root, open `/frontend` using VS Code **Live Server** (port `5500`) or serve it locally:
   ```bash
   cd frontend
   npx serve -l 5173
   ```
2. Open `http://localhost:5173` in your browser.

---

## Git Workflow & Feature-Branch PR Rules

### Branch Strategy
- **`main`**: Production-ready, stable release branch. **Protected** — direct pushes are blocked; merges require a Pull Request from `dev` with review.
- **`dev`**: Active Sprint integration branch. **Protected** — direct pushes are blocked; all feature work merges here first via PR.
- **`feature/<scope>`** / **`fix/<scope>`**: Short-lived branches created from `dev` for individual tasks (e.g., `feature/map-search`, `feature/db-schema`, `feature/issue-report`, `fix/mobile-layout`).

### Pull Request Rules
1. **Always branch off `dev`:**
   ```bash
   git checkout dev
   git pull origin dev
   git checkout -b feature/<your-task>
   ```
2. **Keep commits focused and descriptive:**
   - Prefix commits with task ID when applicable, e.g. `feat(T05): add SQLite 5-table schema` or `fix(T18): debounce live keyword search`.
3. **Never commit secrets or local DB binaries:**
   - Verify `.env` and `*.db` / `*.sqlite` files are not staged (`git status`).
4. **Open a Pull Request into `dev`:**
   - Link the relevant Sprint Tracker Task ID in the PR description.
   - Ensure local app runs cleanly with no console/API errors before requesting review.
   - At least **1 teammate / PM review** is required before merging into `dev` or `main`.
5. **Delete merged feature branches** after the PR is merged into `dev`.

---

## Team — Spirit Systems (OCC 3)

| Member | Code | Role |
|---|---|---|
| **Sek Yin Jia** | `SY` | PM / Repo & Integration |
| **Ke Yifan** | `KY` | Data, Dictionary & QA |
| **Li Kaichen** | `LK` | UI/UX & Frontend Leaflet |
| **Lin Junxiao** | `LJ` | Backend API & SQLite DB |

---

## Acknowledgements & Attribution

- **Base Map Data**: © OpenStreetMap contributors, available under the Open Database License (ODbL). Rendered using Leaflet.js (BSD 2-Clause License).
- **3D Floorplan Reference**: The 3D floorplan layout was adapted/referenced from **FSKTM Floor Plan 3D Navigator** by **Yu Zhi Looi** (https://fsktm-floorplan.netlify.app), used with the author's written permission granted via email on 8 December 2026.
