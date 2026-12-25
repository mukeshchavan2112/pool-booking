from email.utils import parseaddr
from functools import lru_cache
import ipaddress
import json
from urllib.parse import urlparse

from email_validator import EmailNotValidError, validate_email
from pydantic import Field, field_validator, model_validator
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

PLACEHOLDER_RESEND_API_KEY_PREFIXES = (
    "re_your_",
    "your-resend",
    "your_resend",
    "placeholder",
    "replace_with",
    "replace-me",
    "change-me",
    "changeme",
)

PLACEHOLDER_EMAIL_FROM_VALUES = {
    "",
    "your-email@example.com",
    "noreply@example.com",
    "replace_with_sender_email",
}

PLACEHOLDER_EMAIL_DOMAINS = {
    "example.com",
    "example.org",
    "example.net",
    "yourdomain.com",
    "localhost",
}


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


def is_placeholder_resend_api_key(value: str | None) -> bool:
    """Return True when RESEND_API_KEY is empty or matches a known placeholder."""
    cleaned = (value or "").strip().lower()
    if not cleaned:
        return True
    return any(cleaned.startswith(prefix) for prefix in PLACEHOLDER_RESEND_API_KEY_PREFIXES)


def is_placeholder_email_from(value: str | None) -> bool:
    """Return True when EMAIL_FROM is empty or matches a known placeholder."""
    cleaned = (value or "").strip().lower()
    if not cleaned or cleaned in PLACEHOLDER_EMAIL_FROM_VALUES:
        return True
    if "replace_with" in cleaned or "placeholder" in cleaned or "change-me" in cleaned:
        return True
    _display_name, addr = parseaddr(cleaned)
    normalized_addr = addr.strip().lower()
    if not normalized_addr or normalized_addr in PLACEHOLDER_EMAIL_FROM_VALUES:
        return True
    domain = normalized_addr.rsplit("@", 1)[-1] if "@" in normalized_addr else ""
    return domain in PLACEHOLDER_EMAIL_DOMAINS


def is_valid_sender_email(value: str | None) -> bool:
    """Return True when EMAIL_FROM contains a syntactically valid email address."""
    raw = (value or "").strip()
    if not raw or "\r" in raw or "\n" in raw:
        return False
    _display_name, addr = parseaddr(raw)
    if not addr:
        return False
    try:
        validate_email(addr, check_deliverability=False)
    except EmailNotValidError:
        return False
    return True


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
    EMAIL_VERIFICATION_EXPIRE_MINUTES: int = Field(default=1440, gt=0)
    PASSWORD_RESET_EXPIRE_MINUTES: int = Field(default=60, gt=0)

    GOOGLE_CLIENT_ID: str = ""

    RESEND_API_KEY: str = ""
    EMAIL_FROM: str = ""
    FRONTEND_URL: str = ""
    RATE_LIMIT_STORAGE_URI: str = "memory://"
    TRUSTED_PROXY_HOSTS: list[str] | str = "127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"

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

    @field_validator("CORS_ORIGINS", "TRUSTED_PROXY_HOSTS", mode="before")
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

    @field_validator("TRUSTED_PROXY_HOSTS")
    @classmethod
    def validate_trusted_proxy_hosts(cls, hosts: list[str]) -> list[str]:
        for entry in hosts:
            if "*" in entry:
                raise ValueError("TRUSTED_PROXY_HOSTS must not contain wildcard '*'")
            try:
                if "/" in entry:
                    ipaddress.ip_network(entry, strict=False)
                else:
                    ipaddress.ip_address(entry)
            except ValueError as exc:
                raise ValueError(
                    f"TRUSTED_PROXY_HOSTS entries must be valid IP addresses or CIDR ranges, got '{entry}'"
                ) from exc
        return hosts

    @property
    def cors_origins_list(self) -> list[str]:
        if isinstance(self.CORS_ORIGINS, list):
            return self.CORS_ORIGINS
        return self.parse_cors_origins(self.CORS_ORIGINS)

    @property
    def trusted_proxy_hosts_list(self) -> list[str]:
        if isinstance(self.TRUSTED_PROXY_HOSTS, list):
            return self.TRUSTED_PROXY_HOSTS
        return self.parse_cors_origins(self.TRUSTED_PROXY_HOSTS)

    @property
    def effective_frontend_url(self) -> str:
        explicit = self.FRONTEND_URL.strip().rstrip("/")
        if explicit:
            return explicit
        origins = self.cors_origins_list
        if origins:
            return origins[0].rstrip("/")
        return "http://localhost:5173"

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

            if is_placeholder_resend_api_key(self.RESEND_API_KEY):
                raise ValueError(
                    "RESEND_API_KEY must be configured with a real Resend API key in production"
                )

            if is_placeholder_email_from(self.EMAIL_FROM) or not is_valid_sender_email(
                self.EMAIL_FROM
            ):
                raise ValueError(
                    "EMAIL_FROM must be a valid non-placeholder sender email address in production"
                )

            frontend_url = self.FRONTEND_URL.strip()
            if not frontend_url or not is_valid_https_origin(frontend_url):
                raise ValueError(
                    "FRONTEND_URL in production must be configured as a valid HTTPS origin without paths, query strings, or fragments"
                )
            if frontend_url not in origins:
                raise ValueError(
                    "FRONTEND_URL in production must match one of the configured CORS_ORIGINS"
                )

        return self


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
