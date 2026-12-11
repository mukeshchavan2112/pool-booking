from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.models.enums import UserRole
from app.db.models.user import User
from app.db.models.venue import Venue


def test_player_cannot_create_venue(
    client: TestClient,
    auth_headers,
    player_user: User,
) -> None:
    response = client.post(
        "/api/venues",
        headers=auth_headers(player_user),
        json={
            "name": "Unauthorized Venue",
            "address": "123 Street",
            "city": "Bengaluru",
            "open_time": "10:00:00",
            "close_time": "22:00:00",
            "price_per_hour": "400.00",
        },
    )
    assert response.status_code == 403


def test_player_can_upgrade_to_owner(
    client: TestClient,
    db_session: Session,
    auth_headers,
    player_user: User,
) -> None:
    response = client.post("/api/me/become-owner", headers=auth_headers(player_user))
    assert response.status_code == 200
    assert response.json()["role"] == "owner"

    db_session.expire_all()
    refreshed = db_session.get(User, player_user.id)
    assert refreshed is not None
    assert refreshed.role == UserRole.OWNER

    # Idempotent when already owner
    second_resp = client.post("/api/me/become-owner", headers=auth_headers(refreshed))
    assert second_resp.status_code == 200
    assert second_resp.json()["role"] == "owner"


def test_player_cannot_promote_self_to_admin(
    client: TestClient,
    db_session: Session,
    auth_headers,
    player_user: User,
) -> None:
    response = client.post(
        "/api/me/become-owner",
        headers=auth_headers(player_user),
        json={"role": "admin"},
    )
    assert response.status_code == 200
    assert response.json()["role"] == "owner"

    db_session.expire_all()
    refreshed = db_session.get(User, player_user.id)
    assert refreshed is not None
    assert refreshed.role != UserRole.ADMIN

    admin_resp = client.get("/api/admin/users", headers=auth_headers(refreshed))
    assert admin_resp.status_code == 403


def test_admin_is_not_downgraded_by_become_owner(
    client: TestClient,
    auth_headers,
    admin_user: User,
) -> None:
    response = client.post("/api/me/become-owner", headers=auth_headers(admin_user))
    assert response.status_code == 200
    assert response.json()["role"] == "admin"


def test_owner_can_create_venue_and_client_owner_id_is_ignored(
    client: TestClient,
    auth_headers,
    owner_user: User,
    second_owner_user: User,
) -> None:
    response = client.post(
        "/api/venues",
        headers=auth_headers(owner_user),
        json={
            "owner_id": second_owner_user.id,
            "name": "Owner Cue Club",
            "address": "Church Street",
            "city": "Bengaluru",
            "open_time": "09:00:00",
            "close_time": "21:00:00",
            "price_per_hour": "550.00",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["owner_id"] == owner_user.id


def test_owner_cannot_modify_another_owners_venue(
    client: TestClient,
    auth_headers,
    sample_venue: Venue,
    second_owner_user: User,
) -> None:
    patch_resp = client.patch(
        f"/api/venues/{sample_venue.id}",
        headers=auth_headers(second_owner_user),
        json={"name": "Hijacked Name"},
    )
    assert patch_resp.status_code == 403

    table_resp = client.post(
        f"/api/venues/{sample_venue.id}/tables",
        headers=auth_headers(second_owner_user),
        json={"label": "Sneaky Table", "game_type": "8-ball"},
    )
    assert table_resp.status_code == 403

    bookings_resp = client.get(
        f"/api/venues/{sample_venue.id}/bookings",
        headers=auth_headers(second_owner_user),
    )
    assert bookings_resp.status_code == 403


def test_admin_can_perform_admin_and_bypass_venue_operations(
    client: TestClient,
    auth_headers,
    admin_user: User,
    sample_venue: Venue,
) -> None:
    users_resp = client.get("/api/admin/users", headers=auth_headers(admin_user))
    assert users_resp.status_code == 200

    patch_resp = client.patch(
        f"/api/venues/{sample_venue.id}",
        headers=auth_headers(admin_user),
        json={"price_per_hour": "650.00"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["price_per_hour"] == "650.00"


def test_inactive_user_cannot_access_platform(
    client: TestClient,
    auth_headers,
    inactive_user: User,
    sample_table,
) -> None:
    me_resp = client.get("/api/me", headers=auth_headers(inactive_user))
    assert me_resp.status_code == 403

    book_resp = client.post(
        "/api/bookings",
        headers=auth_headers(inactive_user),
        json={
            "table_id": sample_table.id,
            "start_time": "2030-01-15T12:00:00+05:30",
        },
    )
    assert book_resp.status_code == 403
