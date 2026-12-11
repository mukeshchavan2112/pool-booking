from datetime import datetime, time, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.models.booking import Booking
from app.db.models.enums import BookingStatus
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.utils.datetime_utils import IST, UTC, now_utc


def test_availability_reflects_confirmed_and_cancelled_bookings(
    client: TestClient,
    db_session: Session,
    player_user: User,
    sample_table: PoolTable,
) -> None:
    target_date = (now_utc().astimezone(IST) + timedelta(days=5)).date()
    slot_12_ist = datetime.combine(target_date, time(12, 0), tzinfo=IST)
    slot_14_ist = datetime.combine(target_date, time(14, 0), tzinfo=IST)

    confirmed = Booking(
        user_id=player_user.id,
        table_id=sample_table.id,
        start_time=slot_12_ist.astimezone(UTC),
        end_time=(slot_12_ist + timedelta(hours=1)).astimezone(UTC),
        price_at_booking=sample_table.venue.price_per_hour,
        status=BookingStatus.CONFIRMED,
    )
    cancelled = Booking(
        user_id=player_user.id,
        table_id=sample_table.id,
        start_time=slot_14_ist.astimezone(UTC),
        end_time=(slot_14_ist + timedelta(hours=1)).astimezone(UTC),
        price_at_booking=sample_table.venue.price_per_hour,
        status=BookingStatus.CANCELLED,
        cancelled_at=now_utc(),
    )
    db_session.add_all([confirmed, cancelled])
    db_session.commit()

    response = client.get(
        f"/api/tables/{sample_table.id}/availability",
        params={"date": target_date.isoformat()},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["timezone"] == "Asia/Kolkata"
    assert len(data["slots"]) == 12  # 10:00 to 22:00

    slots_by_hour = {
        datetime.fromisoformat(s["start_time"]).astimezone(IST).hour: s["available"]
        for s in data["slots"]
    }
    assert slots_by_hour[12] is False
    assert slots_by_hour[14] is True
    assert slots_by_hour[15] is True


def test_past_date_slots_are_unavailable(
    client: TestClient,
    sample_table: PoolTable,
) -> None:
    past_date = (now_utc().astimezone(IST) - timedelta(days=2)).date()
    response = client.get(
        f"/api/tables/{sample_table.id}/availability",
        params={"date": past_date.isoformat()},
    )
    assert response.status_code == 200
    assert all(slot["available"] is False for slot in response.json()["slots"])
