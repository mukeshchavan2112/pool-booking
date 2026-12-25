import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta
from pathlib import Path
import re
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import httpx
from jose import jwt
from pydantic import ValidationError
import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.core.rate_limit import get_client_ip, limiter
from app.db.models.enums import UserRole
from app.db.models.pool_table import PoolTable
from app.db.models.user import User
from app.main import app
from app.services import email_service
from app.services.password_service import hash_password
from app.services.token_service import hash_token
from app.utils.datetime_utils import IST, UTC, now_utc
from tests.conftest import TEST_DATABASE_URL, assert_safe_test_database


def _extract_token(sent_payload: dict) -> str:
    match = re.search(r"https?://\S+", sent_payload["text"])
    assert match is not None
    parsed = urlparse(match.group(0))
    tokens = parse_qs(parsed.query).get("token")
    assert tokens and tokens[0]
    return tokens[0]


@pytest.fixture()
def captured_emails(monkeypatch: pytest.MonkeyPatch):
    sent: list[dict] = []
    monkeypatch.setenv("RESEND_API_KEY", "re_test_valid_api_key_for_ci")
    monkeypatch.setenv("EMAIL_FROM", "CueSlot <noreply@cueslot.app>")
    monkeypatch.setenv("FRONTEND_URL", "https://cueslot.vercel.app")
    get_settings.cache_clear()

    def _fake_send(params):
        sent.append(dict(params))
        return {"id": f"email_{len(sent)}"}

    monkeypatch.setattr(email_service.resend.Emails, "send", _fake_send)
    yield sent
    get_settings.cache_clear()


@pytest.mark.no_db
def test_trusted_proxy_resolves_rightmost_untrusted_ip_and_blocks_spoofing() -> None:
    def _fake_request(peer_host: str, xff: str | None = None):
        headers = {"x-forwarded-for": xff} if xff is not None else {}
        return SimpleNamespace(
            client=SimpleNamespace(host=peer_host),
            headers=headers,
        )

    # Untrusted peers cannot spoof X-Forwarded-For
    assert get_client_ip(_fake_request("198.51.100.5", "203.0.113.99")) == "198.51.100.5"
    assert get_client_ip(_fake_request("testclient", "203.0.113.99")) == "testclient"

    # Trusted Render/internal proxy skips right-hand trusted hops and attacker's left-hand spoof
    assert (
        get_client_ip(_fake_request("10.0.0.15", "198.51.100.77, 203.0.113.10, 172.16.0.4"))
        == "203.0.113.10"
    )
    # Malformed/empty XFF tokens are ignored safely
    assert (
        get_client_ip(_fake_request("127.0.0.1", "not-an-ip, 203.0.113.44, "))
        == "203.0.113.44"
    )
    # IPv6 loopback trusted proxy
    assert get_client_ip(_fake_request("::1", "2001:db8::5")) == "2001:db8::5"

    # Wildcard trusted proxy configuration must be rejected
    with pytest.raises(ValidationError, match="TRUSTED_PROXY_HOSTS"):
        Settings(TRUSTED_PROXY_HOSTS="*")
    with pytest.raises(ValidationError, match="TRUSTED_PROXY_HOSTS"):
        Settings(TRUSTED_PROXY_HOSTS="not-an-ip-range")


