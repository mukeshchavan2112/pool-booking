from functools import lru_cache
import json
from urllib.parse import urlparse

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

ALLOWED_ENVIRONMENTS = {"development", "test", "production"}

INSECURE_JWT_SECRETS = {
    "",
    "dev-secret-change-in-production",
    "change-me-to-a-long-random-secret-key",
    "replace_with_a_random_secret_at_least_32_characters",
    "secret",
    "changeme",
}

INSECURE_DB_PASSWORDS = {
    "",
    "pool_password",
    "password",
    "postgres",
    "changeme",
    "change-me",
    "change_me_db_password",
    "replace_with_url_safe_password",
}

PLACEHOLDER_GOOGLE_CLIENT_ID_PREFIXES = (
    "your-google-oauth-client-id",
    "your_google_client_id",
    "unconfigured-client-id",
    "placeholder",
    "change-me",
)


def normalize_postgresql_url(url: str) -> str:
    """Normalize postgres:// and postgresql:// URLs to SQLAlchemy psycopg 3 format."""
    if not isinstance(url, str):
        return url
    raw = url.strip()
    lower_raw = raw.lower()
    if lower_raw.startswith("postgres://"):
        return "postgresql+psycopg://" + raw[len("postgres://") :]
    if lower_raw.startswith("postgresql://"):
        return "postgresql+psycopg://" + raw[len("postgresql://") :]
    return raw


def is_placeholder_google_client_id(value: str | None) -> bool:
    """Return True when GOOGLE_CLIENT_ID is empty or matches a known placeholder."""
    cleaned = (value or "").strip().lower()
    if not cleaned:
        return True
    return any(cleaned.startswith(prefix) for prefix in PLACEHOLDER_GOOGLE_CLIENT_ID_PREFIXES)


def is_valid_https_origin(origin: str) -> bool:
    """Return True if origin is a valid HTTPS scheme://host[:port] without path/query/fragment."""
    if "*" in origin:
        return False
    try:
        parsed = urlparse(origin)
        port = parsed.port
    except ValueError:
        return False
    if parsed.scheme.lower() != "https":
        return False
    if not parsed.netloc or not (parsed.hostname or "").strip():
        return False
    if "@" in parsed.netloc or parsed.username is not None or parsed.password is not None:
        return False
    if parsed.netloc.endswith(":"):
        return False
    if port is not None and not (1 <= port <= 65535):
        return False
    if parsed.path or parsed.params or parsed.query or parsed.fragment:
        return False
    return True


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    PROJECT_NAME: str = "Pool Booking Platform API"
    VERSION: str = "1.0.0"
    API_PREFIX: str = "/api"
    ENVIRONMENT: str = "development"

    DATABASE_URL: str = "postgresql+psycopg://pool_user:pool_password@localhost:5432/pool_booking"
    TEST_DATABASE_URL: str | None = None

    JWT_SECRET: str = "dev-secret-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440

    GOOGLE_CLIENT_ID: str = ""

    CORS_ORIGINS: list[str] | str = "http://localhost:5173,http://localhost:3000"

    SEED_ADMIN_EMAIL: str = "admin@poolbooking.example.com"
    SEED_ADMIN_NAME: str = "Platform Admin"

    @field_validator("ENVIRONMENT")
    @classmethod
    def validate_environment(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in ALLOWED_ENVIRONMENTS:
            raise ValueError(
                f"ENVIRONMENT must be one of {sorted(ALLOWED_ENVIRONMENTS)}, got '{value}'"
            )
        return normalized

    @field_validator("DATABASE_URL", "TEST_DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_urls(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return normalize_postgresql_url(value)

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: list[str] | str) -> list[str]:
        if isinstance(value, list):
            return [origin.strip() for origin in value if origin.strip()]
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                parsed = json.loads(raw)
                return [str(item).strip() for item in parsed if str(item).strip()]
            return [origin.strip() for origin in raw.split(",") if origin.strip()]
        return []

    @property
    def cors_origins_list(self) -> list[str]:
        if isinstance(self.CORS_ORIGINS, list):
            return self.CORS_ORIGINS
        return self.parse_cors_origins(self.CORS_ORIGINS)

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        origins = self.cors_origins_list
        if any("*" in origin for origin in origins):
            raise ValueError("CORS_ORIGINS must not contain '*' when allow_credentials=True")

        if self.ENVIRONMENT == "production":
            secret = self.JWT_SECRET.strip()
            if len(secret) < 32 or secret.lower() in INSECURE_JWT_SECRETS:
                raise ValueError(
                    "JWT_SECRET must be a strong (>= 32 characters) non-default secret in production"
                )

            if is_placeholder_google_client_id(self.GOOGLE_CLIENT_ID):
                raise ValueError(
                    "GOOGLE_CLIENT_ID must be configured with a real Google OAuth Client ID in production"
                )

            if not self.DATABASE_URL.strip():
                raise ValueError("DATABASE_URL must be configured in production")

            try:
                parsed_db = make_url(self.DATABASE_URL)
            except Exception as exc:
                raise ValueError("DATABASE_URL is not a valid SQLAlchemy database URL") from exc

            if parsed_db.drivername != "postgresql+psycopg":
                raise ValueError(
                    "DATABASE_URL must target PostgreSQL using postgresql+psycopg in production"
                )

            if not (parsed_db.host or "").strip():
                raise ValueError("DATABASE_URL must include a non-empty database hostname in production")

            if not (parsed_db.username or "").strip():
                raise ValueError("DATABASE_URL must include a non-empty database username in production")

            db_password = (parsed_db.password or "").strip()
            if not db_password or db_password.lower() in INSECURE_DB_PASSWORDS:
                raise ValueError(
                    "DATABASE_URL must include non-default production database password credentials"
                )

            if not (parsed_db.database or "").strip():
                raise ValueError("DATABASE_URL must specify a database name in production")

            if not origins:
                raise ValueError("CORS_ORIGINS must configure at least one allowed origin in production")

            for origin in origins:
                if not is_valid_https_origin(origin):
                    raise ValueError(
                        "CORS_ORIGINS entries in production must be valid HTTPS origins without paths, query strings, or fragments"
                    )

        return self


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
