from datetime import datetime, time, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue
from app.utils.datetime_utils import IST, now_utc


def test_admin_can_list_users_without_exposing_google_sub(
    client: TestClient,
    auth_headers,
    admin_user: User,
    player_user: User,
) -> None:
    response = client.get("/api/admin/users", headers=auth_headers(admin_user))
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    for item in body["items"]:
        assert "google_sub" not in item
        assert "access_token" not in item


def test_admin_can_list_bookings_with_date_filter(
    client: TestClient,
    auth_headers,
    admin_user: User,
    player_user: User,
    sample_table: PoolTable,
) -> None:
    target_date = (now_utc().astimezone(IST) + timedelta(days=4)).date()
    slot_iso = datetime.combine(target_date, time(11, 0), tzinfo=IST).isoformat()

    create_resp = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": slot_iso},
    )
    assert create_resp.status_code == 201

    resp = client.get(
        "/api/admin/bookings",
        params={"date": target_date.isoformat()},
        headers=auth_headers(admin_user),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert body["items"][0]["venue_name"] == sample_table.venue.name
    assert body["items"][0]["player_email"] == player_user.email


def test_admin_can_deactivate_venue_and_venue_cannot_accept_bookings(
    client: TestClient,
    auth_headers,
    admin_user: User,
    player_user: User,
    sample_venue: Venue,
    sample_table: PoolTable,
) -> None:
    deact_resp = client.patch(
        f"/api/admin/venues/{sample_venue.id}/deactivate",
        headers=auth_headers(admin_user),
    )
    assert deact_resp.status_code == 200
    assert deact_resp.json()["is_active"] is False

    list_resp = client.get("/api/venues")
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 0

    slot_iso = datetime.combine(
        (now_utc().astimezone(IST) + timedelta(days=4)).date(),
        time(13, 0),
        tzinfo=IST,
    ).isoformat()
    book_resp = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": slot_iso},
    )
    assert book_resp.status_code == 404


def test_admin_can_deactivate_owner_and_deactivates_their_active_venues(
    client: TestClient,
    db_session: Session,
    auth_headers,
    admin_user: User,
    owner_user: User,
    player_user: User,
    sample_venue: Venue,
    sample_table: PoolTable,
) -> None:
    # Admin cannot self-deactivate
    self_resp = client.patch(
        f"/api/admin/users/{admin_user.id}/deactivate",
        headers=auth_headers(admin_user),
    )
    assert self_resp.status_code == 400

    deact_resp = client.patch(
        f"/api/admin/users/{owner_user.id}/deactivate",
        headers=auth_headers(admin_user),
    )
    assert deact_resp.status_code == 200
    assert deact_resp.json()["is_active"] is False

    db_session.expire_all()
    refreshed_venue = db_session.get(Venue, sample_venue.id)
    assert refreshed_venue is not None
    assert refreshed_venue.is_active is False

    # Deactivated owner's venue cannot accept bookings
    slot_iso = datetime.combine(
        (now_utc().astimezone(IST) + timedelta(days=4)).date(),
        time(15, 0),
        tzinfo=IST,
    ).isoformat()
    book_resp = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={"table_id": sample_table.id, "start_time": slot_iso},
    )
    assert book_resp.status_code == 404

    # Deactivated owner is blocked from protected endpoints
    owner_me = client.get("/api/me", headers=auth_headers(owner_user))
    assert owner_me.status_code == 403