def test_rate_limit_isolation_and_spoofing_protection_over_http(
    client: TestClient,
    captured_emails: list[dict],
) -> None:
    async def _run() -> None:
        proxy_transport = httpx.ASGITransport(app=app, client=("10.0.0.10", 1234))
        async with httpx.AsyncClient(
            transport=proxy_transport, base_url="http://testserver"
        ) as proxy_client:
            # Client A (203.0.113.10) hits 3/minute limit behind trusted proxy
            for _ in range(3):
                resp = await proxy_client.post(
                    "/api/auth/forgot-password",
                    json={"email": "clienta@example.com"},
                    headers={"X-Forwarded-For": "203.0.113.10"},
                )
                assert resp.status_code == 200

            blocked = await proxy_client.post(
                "/api/auth/forgot-password",
                json={"email": "clienta@example.com"},
                headers={"X-Forwarded-For": "203.0.113.10"},
            )
            assert blocked.status_code == 429
            assert "Retry-After" in blocked.headers

            # Attacker attempting leftmost X-Forwarded-For spoofing behind Render proxy still hits 429
            spoof_attempt = await proxy_client.post(
                "/api/auth/forgot-password",
                json={"email": "clienta@example.com"},
                headers={"X-Forwarded-For": "198.51.100.88, 203.0.113.10"},
            )
            assert spoof_attempt.status_code == 429

            # Client B (203.0.113.11) behind the same proxy retains an independent quota
            client_b = await proxy_client.post(
                "/api/auth/forgot-password",
                json={"email": "clientb@example.com"},
                headers={"X-Forwarded-For": "203.0.113.11"},
            )
            assert client_b.status_code == 200

        # Direct untrusted peer cannot bypass rate limits by varying X-Forwarded-For
        direct_transport = httpx.ASGITransport(app=app, client=("198.51.100.20", 1234))
        async with httpx.AsyncClient(
            transport=direct_transport, base_url="http://testserver"
        ) as direct_client:
            for idx in range(3):
                ok = await direct_client.post(
                    "/api/auth/forgot-password",
                    json={"email": "direct@example.com"},
                    headers={"X-Forwarded-For": f"203.0.113.{50 + idx}"},
                )
                assert ok.status_code == 200

            blocked_direct = await direct_client.post(
                "/api/auth/forgot-password",
                json={"email": "direct@example.com"},
                headers={"X-Forwarded-For": "203.0.113.99"},
            )
            assert blocked_direct.status_code == 429

    asyncio.run(_run())


def test_remaining_auth_endpoints_enforce_rate_limits(
    client: TestClient,
    db_session: Session,
    auth_headers,
    captured_emails: list[dict],
) -> None:
    # /signup: 5/minute
    for idx in range(5):
        resp = client.post(
            "/api/auth/signup",
            json={
                "name": "Signup Limit",
                "email": f"signuplimit{idx}@example.com",
                "password": "ValidPassword123!",
            },
        )
        assert resp.status_code == 202
    assert (
        client.post(
            "/api/auth/signup",
            json={
                "name": "Signup Limit",
                "email": "signuplimit6@example.com",
                "password": "ValidPassword123!",
            },
        ).status_code
        == 429
    )

    limiter.reset()
    # /verify-email: 10/minute
    for _ in range(10):
        assert client.post("/api/auth/verify-email", json={"token": "bad-token"}).status_code == 400
    assert client.post("/api/auth/verify-email", json={"token": "bad-token"}).status_code == 429

    limiter.reset()
    # /resend-verification: 3/minute
    for _ in range(3):
        assert (
            client.post(
                "/api/auth/resend-verification",
                json={"email": "nobody@example.com"},
            ).status_code
            == 200
        )
    assert (
        client.post(
            "/api/auth/resend-verification",
            json={"email": "nobody@example.com"},
        ).status_code
        == 429
    )

    limiter.reset()
    # /reset-password: 5/minute
    for _ in range(5):
        assert (
            client.post(
                "/api/auth/reset-password",
                json={"token": "bad-token", "new_password": "ValidPassword123!"},
            ).status_code
            == 400
        )
    assert (
        client.post(
            "/api/auth/reset-password",
            json={"token": "bad-token", "new_password": "ValidPassword123!"},
        ).status_code
        == 429
    )

    limiter.reset()
    # /me/password: 5/minute
    pw_user = User(
        email="mepw.limit@example.com",
        name="Me PW Limit",
        password_hash=hash_password("ValidPassword123!"),
        email_verified=True,
        role=UserRole.PLAYER,
        is_active=True,
    )
    db_session.add(pw_user)
    db_session.commit()
    db_session.refresh(pw_user)
    headers = auth_headers(pw_user)
    for _ in range(5):
        assert (
            client.post(
                "/api/me/password",
                headers=headers,
                json={"current_password": "WrongPassword123!", "new_password": "NewPassword123!"},
            ).status_code
            == 400
        )
    assert (
        client.post(
            "/api/me/password",
            headers=headers,
            json={"current_password": "WrongPassword123!", "new_password": "NewPassword123!"},
        ).status_code
        == 429
    )


