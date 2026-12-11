from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.db.models.enums import UserRole
from app.db.models.user import User


def test_valid_google_token_creates_player_and_normalizes_email(
    client: TestClient,
    db_session: Session,
    monkeypatch,
) -> None:
    def fake_verify(_token, _request, _audience):
        return {
            "iss": "https://accounts.google.com",
            "sub": "google-new-sub-123",
            "email": "  New.Player@Example.COM ",
            "email_verified": True,
            "name": "New Player",
        }

    monkeypatch.setattr("app.core.security.google_id_token.verify_oauth2_token", fake_verify)

    response = client.post("/api/auth/google", json={"id_token": "valid-google-token"})
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["user"]["email"] == "new.player@example.com"
    assert body["user"]["role"] == "player"
    assert body["user"]["name"] == "New Player"

    db_user = db_session.scalar(select(User).where(User.google_sub == "google-new-sub-123"))
    assert db_user is not None
    assert db_user.email == "new.player@example.com"
    assert db_user.role == UserRole.PLAYER


def test_existing_google_user_can_login(
    client: TestClient,
    player_user: User,
    monkeypatch,
) -> None:
    def fake_verify(_token, _request, _audience):
        return {
            "iss": "accounts.google.com",
            "sub": player_user.google_sub,
            "email": player_user.email,
            "email_verified": True,
            "name": player_user.name,
        }

    monkeypatch.setattr("app.core.security.google_id_token.verify_oauth2_token", fake_verify)

    response = client.post("/api/auth/google", json={"id_token": "existing-user-token"})
    assert response.status_code == 200
    data = response.json()
    assert data["user"]["id"] == player_user.id
    assert data["user"]["email"] == player_user.email
    assert data["user"]["role"] == "player"


def test_invalid_google_token_is_rejected(client: TestClient, monkeypatch) -> None:
    def fake_verify(_token, _request, _audience):
        raise ValueError("Invalid token")

    monkeypatch.setattr("app.core.security.google_id_token.verify_oauth2_token", fake_verify)

    response = client.post("/api/auth/google", json={"id_token": "bad-token"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid or expired Google ID token"


def test_unverified_google_email_is_rejected(client: TestClient, monkeypatch) -> None:
    def fake_verify(_token, _request, _audience):
        return {
            "iss": "https://accounts.google.com",
            "sub": "google-unverified-sub",
            "email": "unverified@example.com",
            "email_verified": False,
            "name": "Unverified",
        }

    monkeypatch.setattr("app.core.security.google_id_token.verify_oauth2_token", fake_verify)

    response = client.post("/api/auth/google", json={"id_token": "unverified-email-token"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Google email is not verified"


def test_missing_jwt_is_rejected(client: TestClient) -> None:
    response = client.get("/api/me")
    assert response.status_code == 401


def test_invalid_and_expired_jwt_are_rejected(client: TestClient, player_user: User) -> None:
    bad_resp = client.get("/api/me", headers={"Authorization": "Bearer not-a-real-jwt"})
    assert bad_resp.status_code == 401

    expired_token = create_access_token(
        user_id=player_user.id,
        role=player_user.role.value,
        expires_delta=timedelta(minutes=-5),
    )
    expired_resp = client.get("/api/me", headers={"Authorization": f"Bearer {expired_token}"})
    assert expired_resp.status_code == 401


def test_jwt_in_query_param_is_not_accepted(client: TestClient, make_token, player_user: User) -> None:
    token = make_token(player_user)
    response = client.get(f"/api/me?token={token}")
    assert response.status_code == 401


def test_inactive_user_cannot_access_protected_endpoints(
    client: TestClient,
    auth_headers,
    inactive_user: User,
) -> None:
    response = client.get("/api/me", headers=auth_headers(inactive_user))
    assert response.status_code == 403


def test_seed_admin_links_google_account_without_losing_admin_role(
    client: TestClient,
    db_session: Session,
    seed_pending_admin_user: User,
    monkeypatch,
) -> None:
    def fake_verify(_token, _request, _audience):
        return {
            "iss": "https://accounts.google.com",
            "sub": "real-google-admin-sub-999",
            "email": seed_pending_admin_user.email.upper(),
            "email_verified": True,
            "name": "Seed Admin Linked",
        }

    monkeypatch.setattr("app.core.security.google_id_token.verify_oauth2_token", fake_verify)

    response = client.post("/api/auth/google", json={"id_token": "admin-google-token"})
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["id"] == seed_pending_admin_user.id
    assert body["user"]["role"] == "admin"

    db_session.expire_all()
    refreshed = db_session.get(User, seed_pending_admin_user.id)
    assert refreshed is not None
    assert refreshed.google_sub == "real-google-admin-sub-999"
    assert refreshed.role == UserRole.ADMIN
