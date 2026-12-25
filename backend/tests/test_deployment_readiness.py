import json
from pathlib import Path

from pydantic import ValidationError
import pytest

from app.core.config import Settings, get_settings, normalize_postgresql_url
from app.core.exceptions import UnauthorizedError
from app.core.security import verify_google_id_token

pytestmark = pytest.mark.no_db

REPO_ROOT = Path(__file__).resolve().parents[2]
PROD_JWT = "strong-production-secret-at-least-32-chars"
PROD_CLIENT_ID = "123456789012-validclientid.apps.googleusercontent.com"
PROD_DB_URL = (
    "postgresql://neondb_owner:StrongProdPass99!@ep-cool-pooler.us-east-2.aws.neon.tech"
    "/neondb?sslmode=require"
)
PROD_RESEND_KEY = "re_live_valid_test_key_12345"
PROD_EMAIL_FROM = "CueSlot <noreply@cueslot.app>"
PROD_FRONTEND_URL = "https://cueslot.vercel.app"


def test_normalize_postgresql_url_supports_local_docker_neon_render_and_skips_unrelated() -> None:
    local_url = "postgresql+psycopg://pool_user:secret@localhost:5432/pool_booking"
    assert normalize_postgresql_url(local_url) == local_url

    docker_url = "postgresql+psycopg://pool_user:secret@postgres:5432/pool_booking"
    assert normalize_postgresql_url(docker_url) == docker_url

    neon_url = (
        "postgresql://neondb_owner:npg_SecretPass@ep-cool-pooler.us-east-2.aws.neon.tech"
        "/neondb?sslmode=require&channel_binding=require"
    )
    assert normalize_postgresql_url(neon_url) == (
        "postgresql+psycopg://neondb_owner:npg_SecretPass@ep-cool-pooler.us-east-2.aws.neon.tech"
        "/neondb?sslmode=require&channel_binding=require"
    )

    render_url = "postgres://render_user:RenderPass123@dpg-xyz-a.oregon-postgres.render.com/pooldb"
    assert normalize_postgresql_url(render_url) == (
        "postgresql+psycopg://render_user:RenderPass123@dpg-xyz-a.oregon-postgres.render.com/pooldb"
    )

    # Non-PostgreSQL URLs and non-psycopg dialects must not be converted silently
    assert normalize_postgresql_url("sqlite:///./test.db") == "sqlite:///./test.db"
    assert normalize_postgresql_url("mysql+pymysql://user:pass@host/db") == (
        "mysql+pymysql://user:pass@host/db"
    )


def test_settings_normalizes_neon_and_render_urls_without_losing_params() -> None:
    settings = Settings(
        ENVIRONMENT="production",
        DATABASE_URL="postgres://render_user:StrongPass123!@dpg-abc.render.com/pooldb?sslmode=require",
        JWT_SECRET=PROD_JWT,
        GOOGLE_CLIENT_ID=PROD_CLIENT_ID,
        CORS_ORIGINS="https://cueslot.vercel.app",
        RESEND_API_KEY=PROD_RESEND_KEY,
        EMAIL_FROM=PROD_EMAIL_FROM,
        FRONTEND_URL=PROD_FRONTEND_URL,
    )
    assert settings.DATABASE_URL == (
        "postgresql+psycopg://render_user:StrongPass123!@dpg-abc.render.com/pooldb?sslmode=require"
    )


def test_invalid_or_misspelled_environment_is_rejected() -> None:
    for bad_env in ["prod", "produciton", "staging", ""]:
        with pytest.raises(ValidationError, match="ENVIRONMENT"):
            Settings(ENVIRONMENT=bad_env)

    dev_settings = Settings(ENVIRONMENT="development")
    assert dev_settings.ENVIRONMENT == "development"