def test_jwt_revocation_on_password_change_preserves_other_users_and_google_add(
    client: TestClient,
    db_session: Session,
    sample_table: PoolTable,
) -> None:
    pw_user = User(
        email="pw.revoke@example.com",
        name="Password Revoke",
        password_hash=hash_password("InitialPass123!"),
        email_verified=True,
        role=UserRole.PLAYER,
        is_active=True,
    )
    other_user = User(
        email="other.session@example.com",
        name="Other Session",
        password_hash=hash_password("OtherPass123!"),
        email_verified=True,
        role=UserRole.PLAYER,
        is_active=True,
    )
    google_only = User(
        email="google.addpw@example.com",
        name="Google Add PW",
        google_sub="google-sub-addpw-1",
        email_verified=True,
        role=UserRole.PLAYER,
        is_active=True,
    )
    db_session.add_all([pw_user, other_user, google_only])
    db_session.commit()

    login_pw = client.post(
        "/api/auth/login",
        json={"email": "pw.revoke@example.com", "password": "InitialPass123!"},
    )
    assert login_pw.status_code == 200
    old_token = login_pw.json()["access_token"]

    login_other = client.post(
        "/api/auth/login",
        json={"email": "other.session@example.com", "password": "OtherPass123!"},
    )
    assert login_other.status_code == 200
    other_token = login_other.json()["access_token"]

    assert (
        client.get("/api/me", headers={"Authorization": f"Bearer {old_token}"}).status_code == 200
    )

    change_resp = client.post(
        "/api/me/password",
        headers={"Authorization": f"Bearer {old_token}"},
        json={"current_password": "InitialPass123!", "new_password": "RotatedPass123!"},
    )
    assert change_resp.status_code == 200

    # Old JWT is immediately revoked on both /me and protected booking endpoints
    assert (
        client.get("/api/me", headers={"Authorization": f"Bearer {old_token}"}).status_code == 401
    )
    future_slot = datetime.combine(
        (now_utc().astimezone(IST) + timedelta(days=3)).date(),
        time(15, 0),
        tzinfo=IST,
    ).isoformat()
    assert (
        client.post(
            "/api/bookings",
            headers={"Authorization": f"Bearer {old_token}"},
            json={"table_id": sample_table.id, "start_time": future_slot},
        ).status_code
        == 401
    )

    # Unrelated user session stays valid
    assert (
        client.get("/api/me", headers={"Authorization": f"Bearer {other_token}"}).status_code
        == 200
    )

    # Newly issued JWT works after password change
    relogin_pw = client.post(
        "/api/auth/login",
        json={"email": "pw.revoke@example.com", "password": "RotatedPass123!"},
    )
    assert relogin_pw.status_code == 200
    new_token = relogin_pw.json()["access_token"]
    assert (
        client.get("/api/me", headers={"Authorization": f"Bearer {new_token}"}).status_code == 200
    )

    # Google-only user adds initial password without breaking active session
    db_session.refresh(google_only)
    from app.core.security import create_access_token

    google_token = create_access_token(
        user_id=google_only.id,
        role=google_only.role.value,
        token_version=google_only.token_version,
    )
    add_pw = client.post(
        "/api/me/password",
        headers={"Authorization": f"Bearer {google_token}"},
        json={"new_password": "AddedGooglePass123!"},
    )
    assert add_pw.status_code == 200
    me_google = client.get("/api/me", headers={"Authorization": f"Bearer {google_token}"})
    assert me_google.status_code == 200
    assert me_google.json()["has_password"] is True


