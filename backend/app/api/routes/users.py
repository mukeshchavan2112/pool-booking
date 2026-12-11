from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.user import UserProfile
from app.services import user_service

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
