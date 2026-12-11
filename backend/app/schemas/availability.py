from datetime import date, datetime

from pydantic import BaseModel


class AvailabilitySlot(BaseModel):
    """Single one-hour slot availability entry."""

    start_time: datetime
    end_time: datetime
    available: bool


class TableAvailabilityResponse(BaseModel):
    """Dynamic availability response for a table on a given Asia/Kolkata date."""

    table_id: int
    venue_id: int
    date: date
    timezone: str = "Asia/Kolkata"
    slots: list[AvailabilitySlot]
