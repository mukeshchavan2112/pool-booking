from datetime import datetime, time, timedelta
from decimal import Decimal
from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import ValidationError
import pytest
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import is_pending_google_sub, make_pending_google_sub
from app.db.models.enums import UserRole
from app.db.models.user import User
from app.db.models.venue import Venue
from app.schemas.user import AdminUserItem, UserProfile, UserSummary
from app.services.password_service import (
    PASSWORD_HASHER,
    hash_password,
    needs_rehash,
    verify_password,
)
from app.services.token_service import (
    assign_password_reset_token,
    assign_verification_token,
    consume_password_reset_token,
    consume_verification_token,
    generate_password_reset_token,
    generate_raw_token,
    generate_verification_token,
    hash_token,
    is_token_valid,
    verify_token_hash,
)
from app.utils.datetime_utils import UTC, now_utc
from tests.conftest import TEST_DATABASE_URL, assert_safe_test_database


@pytest.mark.no_db
def test_hash_password_uses_argon2id_and_unique_salts() -> None:
    hash_one = hash_password("StrongPoolPass!2026")
    hash_two = hash_password("StrongPoolPass!2026")

    assert hash_one.startswith("$argon2id$")
    assert hash_two.startswith("$argon2id$")
    assert hash_one != hash_two
    assert "StrongPoolPass!2026" not in hash_one
    assert needs_rehash(hash_one) is False
    assert PASSWORD_HASHER.type.name == "ID"

    with pytest.raises(ValueError, match="non-empty"):
        hash_password("")


@pytest.mark.no_db
def test_verify_password_accepts_correct_and_rejects_wrong_or_malformed() -> None:
    stored_hash = hash_password("CorrectHorseBatteryStaple!")

    assert verify_password("CorrectHorseBatteryStaple!", stored_hash) is True
    assert verify_password("wrong-password", stored_hash) is False
    assert verify_password("", stored_hash) is False
    assert verify_password("CorrectHorseBatteryStaple!", None) is False
    assert verify_password("CorrectHorseBatteryStaple!", "") is False
    assert verify_password("CorrectHorseBatteryStaple!", "not-a-valid-argon2-hash") is False
    assert verify_password("CorrectHorseBatteryStaple!", "$2b$12$fakebcryptstring") is False
    assert needs_rehash("malformed-hash") is False


@pytest.mark.no_db
def test_token_generation_hashing_and_verification() -> None:
    raw_a = generate_raw_token()
    raw_b = generate_raw_token()
    assert raw_a != raw_b
    assert len(raw_a) >= 32

    digest_a = hash_token(raw_a)
    assert len(digest_a) == 64
    assert digest_a != raw_a
    assert verify_token_hash(raw_a, digest_a) is True
    assert verify_token_hash(raw_b, digest_a) is False
    assert verify_token_hash("", digest_a) is False
    assert verify_token_hash(raw_a, None) is False

    verify_pair = generate_verification_token()
    reset_pair = generate_password_reset_token()
    assert verify_pair.token_hash == hash_token(verify_pair.raw_token)
    assert reset_pair.token_hash == hash_token(reset_pair.raw_token)
    assert verify_pair.expires_at > now_utc()
    assert reset_pair.expires_at > now_utc()

    assert is_token_valid(verify_pair.raw_token, verify_pair.token_hash, verify_pair.expires_at)
    assert not is_token_valid("wrong-token", verify_pair.token_hash, verify_pair.expires_at)
    assert not is_token_valid(
        verify_pair.raw_token,
        verify_pair.token_hash,
        now_utc() - timedelta(minutes=1),
    )
    assert not is_token_valid(
        verify_pair.raw_token,
        verify_pair.token_hash,
        datetime(2099, 1, 1, 12, 0),  # naive datetime rejected
    )


