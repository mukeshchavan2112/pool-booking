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
  - `owner`: player capabilities plus create/update own venues, add/soft-deactivate tables, view own venue bookings.
  - `admin`: list users/bookings, soft-deactivate venues and users (also deactivating a deactivated owner's active venues in the same transaction), and bypass ownership checks on venue management. Ordinary booking cancellation remains strictly restricted to the booking owner.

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
- **Venues & Tables:** `GET /api/venues`, `GET /api/venues/{venue_id}`, `POST /api/venues`, `PATCH /api/venues/{venue_id}`, `POST /api/venues/{venue_id}/tables`, `DELETE /api/tables/{table_id}`
- **Availability:** `GET /api/tables/{table_id}/availability?date=YYYY-MM-DD`
- **Bookings:** `POST /api/bookings`, `GET /api/bookings/me`, `DELETE /api/bookings/{booking_id}`, `GET /api/venues/{venue_id}/bookings`
- **Admin:** `GET /api/admin/users`, `GET /api/admin/bookings`, `PATCH /api/admin/venues/{venue_id}/deactivate`, `PATCH /api/admin/users/{user_id}/deactivate`

## Environment Variables

Copy `.env.example` to `.env` and fill in values:

| Variable | Description |
|---|---|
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
