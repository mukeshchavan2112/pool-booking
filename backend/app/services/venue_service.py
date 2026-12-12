from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.db.models.enums import UserRole
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue
from app.schemas.common import PaginatedResponse
from app.schemas.pool_table import PoolTableCreate, PoolTableResponse
from app.schemas.venue import VenueCreate, VenueDetailResponse, VenueResponse, VenueUpdate


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def check_venue_ownership(venue: Venue, user: User) -> None:
    """Ensure the user owns the venue or is an admin."""
    if user.role != UserRole.ADMIN and venue.owner_id != user.id:
        raise ForbiddenError("You do not have permission to manage this venue")


def list_venues(
    db: Session,
    city: str | None,
    q: str | None,
    page: int,
    page_size: int,
) -> PaginatedResponse[VenueResponse]:
    """List active venues with optional city/name filters and database pagination."""
    conditions = [Venue.is_active.is_(True)]
    if city is not None and city.strip():
        conditions.append(func.lower(Venue.city) == city.strip().lower())
    if q is not None and q.strip():
        pattern = f"%{_escape_like(q.strip())}%"
        conditions.append(Venue.name.ilike(pattern, escape="\\"))

    total = db.scalar(select(func.count(Venue.id)).where(*conditions)) or 0
    stmt = (
        select(Venue)
        .where(*conditions)
        .order_by(Venue.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    venues = list(db.scalars(stmt).all())

    return PaginatedResponse[VenueResponse](
        items=[VenueResponse.model_validate(venue) for venue in venues],
        total=total,
        page=page,
        page_size=page_size,
    )


def list_my_venues(
    db: Session,
    current_user: User,
    page: int,
    page_size: int,
) -> PaginatedResponse[VenueResponse]:
    """List all venues (active and inactive) owned by the authenticated owner/admin."""
    conditions = [Venue.owner_id == current_user.id]
    total = db.scalar(select(func.count(Venue.id)).where(*conditions)) or 0
    stmt = (
        select(Venue)
        .where(*conditions)
        .order_by(Venue.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    venues = list(db.scalars(stmt).all())

    return PaginatedResponse[VenueResponse](
        items=[VenueResponse.model_validate(venue) for venue in venues],
        total=total,
        page=page,
        page_size=page_size,
    )


def get_my_venue_detail(
    db: Session,
    current_user: User,
    venue_id: int,
) -> VenueDetailResponse:
    """Return an owned venue (active or inactive) with its active pool tables."""
    venue = db.scalar(
        select(Venue)
        .options(selectinload(Venue.tables))
        .where(Venue.id == venue_id)
    )
    if venue is None:
        raise NotFoundError("Venue not found")

    check_venue_ownership(venue, current_user)

    active_tables = [
        PoolTableResponse.model_validate(table)
        for table in sorted(venue.tables, key=lambda item: item.id)
        if table.is_active
    ]

    venue_data = VenueResponse.model_validate(venue).model_dump()
    return VenueDetailResponse(**venue_data, tables=active_tables)


def get_venue_detail(db: Session, venue_id: int) -> VenueDetailResponse:
    """Return an active venue along with its active pool tables."""
    venue = db.scalar(
        select(Venue)
        .options(selectinload(Venue.tables))
        .where(Venue.id == venue_id, Venue.is_active.is_(True))
    )
    if venue is None:
        raise NotFoundError("Venue not found")

    active_tables = [
        PoolTableResponse.model_validate(table)
        for table in sorted(venue.tables, key=lambda item: item.id)
        if table.is_active
    ]

    venue_data = VenueResponse.model_validate(venue).model_dump()
    return VenueDetailResponse(**venue_data, tables=active_tables)


def create_venue(db: Session, current_user: User, payload: VenueCreate) -> Venue:
    """Create a new venue owned by the authenticated owner or admin."""
    venue = Venue(
        owner_id=current_user.id,
        name=payload.name,
        address=payload.address,
        city=payload.city,
        open_time=payload.open_time,
        close_time=payload.close_time,
        price_per_hour=payload.price_per_hour,
        is_active=True,
    )
    db.add(venue)
    db.commit()
    db.refresh(venue)
    return venue


def update_venue(
    db: Session,
    current_user: User,
    venue_id: int,
    payload: VenueUpdate,
) -> Venue:
    """Update an existing venue after verifying ownership and operating hour constraints."""
    venue = db.scalar(select(Venue).where(Venue.id == venue_id))
    if venue is None:
        raise NotFoundError("Venue not found")

    check_venue_ownership(venue, current_user)

    new_open = payload.open_time if payload.open_time is not None else venue.open_time
    new_close = payload.close_time if payload.close_time is not None else venue.close_time
    if new_open >= new_close:
        raise BadRequestError("open_time must be earlier than close_time")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(venue, field, value)

    db.commit()
    db.refresh(venue)
    return venue


def add_pool_table(
    db: Session,
    current_user: User,
    venue_id: int,
    payload: PoolTableCreate,
) -> PoolTable:
    """Add a pool table to an active venue owned by the authenticated user (or admin)."""
    venue = db.scalar(select(Venue).where(Venue.id == venue_id, Venue.is_active.is_(True)))
    if venue is None:
        raise NotFoundError("Venue not found")

    check_venue_ownership(venue, current_user)

    table = PoolTable(
        venue_id=venue.id,
        label=payload.label,
        game_type=payload.game_type,
        is_active=True,
    )
    db.add(table)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        orig = getattr(exc, "orig", None)
        sqlstate = getattr(orig, "sqlstate", None)
        err_text = str(orig or exc)
        if sqlstate == "23505" or "uq_pool_tables_venue_label" in err_text:
            raise ConflictError("A table with this label already exists in this venue") from exc
        raise

    db.refresh(table)
    return table


def deactivate_pool_table(db: Session, current_user: User, table_id: int) -> PoolTable:
    """Soft-deactivate a pool table without deleting it or its bookings."""
    table = db.scalar(
        select(PoolTable)
        .options(joinedload(PoolTable.venue))
        .where(PoolTable.id == table_id)
    )
    if table is None:
        raise NotFoundError("Pool table not found")

    check_venue_ownership(table.venue, current_user)

    table.is_active = False
    db.commit()
    db.refresh(table)
    return table
