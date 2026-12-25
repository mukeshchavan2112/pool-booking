from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import BadRequestError, ForbiddenError, UnauthorizedError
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
from app.services import email_service
from app.services.email_service import EmailDeliveryError
from app.services.password_service import hash_password, needs_rehash, verify_password
from app.services.token_service import (
    consume_password_reset_token,
    consume_verification_token,
    generate_password_reset_token,
    generate_verification_token,
    hash_token,
)
from app.utils.datetime_utils import now_utc

# Constant-time baseline hash used when checking non-existent/passwordless/unverified accounts.
_DUMMY_ARGON2_HASH = hash_password("CueSlot-Timing-Mitigation-Sentinel-2026!")

GENERIC_SIGNUP_MESSAGE = (
    "If this email is eligible, a verification link has been sent. Please check your inbox."
)
GENERIC_RESEND_MESSAGE = (
    "If an unverified account exists for that email, a verification link has been sent."
)
GENERIC_FORGOT_PASSWORD_MESSAGE = (
    "If an eligible account exists for that email, a password reset link has been sent."
)


def _clear_verification_token_on_send_failure(
    db: Session,
    *,
    user_id: int,
    token_hash: str,
) -> None:
    db.execute(
        update(User)
        .where(
            User.id == user_id,
            User.email_verification_token_hash == token_hash,
        )
        .values(
            email_verification_token_hash=None,
            email_verification_expires_at=None,
        )
    )
    db.commit()


def _clear_reset_token_on_send_failure(
    db: Session,
    *,
    user_id: int,
    token_hash: str,
) -> None:
    db.execute(
        update(User)
        .where(
            User.id == user_id,
            User.password_reset_token_hash == token_hash,
        )
        .values(
            password_reset_token_hash=None,
            password_reset_expires_at=None,
        )
    )
    db.commit()


def _link_google_account_row(
    db: Session,
    user_by_email: User,
    *,
    google_sub: str,
    raw_name: str,
    display_name: str,
) -> User:
    if is_pending_google_sub(user_by_email.google_sub):
        if not user_by_email.is_active:
            raise ForbiddenError("User account is inactive")
        # Safely link a seeded pending account (e.g. seed admin) without changing its role.
        user_by_email.google_sub = google_sub
        user_by_email.email_verified = True
        if raw_name:
            user_by_email.name = display_name
        db.commit()
        db.refresh(user_by_email)
        return user_by_email

    if user_by_email.google_sub is not None:
        raise UnauthorizedError(
            "Email is already associated with a different Google account"
        )

    # Email/password account without a linked Google subject yet.
    if not user_by_email.is_active:
        raise ForbiddenError("User account is inactive")

    if user_by_email.email_verified:
        # Verified email on both Google OAuth and stored account: link safely, preserve password/role.
        user_by_email.google_sub = google_sub
    else:
        # Prevent pre-registration takeover/DoS: wipe untrusted unverified credentials
        # before binding the Google-verified identity to this email.
        user_by_email.google_sub = google_sub
        user_by_email.email_verified = True
        user_by_email.password_hash = None
        consume_verification_token(user_by_email)
        consume_password_reset_token(user_by_email)
        if raw_name:
            user_by_email.name = display_name

    db.commit()
    db.refresh(user_by_email)
    return user_by_email


