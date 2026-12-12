from datetime import datetime, time
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.pool_table import PoolTableResponse


def _validate_non_blank(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be blank")
    return cleaned


def _validate_whole_hour_time(value: time) -> time:
    if value.tzinfo is not None:
        raise ValueError("Operating hours must be naive local Asia/Kolkata times without timezone")
    if value.minute != 0 or value.second != 0 or value.microsecond != 0:
        raise ValueError("Operating hours must use whole-hour boundaries (HH:00)")
    return value


class VenueCreate(BaseModel):
    """Payload to create a venue. Client-supplied owner_id is ignored."""

    model_config = ConfigDict(extra="ignore")

    name: str = Field(min_length=1, max_length=150)
    address: str = Field(min_length=1, max_length=300)
    city: str = Field(min_length=1, max_length=80)
    open_time: time
    close_time: time
    price_per_hour: Decimal = Field(gt=Decimal("0"), max_digits=8, decimal_places=2)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _validate_non_blank(v, "name")

    @field_validator("address")
    @classmethod
    def validate_address(cls, v: str) -> str:
        return _validate_non_blank(v, "address")

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str) -> str:
        return _validate_non_blank(v, "city")

    @field_validator("open_time", "close_time")
    @classmethod
    def validate_operating_time(cls, v: time) -> time:
        return _validate_whole_hour_time(v)

    @model_validator(mode="after")
    def validate_time_range(self) -> "VenueCreate":
        if self.open_time >= self.close_time:
            raise ValueError("open_time must be earlier than close_time (no overnight hours)")
        return self


class VenueUpdate(BaseModel):
    """Payload to update an existing venue. Client-supplied owner_id is ignored."""

    model_config = ConfigDict(extra="ignore")

    name: str | None = Field(default=None, min_length=1, max_length=150)
    address: str | None = Field(default=None, min_length=1, max_length=300)
    city: str | None = Field(default=None, min_length=1, max_length=80)
    open_time: time | None = None
    close_time: time | None = None
    price_per_hour: Decimal | None = Field(
        default=None,
        gt=Decimal("0"),
        max_digits=8,
        decimal_places=2,
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str | None) -> str | None:
        return _validate_non_blank(v, "name") if v is not None else None

    @field_validator("address")
    @classmethod
    def validate_address(cls, v: str | None) -> str | None:
        return _validate_non_blank(v, "address") if v is not None else None

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str | None) -> str | None:
        return _validate_non_blank(v, "city") if v is not None else None

    @field_validator("open_time", "close_time")
    @classmethod
    def validate_operating_time(cls, v: time | None) -> time | None:
        return _validate_whole_hour_time(v) if v is not None else None

    @model_validator(mode="after")
    def validate_time_range(self) -> "VenueUpdate":
        for field_name in self.model_fields_set:
            if getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null")
        if self.open_time is not None and self.close_time is not None:
            if self.open_time >= self.close_time:
                raise ValueError("open_time must be earlier than close_time (no overnight hours)")
        return self


class VenueResponse(BaseModel):
    """Venue summary and configuration response."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    name: str
    address: str
    city: str
    open_time: time
    close_time: time
    price_per_hour: Decimal
    is_active: bool
    created_at: datetime


class VenueDetailResponse(VenueResponse):
    """Venue details including active pool tables."""

    tables: list[PoolTableResponse]