def test_jwt_revocation_on_password_reset_and_legacy_missing_claim_rejected(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict],
) -> None:
    user = User(
        email="reset.revoke@example.com",
        name="Reset Revoke",
        password_hash=hash_password("InitialResetPass123!"),
        email_verified=True,
        role=UserRole.OWNER,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    login_before = client.post(
        "/api/auth/login",
        json={"email": "reset.revoke@example.com", "password": "InitialResetPass123!"},
    )
    assert login_before.status_code == 200
    old_token = login_before.json()["access_token"]

    # Legacy JWT lacking token_version claim (or invalid type) must be rejected
    settings = get_settings()
    legacy_token = jwt.encode(
        {"sub": str(user.id), "role": user.role.value, "exp": now_utc() + timedelta(hours=1)},
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM,
    )
    bool_spoof_token = jwt.encode(
        {
            "sub": str(user.id),
            "role": user.role.value,
            "token_version": True,
            "exp": now_utc() + timedelta(hours=1),
        },
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM,
    )
    assert (
        client.get("/api/me", headers={"Authorization": f"Bearer {legacy_token}"}).status_code
        == 401
    )
    assert (
        client.get("/api/me", headers={"Authorization": f"Bearer {bool_spoof_token}"}).status_code
        == 401
    )

    # Reset password
    assert (
        client.post("/api/auth/forgot-password", json={"email": "reset.revoke@example.com"}).status_code
        == 200
    )
    raw_reset_token = _extract_token(captured_emails[0])
    assert (
        client.post(
            "/api/auth/reset-password",
            json={"token": raw_reset_token, "new_password": "AfterResetPass123!"},
        ).status_code
        == 200
    )

    # Old JWT fails after password reset
    assert (
        client.get("/api/me", headers={"Authorization": f"Bearer {old_token}"}).status_code == 401
    )

    # New JWT after password reset succeeds and retains DB role
    login_after = client.post(
        "/api/auth/login",
        json={"email": "reset.revoke@example.com", "password": "AfterResetPass123!"},
    )
    assert login_after.status_code == 200
    new_token = login_after.json()["access_token"]
    me_after = client.get("/api/me", headers={"Authorization": f"Bearer {new_token}"})
    assert me_after.status_code == 200
    assert me_after.json()["role"] == "owner"


def test_alembic_0003_token_version_upgrade_and_safe_downgrade(test_engine: Engine) -> None:
    assert_safe_test_database(str(test_engine.url))
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)

    try:
        command.downgrade(alembic_cfg, "0002_email_password_auth")
        with test_engine.begin() as conn:
            conn.execute(
                text(
                    """
                    INSERT INTO users (email, name, google_sub, email_verified, role, is_active)
                    VALUES ('legacy.v1@example.com', 'Legacy V1', 'google-legacy-v1', true, 'player', true)
                    """
                )
            )

        command.upgrade(alembic_cfg, "0003_user_token_version")
        cols = {col["name"]: col for col in inspect(test_engine).get_columns("users")}
        assert "token_version" in cols
        assert cols["token_version"]["nullable"] is False

        with test_engine.connect() as conn:
            tv = conn.scalar(
                text("SELECT token_version FROM users WHERE email = 'legacy.v1@example.com'")
            )
            assert tv == 1

        # Clean downgrade removes column while preserving user row
        command.downgrade(alembic_cfg, "0002_email_password_auth")
        cols_down = {col["name"]: col for col in inspect(test_engine).get_columns("users")}
        assert "token_version" not in cols_down
        with test_engine.connect() as conn:
            assert (
                conn.scalar(text("SELECT email FROM users WHERE email = 'legacy.v1@example.com'"))
                == "legacy.v1@example.com"
            )
    finally:
        command.upgrade(alembic_cfg, "head")
        with test_engine.begin() as conn:
            conn.execute(
                text("TRUNCATE TABLE bookings, pool_tables, venues, users RESTART IDENTITY CASCADE")
            )


