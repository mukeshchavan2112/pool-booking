from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.user import UserSummary

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128


def _validate_password_value(value: str) -> str:
    if not value or not value.strip():
        raise ValueError("Password cannot be blank")
    return value


class GoogleAuthRequest(BaseModel):
    """Request payload containing the Google Identity Services ID token."""

    id_token: str = Field(min_length=1)


class SignupRequest(BaseModel):
    """Request payload for email/password account registration."""

    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Name cannot be blank")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return _validate_password_value(value)


class PasswordLoginRequest(BaseModel):
    """Request payload for email/password authentication."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class VerifyEmailRequest(BaseModel):
    """Request payload containing the single-use email verification token."""

    token: str = Field(min_length=1, max_length=512)


class EmailRequest(BaseModel):
    """Generic email-addressed request payload for resend/reset requests."""

    email: EmailStr


class ResetPasswordRequest(BaseModel):
    """Request payload for completing a password reset using a raw reset token."""

    token: str = Field(min_length=1, max_length=512)
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return _validate_password_value(value)


class SetPasswordRequest(BaseModel):
    """Request payload allowing an authenticated user to set or change their password."""

    current_password: str | None = Field(default=None, min_length=1, max_length=MAX_PASSWORD_LENGTH)
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return _validate_password_value(value)


class AuthTokenResponse(BaseModel):
    """JWT access token and authenticated user summary."""

    access_token: str
    token_type: str = "bearer"
    user: UserSummary


class AuthMessageResponse(BaseModel):
    """Generic status response for auth actions that must avoid user enumeration."""

    message: str
