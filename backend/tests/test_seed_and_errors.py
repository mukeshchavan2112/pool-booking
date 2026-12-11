from collections.abc import Generator

from fastapi import APIRouter
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.db.models.booking import Booking
from app.db.models.enums import UserRole
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.db.models.venue import Venue
from app.db.session import get_db
from app.main import create_app
from scripts.seed import seed_database


def test_seed_database_is_idempotent(db_session: Session) -> None:
    seed_database(db_session)
    seed_database(db_session)

    assert db_session.scalar(select(func.count(User.id))) == 4
    assert db_session.scalar(select(func.count(Venue.id))) == 3
    assert db_session.scalar(select(func.count(PoolTable.id))) == 7
    assert db_session.scalar(select(func.count(Booking.id))) == 3


def test_seed_refuses_to_elevate_existing_non_admin_user(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    player = User(
        email="admin@poolbooking.example.com",
        name="Regular Player",
        google_sub="google-regular-player-sub",
        role=UserRole.PLAYER,
        is_active=True,
    )
    db_session.add(player)
    db_session.commit()

    monkeypatch.setenv("SEED_ADMIN_EMAIL", "admin@poolbooking.example.com")
    get_settings.cache_clear()
    try:
        with pytest.raises(RuntimeError, match="Refusing to elevate"):
            seed_database(db_session)
    finally:
        get_settings.cache_clear()


def test_global_500_handler_hides_internal_details(
    session_factory: sessionmaker[Session],
) -> None:
    isolated_app = create_app()
    boom_router = APIRouter()

    @boom_router.get("/boom-test")
    def trigger_boom() -> None:
        raise ValueError("postgresql://supersecret:password@db:5432/prod leaked")

    isolated_app.include_router(boom_router)

    def _override_db() -> Generator[Session, None, None]:
        with session_factory() as session:
            yield session

    isolated_app.dependency_overrides[get_db] = _override_db
    with TestClient(isolated_app, raise_server_exceptions=False) as isolated_client:
        response = isolated_client.get("/boom-test")

    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error"}
    assert "supersecret" not in response.text
    assert "ValueError" not in response.text
