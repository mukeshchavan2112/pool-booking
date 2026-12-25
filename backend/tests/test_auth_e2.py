from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import re
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
from jose import jwt
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.db.models.enums import UserRole
from app.db.models.user import User
from app.main import app
from app.services import auth_service, email_service
from app.services.password_service import hash_password, verify_password
from app.services.token_service import hash_token
from app.utils.datetime_utils import now_utc


def _extract_token_from_email(sent_payload: dict) -> str:
    text = sent_payload["text"]
    match = re.search(r"https?://\S+", text)
    assert match is not None, f"Expected link in email text: {text}"
    parsed = urlparse(match.group(0))
    tokens = parse_qs(parsed.query).get("token")
    assert tokens and tokens[0]
    return tokens[0]


@pytest.fixture()
def captured_emails(monkeypatch: pytest.MonkeyPatch):
    sent: list[dict] = []

    monkeypatch.setenv("RESEND_API_KEY", "re_test_valid_api_key_for_ci")
    monkeypatch.setenv("EMAIL_FROM", "CueSlot <noreply@cueslot.app>")
    monkeypatch.setenv("FRONTEND_URL", "http://localhost:5173")
    get_settings.cache_clear()

    def _fake_send(params):
        sent.append(dict(params))
        return {"id": f"email_{len(sent)}"}

    monkeypatch.setattr(email_service.resend.Emails, "send", _fake_send)
    yield sent
    get_settings.cache_clear()


def test_signup_verify_login_and_me_flow(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict],
) -> None:
    signup_resp = client.post(
        "/api/auth/signup",
        json={
            "name": "  Alice Player  ",
            "email": "Alice.Player+Pool@Example.COM",
            "password": "StrongPassword123!",
            "role": "admin",
            "is_active": False,
            "email_verified": True,
        },
    )
    assert signup_resp.status_code == 202
    assert "access_token" not in signup_resp.json()
    assert len(captured_emails) == 1
    assert captured_emails[0]["to"] == ["alice.player+pool@example.com"]
    assert captured_emails[0]["from"] == "CueSlot <noreply@cueslot.app>"

    user = db_session.scalar(
        select(User).where(User.email == "alice.player+pool@example.com")
    )
    assert user is not None
    assert user.name == "Alice Player"
    assert user.google_sub is None
    assert user.role == UserRole.PLAYER
    assert user.is_active is True
    assert user.email_verified is False
    assert user.password_hash is not None
    assert user.password_hash.startswith("$argon2id$")
    assert verify_password("StrongPassword123!", user.password_hash)

    raw_token = _extract_token_from_email(captured_emails[0])
    assert user.email_verification_token_hash == hash_token(raw_token)
    assert user.email_verification_token_hash != raw_token
    assert user.email_verification_expires_at is not None

    # Unverified account cannot log in yet
    unverified_login = client.post(
        "/api/auth/login",
        json={"email": "alice.player+pool@example.com", "password": "StrongPassword123!"},
    )
    assert unverified_login.status_code == 401
    assert unverified_login.json() == {"detail": "Invalid email or password"}

    # Verify email once
    verify_resp = client.post("/api/auth/verify-email", json={"token": raw_token})
    assert verify_resp.status_code == 200

    db_session.expire_all()
    refreshed = db_session.scalar(select(User).where(User.id == user.id))
    assert refreshed is not None
    assert refreshed.email_verified is True
    assert refreshed.email_verification_token_hash is None
    assert refreshed.email_verification_expires_at is None
    assert refreshed.role == UserRole.PLAYER

    # Token is single-use
    replay_resp = client.post("/api/auth/verify-email", json={"token": raw_token})
    assert replay_resp.status_code == 400

    # Verified login returns standard AuthTokenResponse + working JWT
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "ALICE.PLAYER+POOL@example.com", "password": "StrongPassword123!"},
    )
    assert login_resp.status_code == 200
    body = login_resp.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == "alice.player+pool@example.com"
    assert body["user"]["role"] == "player"
    assert "password_hash" not in body["user"]

    settings = get_settings()
    claims = jwt.decode(
        body["access_token"],
        settings.JWT_SECRET,
        algorithms=[settings.JWT_ALGORITHM],
    )
    assert claims["sub"] == str(user.id)
    assert claims["role"] == "player"

    me_resp = client.get(
        "/api/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email_verified"] is True
    assert me_resp.json()["has_password"] is True


