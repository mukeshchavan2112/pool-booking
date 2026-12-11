from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta
import threading

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.exceptions import ConflictError
from app.db.models.booking import Booking
from app.db.models.enums import BookingStatus
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.services.booking_service import create_booking
from app.utils.datetime_utils import IST, UTC, now_utc


def test_concurrent_bookings_with_independent_sessions_allow_only_one_winner(
    session_factory: sessionmaker[Session],
    player_user: User,
    second_player_user: User,
    sample_table: PoolTable,
) -> None:
    target_date = (now_utc().astimezone(IST) + timedelta(days=6)).date()
    slot_ist = datetime.combine(target_date, time(18, 0), tzinfo=IST)
    slot_utc = slot_ist.astimezone(UTC)

    barrier = threading.Barrier(2)

    def attempt_book(user_id: int) -> tuple[str, bool]:
        session = session_factory()
        try:
            user = session.get(User, user_id)
            assert user is not None
            barrier.wait(timeout=10)
            try:
                create_booking(
                    db=session,
                    current_user=user,
                    table_id=sample_table.id,
                    start_time=slot_ist,
                )
                return ("created", session.in_transaction())
            except ConflictError as exc:
                assert exc.detail == "Slot already booked"
                # Verify loser transaction was rolled back cleanly and session remains usable
                assert not session.in_transaction()
                check_count = session.scalar(select(func.count(Booking.id)))
                assert check_count is not None
                return ("conflict", session.in_transaction())
        finally:
            session.close()

    with ThreadPoolExecutor(max_workers=2) as executor:
        future_a = executor.submit(attempt_book, player_user.id)
        future_b = executor.submit(attempt_book, second_player_user.id)
        result_a, _ = future_a.result(timeout=15)
        result_b, _ = future_b.result(timeout=15)

    outcomes = sorted([result_a, result_b])
    assert outcomes == ["conflict", "created"]

    with session_factory() as verify_session:
        confirmed_count = verify_session.scalar(
            select(func.count(Booking.id)).where(
                Booking.table_id == sample_table.id,
                Booking.start_time == slot_utc,
                Booking.status == BookingStatus.CONFIRMED,
            )
        )
        assert confirmed_count == 1


def test_concurrent_http_booking_requests_return_one_201_and_one_409(
    client: TestClient,
    session_factory: sessionmaker[Session],
    auth_headers,
    player_user: User,
    second_player_user: User,
    sample_table: PoolTable,
) -> None:
    target_date = (now_utc().astimezone(IST) + timedelta(days=7)).date()
    slot_ist = datetime.combine(target_date, time(19, 0), tzinfo=IST)
    slot_iso = slot_ist.isoformat()

    barrier = threading.Barrier(2)

    def post_booking(user: User) -> tuple[int, dict]:
        headers = auth_headers(user)
        barrier.wait(timeout=10)
        resp = client.post(
            "/api/bookings",
            headers=headers,
            json={"table_id": sample_table.id, "start_time": slot_iso},
        )
        return resp.status_code, resp.json()

    with ThreadPoolExecutor(max_workers=2) as executor:
        fa = executor.submit(post_booking, player_user)
        fb = executor.submit(post_booking, second_player_user)
        status_a, body_a = fa.result(timeout=15)
        status_b, body_b = fb.result(timeout=15)

    results = sorted([(status_a, body_a), (status_b, body_b)], key=lambda item: item[0])
    assert results[0][0] == 201
    assert results[1][0] == 409
    assert results[1][1] == {"detail": "Slot already booked"}

    with session_factory() as verify_session:
        confirmed_count = verify_session.scalar(
            select(func.count(Booking.id)).where(
                Booking.table_id == sample_table.id,
                Booking.start_time == slot_ist.astimezone(UTC),
                Booking.status == BookingStatus.CONFIRMED,
            )
        )
        assert confirmed_count == 1
