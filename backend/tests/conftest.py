from collections.abc import Generator
from datetime import time
from decimal import Decimal
import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import normalize_postgresql_url

DEFAULT_TEST_DB_URL = "postgresql+psycopg://pool_user:pool_password@localhost:5432/pool_booking_test"
FORBIDDEN_DB_NAMES = {"", "pool_booking", "postgres", "template0", "template1"}


def assert_safe_test_database(db_url: str) -> None:
    """Refuse destructive test setup/teardown unless targeting an explicit test database."""
    if not db_url:
        raise RuntimeError("TEST_DATABASE_URL must be configured")

    parsed = make_url(db_url)
    if not parsed.drivername.startswith("postgresql"):
        raise RuntimeError(f"Unsafe test driver '{parsed.drivername}': PostgreSQL is required")

    db_name = (parsed.database or "").strip().lower()
    if db_name in FORBIDDEN_DB_NAMES or "prod" in db_name:
        raise RuntimeError(
            f"Refusing to run destructive tests against non-test database '{parsed.database}'"
        )

    is_explicit_test_name = (
        db_name == "pool_booking_test"
        or db_name.endswith("_test")
        or db_name.startswith("test_")
    )
    if not is_explicit_test_name:
        raise RuntimeError(
            f"Refusing to run destructive tests against unrecognized database '{parsed.database}'. "
            "Test database name must be 'pool_booking_test', start with 'test_', or end with '_test'."
        )


TEST_DATABASE_URL = normalize_postgresql_url(
    os.environ.get("TEST_DATABASE_URL", DEFAULT_TEST_DB_URL)
)
assert_safe_test_database(TEST_DATABASE_URL)
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ.setdefault("GOOGLE_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com")
os.environ.setdefault("JWT_SECRET", "test-jwt-secret-key-for-automated-tests-only")
os.environ.setdefault("SEED_ADMIN_EMAIL", "admin@poolbooking.example.com")
os.environ.setdefault("SEED_ADMIN_NAME", "Platform Admin")

from app.core.config import get_settings  # noqa: E402

get_settings.cache_clear()

from app.core.rate_limit import limiter  # noqa: E402
from app.core.security import create_access_token, make_pending_google_sub  # noqa: E402
from app.db.models.enums import GameType, UserRole  # noqa: E402
from app.db.models.pool_table import PoolTable  # noqa: E402
from app.db.models.user import User  # noqa: E402
from app.db.models.venue import Venue  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.main import app  # noqa: E402


def _ensure_test_database_exists(db_url: str) -> None:
    parsed = make_url(db_url)
    db_name = parsed.database
    if not db_name:
        return
    admin_url = parsed.set(database="postgres")
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    try:
        with admin_engine.connect() as conn:
            exists = conn.scalar(
                text("SELECT 1 FROM pg_database WHERE datname = :name"),
                {"name": db_name},
            )
            if not exists:
                safe_db_name = db_name.replace('"', '""')
                conn.execute(text(f'CREATE DATABASE "{safe_db_name}"'))
    finally:
        admin_engine.dispose()