def test_signup_existing_email_preserves_google_and_password_accounts(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict],
) -> None:
    google_user = User(
        email="existing.google@example.com",
        name="Google Owner",
        google_sub="google-sub-existing-1",
        role=UserRole.OWNER,
        email_verified=True,
        is_active=True,
    )
    db_session.add(google_user)
    db_session.commit()

    resp = client.post(
        "/api/auth/signup",
        json={
            "name": "Attacker",
            "email": "EXISTING.GOOGLE@example.com",
            "password": "AttackerPassword123!",
        },
    )
    assert resp.status_code == 202
    assert len(captured_emails) == 0

    db_session.expire_all()
    unchanged = db_session.scalar(select(User).where(User.id == google_user.id))
    assert unchanged is not None
    assert unchanged.google_sub == "google-sub-existing-1"
    assert unchanged.password_hash is None
    assert unchanged.role == UserRole.OWNER
    assert unchanged.name == "Google Owner"


def test_signup_concurrent_duplicate_email_creates_single_user(
    client: TestClient,
    session_factory: sessionmaker[Session],
    captured_emails: list[dict],
) -> None:
    def _send_signup(idx: int) -> int:
        with TestClient(app) as local_client:
            resp = local_client.post(
                "/api/auth/signup",
                json={
                    "name": f"Race User {idx}",
                    "email": "race.signup@example.com",
                    "password": "RacePassword123!",
                },
            )
            return resp.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(_send_signup, [1, 2]))

    assert statuses == [202, 202]
    assert len(captured_emails) == 1

    with session_factory() as check_db:
        users = check_db.scalars(
            select(User).where(User.email == "race.signup@example.com")
        ).all()
        assert len(users) == 1


def test_signup_email_failure_cleans_up_verification_token_and_returns_503(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("RESEND_API_KEY", "re_test_valid_api_key_for_ci")
    monkeypatch.setenv("EMAIL_FROM", "CueSlot <noreply@cueslot.app>")
    get_settings.cache_clear()

    def _failing_send(_params):
        raise RuntimeError("Resend outage")

    monkeypatch.setattr(email_service.resend.Emails, "send", _failing_send)

    try:
        resp = client.post(
            "/api/auth/signup",
            json={
                "name": "Email Fail User",
                "email": "fail.mail@example.com",
                "password": "ValidPassword123!",
            },
        )
        assert resp.status_code == 503

        user = db_session.scalar(select(User).where(User.email == "fail.mail@example.com"))
        assert user is not None
        assert user.email_verified is False
        assert user.email_verification_token_hash is None
        assert user.email_verification_expires_at is None
    finally:
        get_settings.cache_clear()


def test_verify_email_rejects_expired_tampered_inactive_and_concurrent_replay(
    client: TestClient,
    db_session: Session,
    session_factory: sessionmaker[Session],
    captured_emails: list[dict],
) -> None:
    # Expired token
    expired_user = User(
        email="expired.verify@example.com",
        name="Expired User",
        password_hash=hash_password("ValidPassword123!"),
        email_verified=False,
        email_verification_token_hash=hash_token("expired-raw-token"),
        email_verification_expires_at=now_utc() - timedelta(minutes=1),
        role=UserRole.PLAYER,
        is_active=True,
    )
    inactive_user = User(
        email="inactive.verify@example.com",
        name="Inactive User",
        password_hash=hash_password("ValidPassword123!"),
        email_verified=False,
        email_verification_token_hash=hash_token("inactive-raw-token"),
        email_verification_expires_at=now_utc() + timedelta(minutes=30),
        role=UserRole.PLAYER,
        is_active=False,
    )
    db_session.add_all([expired_user, inactive_user])
    db_session.commit()

    assert (
        client.post("/api/auth/verify-email", json={"token": "expired-raw-token"}).status_code
        == 400
    )
    assert (
        client.post("/api/auth/verify-email", json={"token": "unknown-raw-token"}).status_code
        == 400
    )
    assert (
        client.post("/api/auth/verify-email", json={"token": "inactive-raw-token"}).status_code
        == 400
    )

    # Concurrent verification race: only one succeeds
    assert (
        client.post(
            "/api/auth/signup",
            json={
                "name": "Concurrent Verify",
                "email": "concurrent.verify@example.com",
                "password": "ValidPassword123!",
            },
        ).status_code
        == 202
    )
    raw_token = _extract_token_from_email(captured_emails[0])

    def _verify(_):
        with TestClient(app) as local_client:
            return local_client.post("/api/auth/verify-email", json={"token": raw_token}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_verify, [1, 2]))

    assert sorted(results) == [200, 400]