def authenticate_with_google(db: Session, id_token_str: str) -> AuthTokenResponse:
    """Verify Google ID token, upsert/link user account safely, and issue a backend JWT."""
    claims = verify_google_id_token(id_token_str)
    google_sub = str(claims["sub"]).strip()
    email = normalize_email(str(claims["email"]))
    raw_name = str(claims.get("name") or "").strip()
    display_name = (raw_name or email.split("@")[0])[:120]

    user = db.scalar(select(User).where(User.google_sub == google_sub))

    if user is None:
        user_by_email = db.scalar(
            select(User).where(User.email == email).with_for_update()
        )
        if user_by_email is not None:
            user = _link_google_account_row(
                db,
                user_by_email,
                google_sub=google_sub,
                raw_name=raw_name,
                display_name=display_name,
            )
        else:
            user = User(
                email=email,
                name=display_name,
                google_sub=google_sub,
                email_verified=True,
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
                    concurrent_email_user = db.scalar(
                        select(User).where(User.email == email).with_for_update()
                    )
                    if concurrent_email_user is None:
                        raise UnauthorizedError(
                            "Email is already associated with a different Google account"
                        ) from exc
                    user = _link_google_account_row(
                        db,
                        concurrent_email_user,
                        google_sub=google_sub,
                        raw_name=raw_name,
                        display_name=display_name,
                    )

    if not user.is_active:
        raise ForbiddenError("User account is inactive")

    token = create_access_token(
        user_id=user.id,
        role=user.role.value,
        token_version=user.token_version,
    )
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserSummary.model_validate(user),
    )


def signup_with_email(db: Session, *, name: str, email: str, password: str) -> str:
    """Register an unverified email/password player account and send verification mail."""
    normalized_email = normalize_email(email)
    clean_name = name.strip()[:120]
    password_hash = hash_password(password)

    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        return GENERIC_SIGNUP_MESSAGE

    generated = generate_verification_token()
    user = User(
        email=normalized_email,
        name=clean_name,
        google_sub=None,
        password_hash=password_hash,
        email_verified=False,
        email_verification_token_hash=generated.token_hash,
        email_verification_expires_at=generated.expires_at,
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
        if sqlstate == "23505":
            return GENERIC_SIGNUP_MESSAGE
        raise

    try:
        email_service.send_verification_email(
            to_email=user.email,
            user_name=user.name,
            raw_token=generated.raw_token,
        )
    except EmailDeliveryError:
        _clear_verification_token_on_send_failure(
            db,
            user_id=user.id,
            token_hash=generated.token_hash,
        )
        raise

    return GENERIC_SIGNUP_MESSAGE


def verify_email_token(db: Session, *, raw_token: str) -> str:
    """Verify and atomically consume a single-use email verification token."""
    token = raw_token.strip()
    if not token:
        raise BadRequestError("Invalid or expired verification token")

    token_hash = hash_token(token)
    current_time = now_utc()
    stmt = (
        update(User)
        .where(
            User.email_verification_token_hash == token_hash,
            User.email_verification_expires_at.is_not(None),
            User.email_verification_expires_at > current_time,
            User.is_active.is_(True),
        )
        .values(
            email_verified=True,
            email_verification_token_hash=None,
            email_verification_expires_at=None,
        )
        .returning(User.id)
    )
    updated_id = db.scalar(stmt)
    db.commit()

    if updated_id is None:
        raise BadRequestError("Invalid or expired verification token")

    return "Email verified successfully. You can now sign in."


def resend_verification_email(db: Session, *, email: str) -> str:
    """Rotate verification token and send a fresh email for unverified password accounts."""
    normalized_email = normalize_email(email)
    user = db.scalar(
        select(User).where(User.email == normalized_email).with_for_update()
    )
    if (
        user is None
        or not user.is_active
        or user.email_verified
        or user.password_hash is None
    ):
        db.rollback()
        return GENERIC_RESEND_MESSAGE

    generated = generate_verification_token()
    user.email_verification_token_hash = generated.token_hash
    user.email_verification_expires_at = generated.expires_at
    user_id = user.id
    user_email = user.email
    user_name = user.name
    db.commit()

    try:
        email_service.send_verification_email(
            to_email=user_email,
            user_name=user_name,
            raw_token=generated.raw_token,
        )
    except EmailDeliveryError:
        _clear_verification_token_on_send_failure(
            db,
            user_id=user_id,
            token_hash=generated.token_hash,
        )
        raise

    return GENERIC_RESEND_MESSAGE


def login_with_password(
    db: Session,
    *,
    email: str,
    password: str,
) -> AuthTokenResponse:
    """Authenticate an email/password account and issue the standard backend JWT."""
    normalized_email = normalize_email(email)
    user = db.scalar(select(User).where(User.email == normalized_email))

    stored_hash = (
        user.password_hash
        if (user is not None and user.password_hash)
        else _DUMMY_ARGON2_HASH
    )
    password_matches = verify_password(password, stored_hash)

    if (
        user is None
        or not user.password_hash
        or not password_matches
        or not user.email_verified
    ):
        raise UnauthorizedError("Invalid email or password")

    if not user.is_active:
        raise ForbiddenError("User account is inactive")

    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)
        db.commit()
        db.refresh(user)

    token = create_access_token(
        user_id=user.id,
        role=user.role.value,
        token_version=user.token_version,
    )
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserSummary.model_validate(user),
    )


