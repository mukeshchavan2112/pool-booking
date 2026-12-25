from dataclasses import dataclass
from datetime import datetime, timedelta
import hashlib
import hmac
import secrets

from app.core.config import get_settings
from app.db.models.user import User
from app.utils.datetime_utils import UTC, is_timezone_aware, now_utc

TOKEN_BYTE_LENGTH = 32  # 256 bits of CSPRNG entropy


@dataclass(frozen=True)
class GeneratedToken:
    """Raw single-use token (for email delivery) paired with its DB hash and expiry."""

    raw_token: str
    token_hash: str
    expires_at: datetime


def generate_raw_token() -> str:
    """Generate a URL-safe cryptographically secure random token."""
    return secrets.token_urlsafe(TOKEN_BYTE_LENGTH)


def hash_token(raw_token: str) -> str:
    """Compute the SHA-256 hex digest of a raw token for database storage."""
    if not isinstance(raw_token, str) or not raw_token:
        raise ValueError("Token must be a non-empty string")
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_token_pair(expires_minutes: int) -> GeneratedToken:
    """Create a raw random token, its SHA-256 hash, and UTC expiration timestamp."""
    if expires_minutes <= 0:
        raise ValueError("expires_minutes must be positive")
    raw_token = generate_raw_token()
    return GeneratedToken(
        raw_token=raw_token,
        token_hash=hash_token(raw_token),
        expires_at=now_utc() + timedelta(minutes=expires_minutes),
    )


def generate_verification_token() -> GeneratedToken:
    """Generate an email-verification token using centralized expiration settings."""
    settings = get_settings()
    return generate_token_pair(settings.EMAIL_VERIFICATION_EXPIRE_MINUTES)


def generate_password_reset_token() -> GeneratedToken:
    """Generate a password-reset token using centralized expiration settings."""
    settings = get_settings()
    return generate_token_pair(settings.PASSWORD_RESET_EXPIRE_MINUTES)


def verify_token_hash(raw_token: str, stored_hash: str | None) -> bool:
    """Constant-time verification of a raw token against its stored SHA-256 hash."""
    if (
        not isinstance(raw_token, str)
        or not raw_token
        or not isinstance(stored_hash, str)
        or not stored_hash
    ):
        return False
    candidate_hash = hash_token(raw_token)
    return hmac.compare_digest(candidate_hash, stored_hash)


def is_token_valid(
    raw_token: str,
    stored_hash: str | None,
    expires_at: datetime | None,
) -> bool:
    """Return True if raw_token matches stored_hash and expires_at is still in the future."""
    if expires_at is None or not is_timezone_aware(expires_at):
        return False
    if expires_at.astimezone(UTC) <= now_utc():
        return False
    return verify_token_hash(raw_token, stored_hash)


def assign_verification_token(user: User) -> str:
    """Assign a fresh email-verification token hash + expiry to user and return raw token."""
    generated = generate_verification_token()
    user.email_verification_token_hash = generated.token_hash
    user.email_verification_expires_at = generated.expires_at
    return generated.raw_token


def consume_verification_token(user: User) -> None:
    """Clear verification token fields so verification tokens remain single-use."""
    user.email_verification_token_hash = None
    user.email_verification_expires_at = None


def assign_password_reset_token(user: User) -> str:
    """Assign a fresh password-reset token hash + expiry to user and return raw token."""
    generated = generate_password_reset_token()
    user.password_reset_token_hash = generated.token_hash
    user.password_reset_expires_at = generated.expires_at
    return generated.raw_token


def consume_password_reset_token(user: User) -> None:
    """Clear password-reset token fields so reset tokens remain single-use."""
    user.password_reset_token_hash = None
    user.password_reset_expires_at = None
