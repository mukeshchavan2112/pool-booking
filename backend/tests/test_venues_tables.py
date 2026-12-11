from datetime import time
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.models.enums import GameType
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue


def test_venue_listing_only_returns_active_venues(
    client: TestClient,
    sample_venue: Venue,
    inactive_venue: Venue,
) -> None:
    response = client.get("/api/venues")
    assert response.status_code == 200
    body = response.json()
    ids = [item["id"] for item in body["items"]]
    assert sample_venue.id in ids
    assert inactive_venue.id not in ids
    assert body["total"] == 1


def test_venue_city_filter_and_name_search_and_pagination(
    client: TestClient,
    db_session: Session,
    owner_user: User,
) -> None:
    venues = [
        Venue(
            owner_id=owner_user.id,
            name="Alpha Pool Club",
            address="Addr 1",
            city="Bengaluru",
            open_time=time(10, 0),
            close_time=time(22, 0),
            price_per_hour=Decimal("400.00"),
            is_active=True,
        ),
        Venue(
            owner_id=owner_user.id,
            name="Beta Pool Arena",
            address="Addr 2",
            city="Bengaluru",
            open_time=time(10, 0),
            close_time=time(22, 0),
            price_per_hour=Decimal("450.00"),
            is_active=True,
        ),
        Venue(
            owner_id=owner_user.id,
            name="Gamma Snooker",
            address="Addr 3",
            city="Mumbai",
            open_time=time(10, 0),
            close_time=time(22, 0),
            price_per_hour=Decimal("500.00"),
            is_active=True,
        ),
    ]
    db_session.add_all(venues)
    db_session.commit()

    city_resp = client.get("/api/venues", params={"city": "bengaluru"})
    assert city_resp.status_code == 200
    assert city_resp.json()["total"] == 2

    search_resp = client.get("/api/venues", params={"q": "pool"})
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 2

    page1 = client.get("/api/venues", params={"page": 1, "page_size": 2})
    assert page1.status_code == 200
    p1_data = page1.json()
    assert p1_data["total"] == 3
    assert len(p1_data["items"]) == 2

    page2 = client.get("/api/venues", params={"page": 2, "page_size": 2})
    assert page2.status_code == 200
    p2_data = page2.json()
    assert p2_data["total"] == 3
    assert len(p2_data["items"]) == 1


def test_venue_detail_returns_only_active_tables(
    client: TestClient,
    sample_venue: Venue,
    sample_table: PoolTable,
    inactive_table: PoolTable,
    inactive_venue: Venue,
) -> None:
    response = client.get(f"/api/venues/{sample_venue.id}")
    assert response.status_code == 200
    data = response.json()
    table_ids = [t["id"] for t in data["tables"]]
    assert sample_table.id in table_ids
    assert inactive_table.id not in table_ids

    missing_resp = client.get(f"/api/venues/{inactive_venue.id}")
    assert missing_resp.status_code == 404


def test_duplicate_table_labels_are_rejected(
    client: TestClient,
    auth_headers,
    owner_user: User,
    sample_venue: Venue,
    sample_table: PoolTable,
) -> None:
    response = client.post(
        f"/api/venues/{sample_venue.id}/tables",
        headers=auth_headers(owner_user),
        json={"label": sample_table.label, "game_type": GameType.NINE_BALL.value},
    )
    assert response.status_code == 409


def test_soft_deactivate_table_preserves_record(
    client: TestClient,
    db_session: Session,
    auth_headers,
    owner_user: User,
    sample_table: PoolTable,
) -> None:
    response = client.delete(
        f"/api/tables/{sample_table.id}",
        headers=auth_headers(owner_user),
    )
    assert response.status_code == 200
    assert response.json()["is_active"] is False

    db_session.expire_all()
    persisted = db_session.get(PoolTable, sample_table.id)
    assert persisted is not None
    assert persisted.is_active is False


def test_inactive_table_cannot_be_booked(
    client: TestClient,
    auth_headers,
    player_user: User,
    inactive_table: PoolTable,
) -> None:
    response = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={
            "table_id": inactive_table.id,
            "start_time": "2030-01-15T12:00:00+05:30",
        },
    )
    assert response.status_code == 404


def test_inactive_venue_cannot_be_booked(
    client: TestClient,
    db_session: Session,
    auth_headers,
    player_user: User,
    inactive_venue: Venue,
) -> None:
    table = PoolTable(
        venue_id=inactive_venue.id,
        label="Ghost Table",
        game_type=GameType.EIGHT_BALL,
        is_active=True,
    )
    db_session.add(table)
    db_session.commit()
    db_session.refresh(table)

    response = client.post(
        "/api/bookings",
        headers=auth_headers(player_user),
        json={
            "table_id": table.id,
            "start_time": "2030-01-15T12:00:00+05:30",
        },
    )
    assert response.status_code == 404