def request_password_reset(db: Session, *, email: str) -> str:
    """Generate a single-use reset token only for verified password-enabled accounts."""
    normalized_email = normalize_email(email)
    user = db.scalar(
        select(User).where(User.email == normalized_email).with_for_update()
    )
    if (
        user is None
        or not user.is_active
        or not user.email_verified
        or user.password_hash is None
    ):
        db.rollback()
        return GENERIC_FORGOT_PASSWORD_MESSAGE

    generated = generate_password_reset_token()
    user.password_reset_token_hash = generated.token_hash
    user.password_reset_expires_at = generated.expires_at
    user_id = user.id
    user_email = user.email
    user_name = user.name
    db.commit()

    try:
        email_service.send_password_reset_email(
            to_email=user_email,
            user_name=user_name,
            raw_token=generated.raw_token,
        )
    except EmailDeliveryError:
        _clear_reset_token_on_send_failure(
            db,
            user_id=user_id,
            token_hash=generated.token_hash,
        )
        raise

    return GENERIC_FORGOT_PASSWORD_MESSAGE


def reset_password(db: Session, *, raw_token: str, new_password: str) -> str:
    """Consume a valid password reset token atomically and update password_hash."""
    token = raw_token.strip()
    if not token:
        raise BadRequestError("Invalid or expired password reset token")

    token_hash = hash_token(token)
    new_password_hash = hash_password(new_password)
    current_time = now_utc()
    stmt = (
        update(User)
        .where(
            User.password_reset_token_hash == token_hash,
            User.password_reset_expires_at.is_not(None),
            User.password_reset_expires_at > current_time,
            User.password_hash.is_not(None),
            User.is_active.is_(True),
        )
        .values(
            password_hash=new_password_hash,
            token_version=User.token_version + 1,
            password_reset_token_hash=None,
            password_reset_expires_at=None,
            email_verification_token_hash=None,
            email_verification_expires_at=None,
        )
        .returning(User.id)
    )
    updated_id = db.scalar(stmt)
    db.commit()

    if updated_id is None:
        raise BadRequestError("Invalid or expired password reset token")

    return "Password has been reset successfully. You can now sign in with your new password."


def set_or_change_password(
    db: Session,
    *,
    current_user: User,
    current_password: str | None,
    new_password: str,
) -> str:
    """Allow an authenticated user to add a password or rotate an existing password."""
    user = db.scalar(
        select(User).where(User.id == current_user.id).with_for_update()
    )
    if user is None or not user.is_active:
        db.rollback()
        raise ForbiddenError("User account is inactive")

    if not user.email_verified:
        db.rollback()
        raise BadRequestError("Email address must be verified before setting a password")

    adding_first_password = user.password_hash is None
    if not adding_first_password:
        if not current_password or not verify_password(current_password, user.password_hash):
            db.rollback()
            raise BadRequestError("Current password is incorrect")
        user.token_version = user.token_version + 1

    user.password_hash = hash_password(new_password)
    consume_password_reset_token(user)
    consume_verification_token(user)
    db.commit()
    db.refresh(current_user)

    if adding_first_password:
        return "Password added successfully."
    return "Password updated successfully."
