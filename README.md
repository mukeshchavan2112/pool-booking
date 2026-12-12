# CueSlot — Pool Booking Platform

Full-stack pool, 9-ball, and snooker table booking platform built with **FastAPI + PostgreSQL 15** (Milestone 1) and **React + Vite + Tailwind CSS** (Milestone 2).

---

## Part 1 — Backend (FastAPI + PostgreSQL)

## Technology Stack

- **Language:** Python 3.11+ (Docker image runs Python 3.12)
- **Framework:** FastAPI (synchronous architecture)
- **Database:** PostgreSQL 15+
- **ORM & Migrations:** SQLAlchemy 2.x (synchronous sessions) & Alembic
- **Validation & Settings:** Pydantic v2 & `pydantic-settings`
- **Auth:** Google Identity Services (`google-auth`) + JWT (`python-jose`)
- **Driver:** `psycopg` 3
- **Testing:** `pytest` + `httpx`
- **Containerization:** Docker & Docker Compose

## Architecture

Modular layered backend under `backend/app/`:

- `api/routes/`: Thin HTTP route handlers registered under `/api`.
- `api/dependencies.py`: Reusable `get_current_user` and `require_role` dependencies.
- `schemas/`: Separate Pydantic v2 request and response schemas (Decimal money, aware ISO 8601 timestamps).
- `services/`: Business logic, ownership checks, availability calculation, booking rules, and admin actions.
- `db/models/`: SQLAlchemy 2.x declarative models for `users`, `venues`, `pool_tables`, and `bookings`.
- `core/`: Configuration (`config.py`), Google/JWT security (`security.py`), exception handlers (`exceptions.py`), and logging (`logging.py`).
- `utils/`: Timezone (`UTC` / `Asia/Kolkata`) and hour-alignment helpers.

## Database Schema

Exactly four application tables using PostgreSQL-native ENUM types (`user_role`, `game_type`, `booking_status`):

1. **`users`**: `id`, `email` (unique, normalized lowercase), `name`, `google_sub` (unique), `role`, `is_active`, `created_at`.
2. **`venues`**: `id`, `owner_id` (FK `users.id`), `name`, `address`, `city` (`ix_venues_city`), `open_time`, `close_time`, `price_per_hour` (`> 0`), `is_active`, `created_at`. Operating hours are whole-hour boundaries in `Asia/Kolkata` without crossing midnight.
3. **`pool_tables`**: `id`, `venue_id` (FK `venues.id` `ON DELETE CASCADE`), `label`, `game_type`, `is_active`, `UNIQUE(venue_id, label)`.
4. **`bookings`**: `id`, `user_id`, `table_id`, `start_time` (`TIMESTAMPTZ`), `end_time` (`TIMESTAMPTZ`), `price_at_booking` (`NUMERIC(8,2)`), `status`, `created_at`, `cancelled_at`. Includes `ix_bookings_user (user_id, start_time DESC)`, `ix_bookings_table (table_id, start_time)`, and 1-hour duration & positive price check constraints.

### Preventing Double Booking (`uq_active_slot`)

Double booking is prevented at the PostgreSQL level via a partial unique index defined in Alembic migration `0001_initial_schema`:

```sql
CREATE UNIQUE INDEX uq_active_slot
ON bookings (table_id, start_time)
WHERE status = 'confirmed';
```

- Concurrent booking requests rely on PostgreSQL's atomic unique index enforcement rather than application-level locks or pre-insert availability checks.
- On `IntegrityError`, the failed transaction is rolled back immediately and the API returns `HTTP 409` with `{"detail": "Slot already booked"}`.
- Cancelled bookings (`status = 'cancelled'`) are excluded from the partial index, allowing the slot to be booked again while preserving full audit history.

## Authentication & Authorization

