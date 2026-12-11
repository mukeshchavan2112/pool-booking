from sqlalchemy.orm import Session

from app.db.models.enums import UserRole
from app.db.models.user import User


def become_owner(db: Session, current_user: User) -> User:
    """Upgrade a player to owner role. Never downgrades admins or promotes to admin."""
    if current_user.role == UserRole.PLAYER:
        current_user.role = UserRole.OWNER
        db.commit()
        db.refresh(current_user)
    return current_user
