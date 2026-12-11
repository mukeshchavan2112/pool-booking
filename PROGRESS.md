# Project Progress — Pool Booking Platform

## Milestone 1: Backend — Completed

### Completed Components
- **Core & Configuration:** `backend/app/core/config.py`, `backend/app/core/logging.py`, `backend/app/core/security.py`, `backend/app/core/exceptions.py`, `backend/app/utils/datetime_utils.py`.
- **Database & Migrations:** Synchronous SQLAlchemy 2.x engine/session (`backend/app/db/session.py`), declarative models for `users`, `venues`, `pool_tables`, `bookings`, PostgreSQL ENUM types (`user_role`, `game_type`, `booking_status`), and Alembic migration `0001_initial_schema` including partial unique index `uq_active_slot` on `(table_id, start_time) WHERE status = 'confirmed'`.
- **Schemas:** Pydantic v2 request/response models (`auth`, `user`, `venue`, `pool_table`, `availability`, `booking`, `common`, `health`) using `Decimal` for monetary fields and timezone-aware ISO 8601 timestamps.
- **Services:** `auth_service`, `user_service`, `venue_service`, `availability_service`, `booking_service`, `admin_service`.
- **API Routers (`/api` prefix):** `auth`, `users`, `venues`, `tables`, `bookings`, `admin`, `health` (+ root `/health` probe).
- **Seed Script:** Idempotent `backend/scripts/seed.py` creating 1 pending-link admin, 2 owners, 1 sample player, 3 Indian city venues, 7 pool tables, and 3 sample bookings (2 confirmed, 1 cancelled), while refusing to elevate non-admin accounts.
- **Containerization:** `backend/Dockerfile` and root `docker-compose.yml` with PostgreSQL 15 healthcheck, persistent volume `postgres_data`, and automatic `alembic upgrade head` before Uvicorn startup.

### Implemented Endpoints
- `GET /api/health`
- `POST /api/auth/google`
- `GET /api/me`
- `POST /api/me/become-owner`
- `GET /api/venues`
- `GET /api/venues/{venue_id}`
- `POST /api/venues`
- `PATCH /api/venues/{venue_id}`
- `POST /api/venues/{venue_id}/tables`
- `DELETE /api/tables/{table_id}`
- `GET /api/tables/{table_id}/availability`
- `POST /api/bookings`
- `GET /api/bookings/me`
- `DELETE /api/bookings/{booking_id}`
- `GET /api/venues/{venue_id}/bookings`
- `GET /api/admin/users`
- `GET /api/admin/bookings`
- `PATCH /api/admin/venues/{venue_id}/deactivate`
- `PATCH /api/admin/users/{user_id}/deactivate`

### Database & Migration Status
- Initial migration `0001_initial_schema` applied cleanly via `alembic upgrade head`.
- Verified in PostgreSQL 15: 4 application tables (`users`, `venues`, `pool_tables`, `bookings`), 3 ENUM types (`user_role`, `game_type`, `booking_status`), check constraints, foreign keys, `ix_venues_city`, `ix_bookings_user`, `ix_bookings_table`, and partial unique index `uq_active_slot`.

### Automated Tests Executed
- Command: `.\.venv\Scripts\pytest.exe -v` (in `backend/`, against real PostgreSQL 15 test database `pool_booking_test` initialized via `alembic upgrade head`).
- Result: **43 passed in 5.08s** across:
  - `tests/test_auth.py` (9 tests)
  - `tests/test_roles_permissions.py` (8 tests)
  - `tests/test_venues_tables.py` (7 tests)
  - `tests/test_availability.py` (2 tests)
  - `tests/test_bookings.py` (6 tests)
  - `tests/test_concurrency.py` (2 real PostgreSQL race tests: independent sessions + concurrent HTTP requests)
  - `tests/test_admin.py` (4 tests)
  - `tests/test_health.py` (2 tests)
  - `tests/test_seed_and_errors.py` (3 tests)

