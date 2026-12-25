from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta
import threading

from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.core.exceptions import BadRequestError
from app.db.models.booking import Booking
from app.db.models.enums import BookingStatus, GameType
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue
from app.schemas.pool_table import PoolTableCreate
from app.services.auth_service import authenticate_with_google
from app.services.booking_service import cancel_booking
from app.services.venue_service import add_pool_table
from app.utils.datetime_utils import IST, UTC, now_utc
from tests.conftest import assert_safe_test_database


@pytest.mark.no_db
def test_production_jwt_secret_and_cors_guard() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(ENVIRONMENT="production", JWT_SECRET="dev-secret-change-in-production")

    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(ENVIRONMENT="production", JWT_SECRET="too-short-secret")

    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        Settings(
            ENVIRONMENT="production",
            JWT_SECRET="x" * 40,
            GOOGLE_CLIENT_ID="1234567890-abc.apps.googleusercontent.com",
            DATABASE_URL="postgresql+psycopg://prod_user:StrongProdPass99!@db.neon.tech/neondb?sslmode=require",
            CORS_ORIGINS="*",
        )

    valid = Settings(
        ENVIRONMENT="production",
        JWT_SECRET="strong-production-secret-at-least-32-chars",
        GOOGLE_CLIENT_ID="1234567890-abc.apps.googleusercontent.com",
        DATABASE_URL="postgresql+psycopg://prod_user:StrongProdPass99!@db.neon.tech/neondb?sslmode=require",
        CORS_ORIGINS="https://app.example.com",
        RESEND_API_KEY="re_live_valid_test_key_12345",
        EMAIL_FROM="CueSlot <noreply@cueslot.app>",
        FRONTEND_URL="https://app.example.com",
    )
    assert valid.ENVIRONMENT == "production"


@pytest.mark.no_db
def test_safe_test_database_guard_rejects_non_test_databases() -> None:
    for unsafe_url in [
        "postgresql+psycopg://pool_user:pool_password@localhost:5432/pool_booking",
        "postgresql+psycopg://pool_user:pool_password@localhost:5432/postgres",
        "postgresql+psycopg://pool_user:pool_password@localhost:5432/production_db",
        "postgresql+psycopg://pool_user:pool_password@localhost:5432/staging",
        "sqlite:///./test.db",
    ]:
        with pytest.raises(RuntimeError):
            assert_safe_test_database(unsafe_url)

    assert_safe_test_database(
        "postgresql+psycopg://pool_user:pool_password@localhost:5432/pool_booking_test"
    )
    assert_safe_test_database(
        "postgresql+psycopg://pool_user:pool_password@localhost:5432/test_ci"
    )


def test_patch_venue_rejects_explicit_null_values_with_422(
    client: TestClient,
    auth_headers,
    owner_user: User,
    sample_venue: Venue,
) -> None:
    for payload in [
        {"name": None},
        {"address": None},
        {"city": None},
        {"open_time": None},
        {"close_time": None},
        {"price_per_hour": None},
    ]:
        resp = client.patch(
            f"/api/venues/{sample_venue.id}",
            headers=auth_headers(owner_user),
            json=payload,
        )
        assert resp.status_code == 422


def test_concurrent_booking_cancellation_allows_only_one_success(
    session_factory: sessionmaker[Session],
    player_user: User,
    sample_table: PoolTable,
) -> None:
    target_date = (now_utc().astimezone(IST) + timedelta(days=5)).date()
    start_utc = datetime.combine(target_date, time(18, 0), tzinfo=IST).astimezone(UTC)

    with session_factory() as setup_session:
        booking = Booking(
            user_id=player_user.id,
            table_id=sample_table.id,
            start_time=start_utc,
            end_time=start_utc + timedelta(hours=1),
            price_at_booking=sample_table.venue.price_per_hour,
            status=BookingStatus.CONFIRMED,
        )
        setup_session.add(booking)
        setup_session.commit()
        booking_id = booking.id

    barrier = threading.Barrier(2)

    def attempt_cancel() -> str:
        with session_factory() as session:
            user = session.get(User, player_user.id)
            assert user is not None
            barrier.wait(timeout=10)
            try:
                cancel_booking(session, current_user=user, booking_id=booking_id)
                return "cancelled"
            except BadRequestError:
                return "rejected"

    with ThreadPoolExecutor(max_workers=2) as executor:
        fa = executor.submit(attempt_cancel)
        fb = executor.submit(attempt_cancel)
        outcomes = sorted([fa.result(timeout=15), fb.result(timeout=15)])

    assert outcomes == ["cancelled", "rejected"]

    with session_factory() as verify_session:
        persisted = verify_session.get(Booking, booking_id)
        assert persisted is not None
        assert persisted.status == BookingStatus.CANCELLED