def test_resend_verification_rotates_token_and_ignores_ineligible_accounts(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict],
) -> None:
    assert (
        client.post(
            "/api/auth/signup",
            json={
                "name": "Resend User",
                "email": "resend.user@example.com",
                "password": "ValidPassword123!",
            },
        ).status_code
        == 202
    )
    first_token = _extract_token_from_email(captured_emails[0])

    resend_resp = client.post(
        "/api/auth/resend-verification",
        json={"email": "RESEND.USER@example.com"},
    )
    assert resend_resp.status_code == 200
    assert len(captured_emails) == 2
    second_token = _extract_token_from_email(captured_emails[1])
    assert second_token != first_token

    # Old token invalidated
    assert client.post("/api/auth/verify-email", json={"token": first_token}).status_code == 400
    assert client.post("/api/auth/verify-email", json={"token": second_token}).status_code == 200

    # Unknown & already verified emails return same generic 200 without sending mail
    already_verified = client.post(
        "/api/auth/resend-verification",
        json={"email": "resend.user@example.com"},
    )
    unknown = client.post(
        "/api/auth/resend-verification",
        json={"email": "does.not.exist@example.com"},
    )
    assert already_verified.status_code == 200
    assert unknown.status_code == 200
    assert already_verified.json() == unknown.json()
    assert len(captured_emails) == 2


def test_password_login_generic_errors_and_inactive_rejection(
    client: TestClient,
    db_session: Session,
) -> None:
    google_only = User(
        email="google.only@example.com",
        name="Google Only",
        google_sub="google-sub-only-login",
        role=UserRole.PLAYER,
        email_verified=True,
        is_active=True,
    )
    inactive_pw = User(
        email="inactive.pw@example.com",
        name="Banned User",
        password_hash=hash_password("ValidPassword123!"),
        role=UserRole.PLAYER,
        email_verified=True,
        is_active=False,
    )
    db_session.add_all([google_only, inactive_pw])
    db_session.commit()

    unknown_resp = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "ValidPassword123!"},
    )
    google_resp = client.post(
        "/api/auth/login",
        json={"email": "google.only@example.com", "password": "ValidPassword123!"},
    )
    assert unknown_resp.status_code == 401
    assert google_resp.status_code == 401
    assert unknown_resp.json() == google_resp.json() == {"detail": "Invalid email or password"}

    inactive_resp = client.post(
        "/api/auth/login",
        json={"email": "inactive.pw@example.com", "password": "ValidPassword123!"},
    )
    assert inactive_resp.status_code == 403
    assert inactive_resp.json() == {"detail": "User account is inactive"}


def test_forgot_and_reset_password_lifecycle_and_concurrency(
    client: TestClient,
    db_session: Session,
    captured_emails: list[dict],
) -> None:
    owner = User(
        email="owner.reset@example.com",
        name="Owner Reset",
        password_hash=hash_password("InitialPassword123!"),
        email_verified=True,
        role=UserRole.OWNER,
        is_active=True,
    )
    google_only = User(
        email="google.noreset@example.com",
        name="Google No Reset",
        google_sub="google-sub-noreset",
        email_verified=True,
        role=UserRole.PLAYER,
        is_active=True,
    )
    db_session.add_all([owner, google_only])
    db_session.commit()

    # Google-only and unknown accounts return generic 200 without email delivery
    r1 = client.post("/api/auth/forgot-password", json={"email": "google.noreset@example.com"})
    r2 = client.post("/api/auth/forgot-password", json={"email": "unknown@example.com"})
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json() == r2.json()
    assert len(captured_emails) == 0

    limiter.reset()

    # Eligible password account receives reset token; second request invalidates first
    assert (
        client.post("/api/auth/forgot-password", json={"email": "owner.reset@example.com"}).status_code
        == 200
    )
    assert (
        client.post("/api/auth/forgot-password", json={"email": "owner.reset@example.com"}).status_code
        == 200
    )
    assert len(captured_emails) == 2
    old_token = _extract_token_from_email(captured_emails[0])
    fresh_token = _extract_token_from_email(captured_emails[1])

    assert (
        client.post(
            "/api/auth/reset-password",
            json={"token": old_token, "new_password": "UpdatedPassword123!"},
        ).status_code
        == 400
    )

    # Concurrent reset race with the fresh token: exactly one succeeds
    def _reset(_):
        with TestClient(app) as local_client:
            return local_client.post(
                "/api/auth/reset-password",
                json={"token": fresh_token, "new_password": "UpdatedPassword123!"},
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        reset_results = list(pool.map(_reset, [1, 2]))

    assert sorted(reset_results) == [200, 400]

    db_session.expire_all()
    updated_owner = db_session.scalar(select(User).where(User.id == owner.id))
    assert updated_owner is not None
    assert updated_owner.role == UserRole.OWNER
    assert updated_owner.password_reset_token_hash is None
    assert updated_owner.password_reset_expires_at is None
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "owner.reset@example.com", "password": "InitialPassword123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "owner.reset@example.com", "password": "UpdatedPassword123!"},
        ).status_code
        == 200
    )


