from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, require_role
from app.db.models.enums import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.booking import BookingCreate, BookingResponse
from app.services import booking_service

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.post("", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreate,
    current_user: User = Depends(require_role(UserRole.PLAYER, UserRole.OWNER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> BookingResponse:
    """Create a fixed one-hour booking for an active pool table."""
    return booking_service.create_booking(
        db,
        current_user=current_user,
        table_id=payload.table_id,
        start_time=payload.start_time,
    )


@router.get("/me", response_model=list[BookingResponse])
def list_my_bookings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BookingResponse]:
    """Return the authenticated user's bookings, ordered newest first."""
    return booking_service.list_my_bookings(db, current_user=current_user)


@router.delete("/{booking_id}", response_model=BookingResponse)
def cancel_booking(
    booking_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingResponse:
    """Soft-cancel a confirmed booking owned by the authenticated user."""
    return booking_service.cancel_booking(
        db,
        current_user=current_user,
        booking_id=booking_id,
    )
