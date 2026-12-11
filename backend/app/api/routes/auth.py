from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.auth import AuthTokenResponse, GoogleAuthRequest
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/google", response_model=AuthTokenResponse)
def google_login(
    payload: GoogleAuthRequest,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    """Authenticate a user via Google Identity Services ID token and issue a JWT."""
    return auth_service.authenticate_with_google(db, payload.id_token)