def test_authenticated_add_and_change_password_without_destroying_session(
    client: TestClient,
    db_session: Session,
    auth_headers,
) -> None:
    google_user = User(
        email="hybrid.user@example.com",
        name="Hybrid User",
        google_sub="google-sub-hybrid-1",
        role=UserRole.PLAYER,
        email_verified=True,
        is_active=True,
    )
    db_session.add(google_user)
    db_session.commit()
    db_session.refresh(google_user)

    headers = auth_headers(google_user)
    me_before = client.get("/api/me", headers=headers)
    assert me_before.status_code == 200
    assert me_before.json()["has_password"] is False

    # Google-only user adds initial password without current_password
    add_resp = client.post(
        "/api/me/password",
        headers=headers,
        json={"new_password": "FirstPassword123!"},
    )
    assert add_resp.status_code == 200

    me_after = client.get("/api/me", headers=headers)
    assert me_after.status_code == 200
    assert me_after.json()["has_password"] is True

    # Can now log in via email/password too
    pw_login = client.post(
        "/api/auth/login",
        json={"email": "hybrid.user@example.com", "password": "FirstPassword123!"},
    )
    assert pw_login.status_code == 200

    # Wrong current_password returns 400 (not 401)
    wrong_change = client.post(
        "/api/me/password",
        headers=headers,
        json={"current_password": "WrongPassword123!", "new_password": "SecondPassword123!"},
    )
    assert wrong_change.status_code == 400

    # Correct current_password updates password
    ok_change = client.post(
        "/api/me/password",
        headers=headers,
        json={"current_password": "FirstPassword123!", "new_password": "SecondPassword123!"},
    )
    assert ok_change.status_code == 200
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "hybrid.user@example.com", "password": "SecondPassword123!"},
        ).status_code
        == 200
    )