@pytest.fixture(scope="session")
def test_engine() -> Generator[Engine, None, None]:
    assert_safe_test_database(TEST_DATABASE_URL)
    if os.environ.get("DATABASE_URL") != TEST_DATABASE_URL:
        raise RuntimeError("DATABASE_URL does not match TEST_DATABASE_URL")
    _ensure_test_database_exists(TEST_DATABASE_URL)

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)

    command.upgrade(alembic_cfg, "head")

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True, future=True)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture(scope="session")
def session_factory(test_engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(
        bind=test_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
        class_=Session,
    )


@pytest.fixture(autouse=True)
def reset_rate_limiter() -> Generator[None, None, None]:
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture(autouse=True)
def clean_database(request: pytest.FixtureRequest) -> Generator[None, None, None]:
    if "no_db" in request.keywords:
        yield
        return

    engine: Engine = request.getfixturevalue("test_engine")
    assert_safe_test_database(str(engine.url))
    with engine.begin() as conn:
        conn.execute(
            text("TRUNCATE TABLE bookings, pool_tables, venues, users RESTART IDENTITY CASCADE")
        )
    yield
    assert_safe_test_database(str(engine.url))
    with engine.begin() as conn:
        conn.execute(
            text("TRUNCATE TABLE bookings, pool_tables, venues, users RESTART IDENTITY CASCADE")
        )


@pytest.fixture()
def db_session(session_factory: sessionmaker[Session]) -> Generator[Session, None, None]:
    session = session_factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(session_factory: sessionmaker[Session]) -> Generator[TestClient, None, None]:
    def _override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def make_token():
    def _make(user: User) -> str:
        return create_access_token(
            user_id=user.id,
            role=user.role.value,
            token_version=user.token_version,
        )

    return _make


@pytest.fixture()
def auth_headers(make_token):
    def _headers(user: User) -> dict[str, str]:
        return {"Authorization": f"Bearer {make_token(user)}"}

    return _headers


@pytest.fixture()
def player_user(db_session: Session) -> User:
    user = User(
        email="player1@example.com",
        name="Player One",
        google_sub="google-sub-player-1",
        role=UserRole.PLAYER,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def second_player_user(db_session: Session) -> User:
    user = User(
        email="player2@example.com",
        name="Player Two",
        google_sub="google-sub-player-2",
        role=UserRole.PLAYER,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def owner_user(db_session: Session) -> User:
    user = User(
        email="owner1@example.com",
        name="Owner One",
        google_sub="google-sub-owner-1",
        role=UserRole.OWNER,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def second_owner_user(db_session: Session) -> User:
    user = User(
        email="owner2@example.com",
        name="Owner Two",
        google_sub="google-sub-owner-2",
        role=UserRole.OWNER,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def admin_user(db_session: Session) -> User:
    user = User(
        email="admin@poolbooking.example.com",
        name="Platform Admin",
        google_sub="google-sub-admin-1",
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def seed_pending_admin_user(db_session: Session) -> User:
    email = "seed.admin@poolbooking.example.com"
    user = User(
        email=email,
        name="Seed Admin",
        google_sub=make_pending_google_sub(email),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def inactive_user(db_session: Session) -> User:
    user = User(
        email="inactive@example.com",
        name="Inactive User",
        google_sub="google-sub-inactive-1",
        role=UserRole.PLAYER,
        is_active=False,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def sample_venue(db_session: Session, owner_user: User) -> Venue:
    venue = Venue(
        owner_id=owner_user.id,
        name="Break Point Billiards",
        address="100 Feet Road, Indiranagar",
        city="Bengaluru",
        open_time=time(10, 0),
        close_time=time(22, 0),
        price_per_hour=Decimal("500.00"),
        is_active=True,
    )
    db_session.add(venue)
    db_session.commit()
    db_session.refresh(venue)
    return venue


@pytest.fixture()
def inactive_venue(db_session: Session, owner_user: User) -> Venue:
    venue = Venue(
        owner_id=owner_user.id,
        name="Closed Cue Club",
        address="MG Road",
        city="Bengaluru",
        open_time=time(10, 0),
        close_time=time(22, 0),
        price_per_hour=Decimal("400.00"),
        is_active=False,
    )
    db_session.add(venue)
    db_session.commit()
    db_session.refresh(venue)
    return venue


@pytest.fixture()
def sample_table(db_session: Session, sample_venue: Venue) -> PoolTable:
    table = PoolTable(
        venue_id=sample_venue.id,
        label="Table 1",
        game_type=GameType.EIGHT_BALL,
        is_active=True,
    )
    db_session.add(table)
    db_session.commit()
    db_session.refresh(table)
    return table


@pytest.fixture()
def inactive_table(db_session: Session, sample_venue: Venue) -> PoolTable:
    table = PoolTable(
        venue_id=sample_venue.id,
        label="Table Inactive",
        game_type=GameType.SNOOKER,
        is_active=False,
    )
    db_session.add(table)
    db_session.commit()
    db_session.refresh(table)
    return table