@pytest.mark.no_db
def test_assign_and_consume_tokens_store_only_hashes_on_user() -> None:
    user = User(
        email="token.user@example.com",
        name="Token User",
        google_sub=None,
        role=UserRole.PLAYER,
    )

    raw_verify = assign_verification_token(user)
    assert user.email_verification_token_hash == hash_token(raw_verify)
    assert user.email_verification_token_hash != raw_verify
    assert user.email_verification_expires_at is not None
    assert user.email_verification_expires_at > now_utc()
    assert is_token_valid(
        raw_verify,
        user.email_verification_token_hash,
        user.email_verification_expires_at,
    )

    consume_verification_token(user)
    assert user.email_verification_token_hash is None
    assert user.email_verification_expires_at is None
    assert not is_token_valid(
        raw_verify,
        user.email_verification_token_hash,
        user.email_verification_expires_at,
    )

    raw_reset = assign_password_reset_token(user)
    assert user.password_reset_token_hash == hash_token(raw_reset)
    assert user.password_reset_token_hash != raw_reset
    assert user.password_reset_expires_at is not None
    assert user.password_reset_expires_at > now_utc()

    consume_password_reset_token(user)
    assert user.password_reset_token_hash is None
    assert user.password_reset_expires_at is None


@pytest.mark.no_db
def test_token_expiration_settings_validate_positive_values() -> None:
    defaults = Settings()
    assert defaults.EMAIL_VERIFICATION_EXPIRE_MINUTES == 1440
    assert defaults.PASSWORD_RESET_EXPIRE_MINUTES == 60

    with pytest.raises(ValidationError):
        Settings(EMAIL_VERIFICATION_EXPIRE_MINUTES=0)
    with pytest.raises(ValidationError):
        Settings(PASSWORD_RESET_EXPIRE_MINUTES=-10)
    assert is_pending_google_sub(None) is False
    assert is_pending_google_sub("pending:abc") is True


def test_google_only_and_password_only_users_and_schema_redaction(db_session: Session) -> None:
    google_user = User(
        email="google.only@example.com",
        name="Google Only",
        google_sub="google-only-sub-001",
        role=UserRole.OWNER,
    )
    password_user = User(
        email="password.only@example.com",
        name="Password Only",
        google_sub=None,
        password_hash=hash_password("MySecurePass123!"),
        role=UserRole.PLAYER,
    )
    assign_verification_token(password_user)
    assign_password_reset_token(password_user)

    db_session.add_all([google_user, password_user])
    db_session.commit()
    db_session.refresh(google_user)
    db_session.refresh(password_user)

    assert google_user.password_hash is None
    assert google_user.email_verified is False
    assert google_user.email_verification_token_hash is None
    assert google_user.password_reset_token_hash is None

    assert password_user.google_sub is None
    assert password_user.email_verified is False
    assert password_user.password_hash is not None
    assert verify_password("MySecurePass123!", password_user.password_hash) is True

    # Verify relationships work identically when google_sub is nullable/populated
    venue = Venue(
        owner_id=google_user.id,
        name="Schema Check Club",
        address="Street 10",
        city="Bengaluru",
        open_time=time(10, 0),
        close_time=time(22, 0),
        price_per_hour=Decimal("500.00"),
    )
    db_session.add(venue)
    db_session.commit()
    db_session.refresh(venue)
    assert venue.owner_id == google_user.id

    # Sensitive auth columns must never leak through Pydantic user schemas
    for schema_cls in (UserSummary, UserProfile, AdminUserItem):
        dumped = schema_cls.model_validate(password_user).model_dump()
        for sensitive_key in (
            "password_hash",
            "google_sub",
            "email_verification_token_hash",
            "email_verification_expires_at",
            "password_reset_token_hash",
            "password_reset_expires_at",
        ):
            assert sensitive_key not in dumped