@pytest.mark.no_db
def test_production_requires_valid_resend_email_from_and_frontend_url() -> None:
    valid_base = {
        "ENVIRONMENT": "production",
        "DATABASE_URL": "postgresql+psycopg://prod_user:super-strong-prod-password@db.neon.tech/cueslot?sslmode=require",
        "JWT_SECRET": "a-very-strong-production-secret-at-least-32-chars",
        "GOOGLE_CLIENT_ID": "1234567890-realclient.apps.googleusercontent.com",
        "CORS_ORIGINS": "https://cueslot.vercel.app",
        "RESEND_API_KEY": "re_live_valid_prod_key_12345",
        "EMAIL_FROM": "CueSlot <noreply@cueslot.app>",
        "FRONTEND_URL": "https://cueslot.vercel.app",
    }

    valid = Settings(**valid_base)
    assert valid.effective_frontend_url == "https://cueslot.vercel.app"

    # Missing/placeholder RESEND_API_KEY
    for bad_key in ["", "re_your_resend_api_key", "placeholder_key"]:
        with pytest.raises(ValidationError, match="RESEND_API_KEY"):
            Settings(**{**valid_base, "RESEND_API_KEY": bad_key})

    # Missing/placeholder/malformed EMAIL_FROM
    for bad_from in [
        "",
        "CueSlot <noreply@example.com>",
        "noreply@yourdomain.com",
        "CueSlot <replace_with_sender@cueslot.app>",
        "not-an-email-address",
        "CueSlot <bad\nheader@cueslot.app>",
    ]:
        with pytest.raises(ValidationError, match="EMAIL_FROM"):
            Settings(**{**valid_base, "EMAIL_FROM": bad_from})

    # Missing/HTTP/path/mismatched FRONTEND_URL
    for bad_frontend in [
        "",
        "http://cueslot.vercel.app",
        "https://cueslot.vercel.app/",
        "https://cueslot.vercel.app/login",
        "https://evil-origin.example.com",
    ]:
        with pytest.raises(ValidationError, match="FRONTEND_URL"):
            Settings(**{**valid_base, "FRONTEND_URL": bad_frontend})

    # Development remains flexible without Resend configured
    dev = Settings(ENVIRONMENT="development")
    assert dev.effective_frontend_url == "http://localhost:5173"


