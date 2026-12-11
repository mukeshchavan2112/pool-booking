from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import require_role
from app.db.models.enums import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.booking import AdminBookingItem
from app.schemas.common import PaginatedResponse
from app.schemas.user import AdminUserItem
from app.schemas.venue import VenueResponse
from app.services import admin_service

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users", response_model=PaginatedResponse[AdminUserItem])
def list_users(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    _admin: User = Depends(require_role(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> PaginatedResponse[AdminUserItem]:
    """List platform users (admin only)."""
    return admin_service.list_users(db, page=page, page_size=page_size)


@router.get("/bookings", response_model=PaginatedResponse[AdminBookingItem])
def list_bookings(
    date_filter: date | None = Query(default=None, alias="date"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    _admin: User = Depends(require_role(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> PaginatedResponse[AdminBookingItem]:
    """List all platform bookings with optional Asia/Kolkata date filter (admin only)."""
    return admin_service.list_bookings(
        db,
        local_date=date_filter,
        page=page,
        page_size=page_size,
    )


@router.patch("/venues/{venue_id}/deactivate", response_model=VenueResponse)
def deactivate_venue(
    venue_id: int,
    _admin: User = Depends(require_role(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> VenueResponse:
    """Soft-deactivate a venue without deleting tables or bookings (admin only)."""
    venue = admin_service.deactivate_venue(db, venue_id=venue_id)
    return VenueResponse.model_validate(venue)


@router.patch("/users/{user_id}/deactivate", response_model=AdminUserItem)
def deactivate_user(
    user_id: int,
    current_admin: User = Depends(require_role(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminUserItem:
    """Soft-deactivate a user and any active venues they own (admin only)."""
    user = admin_service.deactivate_user(db, current_admin=current_admin, user_id=user_id)
    return AdminUserItem.model_validate(user)
