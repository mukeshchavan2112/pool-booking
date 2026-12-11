from pydantic import BaseModel, Field

from app.schemas.user import UserSummary


class GoogleAuthRequest(BaseModel):
    """Request payload containing the Google Identity Services ID token."""

    id_token: str = Field(min_length=1)


class AuthTokenResponse(BaseModel):
    """JWT access token and authenticated user summary."""

    access_token: str
    token_type: str = "bearer"
    user: UserSummary
