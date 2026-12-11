from datetime import datetime, time, timedelta
from decimal import Decimal
import logging
from pathlib import Path
import sys

# Ensure backend/ is importable when running `python scripts/seed.py`
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.core.security import make_pending_google_sub, normalize_email
from app.db.models.booking import Booking
from app.db.models.enums import BookingStatus, GameType, UserRole
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue
from app.db.session import SessionLocal
from app.utils.datetime_utils import IST, UTC, now_utc

logger = logging.getLogger(__name__)


def _get_or_create_admin(db: Session, email: str, name: str) -> User:
    normalized = normalize_email(email)
    existing = db.scalar(select(User).where(User.email == normalized))
    if existing is not None:
        if existing.role != UserRole.ADMIN:
            raise RuntimeError(
                f"Configured SEED_ADMIN_EMAIL '{normalized}' already belongs to a non-admin "
                f"user (role={existing.role.value}). Refusing to elevate."
            )
        return existing

    admin = User(
        email=normalized,
        name=name.strip()[:120],
        google_sub=make_pending_google_sub(normalized),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db.add(admin)
    db.flush()
    return admin


def _get_or_create_user(
    db: Session,
    email: str,
    name: str,
    google_sub: str,
    role: UserRole,
) -> User:
    normalized = normalize_email(email)
    existing = db.scalar(select(User).where(User.email == normalized))
    if existing is not None:
        return existing

    user = User(
        email=normalized,
        name=name,
        google_sub=google_sub,
        role=role,
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def _get_or_create_venue(
    db: Session,
    owner_id: int,
    name: str,
    address: str,
    city: str,
    open_time: time,
    close_time: time,
    price_per_hour: Decimal,
) -> Venue:
    existing = db.scalar(
        select(Venue).where(
            Venue.owner_id == owner_id,
            Venue.name == name,
            Venue.city == city,
        )
    )
    if existing is not None:
        return existing

    venue = Venue(
        owner_id=owner_id,
        name=name,
        address=address,
        city=city,
        open_time=open_time,
        close_time=close_time,
        price_per_hour=price_per_hour,
        is_active=True,
    )
    db.add(venue)
    db.flush()
    return venue


def _get_or_create_table(
    db: Session,
    venue_id: int,
    label: str,
    game_type: GameType,
) -> PoolTable:
    existing = db.scalar(
        select(PoolTable).where(
            PoolTable.venue_id == venue_id,
            PoolTable.label == label,
        )
    )
    if existing is not None:
        return existing

    table = PoolTable(
        venue_id=venue_id,
        label=label,
        game_type=game_type,
        is_active=True,
    )
    db.add(table)
    db.flush()
    return table


def _get_or_create_booking(
    db: Session,
    user_id: int,
    table_id: int,
    start_time_utc: datetime,
    price_at_booking: Decimal,
    status: BookingStatus,
) -> Booking:
    existing = db.scalar(
        select(Booking).where(
            Booking.user_id == user_id,
            Booking.table_id == table_id,
            Booking.start_time == start_time_utc,
            Booking.status == status,
        )
    )
    if existing is not None:
        return existing

    booking = Booking(
        user_id=user_id,
        table_id=table_id,
        start_time=start_time_utc,
        end_time=start_time_utc + timedelta(hours=1),
        price_at_booking=price_at_booking,
        status=status,
        cancelled_at=now_utc() if status == BookingStatus.CANCELLED else None,
    )
    db.add(booking)
    db.flush()
    return booking


def seed_database(db: Session) -> None:
    """Populate initial platform data idempotently."""
    settings = get_settings()

    admin = _get_or_create_admin(
        db,
        email=settings.SEED_ADMIN_EMAIL,
        name=settings.SEED_ADMIN_NAME,
    )
    owner_one = _get_or_create_user(
        db,
        email="rohan.sharma@cueclub.in",
        name="Rohan Sharma",
        google_sub="seed-owner-rohan-001",
        role=UserRole.OWNER,
    )
    owner_two = _get_or_create_user(
        db,
        email="ananya.iyer@breakroom.in",
        name="Ananya Iyer",
        google_sub="seed-owner-ananya-002",
        role=UserRole.OWNER,
    )
    sample_player = _get_or_create_user(
        db,
        email="kabir.mehta@players.in",
        name="Kabir Mehta",
        google_sub="seed-player-kabir-003",
        role=UserRole.PLAYER,
    )

    venue_1 = _get_or_create_venue(
        db,
        owner_id=owner_one.id,
        name="Break Point Billiards",
        address="100 Feet Road, Indiranagar",
        city="Bengaluru",
        open_time=time(10, 0),
        close_time=time(23, 0),
        price_per_hour=Decimal("450.00"),
    )
    venue_2 = _get_or_create_venue(
        db,
        owner_id=owner_one.id,
        name="Cue & Chalk Lounge",
        address="Linking Road, Bandra West",
        city="Mumbai",
        open_time=time(11, 0),
        close_time=time(23, 0),
        price_per_hour=Decimal("600.00"),
    )
    venue_3 = _get_or_create_venue(
        db,
        owner_id=owner_two.id,
        name="Royal Frame Snooker Club",
        address="Road No. 36, Jubilee Hills",
        city="Hyderabad",
        open_time=time(9, 0),
        close_time=time(22, 0),
        price_per_hour=Decimal("500.00"),
    )

    v1_t1 = _get_or_create_table(db, venue_1.id, "Table 1", GameType.EIGHT_BALL)
    v1_t2 = _get_or_create_table(db, venue_1.id, "Table 2", GameType.NINE_BALL)
    v1_t3 = _get_or_create_table(db, venue_1.id, "Snooker Arena 1", GameType.SNOOKER)

    v2_t1 = _get_or_create_table(db, venue_2.id, "Pro 8-Ball A", GameType.EIGHT_BALL)
    v2_t2 = _get_or_create_table(db, venue_2.id, "Pro 9-Ball B", GameType.NINE_BALL)

    v3_t1 = _get_or_create_table(db, venue_3.id, "Champion Snooker 1", GameType.SNOOKER)
    v3_t2 = _get_or_create_table(db, venue_3.id, "Club 8-Ball 1", GameType.EIGHT_BALL)

    tomorrow_ist = (now_utc().astimezone(IST) + timedelta(days=1)).date()
    slot_18_utc = datetime.combine(tomorrow_ist, time(18, 0), tzinfo=IST).astimezone(UTC)
    slot_19_utc = datetime.combine(tomorrow_ist, time(19, 0), tzinfo=IST).astimezone(UTC)
    slot_20_utc = datetime.combine(tomorrow_ist, time(20, 0), tzinfo=IST).astimezone(UTC)

    _get_or_create_booking(
        db,
        user_id=sample_player.id,
        table_id=v1_t1.id,
        start_time_utc=slot_18_utc,
        price_at_booking=venue_1.price_per_hour,
        status=BookingStatus.CONFIRMED,
    )
    _get_or_create_booking(
        db,
        user_id=sample_player.id,
        table_id=v2_t1.id,
        start_time_utc=slot_19_utc,
        price_at_booking=venue_2.price_per_hour,
        status=BookingStatus.CONFIRMED,
    )
    _get_or_create_booking(
        db,
        user_id=sample_player.id,
        table_id=v3_t1.id,
        start_time_utc=slot_20_utc,
        price_at_booking=venue_3.price_per_hour,
        status=BookingStatus.CANCELLED,
    )
    # Keep admin & remaining tables referenced cleanly
    _ = (admin, v1_t2, v1_t3, v2_t2, v3_t2)

    db.commit()
    logger.info("Database seeded successfully (admin=%s)", admin.email)


def main() -> None:
    configure_logging()
    with SessionLocal() as db:
        seed_database(db)


if __name__ == "__main__":
    main()
