# Pathwise

**See what every course decision costs before you make it.**

Pathwise is a full-stack academic audit, deterministic semester planner, what-if blast-radius simulator, and rule-pack administration platform built for Computer Science degree programs (`BSCS`, `BSAI`, `BSSE`, `BSDS`).

Every calculation—CGPA/SGPA, prerequisite eligibility, dead-end elective warnings, semester roadmaps, and failure/withdrawal impact—is computed by a **100% deterministic TypeScript rule engine** with explicit clause citations and zero AI guesswork.

---

## Core Principles

- **100% Deterministic & Explainable** — Every eligibility status, GPA calculation, warning, and plan cites its exact rule source (`{ doc, clause, verified }`). Where official regulations omit a clause (such as summer credit caps or repeat policies), Pathwise displays an explicit amber **Unverified** indicator rather than guessing silently.
- **Isolated What-If Simulations** — Modeling a failed, dropped, withdrawn, or postponed course runs on a cloned copy of the student's academic record. Saved grades and attempts are never modified unless the student explicitly confirms **Apply to my record**.
- **Strict Role & Privacy Isolation** — Student records, roadmaps, and simulations are scoped strictly to the authenticated user ID on the server. Department administrators manage rule packs only and receive `403 Forbidden` on student data endpoints.
- **Versioned, Immutable Rule Packs** — Published Schemes of Study are locked (`409 Conflict` on direct edits) so historical audits remain reproducible. Updates follow a `DRAFT → Validate (DAG cycle & credit checks) → Publish` workflow.

---

## Features

### Student Workspace
- **Academic Dashboard** — Live CGPA, passed/in-progress/remaining credit hours, academic standing (`Good`, `Probation`, `Dismissal risk`), term-by-term SGPA/CGPA trend chart with 2.00 probation threshold, degree category progress, and next-term course recommendations.
- **Academic Record** — Term-grouped transcript editor with grade scale validation, automatic repeat-attempt tracking, and instant SGPA/CGPA recalculation.
- **Degree Audit** — Full Scheme of Studies grouped by category (`Completed`, `In progress`, `Eligible`, `Blocked`, `Optional`, `Not applicable`). Inspect any course to see missing prerequisite groups, unlocked downstream courses, chain depth, and dead-end elective warnings (e.g., `MTH105` when `MTH104` is unavailable).
- **Deterministic Semester Planner** — Generates validated multi-term roadmaps under three strategies:
  - **Fastest** (up to 21 CH / regular term)
  - **Balanced** (up to 18 CH / regular term)
  - **Lowest Risk** (up to 15 CH / regular term)
  - Optional Summer term toggle, manual term-to-term course reordering with live prerequisite/credit/offering validation, and saved roadmap snapshots.
- **What-If Consequence Simulator** — Select any in-progress or remaining course and simulate `FAIL`, `WITHDRAW`, `DROP`, or `POSTPONE` to inspect baseline vs. scenario graduation terms, semester delay, CGPA delta, earliest retake term, and full downstream dependency chains.

### Department Rule Administration
- **Schemes of Study** — Import versioned JSON rule packs with dry-run & blocking validation (schema integrity, prerequisite references, prerequisite DAG acyclicity with exact cycle paths, and credit arithmetic), edit drafts, publish immutable versions, and clone published schemes into new draft versions.
- **Department Course Catalog** — Searchable catalog CRUD with theory/lab/total credit consistency checks.
- **Seasonal Course Offerings** — Configure Fall/Spring/Summer availability with verification flags and source notes.
- **Academic Regulation Policies** — Versioned policy sets (`CUI UG Regulations 2006`) storing grade scales, credit caps, probation/dismissal thresholds, and clause-level provenance.
- **Audit Log** — Every administrative import, update, and publish action is logged to `admin_audit_logs`.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript (strict), Vite, Tailwind CSS v4, React Router, TanStack Query, Recharts, Lucide Icons |
| **Backend** | Node.js, Express, TypeScript, Zod, Helmet, CORS, Express Rate Limit, bcryptjs, JSON Web Tokens |
| **Database** | PostgreSQL + Drizzle ORM (`pg` Pool) |
| **Authentication** | Signed `httpOnly` session cookies + Bearer JWT fallback (plus optional Firebase Google Sign-In) |
| **Testing** | Node native test runner (`node:test` via `tsx`) for pure deterministic engine suites |

---

## Project Structure

