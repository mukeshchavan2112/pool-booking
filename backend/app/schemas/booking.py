from datetime import datetime
from decimal import Decimal

from pydantic import AwareDatetime, BaseModel, Field, field_validator

from app.db.models.enums import BookingStatus, GameType
from app.utils.datetime_utils import is_hour_aligned, to_ist


class BookingCreate(BaseModel):
    """Request body to create a fixed one-hour table booking."""

    table_id: int = Field(gt=0)
    start_time: AwareDatetime

    @field_validator("start_time")
    @classmethod
    def validate_hour_alignment(cls, value: datetime) -> datetime:
        ist_time = to_ist(value)
        if not is_hour_aligned(ist_time):
            raise ValueError(
                "start_time must be aligned to a whole hour in Asia/Kolkata (minute=0, second=0, microsecond=0)"
            )
        return value


class BookingResponse(BaseModel):
    """Booking details returned to the booking owner."""

    id: int
    user_id: int
    table_id: int
    venue_id: int
    venue_name: str
    table_label: str
    game_type: GameType
    start_time: datetime
    end_time: datetime
    price_at_booking: Decimal
    status: BookingStatus
    created_at: datetime
    cancelled_at: datetime | None


class VenueBookingItem(BaseModel):
    """Booking item visible to a venue owner or admin."""

    id: int
    user_id: int
    player_name: str
    player_email: str
    table_id: int
    table_label: str
    game_type: GameType
    start_time: datetime
    end_time: datetime
    price_at_booking: Decimal
    status: BookingStatus
    created_at: datetime
    cancelled_at: datetime | None


class AdminBookingItem(BaseModel):
    """Booking item visible to administrators."""

    id: int
    user_id: int
    player_name: str
    player_email: str
    venue_id: int
    venue_name: str
    table_id: int
    table_label: str
    game_type: GameType
    start_time: datetime
    end_time: datetime
    price_at_booking: Decimal
    status: BookingStatus
    created_at: datetime
    cancelled_at: datetime | None