def test_google_login_safe_linking_and_anti_preregistration_takeover(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    captured_emails: list[dict],
) -> None:
    # Case 1: Verified email/password owner links Google seamlessly
    verified_owner = User(
        email="verified.owner@example.com",
        name="Verified Owner",
        google_sub=None,
        password_hash=hash_password("OwnerPassword123!"),
        email_verified=True,
        role=UserRole.OWNER,
        is_active=True,
    )
    db_session.add(verified_owner)
    db_session.commit()
    db_session.refresh(verified_owner)

    monkeypatch.setattr(
        auth_service,
        "verify_google_id_token",
        lambda _token: {
            "sub": "google-sub-verified-owner",
            "email": "verified.owner@example.com",
            "email_verified": True,
            "name": "Verified Owner",
        },
    )
    google_resp = client.post("/api/auth/google", json={"id_token": "valid-google-token"})
    assert google_resp.status_code == 200
    assert google_resp.json()["user"]["id"] == verified_owner.id
    assert google_resp.json()["user"]["role"] == "owner"

    # Both password and Google work after linking
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "verified.owner@example.com", "password": "OwnerPassword123!"},
        ).status_code
        == 200
    )

    # Case 2: Different Google subject claiming already-linked email is rejected
    monkeypatch.setattr(
        auth_service,
        "verify_google_id_token",
        lambda _token: {
            "sub": "google-sub-attacker",
            "email": "verified.owner@example.com",
            "email_verified": True,
            "name": "Attacker",
        },
    )
    conflict_resp = client.post("/api/auth/google", json={"id_token": "attacker-google-token"})
    assert conflict_resp.status_code == 401

    # Case 3: Unverified pre-registration is wiped when real Google owner signs in
    assert (
        client.post(
            "/api/auth/signup",
            json={
                "name": "Fake PreReg",
                "email": "victim.player@example.com",
                "password": "AttackerPassword123!",
            },
        ).status_code
        == 202
    )
    attacker_verify_token = _extract_token_from_email(captured_emails[0])

    monkeypatch.setattr(
        auth_service,
        "verify_google_id_token",
        lambda _token: {
            "sub": "google-sub-real-victim",
            "email": "victim.player@example.com",
            "email_verified": True,
            "name": "Real Victim",
        },
    )
    victim_google_resp = client.post("/api/auth/google", json={"id_token": "victim-google-token"})
    assert victim_google_resp.status_code == 200
    assert victim_google_resp.json()["user"]["name"] == "Real Victim"

    db_session.expire_all()
    victim_row = db_session.scalar(select(User).where(User.email == "victim.player@example.com"))
    assert victim_row is not None
    assert victim_row.google_sub == "google-sub-real-victim"
    assert victim_row.password_hash is None
    assert victim_row.email_verification_token_hash is None
    assert (
        client.post("/api/auth/verify-email", json={"token": attacker_verify_token}).status_code
        == 400
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "victim.player@example.com", "password": "AttackerPassword123!"},
        ).status_code
        == 401
    )


def test_auth_endpoints_enforce_rate_limits(
    client: TestClient,
    captured_emails: list[dict],
) -> None:
    # POST /api/auth/forgot-password: 3/minute
    for _ in range(3):
        resp = client.post(
            "/api/auth/forgot-password",
            json={"email": "ratelimit@example.com"},
        )
        assert resp.status_code == 200
    limited_forgot = client.post(
        "/api/auth/forgot-password",
        json={"email": "ratelimit@example.com"},
    )
    assert limited_forgot.status_code == 429
    assert limited_forgot.json() == {"detail": "Too many requests. Please try again later."}
    assert "Retry-After" in limited_forgot.headers

    # POST /api/auth/login: 10/minute
    for _ in range(10):
        resp = client.post(
            "/api/auth/login",
            json={"email": "ratelimit@example.com", "password": "WrongPassword123!"},
        )
        assert resp.status_code == 401
    limited_login = client.post(
        "/api/auth/login",
        json={"email": "ratelimit@example.com", "password": "WrongPassword123!"},
    )
    assert limited_login.status_code == 429


@pytest.mark.no_db
def test_production_resend_and_frontend_url_validation() -> None:
    base = {
        "ENVIRONMENT": "production",
        "DATABASE_URL": "postgresql+psycopg://prod_user:super-strong-prod-password@db.neon.tech/cueslot?sslmode=require",
        "JWT_SECRET": "a-very-strong-production-secret-at-least-32-chars",
        "GOOGLE_CLIENT_ID": "1234567890-realclient.apps.googleusercontent.com",
        "CORS_ORIGINS": "https://cueslot.vercel.app",
    }

    valid = Settings(
        **base,
        RESEND_API_KEY="re_live_example_valid_key_12345",
        EMAIL_FROM="CueSlot <noreply@cueslot.app>",
        FRONTEND_URL="https://cueslot.vercel.app",
    )
    assert valid.effective_frontend_url == "https://cueslot.vercel.app"

    with pytest.raises(ValueError, match="RESEND_API_KEY"):
        Settings(
            **base,
            RESEND_API_KEY="re_your_resend_api_key",
            EMAIL_FROM="CueSlot <noreply@cueslot.app>",
            FRONTEND_URL="https://cueslot.vercel.app",
        )

    with pytest.raises(ValueError, match="FRONTEND_URL"):
        Settings(
            **base,
            RESEND_API_KEY="re_live_example_valid_key_12345",
            EMAIL_FROM="CueSlot <noreply@cueslot.app>",
            FRONTEND_URL="http://cueslot.vercel.app",
        )