```text
├── engine/                 # Pure, deterministic academic engine (zero DB / Express / clock deps)
│   ├── audit.ts            # Degree audit, category progress, dead-end risk detection
│   ├── consequence.ts      # What-if blast-radius & graduation delay simulator
│   ├── gpa.ts              # SGPA/CGPA, repeat policies, probation & dismissal standing
│   ├── graph.ts            # Prerequisite DAG traversal, descendants, cycle detection
│   ├── planner.ts          # Deterministic Fastest / Balanced / Lowest-Risk roadmap generator
│   ├── prereq.ts           # CNF (AND of OR-groups) prerequisite & corequisite evaluator
│   ├── requiredSet.ts      # Track-aware required course & elective slot resolver
│   ├── schemeValidator.ts  # JSON rule-pack validator (schema, refs, DAG cycles, credits)
│   ├── terms.ts            # Academic term ordering & semester arithmetic
│   └── __tests__/          # Unit test suite (12 deterministic test suites)
├── shared/                 # Shared TypeScript domain contracts & Zod validation schemas
├── data/                   # Versioned seed rule packs (regulations-2006, bscs-fa24, bsai-fa26)
├── server/                 # Express API v1, auth middleware, services & Drizzle repositories
├── src/
│   ├── db/                 # Drizzle PostgreSQL schema (17 tables) & connection pool
│   ├── components/         # Reusable Pathwise UI primitives (RuleChip, CourseNode, StatTile, etc.)
│   ├── features/           # Student (Dashboard, Record, Audit, Planner, Simulate, Profile) & Admin views
│   └── lib/                # Axios API client, AuthContext, optional Firebase client/admin loaders
├── server.ts               # Express entrypoint (mounts Vite middleware in dev, dist/ in prod)
└── docker-compose.yml      # Local PostgreSQL 16 service for standalone development
```

---

## Supported Programs & Seed Data

On the first API request, Pathwise idempotently seeds:
- **Regulations**: `CUI UG Regulations 2006` (11-grade 4.00 scale, `D` pass grade, 12–21 CH regular term limits, probation `< 2.00`, dismissal risk after 2 successive probations).
- **Programs**: `BSCS`, `BSAI`, `BSSE`, `BSDS`.
- **Published Schemes**: `FA24-BCS` (`BSCS`) and `FA26-BAI` (`BSAI`); `BSSE` and `BSDS` are ready for validated JSON import via the Admin console.
- **Demo Student Accounts** (accessible from the Landing / Sign-in pages for immediate exploration):
  - **Ayesha Khan** (`BSCS · FA24-BCS`) — mid-degree student with completed history, a repeated course, and in-progress `CSC241` ready for what-if simulation.
  - **Bilal Ahmed** (`BSAI · FA26-BAI`) — early-stage BSAI student.

---

## Getting Started (Local Development)

### Prerequisites
- Node.js 20+
- PostgreSQL 16+ (or Docker Desktop to use the included `docker-compose.yml`)

### 1. Clone & Install
```bash
git clone https://github.com/Hamzaiftikhar01/Pathwise.git
cd Pathwise
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your local PostgreSQL connection details and a strong session secret:

```bash
cp .env.example .env
```

Required database variables for local PostgreSQL:
```env
SQL_HOST=127.0.0.1
SQL_USER=pathwise
SQL_PASSWORD=change_me_local_only
SQL_DB_NAME=pathwise
JWT_SECRET=replace-with-at-least-32-random-characters
```

*(Optional)* Configure `ADMIN_EMAIL` / `ADMIN_PASSWORD` to pre-provision an administrator, or leave them blank to claim the first-run Admin account via the Sign-in page. For Google Sign-In, set the `VITE_FIREBASE_*` and `FIREBASE_PROJECT_ID` variables (or place a gitignored `firebase-applet-config.json` in the project root using `firebase-applet-config.example.json` as a template).

### 3. Start PostgreSQL & Push Schema
```bash
docker compose up -d
npm run db:push
```

### 4. Run the Development Server
```bash
npm run dev
```
Open **`http://localhost:3000`**. Seed data is populated automatically on first load.

---

## Scripts & Verification

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express API + Vite dev server on port `3000` |
| `npm run build` | Build production frontend assets into `dist/` |
| `npm run start` | Run production Express server serving `dist/` |
| `npm run lint` | Run strict TypeScript typechecking (`tsc --noEmit`) |
| `npm run test:engine` | Run all deterministic academic engine unit tests |
| `npm run db:push` | Push Drizzle ORM schema to PostgreSQL |

---

## API Overview (`/api/v1`)

- **Auth & Profile**: `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `POST /auth/demo-student`, `GET /auth/session`, `GET /me`, `PUT /me/profile`
- **Student Academics** *(STUDENT role only, strictly scoped to session user)*:
  - `GET /record`, `POST /record/attempts`, `PATCH /record/attempts/:id`, `DELETE /record/attempts/:id`
  - `GET /gpa`, `GET /audit`, `GET /eligibility`
  - `POST /plans/generate`, `GET/POST/PATCH/DELETE /plans`
  - `POST /simulate`, `GET /simulations`, `POST /simulations/:id/apply`
- **Rule Administration** *(ADMIN role only, zero access to student tables)*:
  - `GET /admin/schemes`, `POST /admin/schemes/import`, `PATCH /admin/schemes/:id`, `POST /admin/schemes/:id/validate`, `POST /admin/schemes/:id/publish`, `POST /admin/schemes/:id/new-version`
  - `GET/POST/PATCH /admin/courses`, `GET/PUT /admin/offerings`, `GET/POST /admin/policies`, `GET /admin/audit-logs`

---

## Disclaimer

> Pathwise is a planning aid. Official records and registration remain with the university.