def test_resend_and_forgot_password_delivery_failure_cleans_up_tokens(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    unverified = User(
        email="fail.resend@example.com",
        name="Fail Resend",
        password_hash=hash_password("ValidPass123!"),
        email_verified=False,
        role=UserRole.PLAYER,
        is_active=True,
    )
    verified = User(
        email="fail.forgot@example.com",
        name="Fail Forgot",
        password_hash=hash_password("ValidPass123!"),
        email_verified=True,
        role=UserRole.PLAYER,
        is_active=True,
    )
    db_session.add_all([unverified, verified])
    db_session.commit()

    monkeypatch.setenv("RESEND_API_KEY", "re_test_valid_api_key_for_ci")
    monkeypatch.setenv("EMAIL_FROM", "CueSlot <noreply@cueslot.app>")
    monkeypatch.setenv("FRONTEND_URL", "https://cueslot.vercel.app")
    get_settings.cache_clear()
    monkeypatch.setattr(
        email_service.resend.Emails,
        "send",
        lambda _params: (_ for _ in ()).throw(RuntimeError("Resend failure")),
    )

    try:
        r1 = client.post(
            "/api/auth/resend-verification",
            json={"email": "fail.resend@example.com"},
        )
        assert r1.status_code == 503

        r2 = client.post(
            "/api/auth/forgot-password",
            json={"email": "fail.forgot@example.com"},
        )
        assert r2.status_code == 503

        db_session.expire_all()
        u1 = db_session.scalar(select(User).where(User.email == "fail.resend@example.com"))
        u2 = db_session.scalar(select(User).where(User.email == "fail.forgot@example.com"))
        assert u1 is not None and u1.email_verification_token_hash is None
        assert u1.email_verification_expires_at is None
        assert u2 is not None and u2.password_reset_token_hash is None
        assert u2.password_reset_expires_at is None
    finally:
        get_settings.cache_clear()


def test_concurrent_google_login_and_email_signup_same_email_is_safe(
    client: TestClient,
    session_factory: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
    captured_emails: list[dict],
) -> None:
    monkeypatch.setattr(
        "app.services.auth_service.verify_google_id_token",
        lambda _token: {
            "iss": "https://accounts.google.com",
            "sub": "google-concurrent-race-sub",
            "email": "Concurrent.Both@Example.COM",
            "email_verified": True,
            "name": "Concurrent Google",
        },
    )

    def _google() -> int:
        with TestClient(app) as c:
            return c.post("/api/auth/google", json={"id_token": "tok"}).status_code

    def _signup() -> int:
        with TestClient(app) as c:
            return c.post(
                "/api/auth/signup",
                json={
                    "name": "Concurrent PW",
                    "email": "concurrent.both@example.com",
                    "password": "RacePassword123!",
                },
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_google = pool.submit(_google)
        f_signup = pool.submit(_signup)
        google_status = f_google.result()
        signup_status = f_signup.result()

    assert google_status == 200
    assert signup_status == 202

    with session_factory() as check_db:
        rows = check_db.scalars(
            select(User).where(User.email == "concurrent.both@example.com")
        ).all()
        assert len(rows) == 1
        assert rows[0].google_sub == "google-concurrent-race-sub"
        assert rows[0].email_verified is True


def test_google_only_account_cannot_reset_password_without_password(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict],
) -> None:
    google_user = User(
        email="only.google.reset@example.com",
        name="Google Only Reset",
        google_sub="google-only-reset-sub",
        email_verified=True,
        password_hash=None,
        role=UserRole.PLAYER,
        is_active=True,
    )
    db_session.add(google_user)
    db_session.commit()

    forgot = client.post(
        "/api/auth/forgot-password",
        json={"email": "only.google.reset@example.com"},
    )
    assert forgot.status_code == 200
    assert len(captured_emails) == 0

    # Even if reset token columns were tampered while password_hash is NULL, reset refuses
    google_user.password_reset_token_hash = hash_token("forged-token")
    google_user.password_reset_expires_at = now_utc() + timedelta(minutes=30)
    db_session.commit()

    reset = client.post(
        "/api/auth/reset-password",
        json={"token": "forged-token", "new_password": "ShouldNotSet123!"},
    )
    assert reset.status_code == 400
    db_session.expire_all()
    reloaded = db_session.scalar(select(User).where(User.id == google_user.id))
    assert reloaded is not None and reloaded.password_hash is None


def test_pending_seed_admin_cannot_be_claimed_by_signup_or_reset_and_links_safely(
    client: TestClient,
    db_session: Session,
    seed_pending_admin_user: User,
    monkeypatch: pytest.MonkeyPatch,
    captured_emails: list[dict],
) -> None:
    signup = client.post(
        "/api/auth/signup",
        json={
            "name": "Fake Admin",
            "email": seed_pending_admin_user.email.upper(),
            "password": "AttackerPassword123!",
        },
    )
    assert signup.status_code == 202

    forgot = client.post(
        "/api/auth/forgot-password",
        json={"email": seed_pending_admin_user.email},
    )
    assert forgot.status_code == 200
    assert len(captured_emails) == 0

    db_session.expire_all()
    untouched = db_session.scalar(select(User).where(User.id == seed_pending_admin_user.id))
    assert untouched is not None
    assert untouched.role == UserRole.ADMIN
    assert untouched.password_hash is None

    monkeypatch.setattr(
        "app.core.security.google_id_token.verify_oauth2_token",
        lambda _token, _req, _aud: {
            "iss": "https://accounts.google.com",
            "sub": "real-admin-google-sub-e21",
            "email": seed_pending_admin_user.email,
            "email_verified": True,
            "name": "Platform Admin Real",
        },
    )
    login = client.post("/api/auth/google", json={"id_token": "real-admin-token"})
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "admin"
