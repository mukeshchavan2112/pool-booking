from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
UTC = timezone.utc


def now_utc() -> datetime:
    """Return current timezone-aware UTC datetime."""
    return datetime.now(UTC)


def is_timezone_aware(dt: datetime) -> bool:
    """Return True if datetime has a concrete timezone offset."""
    return dt.tzinfo is not None and dt.utcoffset() is not None


def to_utc(dt: datetime) -> datetime:
    """Convert a timezone-aware datetime to UTC."""
    if not is_timezone_aware(dt):
        raise ValueError("Datetime must be timezone-aware")
    return dt.astimezone(UTC)


def to_ist(dt: datetime) -> datetime:
    """Convert a timezone-aware datetime to Asia/Kolkata."""
    if not is_timezone_aware(dt):
        raise ValueError("Datetime must be timezone-aware")
    return dt.astimezone(IST)


def is_hour_aligned(dt: datetime) -> bool:
    """Check whether a datetime lies exactly on an hour boundary."""
    return dt.minute == 0 and dt.second == 0 and dt.microsecond == 0


def ist_day_bounds_utc(local_date: date) -> tuple[datetime, datetime]:
    """Return UTC [start, end) boundaries for a calendar date in Asia/Kolkata."""
    start_ist = datetime.combine(local_date, time(0, 0), tzinfo=IST)
    end_ist = start_ist + timedelta(days=1)
    return start_ist.astimezone(UTC), end_ist.astimezone(UTC)
