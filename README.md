# CueSlot — Pool Booking Platform

Full-stack pool, 9-ball, and snooker table booking platform built with **FastAPI + PostgreSQL 15** and **React + Vite + Tailwind CSS**, supporting both Google OAuth and verified email/password authentication.

---

## Part 1 — Backend (FastAPI + PostgreSQL)

## Technology Stack

- **Language:** Python 3.11+ (Docker image runs Python 3.12)
- **Framework:** FastAPI (synchronous architecture)
- **Database:** PostgreSQL 15+
- **ORM & Migrations:** SQLAlchemy 2.x (synchronous sessions) & Alembic
- **Validation & Settings:** Pydantic v2 & `pydantic-settings`
- **Auth & Security:** Google Identity Services (`google-auth`), Argon2id (`argon2-cffi`), JWT (`python-jose`), SlowAPI (`slowapi`), and Resend (`resend`)
- **Driver:** `psycopg` 3
- **Testing:** `pytest` + `httpx`
- **Containerization:** Docker & Docker Compose

## Architecture

Modular layered backend under `backend/app/` and Alembic migrations under `backend/alembic/versions/`:

- `api/routes/`: Thin HTTP route handlers registered under `/api` (`auth`, `users`, `venues`, `tables`, `bookings`, `admin`, `health`).
- `api/dependencies.py`: Reusable `get_current_user` (Bearer JWT signature, `token_version`, and active-user check) and `require_role` dependencies.
- `schemas/`: Separate Pydantic v2 request and response schemas (Decimal money, aware ISO 8601 timestamps).
- `services/`: Business logic across `auth_service.py`, `password_service.py` (Argon2id), `token_service.py` (CSPRNG + SHA-256 verification/reset tokens), `email_service.py` (Resend delivery), `user_service.py`, `venue_service.py`, `availability_service.py`, `booking_service.py`, and `admin_service.py`.
- `db/models/`: SQLAlchemy 2.x declarative models for `users`, `venues`, `pool_tables`, and `bookings`.
- `core/`: Configuration (`config.py`), Google/JWT security (`security.py`), trusted-proxy rate limiting (`rate_limit.py`), exception handlers (`exceptions.py`), and logging (`logging.py`).
- `utils/`: Timezone (`UTC` / `Asia/Kolkata`) and hour-alignment helpers (`datetime_utils.py`).
- `alembic/versions/`: Sequential migrations `0001_initial_schema`, `0002_email_password_auth`, and `0003_user_token_version`.

## Database Schema

Exactly four application tables using PostgreSQL-native ENUM types (`user_role`, `game_type`, `booking_status`):

1. **`users`**:
   - `id`, `email` (unique, normalized lowercase), `name`
   - `google_sub` (`VARCHAR(64)`, **nullable**, unique — null for email/password-only users; unlinked seeded accounts use deterministic `pending:...` placeholders)
   - `password_hash` (`VARCHAR(255)`, **nullable** Argon2id hash — null for Google-only accounts until a password is added)
   - `email_verified` (`BOOLEAN`, non-null, default `false` — required before email/password login or password reset; backfilled `true` for existing verified Google accounts)
   - `email_verification_token_hash` (`VARCHAR(64)`, nullable SHA-256 hash) & `email_verification_expires_at` (`TIMESTAMPTZ`, nullable) — single-use email verification token state (raw tokens are never persisted)
   - `password_reset_token_hash` (`VARCHAR(64)`, nullable SHA-256 hash) & `password_reset_expires_at` (`TIMESTAMPTZ`, nullable) — single-use password reset token state (raw tokens are never persisted)
   - `token_version` (`INTEGER`, non-null, default `1` — incremented on password reset or change to revoke prior JWTs)
   - `role` (`user_role`, default `player`), `is_active` (`BOOLEAN`, default `true`), `created_at` (`TIMESTAMPTZ`, default `now()`)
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

