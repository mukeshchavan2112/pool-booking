from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import require_role
from app.db.models.enums import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.booking import VenueBookingItem
from app.schemas.common import PaginatedResponse
from app.schemas.pool_table import PoolTableCreate, PoolTableResponse
from app.schemas.venue import VenueCreate, VenueDetailResponse, VenueResponse, VenueUpdate
from app.services import booking_service, venue_service

router = APIRouter(prefix="/venues", tags=["venues"])


@router.get("", response_model=PaginatedResponse[VenueResponse])
def list_venues(
    city: str | None = Query(default=None),
    q: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
) -> PaginatedResponse[VenueResponse]:
    """List active pool venues with optional city filter, name search, and pagination."""
    return venue_service.list_venues(db, city=city, q=q, page=page, page_size=page_size)


@router.get("/me", response_model=PaginatedResponse[VenueResponse])
def list_my_venues(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    current_user: User = Depends(require_role(UserRole.OWNER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> PaginatedResponse[VenueResponse]:
    """List venues (active and inactive) owned by the authenticated owner or admin."""
    return venue_service.list_my_venues(
        db,
        current_user=current_user,
        page=page,
        page_size=page_size,
    )


@router.get("/me/{venue_id}", response_model=VenueDetailResponse)
def get_my_venue_detail(
    venue_id: int,
    current_user: User = Depends(require_role(UserRole.OWNER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> VenueDetailResponse:
    """Retrieve an owned venue (active or inactive) for owner/admin management."""
    return venue_service.get_my_venue_detail(
        db,
        current_user=current_user,
        venue_id=venue_id,
    )


@router.get("/{venue_id}", response_model=VenueDetailResponse)
def get_venue_detail(
    venue_id: int,
    db: Session = Depends(get_db),
) -> VenueDetailResponse:
    """Retrieve an active venue along with its active pool tables."""
    return venue_service.get_venue_detail(db, venue_id=venue_id)


@router.post("", response_model=VenueResponse, status_code=status.HTTP_201_CREATED)
def create_venue(
    payload: VenueCreate,
    current_user: User = Depends(require_role(UserRole.OWNER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> VenueResponse:
    """Create a new venue owned by the authenticated owner."""
    venue = venue_service.create_venue(db, current_user=current_user, payload=payload)
    return VenueResponse.model_validate(venue)


@router.patch("/{venue_id}", response_model=VenueResponse)
def update_venue(
    venue_id: int,
    payload: VenueUpdate,
    current_user: User = Depends(require_role(UserRole.OWNER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> VenueResponse:
    """Update an existing venue (venue owner or admin)."""
    venue = venue_service.update_venue(
        db,
        current_user=current_user,
        venue_id=venue_id,
        payload=payload,
    )
    return VenueResponse.model_validate(venue)


@router.post(
    "/{venue_id}/tables",
    response_model=PoolTableResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_pool_table(
    venue_id: int,
    payload: PoolTableCreate,
    current_user: User = Depends(require_role(UserRole.OWNER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> PoolTableResponse:
    """Add a pool table to an active venue (venue owner or admin)."""
    table = venue_service.add_pool_table(
        db,
        current_user=current_user,
        venue_id=venue_id,
        payload=payload,
    )
    return PoolTableResponse.model_validate(table)


@router.get("/{venue_id}/bookings", response_model=PaginatedResponse[VenueBookingItem])
def list_venue_bookings(
    venue_id: int,
    date_filter: date | None = Query(default=None, alias="date"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    current_user: User = Depends(require_role(UserRole.OWNER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> PaginatedResponse[VenueBookingItem]:
    """List bookings for a venue with optional Asia/Kolkata date filter and pagination."""
    return booking_service.list_venue_bookings(
        db,
        current_user=current_user,
        venue_id=venue_id,
        local_date=date_filter,
        page=page,
        page_size=page_size,
    )
