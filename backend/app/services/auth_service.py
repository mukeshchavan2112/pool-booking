from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import (
    create_access_token,
    is_pending_google_sub,
    normalize_email,
    verify_google_id_token,
)
from app.db.models.enums import UserRole
from app.db.models.user import User
from app.schemas.auth import AuthTokenResponse
from app.schemas.user import UserSummary


def authenticate_with_google(db: Session, id_token_str: str) -> AuthTokenResponse:
    """Verify Google ID token, upsert/link user account, and issue a backend JWT."""
    claims = verify_google_id_token(id_token_str)
    google_sub = str(claims["sub"]).strip()
    email = normalize_email(str(claims["email"]))
    raw_name = str(claims.get("name") or "").strip()
    display_name = (raw_name or email.split("@")[0])[:120]

    user = db.scalar(select(User).where(User.google_sub == google_sub))

    if user is None:
        user_by_email = db.scalar(select(User).where(User.email == email))
        if user_by_email is not None:
            if not is_pending_google_sub(user_by_email.google_sub):
                raise UnauthorizedError(
                    "Email is already associated with a different Google account"
                )
            # Safely link a seeded account (such as the seed admin) without altering its role.
            user_by_email.google_sub = google_sub
            if raw_name:
                user_by_email.name = display_name
            db.commit()
            db.refresh(user_by_email)
            user = user_by_email
        else:
            user = User(
                email=email,
                name=display_name,
                google_sub=google_sub,
                role=UserRole.PLAYER,
                is_active=True,
            )
            db.add(user)
            try:
                db.commit()
                db.refresh(user)
            except IntegrityError as exc:
                db.rollback()
                orig = getattr(exc, "orig", None)
                sqlstate = getattr(orig, "sqlstate", None)
                if sqlstate != "23505":
                    raise
                user = db.scalar(select(User).where(User.google_sub == google_sub))
                if user is None:
                    raise UnauthorizedError(
                        "Email is already associated with a different Google account"
                    ) from exc

    if not user.is_active:
        raise ForbiddenError("User account is inactive")

    token = create_access_token(user_id=user.id, role=user.role.value)
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserSummary.model_validate(user),
    )
