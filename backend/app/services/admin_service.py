from datetime import date

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BadRequestError, NotFoundError
from app.db.models.booking import Booking
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue
from app.schemas.booking import AdminBookingItem
from app.schemas.common import PaginatedResponse
from app.schemas.user import AdminUserItem
from app.utils.datetime_utils import UTC, ist_day_bounds_utc


def list_users(db: Session, page: int, page_size: int) -> PaginatedResponse[AdminUserItem]:
    """Return a paginated list of users for admin inspection."""
    total = db.scalar(select(func.count(User.id))) or 0
    users = db.scalars(
        select(User)
        .order_by(User.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[AdminUserItem](
        items=[AdminUserItem.model_validate(user) for user in users],
        total=total,
        page=page,
        page_size=page_size,
    )


def list_bookings(
    db: Session,
    local_date: date | None,
    page: int,
    page_size: int,
) -> PaginatedResponse[AdminBookingItem]:
    """Return a paginated list of platform bookings with optional IST date filter."""
    conditions = []
    if local_date is not None:
        start_utc, end_utc = ist_day_bounds_utc(local_date)
        conditions.append(Booking.start_time >= start_utc)
        conditions.append(Booking.start_time < end_utc)

    total = db.scalar(select(func.count(Booking.id)).where(*conditions)) or 0

    bookings = db.scalars(
        select(Booking)
        .options(
            joinedload(Booking.user),
            joinedload(Booking.table).joinedload(PoolTable.venue),
        )
        .where(*conditions)
        .order_by(Booking.start_time.desc(), Booking.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    items = [
        AdminBookingItem(
            id=b.id,
            user_id=b.user_id,
            player_name=b.user.name,
            player_email=b.user.email,
            venue_id=b.table.venue.id,
            venue_name=b.table.venue.name,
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

    return PaginatedResponse[AdminBookingItem](
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )


def deactivate_venue(db: Session, venue_id: int) -> Venue:
    """Soft-deactivate a venue without deleting tables or historical bookings."""
    venue = db.scalar(select(Venue).where(Venue.id == venue_id))
    if venue is None:
        raise NotFoundError("Venue not found")

    venue.is_active = False
    db.commit()
    db.refresh(venue)
    return venue


def deactivate_user(db: Session, current_admin: User, user_id: int) -> User:
    """Soft-deactivate a user and deactivate all of their active venues in one transaction."""
    if user_id == current_admin.id:
        raise BadRequestError("Administrators cannot deactivate their own account")

    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise NotFoundError("User not found")

    user.is_active = False
    db.execute(
        update(Venue)
        .where(Venue.owner_id == user.id, Venue.is_active.is_(True))
        .values(is_active=False)
    )
    db.commit()
    db.refresh(user)
    return user
