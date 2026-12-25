from collections.abc import Callable

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.db.models.enums import UserRole
from app.db.models.user import User
from app.db.session import get_db

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Validate Bearer JWT and load the current active user from PostgreSQL."""
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials
    ):
        raise UnauthorizedError("Not authenticated")

    payload = decode_access_token(credentials.credentials)
    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError) as exc:
        raise UnauthorizedError("Invalid authentication token subject") from exc

    raw_token_version = payload.get("token_version")
    if isinstance(raw_token_version, bool) or not isinstance(raw_token_version, int):
        raise UnauthorizedError("Invalid or expired authentication token")

    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise UnauthorizedError("Authenticated user not found")

    if user.token_version != raw_token_version:
        raise UnauthorizedError("Authentication token has been revoked")

    if not user.is_active:
        raise ForbiddenError("User account is inactive")

    return user


def require_role(*allowed_roles: UserRole) -> Callable[[User], User]:
    """Build a dependency that enforces the authenticated user's database role."""

    def _role_guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise ForbiddenError("Insufficient permissions")
        return current_user

    return _role_guard