def test_concurrent_first_time_google_signup_handles_race_gracefully(
    session_factory: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fake_verify(_token, _request, _audience):
        return {
            "iss": "https://accounts.google.com",
            "sub": "concurrent-google-sub-777",
            "email": "racer@example.com",
            "email_verified": True,
            "name": "Race User",
        }

    monkeypatch.setattr("app.core.security.google_id_token.verify_oauth2_token", fake_verify)

    barrier = threading.Barrier(2)

    def attempt_login() -> int:
        with session_factory() as session:
            barrier.wait(timeout=10)
            res = authenticate_with_google(session, "dummy-token")
            return res.user.id

    with ThreadPoolExecutor(max_workers=2) as executor:
        fa = executor.submit(attempt_login)
        fb = executor.submit(attempt_login)
        id_a = fa.result(timeout=15)
        id_b = fb.result(timeout=15)

    assert id_a == id_b
    with session_factory() as verify_session:
        assert (
            verify_session.scalar(
                select(func.count(User.id)).where(User.email == "racer@example.com")
            )
            == 1
        )


def test_add_pool_table_only_maps_unique_violation_to_conflict(
    db_session: Session,
    owner_user: User,
    sample_venue: Venue,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class FakeOrig(Exception):
        sqlstate = "23502"

    def fail_commit() -> None:
        raise IntegrityError("INSERT ...", {}, FakeOrig("null value in column"))

    monkeypatch.setattr(db_session, "commit", fail_commit)

    with pytest.raises(IntegrityError):
        add_pool_table(
            db_session,
            current_user=owner_user,
            venue_id=sample_venue.id,
            payload=PoolTableCreate(label="Table X", game_type=GameType.EIGHT_BALL),
        )


def test_owner_scoped_venues_endpoints_include_inactive_and_enforce_ownership(
    client: TestClient,
    auth_headers,
    owner_user: User,
    second_owner_user: User,
    sample_venue: Venue,
    inactive_venue: Venue,
) -> None:
    other_venue_resp = client.post(
        "/api/venues",
        headers=auth_headers(second_owner_user),
        json={
            "name": "Other Owner Club",
            "address": "Street 2",
            "city": "Mumbai",
            "open_time": "10:00:00",
            "close_time": "22:00:00",
            "price_per_hour": "500.00",
        },
    )
    assert other_venue_resp.status_code == 201
    other_venue_id = other_venue_resp.json()["id"]

    my_resp = client.get("/api/venues/me", headers=auth_headers(owner_user))
    assert my_resp.status_code == 200
    body = my_resp.json()
    assert body["total"] == 2
    returned_ids = {item["id"] for item in body["items"]}
    assert returned_ids == {sample_venue.id, inactive_venue.id}
    assert other_venue_id not in returned_ids

    # Owner can inspect their inactive venue via /venues/me/{id}, but not another owner's venue
    inactive_detail = client.get(
        f"/api/venues/me/{inactive_venue.id}",
        headers=auth_headers(owner_user),
    )
    assert inactive_detail.status_code == 200
    assert inactive_detail.json()["is_active"] is False

    forbidden_detail = client.get(
        f"/api/venues/me/{other_venue_id}",
        headers=auth_headers(owner_user),
    )
    assert forbidden_detail.status_code == 403
