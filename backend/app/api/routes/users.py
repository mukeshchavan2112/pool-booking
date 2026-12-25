from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.rate_limit import limiter
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.auth import AuthMessageResponse, SetPasswordRequest
from app.schemas.user import UserProfile
from app.services import auth_service, user_service

router = APIRouter(tags=["users"])


@router.get("/me", response_model=UserProfile)
def read_current_user(
    current_user: User = Depends(get_current_user),
) -> UserProfile:
    """Return the authenticated user's profile."""
    return UserProfile.model_validate(current_user)


@router.post("/me/become-owner", response_model=UserProfile)
def upgrade_to_owner(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfile:
    """Allow an authenticated player to upgrade their role to venue owner."""
    updated = user_service.become_owner(db, current_user)
    return UserProfile.model_validate(updated)


@router.post("/me/password", response_model=AuthMessageResponse)
@limiter.limit("5/minute")
def set_or_change_password(
    request: Request,
    payload: SetPasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthMessageResponse:
    """Allow an authenticated user to add a password or update an existing password."""
    message = auth_service.set_or_change_password(
        db,
        current_user=current_user,
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
    return AuthMessageResponse(message=message)
