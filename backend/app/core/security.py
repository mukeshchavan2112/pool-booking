from datetime import timedelta
import hashlib
from typing import Any

from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from jose import JWTError, jwt

from app.core.config import get_settings, is_placeholder_google_client_id
from app.core.exceptions import UnauthorizedError
from app.utils.datetime_utils import now_utc

PENDING_GOOGLE_SUB_PREFIX = "pending:"
GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


def normalize_email(email: str) -> str:
    """Normalize an email address to trimmed lowercase."""
    return email.strip().lower()


def make_pending_google_sub(email: str) -> str:
    """Create a deterministic placeholder google_sub (<= 64 chars) for seeded accounts."""
    digest = hashlib.sha256(normalize_email(email).encode("utf-8")).hexdigest()[:48]
    return f"{PENDING_GOOGLE_SUB_PREFIX}{digest}"


def is_pending_google_sub(google_sub: str | None) -> bool:
    """Return True if google_sub is an unlinked seed placeholder."""
    return bool(google_sub) and google_sub.startswith(PENDING_GOOGLE_SUB_PREFIX)


def verify_google_id_token(token: str) -> dict[str, Any]:
    """Verify a Google ID token against GOOGLE_CLIENT_ID and return claims."""
    settings = get_settings()
    if is_placeholder_google_client_id(settings.GOOGLE_CLIENT_ID):
        raise UnauthorizedError("Google authentication is not configured")

    try:
        claims = google_id_token.verify_oauth2_token(
            token,
            google_requests.Request(),
            settings.GOOGLE_CLIENT_ID,
        )
    except ValueError as exc:
        raise UnauthorizedError("Invalid or expired Google ID token") from exc
    except Exception as exc:
        raise UnauthorizedError("Failed to verify Google ID token") from exc

    issuer = claims.get("iss")
    if issuer not in GOOGLE_ISSUERS:
        raise UnauthorizedError("Invalid Google token issuer")

    if not claims.get("email_verified"):
        raise UnauthorizedError("Google email is not verified")

    if not claims.get("email") or not claims.get("sub"):
        raise UnauthorizedError("Google token missing required identity claims")

    return claims


def create_access_token(
    user_id: int,
    role: str,
    token_version: int = 1,
    expires_delta: timedelta | None = None,
) -> str:
    """Generate a signed JWT access token with user_id, role, token_version, and expiration."""
    settings = get_settings()
    expire_at = now_utc() + (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    )
    payload = {
        "sub": str(user_id),
        "role": role,
        "token_version": token_version,
        "exp": expire_at,
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except JWTError as exc:
        raise UnauthorizedError("Invalid or expired authentication token") from exc

    sub = payload.get("sub")
    if not sub:
        raise UnauthorizedError("Invalid authentication token subject")
    return payload