def test_alembic_0002_upgrade_downgrade_and_backfill_safety(test_engine: Engine) -> None:
    assert_safe_test_database(str(test_engine.url))
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)

    try:
        # Downgrade to baseline 0001 to simulate existing pre-E1 production rows
        command.downgrade(alembic_cfg, "0001_initial_schema")

        with test_engine.begin() as conn:
            conn.execute(
                text(
                    """
                    INSERT INTO users (email, name, google_sub, role, is_active)
                    VALUES
                        ('real.google@example.com', 'Real Google User', 'real-sub-001', 'owner', true),
                        ('pending.admin@example.com', 'Pending Admin', :pending_sub, 'admin', true),
                        ('seed.player@example.com', 'Seed Player', 'seed-player-001', 'player', true)
                    """
                ),
                {"pending_sub": make_pending_google_sub("pending.admin@example.com")},
            )
            owner_id = conn.scalar(
                text("SELECT id FROM users WHERE email = 'real.google@example.com'")
            )
            conn.execute(
                text(
                    """
                    INSERT INTO venues (owner_id, name, address, city, open_time, close_time, price_per_hour)
                    VALUES (:owner_id, 'Legacy Venue', 'Road 1', 'Mumbai', '10:00:00', '22:00:00', 500.00)
                    """
                ),
                {"owner_id": owner_id},
            )

        # Upgrade to 0002 and verify schema, relationships, and conservative backfill
        command.upgrade(alembic_cfg, "0002_email_password_auth")

        inspector = inspect(test_engine)
        app_tables = set(inspector.get_table_names()) - {"alembic_version"}
        assert app_tables == {"users", "venues", "pool_tables", "bookings"}

        cols = {col["name"]: col for col in inspector.get_columns("users")}
        assert cols["google_sub"]["nullable"] is True
        assert cols["password_hash"]["nullable"] is True
        assert cols["email_verified"]["nullable"] is False
        assert cols["email_verification_token_hash"]["nullable"] is True
        assert cols["email_verification_expires_at"]["nullable"] is True
        assert cols["password_reset_token_hash"]["nullable"] is True
        assert cols["password_reset_expires_at"]["nullable"] is True

        with test_engine.connect() as conn:
            rows = {
                row["email"]: dict(row)
                for row in conn.execute(
                    text(
                        "SELECT id, email, role, google_sub, password_hash, email_verified "
                        "FROM users"
                    )
                ).mappings()
            }
            assert rows["real.google@example.com"]["role"] == "owner"
            assert rows["real.google@example.com"]["password_hash"] is None
            assert rows["real.google@example.com"]["email_verified"] is True

            assert rows["pending.admin@example.com"]["role"] == "admin"
            assert rows["pending.admin@example.com"]["password_hash"] is None
            assert rows["pending.admin@example.com"]["email_verified"] is False

            assert rows["seed.player@example.com"]["role"] == "player"
            assert rows["seed.player@example.com"]["password_hash"] is None
            assert rows["seed.player@example.com"]["email_verified"] is False

            venue_owner_id = conn.scalar(
                text("SELECT owner_id FROM venues WHERE name = 'Legacy Venue'")
            )
            assert venue_owner_id == rows["real.google@example.com"]["id"]

        # Downgrade must fail safely when password-only users with NULL google_sub exist
        with test_engine.begin() as conn:
            conn.execute(
                text(
                    """
                    INSERT INTO users (email, name, google_sub, password_hash, role, is_active)
                    VALUES ('pw.only@example.com', 'PW Only', NULL, :pw_hash, 'player', true)
                    """
                ),
                {"pw_hash": hash_password("Pass12345!")},
            )

        with pytest.raises(IntegrityError):
            command.downgrade(alembic_cfg, "0001_initial_schema")

        with test_engine.connect() as conn:
            pw_row = conn.execute(
                text("SELECT email, google_sub FROM users WHERE email = 'pw.only@example.com'")
            ).mappings().first()
            assert pw_row is not None
            assert pw_row["google_sub"] is None
            assert conn.scalar(text("SELECT version_num FROM alembic_version")) == "0002_email_password_auth"

        with test_engine.begin() as conn:
            conn.execute(text("DELETE FROM users WHERE email = 'pw.only@example.com'"))

        # Verify clean round-trip downgrade and re-upgrade when google_sub is populated
        command.downgrade(alembic_cfg, "0001_initial_schema")
        cols_after_downgrade = {
            col["name"]: col for col in inspect(test_engine).get_columns("users")
        }
        assert "password_hash" not in cols_after_downgrade
        assert cols_after_downgrade["google_sub"]["nullable"] is False

        command.upgrade(alembic_cfg, "head")
    finally:
        # Ensure clean head state even on assertion failure
        command.upgrade(alembic_cfg, "head")
        with test_engine.begin() as conn:
            conn.execute(text("TRUNCATE TABLE bookings, pool_tables, venues, users RESTART IDENTITY CASCADE"))