- **Email/Password Signup (`POST /api/auth/signup`):** Normalizes email to lowercase, enforces `role = player` and `email_verified = false`, hashes the password with Argon2id (`password_service.py`), stores only a SHA-256 hash + expiry for a single-use verification token (`token_service.py`), delivers the link via Resend (`email_service.py`), clears the pending token and returns `503` if email delivery fails, and always returns a generic `202` message so account existence cannot be enumerated.
- **Email Verification & Resend (`POST /api/auth/verify-email`, `POST /api/auth/resend-verification`):** Verification atomically consumes a valid non-expired token hash, sets `email_verified = true`, and clears verification token fields. Resend rotates the verification token for eligible unverified password accounts (clearing the token on Resend failure) and returns an enumeration-safe message otherwise.
- **Email/Password Login (`POST /api/auth/login`):** Validates credentials with Argon2id (performing dummy constant-time verification for missing, passwordless, or unverified accounts), requires `email_verified = true` and `is_active = true`, upgrades stale password hashes transparently if needed, and issues a 24-hour Bearer JWT (`sub`, `role`, `token_version`, `exp`).
- **Forgot & Reset Password (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`):** Sends a single-use password reset link via Resend only for active, verified accounts that already have a password (preserving generic responses). `reset-password` atomically validates and clears the reset/verification tokens, sets the new Argon2id hash, and increments `token_version`.
- **Continue with Google & Account Linking (`POST /api/auth/google`):** Verifies the Google ID token against `GOOGLE_CLIENT_ID`, requires Google-verified email, and issues a backend JWT:
  - Existing verified email/password accounts link `google_sub` safely while preserving their password and role.
  - Seeded `pending:` accounts (such as `SEED_ADMIN_EMAIL`) bind `google_sub` and mark `email_verified = true` while preserving their assigned `admin` role.
  - Unverified email/password rows matching a Google login have untrusted pre-registered passwords and pending tokens cleared before binding `google_sub`, preventing pre-registration account takeover.
  - Conflicting Google subjects on the same email are rejected cleanly (`401`), and concurrent first-time signups handle PostgreSQL unique-constraint races safely.
- **Password Management & JWT Session Invalidation (`POST /api/me/password`, `get_current_user`):**
  - Authenticated users with verified emails can add a first password (Google-only accounts keep their current session active) or rotate an existing password by supplying `current_password`.
  - Both password rotation (`/api/me/password` with an existing password) and `/api/auth/reset-password` atomically increment `users.token_version`.
  - `get_current_user` reads `Authorization: Bearer <token>` (never query params), validates signature/expiration and mandatory `token_version`, and loads the user from PostgreSQL on every request so password resets/changes, role changes, and account deactivation take effect immediately.
- **Rate Limiting & Trusted Proxies:** Auth endpoints apply SlowAPI rate limits (`core/rate_limit.py`) keyed by `get_client_ip`, which extracts the rightmost untrusted `X-Forwarded-For` IP only when the peer matches `TRUSTED_PROXY_HOSTS` (preventing client header spoofing).
- **Roles (`require_role`):**
  - `player`: discover venues, check availability, book/view/cancel own bookings, upgrade to `owner` via `POST /api/me/become-owner`.
  - `owner`: player capabilities plus create/update own venues, view own active and inactive venues (`GET /api/venues/me`), add/soft-deactivate tables, view own venue bookings.
  - `admin`: list users/bookings, soft-deactivate venues and users (also deactivating a deactivated owner's active venues in the same transaction), and bypass ownership checks on venue management. Admins are also permitted to create personal bookings on `POST /api/bookings` so they can use the unified booking UI; ordinary booking cancellation (`DELETE /api/bookings/{id}`) remains strictly restricted to the booking owner.
- **Production Guard:** When `ENVIRONMENT=production`, startup validation rejects default/short (`< 32` chars) `JWT_SECRET` values, missing/weak database credentials, placeholder `GOOGLE_CLIENT_ID` / `RESEND_API_KEY` / `EMAIL_FROM`, invalid or mismatched `FRONTEND_URL`, wildcard/HTTP `CORS_ORIGINS`, and wildcard `TRUSTED_PROXY_HOSTS`.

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
- **Auth & Profile:** `POST /api/auth/google`, `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/me`, `POST /api/me/become-owner`, `POST /api/me/password`
- **Venues & Tables:** `GET /api/venues`, `GET /api/venues/me`, `GET /api/venues/me/{venue_id}`, `GET /api/venues/{venue_id}`, `POST /api/venues`, `PATCH /api/venues/{venue_id}`, `POST /api/venues/{venue_id}/tables`, `DELETE /api/tables/{table_id}`
- **Availability:** `GET /api/tables/{table_id}/availability?date=YYYY-MM-DD`
- **Bookings:** `POST /api/bookings`, `GET /api/bookings/me`, `DELETE /api/bookings/{booking_id}`, `GET /api/venues/{venue_id}/bookings`
- **Admin:** `GET /api/admin/users`, `GET /api/admin/bookings`, `PATCH /api/admin/venues/{venue_id}/deactivate`, `PATCH /api/admin/users/{user_id}/deactivate`

## Environment Variables

Copy `.env.example` to `.env` and fill in values:

| Variable | Description |
|---|---|
| `ENVIRONMENT` | Runtime mode (`development`, `test`, or `production`; enforces strict production security guards) |
| `POSTGRES_USER` | PostgreSQL username used by Docker Compose |
| `POSTGRES_PASSWORD` | PostgreSQL password required by Docker Compose (no insecure fallback) |
| `POSTGRES_DB` | PostgreSQL database name used by Docker Compose (default `pool_booking`) |
| `DATABASE_URL` | SQLAlchemy psycopg3 PostgreSQL URL (Docker uses host `postgres`; Neon/Render URLs auto-normalize) |
| `TEST_DATABASE_URL` | Dedicated disposable PostgreSQL URL for `pytest` (e.g., `pool_booking_test`) |
| `JWT_SECRET` | Secret key for signing JWTs (required >= 32 non-default chars in production) |
| `JWT_EXPIRE_MINUTES` | JWT lifetime in minutes (default `1440` = 24h) |
| `EMAIL_VERIFICATION_EXPIRE_MINUTES` | Email verification token TTL in minutes (default `1440` = 24h) |
| `PASSWORD_RESET_EXPIRE_MINUTES` | Password reset token TTL in minutes (default `60` = 1h) |
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID expected as token audience |
| `RESEND_API_KEY` | Resend API key for transactional verification and password-reset emails |
| `EMAIL_FROM` | Verified sender email address used by Resend (e.g., `CueSlot <noreply@yourdomain.com>`) |
| `FRONTEND_URL` | Frontend base URL used in verification/reset email links (must be HTTPS and match `CORS_ORIGINS` in production) |
| `RATE_LIMIT_STORAGE_URI` | Rate-limit storage URI (`memory://` by default; `redis://...` recommended for multi-worker deployments) |
| `TRUSTED_PROXY_HOSTS` | Comma-separated trusted proxy IPs/CIDRs for SlowAPI `X-Forwarded-For` resolution (never `*`) |
| `FORWARDED_ALLOW_IPS` | Uvicorn `--forwarded-allow-ips` trusted proxy IPs/CIDRs used by `backend/Dockerfile` with `--proxy-headers` |
| `CORS_ORIGINS` | Comma-separated or JSON list of allowed frontend origins (HTTPS only in production; `*` rejected) |
| `SEED_ADMIN_EMAIL` | Email for the seeded admin account |
| `SEED_ADMIN_NAME` | Display name for the seeded admin account |

Frontend Vite variables live separately in `frontend/.env` (`VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`; see [Frontend Environment Variables](#frontend-environment-variables)).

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
- **Routing:** React Router DOM (`ProtectedRoute` with role-based access control and validated login redirects)
- **HTTP Client:** Axios (`src/api/axios.js`) with Bearer JWT request & 401 response interceptors
- **Authentication:** Google Identity Services (`@react-oauth/google`) + Email/Password flows + React Context API (`AuthContext`)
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
├── vercel.json
├── vite.config.js
└── src/
    ├── api/               # Axios client and endpoint wrappers (auth, venue, table, booking, admin)
    ├── components/
    │   ├── auth/          # PasswordManagementCard (add first password / rotate password)
    │   ├── bookings/      # BookingCard & BookingConfirmationModal
    │   ├── common/        # Reusable UI kit (Button, Input, PasswordInput, Modal, ErrorBoundary, etc.)
    │   ├── dashboard/     # StatCard metrics
    │   ├── layout/        # Navbar, Footer, Sidebar
    │   └── venues/        # VenueCard, TableCard, AvailabilityGrid
    ├── context/           # AuthContext (Google + password login, JWT persistence, /api/me hydration)
    ├── hooks/             # useAuth hook
    ├── layouts/           # PublicLayout & DashboardLayout
    ├── pages/
    │   ├── public/        # LandingPage, VenuesPage, VenueDetailsPage
    │   ├── auth/          # LoginPage, SignupPage, VerifyEmailPage, ForgotPasswordPage, ResetPasswordPage
    │   ├── player/        # PlayerDashboardPage, MyBookingsPage, AccountSecurityPage, playerNav
    │   ├── owner/         # OwnerOverviewPage, OwnerVenuesPage, Create/Edit Venue, Tables, Bookings
    │   └── admin/         # AdminOverviewPage, AdminUsersPage, AdminBookingsPage, AdminVenuesPage
    ├── routes/            # ProtectedRoute role guard
    ├── test/              # Vitest setup, shared test utilities, and remediation test suites
    └── utils/             # authValidation, bookingIntent, redirectUtils, env, errorUtils, formatters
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
3. Set the same Client ID in root `.env` as `GOOGLE_CLIENT_ID` and in `frontend/.env` as `VITE_GOOGLE_CLIENT_ID`.
4. Ensure backend `CORS_ORIGINS` includes `http://localhost:5173`.

### Frontend / Backend Integration Overview

- **Public Discovery (`/`, `/venues`, `/venues/:venueId`):** Calls `/api/venues`, `/api/venues/{id}`, and `/api/tables/{id}/availability` without requiring authentication.
- **Login & Signup (`/login`, `/signup`):** Supports both email/password (`POST /api/auth/login`, neutral `202` on `POST /api/auth/signup` with no role selection) and **Continue with Google** (`POST /api/auth/google`), persisting the returned JWT in `localStorage` and hydrating profile state on refresh via `GET /api/me`. Internal redirect targets are sanitized with `redirectUtils.js` to block external/protocol-relative redirects.
- **Email Verification & Password Recovery (`/verify-email`, `/forgot-password`, `/reset-password`):** Verifies single-use tokens via `POST /api/auth/verify-email` (stripping the consumed `?token=` query param with `replace: true`), supports resending verification links (`POST /api/auth/resend-verification`), and handles password recovery via `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`.
- **Account Security (`/dashboard/security`):** Accessible to authenticated players, owners, and admins (`AccountSecurityPage` / `PasswordManagementCard`). Verified Google-only accounts can set an initial password via `POST /api/me/password`; password-enabled accounts must verify `current_password`, after which active sessions are signed out cleanly and redirected to `/login` with a notice.
- **Protected Booking & Booking-Intent Restoration:** Clicking an available slot while signed out saves a 30-minute expiring intent (`bookingIntent.js`) in `sessionStorage` and routes through `/login` (preserved across `/signup`). After signing in and returning to `/venues/:venueId`, live availability is re-fetched from the backend and the user must explicitly confirm in `BookingConfirmationModal` before `POST /api/bookings` runs (`409` conflicts alert the user and refresh availability; abandoned/expired/logged-out intents are cleared automatically).
- **Role Dashboards:** Player upgrades (`POST /api/me/become-owner`), owner venue/table/booking management, and admin user/booking/venue governance route through the centralized Axios instance.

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
2. The container runs `alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips "${FORWARDED_ALLOW_IPS:-127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16}"` cleanly binding Render's dynamic `PORT` (defaulting to `8000` locally).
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
- `RESEND_API_KEY=<your-real-resend-api-key>`
- `EMAIL_FROM=CueSlot <noreply@your-verified-domain.com>`
- `FRONTEND_URL=https://your-app.vercel.app`
- `CORS_ORIGINS=https://your-app.vercel.app`
- `TRUSTED_PROXY_HOSTS=127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` (or narrowed to Render's reverse-proxy CIDR)
- `FORWARDED_ALLOW_IPS=127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` (optional override for Uvicorn `--forwarded-allow-ips` inside `backend/Dockerfile`)
- `RATE_LIMIT_STORAGE_URI=memory://` (set to `redis://...` if scaling across multiple workers/instances)
- `EMAIL_VERIFICATION_EXPIRE_MINUTES=1440` (optional; defaults to `1440` minutes)
- `PASSWORD_RESET_EXPIRE_MINUTES=60` (optional; defaults to `60` minutes)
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
4. **Auth & Booking Integrity:** Test both Google Sign-In and email/password signup -> email verification -> login -> password reset/change session invalidation, book an available hour slot, confirm duplicate slot booking fails gracefully (`409`), and verify booking cancellation works cleanly before the 1-hour cutoff.
