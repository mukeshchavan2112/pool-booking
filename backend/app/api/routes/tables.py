from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import require_role
from app.db.models.enums import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.availability import TableAvailabilityResponse
from app.schemas.pool_table import PoolTableResponse
from app.services import availability_service, venue_service

router = APIRouter(prefix="/tables", tags=["tables"])


@router.get("/{table_id}/availability", response_model=TableAvailabilityResponse)
def get_table_availability(
    table_id: int,
    target_date: date = Query(..., alias="date"),
    db: Session = Depends(get_db),
) -> TableAvailabilityResponse:
    """Dynamically calculate one-hour slot availability for a pool table on a local date."""
    return availability_service.get_table_availability(
        db,
        table_id=table_id,
        target_date=target_date,
    )


@router.delete("/{table_id}", response_model=PoolTableResponse)
def deactivate_table(
    table_id: int,
    current_user: User = Depends(require_role(UserRole.OWNER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> PoolTableResponse:
    """Soft-deactivate a pool table without deleting historical bookings."""
    table = venue_service.deactivate_pool_table(
        db,
        current_user=current_user,
        table_id=table_id,
    )
    return PoolTableResponse.model_validate(table)
