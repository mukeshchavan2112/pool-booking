from datetime import datetime, time, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.models.booking import Booking
from app.db.models.enums import BookingStatus
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue
from app.utils.datetime_utils import IST, UTC, now_utc


def _future_ist_iso(days_ahead: int = 3, hour: int = 14) -> str:
    target_date = (now_utc().astimezone(IST) + timedelta(days=days_ahead)).date()
    return datetime.combine(target_date, time(hour, 0), tzinfo=IST).isoformat()


def test_successful_booking_and_price_snapshot(
    client: TestClient,
    db_session: Session,
    auth_headers,
    player_user: User,
    owner_user: User,
    sample_venue: Venue,
    sample_table: PoolTable,
) -> None:
    start_iso = _future_ist_iso(days_ahead=3, hour=14)
    response = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": start_iso},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["venue_id"] == sample_venue.id
    assert data["venue_name"] == sample_venue.name
    assert data["table_label"] == sample_table.label
    assert data["game_type"] == sample_table.game_type.value
    assert data["price_at_booking"] == "500.00"
    assert data["status"] == "confirmed"

    # Owner changes venue price later; historical booking price snapshot must remain 500.00
    patch_resp = client.patch(
        f"/api/venues/{sample_venue.id}",
        headers=auth_headers(owner_user),
        json={"price_per_hour": "750.00"},
    )
    assert patch_resp.status_code == 200

    my_resp = client.get("/api/bookings/me", headers=auth_headers(player_user))
    assert my_resp.status_code == 200
    assert len(my_resp.json()) == 1
    assert my_resp.json()[0]["price_at_booking"] == "500.00"


def test_non_hour_aligned_and_naive_datetime_rejected(
    client: TestClient,
    auth_headers,
    player_user: User,
    sample_table: PoolTable,
) -> None:
    target_date = (now_utc().astimezone(IST) + timedelta(days=3)).date()
    half_hour = datetime.combine(target_date, time(14, 30), tzinfo=IST).isoformat()
    resp_half = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": half_hour},
    )
    assert resp_half.status_code == 422

    naive = datetime.combine(target_date, time(14, 0)).isoformat()
    resp_naive = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": naive},
    )
    assert resp_naive.status_code == 422


def test_past_and_out_of_hours_bookings_rejected(
    client: TestClient,
    auth_headers,
    player_user: User,
    sample_table: PoolTable,
) -> None:
    past_date = (now_utc().astimezone(IST) - timedelta(days=2)).date()
    past_iso = datetime.combine(past_date, time(14, 0), tzinfo=IST).isoformat()
    past_resp = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": past_iso},
    )
    assert past_resp.status_code == 400

    future_date = (now_utc().astimezone(IST) + timedelta(days=3)).date()
    early_iso = datetime.combine(future_date, time(9, 0), tzinfo=IST).isoformat()
    early_resp = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": early_iso},
    )
    assert early_resp.status_code == 400

    # Venue closes at 22:00, so 22:00-23:00 extends beyond closing time
    closing_iso = datetime.combine(future_date, time(22, 0), tzinfo=IST).isoformat()
    closing_resp = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": closing_iso},
    )
    assert closing_resp.status_code == 400


def test_same_user_cannot_double_book_and_cancelled_slot_can_be_rebooked(
    client: TestClient,
    auth_headers,
    player_user: User,
    second_player_user: User,
    sample_table: PoolTable,
) -> None:
    start_iso = _future_ist_iso(days_ahead=4, hour=16)

    first = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": start_iso},
    )
    assert first.status_code == 201
    booking_id = first.json()["id"]

    duplicate = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": start_iso},
    )
    assert duplicate.status_code == 409
    assert duplicate.json() == {"detail": "Slot already booked"}

    cancel_resp = client.delete(
        f"/api/bookings/{booking_id}",
        headers=auth_headers(player_user),
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"
    assert cancel_resp.json()["cancelled_at"] is not None

    rebook = client.post(
        "/api/bookings",
        headers=auth_headers(second_player_user),
        json={"table_id": sample_table.id, "start_time": start_iso},
    )
    assert rebook.status_code == 201
    assert rebook.json()["user_id"] == second_player_user.id


def test_cancel_ownership_already_cancelled_and_one_hour_cutoff(
    client: TestClient,
    db_session: Session,
    auth_headers,
    player_user: User,
    second_player_user: User,
    admin_user: User,
    sample_table: PoolTable,
) -> None:
    start_iso = _future_ist_iso(days_ahead=4, hour=17)
    created = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": start_iso},
    )
    assert created.status_code == 201
    booking_id = created.json()["id"]

    # Another user (and even admin via ordinary cancellation endpoint) gets 403
    other_cancel = client.delete(
        f"/api/bookings/{booking_id}",
        headers=auth_headers(second_player_user),
    )
    assert other_cancel.status_code == 403

    admin_cancel = client.delete(
        f"/api/bookings/{booking_id}",
        headers=auth_headers(admin_user),
    )
    assert admin_cancel.status_code == 403

    # Owner cancels, then second cancel returns 400
    ok_cancel = client.delete(
        f"/api/bookings/{booking_id}",
        headers=auth_headers(player_user),
    )
    assert ok_cancel.status_code == 200

    repeat_cancel = client.delete(
        f"/api/bookings/{booking_id}",
        headers=auth_headers(player_user),
    )
    assert repeat_cancel.status_code == 400

    # Booking starting within 1 hour cannot be cancelled
    near_start = now_utc() + timedelta(minutes=30)
    near_booking = Booking(
        user_id=player_user.id,
        table_id=sample_table.id,
        start_time=near_start,
        end_time=near_start + timedelta(hours=1),
        price_at_booking=Decimal("500.00"),
        status=BookingStatus.CONFIRMED,
    )
    db_session.add(near_booking)
    db_session.commit()
    db_session.refresh(near_booking)

    cutoff_resp = client.delete(
        f"/api/bookings/{near_booking.id}",
        headers=auth_headers(player_user),
    )
    assert cutoff_resp.status_code == 400


def test_owner_can_view_venue_bookings_with_date_filter(
    client: TestClient,
    auth_headers,
    player_user: User,
    owner_user: User,
    sample_venue: Venue,
    sample_table: PoolTable,
) -> None:
    day1 = (now_utc().astimezone(IST) + timedelta(days=2)).date()
    day2 = (now_utc().astimezone(IST) + timedelta(days=3)).date()

    client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={
            "table_id": sample_table.id,
            "start_time": datetime.combine(day1, time(15, 0), tzinfo=IST).isoformat(),
        },
    )
    client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={
            "table_id": sample_table.id,
            "start_time": datetime.combine(day2, time(16, 0), tzinfo=IST).isoformat(),
        },
    )

    resp_all = client.get(
        f"/api/venues/{sample_venue.id}/bookings",
        headers=auth_headers(owner_user),
    )
    assert resp_all.status_code == 200
    assert resp_all.json()["total"] == 2

    resp_day1 = client.get(
        f"/api/venues/{sample_venue.id}/bookings",
        params={"date": day1.isoformat()},
        headers=auth_headers(owner_user),
    )
    assert resp_day1.status_code == 200
    assert resp_day1.json()["total"] == 1
    assert resp_day1.json()["items"][0]["player_email"] == player_user.email