def test_production_rejects_placeholder_google_client_id_and_weak_db_creds() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(
            ENVIRONMENT="production",
            JWT_SECRET="replace_with_a_random_secret_at_least_32_characters",
            GOOGLE_CLIENT_ID=PROD_CLIENT_ID,
            DATABASE_URL=PROD_DB_URL,
            CORS_ORIGINS="https://cueslot.vercel.app",
        )

    for bad_client_id in [
        "",
        "your-google-oauth-client-id.apps.googleusercontent.com",
        "your_google_client_id",
        "unconfigured-client-id",
    ]:
        with pytest.raises(ValidationError, match="GOOGLE_CLIENT_ID"):
            Settings(
                ENVIRONMENT="production",
                JWT_SECRET=PROD_JWT,
                GOOGLE_CLIENT_ID=bad_client_id,
                DATABASE_URL=PROD_DB_URL,
                CORS_ORIGINS="https://cueslot.vercel.app",
                RESEND_API_KEY=PROD_RESEND_KEY,
                EMAIL_FROM=PROD_EMAIL_FROM,
                FRONTEND_URL=PROD_FRONTEND_URL,
            )

    for bad_db_url in [
        "postgresql+psycopg://pool_user:pool_password@localhost:5432/pool_booking",
        "postgresql+psycopg://pool_user:replace_with_url_safe_password@localhost:5432/pool_booking",
        "postgresql+psycopg://prod_user:StrongProdPass99!@/neondb?sslmode=require",
        "postgresql://:StrongProdPass99!@db.neon.tech/neondb?sslmode=require",
        "postgresql://user@db.neon.tech/neondb?sslmode=require",
        "postgresql://user:@db.neon.tech/neondb?sslmode=require",
        "postgresql://user:StrongProdPass99!@db.neon.tech/",
        "sqlite:///./prod.db",
    ]:
        with pytest.raises(ValidationError, match="DATABASE_URL"):
            Settings(
                ENVIRONMENT="production",
                JWT_SECRET=PROD_JWT,
                GOOGLE_CLIENT_ID=PROD_CLIENT_ID,
                DATABASE_URL=bad_db_url,
                CORS_ORIGINS="https://cueslot.vercel.app",
            )

    for bad_cors in [
        "",
        "*",
        "http://cueslot.vercel.app",
        "https://*.vercel.app",
        "https://cueslot.vercel.app/",
        "https://cueslot.vercel.app/app",
        "https://cueslot.vercel.app?foo=bar",
        "https://cueslot.vercel.app#frag",
        "https://example.com:abc",
        "https://example.com:99999",
        "https://example.com:",
        "https://@example.com",
        "not-a-valid-origin",
    ]:
        with pytest.raises(ValidationError, match="CORS_ORIGINS"):
            Settings(
                ENVIRONMENT="production",
                JWT_SECRET=PROD_JWT,
                GOOGLE_CLIENT_ID=PROD_CLIENT_ID,
                DATABASE_URL=PROD_DB_URL,
                CORS_ORIGINS=bad_cors,
            )

    valid_prod = Settings(
        ENVIRONMENT="production",
        JWT_SECRET=PROD_JWT,
        GOOGLE_CLIENT_ID=PROD_CLIENT_ID,
        DATABASE_URL=PROD_DB_URL,
        CORS_ORIGINS="https://example.com,https://example.com:8443",
        RESEND_API_KEY=PROD_RESEND_KEY,
        EMAIL_FROM=PROD_EMAIL_FROM,
        FRONTEND_URL="https://example.com",
    )
    assert valid_prod.cors_origins_list == [
        "https://example.com",
        "https://example.com:8443",
    ]

    dev_settings = Settings(
        ENVIRONMENT="development",
        CORS_ORIGINS="http://localhost:5173,http://127.0.0.1:5173",
    )
    assert dev_settings.cors_origins_list == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]


def test_verify_google_id_token_rejects_unconfigured_or_placeholder_client_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for client_id in [
        "",
        "your-google-oauth-client-id.apps.googleusercontent.com",
        "your_google_client_id",
    ]:
        monkeypatch.setenv("GOOGLE_CLIENT_ID", client_id)
        get_settings.cache_clear()
        try:
            with pytest.raises(UnauthorizedError, match="Google authentication is not configured"):
                verify_google_id_token("fake.id.token")
        finally:
            get_settings.cache_clear()


def test_deployment_config_files_render_vercel_and_compose() -> None:
    vercel_config = json.loads((REPO_ROOT / "frontend" / "vercel.json").read_text(encoding="utf-8"))
    rewrites = vercel_config.get("rewrites", [])
    assert any(
        item.get("destination") == "/index.html" and "assets/" in item.get("source", "")
        for item in rewrites
    )

    dockerfile = (REPO_ROOT / "backend" / "Dockerfile").read_text(encoding="utf-8")
    assert "alembic upgrade head" in dockerfile
    assert "--host 0.0.0.0" in dockerfile
    assert "${PORT:-8000}" in dockerfile

    compose_text = (REPO_ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert "GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID:-}" in compose_text
    assert "your-google-oauth-client-id" not in compose_text
    assert "127.0.0.1:5432:5432" in compose_text
    assert "@postgres:5432/" in compose_text
