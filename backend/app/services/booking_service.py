from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import (
    AppError,
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
)
from app.db.models.booking import Booking
from app.db.models.enums import BookingStatus
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue
from app.schemas.booking import BookingResponse, VenueBookingItem
from app.schemas.common import PaginatedResponse
from app.services.venue_service import check_venue_ownership
from app.utils.datetime_utils import (
    IST,
    UTC,
    is_hour_aligned,
    is_timezone_aware,
    ist_day_bounds_utc,
    now_utc,
    to_ist,
    to_utc,
)


def _to_booking_response(booking: Booking) -> BookingResponse:
    table = booking.table
    venue = table.venue
    return BookingResponse(
        id=booking.id,
        user_id=booking.user_id,
        table_id=booking.table_id,
        venue_id=venue.id,
        venue_name=venue.name,
        table_label=table.label,
        game_type=table.game_type,
        start_time=booking.start_time.astimezone(UTC),
        end_time=booking.end_time.astimezone(UTC),
        price_at_booking=booking.price_at_booking,
        status=booking.status,
        created_at=booking.created_at.astimezone(UTC),
        cancelled_at=booking.cancelled_at.astimezone(UTC) if booking.cancelled_at else None,
    )


def create_booking(
    db: Session,
    current_user: User,
    table_id: int,
    start_time: datetime,
) -> BookingResponse:
    """Validate and insert a one-hour booking, relying on uq_active_slot to prevent races."""
    # 1. Validate table and venue
    table = db.scalar(
        select(PoolTable)
        .options(joinedload(PoolTable.venue))
        .where(PoolTable.id == table_id)
    )
    if table is None or not table.is_active or not table.venue.is_active:
        raise NotFoundError("Pool table or venue not found")

    venue = table.venue

    # 2. Validate timezone awareness
    if not is_timezone_aware(start_time):
        raise AppError("start_time must include a timezone offset", status_code=422)

    # 3. Validate hour alignment in Asia/Kolkata
    start_ist = to_ist(start_time)
    if not is_hour_aligned(start_ist):
        raise AppError(
            "start_time must be aligned to a whole hour (minute=0, second=0, microsecond=0)",
            status_code=422,
        )

    # 4. Validate future time in UTC
    start_utc = to_utc(start_time)
    if start_utc <= now_utc():
        raise BadRequestError("Booking start time must be in the future")

    # 5. Validate venue operating hours in Asia/Kolkata (no overnight hours)
    end_utc = start_utc + timedelta(hours=1)
    end_ist = end_utc.astimezone(IST)
    if (
        end_ist.date() != start_ist.date()
        or start_ist.time() < venue.open_time
        or end_ist.time() > venue.close_time
    ):
        raise BadRequestError("Requested slot falls outside venue operating hours")

    # 6. Calculate booking details and snapshot venue price
    booking = Booking(
        user_id=current_user.id,
        table_id=table.id,
        start_time=start_utc,
        end_time=end_utc,
        price_at_booking=venue.price_per_hour,
        status=BookingStatus.CONFIRMED,
    )

    # 7. Insert and commit; rely on partial unique index uq_active_slot
    db.add(booking)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        orig = getattr(exc, "orig", None)
        sqlstate = getattr(orig, "sqlstate", None)
        err_text = str(orig or exc)
        if "uq_active_slot" in err_text or sqlstate == "23505":
            raise ConflictError("Slot already booked") from exc
        raise

    db.refresh(booking)
    # table and venue are already loaded, ensure relationship access works cleanly
    loaded = db.scalar(
        select(Booking)
        .options(joinedload(Booking.table).joinedload(PoolTable.venue))
        .where(Booking.id == booking.id)
    )
    assert loaded is not None
    return _to_booking_response(loaded)


def list_my_bookings(db: Session, current_user: User) -> list[BookingResponse]:
    """Return authenticated user's bookings, newest first, without N+1 queries."""
    bookings = db.scalars(
        select(Booking)
        .options(joinedload(Booking.table).joinedload(PoolTable.venue))
        .where(Booking.user_id == current_user.id)
        .order_by(Booking.start_time.desc(), Booking.id.desc())
    ).all()
    return [_to_booking_response(booking) for booking in bookings]


def cancel_booking(db: Session, current_user: User, booking_id: int) -> BookingResponse:
    """Soft-cancel a confirmed booking at least one hour before start time (concurrency-safe)."""
    booking = db.scalar(
        select(Booking)
        .where(Booking.id == booking_id)
        .with_for_update()
    )
    if booking is None:
        raise NotFoundError("Booking not found")

    if booking.user_id != current_user.id:
        raise ForbiddenError("You do not have permission to cancel this booking")

    if booking.status != BookingStatus.CONFIRMED:
        raise BadRequestError("Only confirmed bookings can be cancelled")

    current_utc = now_utc()
    start_utc = booking.start_time.astimezone(UTC)
    if start_utc - current_utc < timedelta(hours=1):
        raise BadRequestError(
            "Bookings can only be cancelled at least one hour before the start time"
        )

    booking.status = BookingStatus.CANCELLED
    booking.cancelled_at = current_utc
    db.commit()

    loaded = db.scalar(
        select(Booking)
        .options(joinedload(Booking.table).joinedload(PoolTable.venue))
        .where(Booking.id == booking.id)
    )
    assert loaded is not None
    return _to_booking_response(loaded)


def list_venue_bookings(
    db: Session,
    current_user: User,
    venue_id: int,
    local_date: date | None,
    page: int,
    page_size: int,
) -> PaginatedResponse[VenueBookingItem]:
    """List bookings for a venue (owner or admin), optionally filtered by IST date."""
    venue = db.scalar(select(Venue).where(Venue.id == venue_id))
    if venue is None:
        raise NotFoundError("Venue not found")

    check_venue_ownership(venue, current_user)

    conditions = [PoolTable.venue_id == venue_id]
    if local_date is not None:
        start_utc, end_utc = ist_day_bounds_utc(local_date)
        conditions.append(Booking.start_time >= start_utc)
        conditions.append(Booking.start_time < end_utc)

    total = (
        db.scalar(
            select(func.count(Booking.id))
            .join(PoolTable, Booking.table_id == PoolTable.id)
            .where(*conditions)
        )
        or 0
    )

    bookings = db.scalars(
        select(Booking)
        .join(PoolTable, Booking.table_id == PoolTable.id)
        .options(joinedload(Booking.table), joinedload(Booking.user))
        .where(*conditions)
        .order_by(Booking.start_time.desc(), Booking.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    items = [
        VenueBookingItem(
            id=b.id,
            user_id=b.user_id,
            player_name=b.user.name,
            player_email=b.user.email,
            table_id=b.table_id,
            table_label=b.table.label,
            game_type=b.table.game_type,
            start_time=b.start_time.astimezone(UTC),
            end_time=b.end_time.astimezone(UTC),
            price_at_booking=b.price_at_booking,
            status=b.status,
            created_at=b.created_at.astimezone(UTC),
            cancelled_at=b.cancelled_at.astimezone(UTC) if b.cancelled_at else None,
        )
        for b in bookings
    ]

    return PaginatedResponse[VenueBookingItem](
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )
