from datetime import date, datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import NotFoundError
from app.db.models.booking import Booking
from app.db.models.enums import BookingStatus
from app.db.models.pool_table import PoolTable
from app.schemas.availability import AvailabilitySlot, TableAvailabilityResponse
from app.utils.datetime_utils import IST, UTC, now_utc


def get_table_availability(
    db: Session,
    table_id: int,
    target_date: date,
) -> TableAvailabilityResponse:
    """Dynamically calculate one-hour slots for a table on an Asia/Kolkata local date."""
    table = db.scalar(
        select(PoolTable)
        .options(joinedload(PoolTable.venue))
        .where(PoolTable.id == table_id)
    )
    if table is None or not table.is_active or not table.venue.is_active:
        raise NotFoundError("Pool table not found")

    venue = table.venue
    open_dt_ist = datetime.combine(target_date, venue.open_time, tzinfo=IST)
    close_dt_ist = datetime.combine(target_date, venue.close_time, tzinfo=IST)

    open_utc = open_dt_ist.astimezone(UTC)
    close_utc = close_dt_ist.astimezone(UTC)

    confirmed_starts = db.scalars(
        select(Booking.start_time).where(
            Booking.table_id == table.id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.start_time >= open_utc,
            Booking.start_time < close_utc,
        )
    ).all()
    booked_starts_utc = {dt.astimezone(UTC) for dt in confirmed_starts}

    current_utc = now_utc()
    slots: list[AvailabilitySlot] = []

    for hour in range(venue.open_time.hour, venue.close_time.hour):
        slot_start_ist = datetime.combine(target_date, time(hour, 0), tzinfo=IST)
        slot_end_ist = slot_start_ist + timedelta(hours=1)
        slot_start_utc = slot_start_ist.astimezone(UTC)

        is_booked = slot_start_utc in booked_starts_utc
        is_past = slot_start_utc <= current_utc

        slots.append(
            AvailabilitySlot(
                start_time=slot_start_ist,
                end_time=slot_end_ist,
                available=not (is_booked or is_past),
            )
        )

    return TableAvailabilityResponse(
        table_id=table.id,
        venue_id=venue.id,
        date=target_date,
        timezone="Asia/Kolkata",
        slots=slots,
    )
