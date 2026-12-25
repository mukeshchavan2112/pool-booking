from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.db.session import get_db
from app.schemas.auth import (
    AuthMessageResponse,
    AuthTokenResponse,
    EmailRequest,
    GoogleAuthRequest,
    PasswordLoginRequest,
    ResetPasswordRequest,
    SignupRequest,
    VerifyEmailRequest,
)
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/google", response_model=AuthTokenResponse)
def google_login(
    payload: GoogleAuthRequest,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    """Authenticate a user via Google Identity Services ID token and issue a JWT."""
    return auth_service.authenticate_with_google(db, payload.id_token)


@router.post(
    "/signup",
    response_model=AuthMessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
@limiter.limit("5/minute")
def signup(
    request: Request,
    payload: SignupRequest,
    db: Session = Depends(get_db),
) -> AuthMessageResponse:
    """Register a player account with email and password and send verification mail."""
    message = auth_service.signup_with_email(
        db,
        name=payload.name,
        email=payload.email,
        password=payload.password,
    )
    return AuthMessageResponse(message=message)


@router.post("/login", response_model=AuthTokenResponse)
@limiter.limit("10/minute")
def password_login(
    request: Request,
    payload: PasswordLoginRequest,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    """Authenticate a verified email/password account and issue a backend JWT."""
    return auth_service.login_with_password(
        db,
        email=payload.email,
        password=payload.password,
    )


@router.post("/verify-email", response_model=AuthMessageResponse)
@limiter.limit("10/minute")
def verify_email(
    request: Request,
    payload: VerifyEmailRequest,
    db: Session = Depends(get_db),
) -> AuthMessageResponse:
    """Consume a single-use email verification token."""
    message = auth_service.verify_email_token(db, raw_token=payload.token)
    return AuthMessageResponse(message=message)


@router.post("/resend-verification", response_model=AuthMessageResponse)
@limiter.limit("3/minute")
def resend_verification(
    request: Request,
    payload: EmailRequest,
    db: Session = Depends(get_db),
) -> AuthMessageResponse:
    """Send a fresh verification email if an unverified password account exists."""
    message = auth_service.resend_verification_email(db, email=payload.email)
    return AuthMessageResponse(message=message)


@router.post("/forgot-password", response_model=AuthMessageResponse)
@limiter.limit("3/minute")
def forgot_password(
    request: Request,
    payload: EmailRequest,
    db: Session = Depends(get_db),
) -> AuthMessageResponse:
    """Send a single-use password reset link for eligible password accounts."""
    message = auth_service.request_password_reset(db, email=payload.email)
    return AuthMessageResponse(message=message)


@router.post("/reset-password", response_model=AuthMessageResponse)
@limiter.limit("5/minute")
def reset_password(
    request: Request,
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> AuthMessageResponse:
    """Consume a single-use password reset token and set a new password."""
    message = auth_service.reset_password(
        db,
        raw_token=payload.token,
        new_password=payload.new_password,
    )
    return AuthMessageResponse(message=message)