### Docker Verification Status
- `docker compose up -d --build` built `pool-booking-api` and started `pool_booking_postgres` (`postgres:15-alpine`, healthy) and `pool_booking_api`.
- Container logs confirmed Alembic `0001_initial_schema` execution and Uvicorn startup on port `8000`.
- Verified live HTTP endpoints: `GET /api/health` (`200`), `GET /api/venues` (`200`), `GET /api/venues/1` (`200`), `GET /api/tables/1/availability` (`200`), and `GET /docs` (`200`).
- Verified `python scripts/seed.py` ran twice inside `pool_booking_api` with idempotent counts (`4` users, `3` venues, `7` tables, `3` bookings).

### Known Limitations & External Requirements
- Real Google OAuth login requires setting a valid `GOOGLE_CLIENT_ID` in `.env` (mocked in automated tests).
- `python-jose` emits a `DeprecationWarning` on Python 3.13 (`datetime.utcnow()` inside `jose/jwt.py`); token issuance and verification work properly.
- Operating hours are whole-hour `Asia/Kolkata` local times without crossing midnight in this version.

### Remaining Work for Milestone 2 (Frontend)
- Completed in Milestone 2 below.

---

## Milestone 2: Frontend — Completed

### Completed Components
- **API & Auth Layer:** Centralized Axios client (`frontend/src/api/axios.js`) with `Bearer` JWT request interceptor and `401` session-reset response interceptor; domain modules (`authApi.js`, `venueApi.js`, `tableApi.js`, `bookingApi.js`, `adminApi.js`); `AuthContext.jsx` with `localStorage` persistence, `GET /api/me` restoration on reload, `login`, `logout`, and `refreshUser`.
- **Reusable UI & Layouts:** `Navbar`, `Footer`, `Sidebar`, `PublicLayout`, `DashboardLayout`, `Button`, `Input`, `Select`, `Modal`, `ConfirmationDialog`, `LoadingSpinner`, `SkeletonLoader`, `EmptyState`, `ErrorState`, `Pagination`, `StatusBadge`, `PageHeader`, `DataTable`, `VenueCard`, `TableCard`, `AvailabilityGrid`, `BookingCard`, `BookingConfirmationModal`, `StatCard`.
- **Pages & Routes:**
  - Public: `/` (`LandingPage`), `/venues` (`VenuesPage`), `/venues/:venueId` (`VenueDetailsPage`), `/login` (`LoginPage`), `*` (`NotFoundPage`).
  - Player (`ProtectedRoute`): `/dashboard` (`PlayerDashboardPage` with become-owner upgrade), `/dashboard/bookings` (`MyBookingsPage` with 1-hour cutoff cancellation).
  - Owner (`ProtectedRoute` `['owner', 'admin']`): `/owner`, `/owner/venues`, `/owner/venues/new`, `/owner/venues/:venueId`, `/owner/venues/:venueId/tables`, `/owner/venues/:venueId/bookings`.
  - Admin (`ProtectedRoute` `['admin']`): `/admin`, `/admin/users`, `/admin/bookings`, `/admin/venues`.

### Frontend Tests Executed
- Command: `npm test` (in `frontend/`, Vitest + React Testing Library + `jsdom`).
- Result: **9 test files passed, 16 tests passed** (`AuthContext.test.jsx`, `LandingPage.test.jsx`, `VenuesPage.test.jsx`, `VenueDetailsPage.test.jsx`, `MyBookingsPage.test.jsx`, `Routing.test.jsx`, `PlayerDashboardPage.test.jsx`, `OwnerPages.test.jsx`, `AdminPages.test.jsx`).

### Production Build & Live Backend Verification
- Production build (`npm run build`): succeeded (`dist/index.html`, `dist/assets/index-*.css`, `dist/assets/index-*.js` built in `3.35s`).
- Live Docker backend verification (`http://localhost:8000/api` with `Origin: http://localhost:5173`): verified `GET /api/venues` (`200`, CORS header `Access-Control-Allow-Origin: http://localhost:5173`), `GET /api/venues/1` (`200`, 3 tables), and `GET /api/tables/1/availability` (`200`, 13 `Asia/Kolkata` slots).

### Remaining External Configuration
- Provide a real Google OAuth Web Client ID in `frontend/.env` (`VITE_GOOGLE_CLIENT_ID`) and root/backend `.env` (`GOOGLE_CLIENT_ID`) for interactive Google Sign-In in the browser.

### Next Milestone
- Final integration & deployment using free hosting services.