- **Login (`POST /api/auth/google`):** Verifies the Google ID token against `GOOGLE_CLIENT_ID`, requires a verified email, normalizes email to lowercase, links pending seeded admin accounts safely without altering their `admin` role, or creates a new `player` account, then issues a 24-hour Bearer JWT (`sub`, `exp`, `role`).
- **Session loading (`get_current_user`):** Reads `Authorization: Bearer <token>` (never query params), validates signature/expiration, and loads the user from PostgreSQL on every request so deactivation or role changes apply immediately.
- **Roles (`require_role`):**
  - `player`: discover venues, check availability, book/view/cancel own bookings, upgrade to `owner` via `POST /api/me/become-owner`.
  - `owner`: player capabilities plus create/update own venues, view own active and inactive venues (`GET /api/venues/me`), add/soft-deactivate tables, view own venue bookings.
  - `admin`: list users/bookings, soft-deactivate venues and users (also deactivating a deactivated owner's active venues in the same transaction), and bypass ownership checks on venue management. Admins are also permitted to create personal bookings on `POST /api/bookings` so they can use the unified booking UI; ordinary booking cancellation (`DELETE /api/bookings/{id}`) remains strictly restricted to the booking owner.
- **Production Guard:** When `ENVIRONMENT=production`, startup validation rejects default/short (`< 32` chars) `JWT_SECRET` values and wildcard `CORS_ORIGINS="*"`.

## Booking Validation & Cancellation Rules

- `POST /api/bookings` validates in order:
  1. Table and venue exist and are active (`404`).
  2. `start_time` is timezone-aware (`422`).
  3. `start_time` is hour-aligned in `Asia/Kolkata` (`minute=0, second=0, microsecond=0`) (`422`).
  4. `start_time` is in the future in UTC (`400`).
  5. Entire 1-hour slot `[start_time, start_time + 1h]` lies within venue `open_time..close_time` in `Asia/Kolkata` (`400`).
  6. Persists UTC timestamps and snapshots `price_per_hour` into `price_at_booking`.
  7. Commits; `uq_active_slot` violation triggers rollback and `409 {"detail": "Slot already booked"}`.
- `DELETE /api/bookings/{booking_id}` soft-cancels (`status = 'cancelled'`, sets `cancelled_at`) only if owned by the requester, currently `confirmed`, and at least 1 hour before `start_time`.

## API Endpoints (Prefix: `/api`)

Interactive Swagger docs: `http://localhost:8000/docs`

- **Health:** `GET /api/health` (checks PostgreSQL `SELECT 1`)
- **Auth & Profile:** `POST /api/auth/google`, `GET /api/me`, `POST /api/me/become-owner`
- **Venues & Tables:** `GET /api/venues`, `GET /api/venues/me`, `GET /api/venues/me/{venue_id}`, `GET /api/venues/{venue_id}`, `POST /api/venues`, `PATCH /api/venues/{venue_id}`, `POST /api/venues/{venue_id}/tables`, `DELETE /api/tables/{table_id}`
- **Availability:** `GET /api/tables/{table_id}/availability?date=YYYY-MM-DD`
- **Bookings:** `POST /api/bookings`, `GET /api/bookings/me`, `DELETE /api/bookings/{booking_id}`, `GET /api/venues/{venue_id}/bookings`
- **Admin:** `GET /api/admin/users`, `GET /api/admin/bookings`, `PATCH /api/admin/venues/{venue_id}/deactivate`, `PATCH /api/admin/users/{user_id}/deactivate`

## Environment Variables

Copy `.env.example` to `.env` and fill in values:

| Variable | Description |
|---|---|
| `ENVIRONMENT` | Runtime mode (`development` or `production`; enforces strong `JWT_SECRET` in production) |
| `DATABASE_URL` | SQLAlchemy psycopg3 PostgreSQL URL (Docker uses host `postgres`) |
| `TEST_DATABASE_URL` | Separate PostgreSQL URL for `pytest` |
| `JWT_SECRET` | Secret key for signing JWTs |
| `JWT_EXPIRE_MINUTES` | JWT lifetime in minutes (default `1440` = 24h) |
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID expected as token audience |
| `CORS_ORIGINS` | Comma-separated or JSON list of allowed frontend origins |
| `VITE_API_URL` | Frontend API base URL (Milestone 2) |
| `VITE_GOOGLE_CLIENT_ID` | Frontend Google OAuth Client ID (Milestone 2) |
| `SEED_ADMIN_EMAIL` | Email for the seeded admin account |
| `SEED_ADMIN_NAME` | Display name for the seeded admin account |

## Running with Docker Compose

```bash
cp .env.example .env
docker compose up --build -d
```

The API container automatically runs `alembic upgrade head` before starting Uvicorn on port `8000`.

### Seed Sample Data (Idempotent)

```bash
docker compose exec api python scripts/seed.py
```

## Local Development & Commands

```bash
cd backend
python -m venv .venv
# Activate venv, then:
pip install -r requirements.txt

# Run Alembic migrations
alembic upgrade head

# Seed sample data
python scripts/seed.py

# Start server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Run full pytest suite (requires PostgreSQL)
pytest
```

---

## Part 2 — Frontend (React + Vite + Tailwind CSS)

### Frontend Technology Stack

- **Framework:** React 18 + Vite (JavaScript)
- **Styling:** Tailwind CSS (dark navy/charcoal theme with felt-green accents)
- **Routing:** React Router DOM (`ProtectedRoute` with role-based access control)
- **HTTP Client:** Axios (`src/api/axios.js`) with Bearer JWT request & 401 response interceptors
- **Authentication:** Google Identity Services via `@react-oauth/google` + React Context API (`AuthContext`)
- **Icons & Notifications:** `lucide-react` & `react-hot-toast`
- **Testing:** Vitest + React Testing Library + `jsdom`

### Frontend Folder Structure

```text
frontend/
├── .env.example
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── vite.config.js
└── src/
    ├── api/           # Axios client and typed endpoint wrappers (auth, venue, table, booking, admin)
    ├── components/    # Reusable UI kit (common, layout, venues, bookings, dashboard)
    ├── context/       # AuthContext (Google login, JWT persistence, /api/me session restoration)
    ├── hooks/         # useAuth hook
    ├── layouts/       # PublicLayout & DashboardLayout
    ├── pages/         # Public, Auth, Player, Owner, Admin, and 404 pages
    ├── routes/        # ProtectedRoute guard
    ├── test/          # Vitest setup & shared test utilities
    └── utils/         # Formatters (IST dates, INR currency) & error extractor
```

### Frontend Environment Variables

Copy `frontend/.env.example` to `frontend/.env`:

| Variable | Description |
|---|---|
| `VITE_API_URL` | Backend API base URL (local: `http://localhost:8000/api`) |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID matching backend `GOOGLE_CLIENT_ID` |

### Google OAuth Configuration

1. In Google Cloud Console, create an OAuth 2.0 Web Application client ID.
2. Add `http://localhost:5173` to **Authorized JavaScript origins**.
3. Set the same Client ID in root/backend `.env` as `GOOGLE_CLIENT_ID` and in `frontend/.env` as `VITE_GOOGLE_CLIENT_ID`.
4. Ensure backend `CORS_ORIGINS` includes `http://localhost:5173`.

### Frontend / Backend Integration Overview

- Public pages (`/`, `/venues`, `/venues/:venueId`) call `/api/venues`, `/api/venues/{id}`, and `/api/tables/{id}/availability` without requiring login.
- Signing in with Google sends `{ id_token }` to `POST /api/auth/google`, stores the returned JWT in `localStorage`, and validates/restores the session on refresh via `GET /api/me`.
- Booking confirmation posts `{ table_id, start_time }` to `POST /api/bookings` and handles `409` conflicts by alerting the user and refreshing availability automatically.
- Player upgrades (`POST /api/me/become-owner`), owner venue/table/booking management, and admin user/booking/venue governance all route through the centralized Axios instance.

### Frontend Commands

```bash
cd frontend
cp .env.example .env
npm install

# Start Vite dev server (http://localhost:5173)
npm run dev

# Run Vitest unit & integration tests
npm test

# Build production bundle (dist/)
npm run build
```

---

## Part 3 — Production Deployment Guide (Neon + Render + Vercel)

### 1. Neon PostgreSQL Database Setup

1. Create a PostgreSQL 15+ project in [Neon](https://neon.tech) and create a dedicated production database (keep automated test databases separate).
2. Copy the **Pooled** or **Direct** connection string (`postgresql://...?sslmode=require`).
3. The backend (`backend/app/core/config.py`) and Alembic (`backend/alembic/env.py`) automatically normalize `postgres://` and `postgresql://` URLs to `postgresql+psycopg://` while preserving `?sslmode=require` and credentials.

### 2. Render Backend Deployment

1. Create a **Web Service** in [Render](https://render.com) pointing to this repository using Docker:
   - **Dockerfile Path:** `backend/Dockerfile`
   - **Docker Build Context Directory:** `backend`
2. The container runs `alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}` cleanly binding Render's dynamic `PORT` (defaulting to `8000` locally).
3. Configure the Render Health Check Path as `/api/health`.

### 3. Vercel Frontend Deployment

1. Import the repository into [Vercel](https://vercel.com) with:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
2. [`frontend/vercel.json`](frontend/vercel.json) rewrites all application routes (`/venues/:id`, `/dashboard`, `/owner`, `/admin`, etc.) to `/index.html` while allowing static `/assets/*` files to resolve directly.
3. Production builds enforce `VITE_API_URL` at build time and fail immediately if `VITE_API_URL` is missing, malformed, or points to `localhost`/`127.0.0.1`.

### 4. Google OAuth Authorized JavaScript Origins

1. In Google Cloud Console -> **APIs & Services -> Credentials**, edit your OAuth 2.0 Web Client ID.
2. Add both local development (`http://localhost:5173`) and your deployed Vercel origin (`https://your-app.vercel.app`) under **Authorized JavaScript origins**.
3. Set the **exact same** Client ID in Render (`GOOGLE_CLIENT_ID`) and Vercel (`VITE_GOOGLE_CLIENT_ID`). No Google Client Secret is required because authentication uses Google Identity Services ID tokens.

### 5. Required Production Environment Variables

**Render (Backend):**
- `ENVIRONMENT=production` (rejects unrecognized environment names, insecure defaults, placeholders, and missing prod config)
- `DATABASE_URL=<neon-postgresql-connection-string-with-sslmode=require>`
- `JWT_SECRET=<cryptographically-random-secret-at-least-32-chars>`
- `JWT_EXPIRE_MINUTES=1440`
- `GOOGLE_CLIENT_ID=<your-real-google-client-id.apps.googleusercontent.com>`
- `CORS_ORIGINS=https://your-app.vercel.app`
- `SEED_ADMIN_EMAIL=<your-real-google-admin-email>`
- `SEED_ADMIN_NAME=Platform Admin`

**Vercel (Frontend):**
- `VITE_API_URL=https://your-backend.onrender.com/api`
- `VITE_GOOGLE_CLIENT_ID=<same-google-client-id.apps.googleusercontent.com>`

### 6. CORS Configuration

- Set `CORS_ORIGINS` on Render to the exact comma-separated HTTPS origin(s) of your Vercel frontend (for example, `https://cueslot.vercel.app`).
- Wildcard `*` is rejected by backend startup configuration because credentialed requests (`allow_credentials=True`) require explicit origins.

### 7. Alembic Migrations and Initial Admin Seeding

1. `backend/Dockerfile` automatically executes `alembic upgrade head` on container startup.
2. Run initial idempotent seeding once from a Render shell or one-off job:
   ```bash
   python scripts/seed.py
   ```
   Sign in on the frontend using the Google account matching `SEED_ADMIN_EMAIL` to safely link the admin account without modifying its `admin` role.

### 8. Post-Deployment Smoke Tests

1. **Health & DB Probe:** `GET https://your-backend.onrender.com/api/health` returns `{"status":"ok","database":"ok"}`.
2. **Venue Discovery & CORS:** Open `https://your-app.vercel.app/venues` and verify seeded venues load with zero browser CORS errors.
3. **SPA Direct Routing:** Refresh `https://your-app.vercel.app/venues/1` directly in the browser and verify `vercel.json` serves the venue details page (`200`) rather than a Vercel `404`.
4. **Google Auth & Booking Integrity:** Sign in with Google, book an available hour slot, confirm duplicate slot booking fails gracefully (`409`), and verify booking cancellation works cleanly before the 1-hour cutoff.
