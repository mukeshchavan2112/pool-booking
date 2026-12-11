from enum import Enum


class UserRole(str, Enum):
    PLAYER = "player"
    OWNER = "owner"
    ADMIN = "admin"


class GameType(str, Enum):
    EIGHT_BALL = "8-ball"
    NINE_BALL = "9-ball"
    SNOOKER = "snooker"


class BookingStatus(str, Enum):
    CONFIRMED = "confirmed"
    CANCELLED = "cancelled"
