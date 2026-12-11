from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.db.models.enums import GameType


class PoolTableCreate(BaseModel):
    """Payload to create a pool table within a venue."""

    label: str = Field(min_length=1, max_length=50)
    game_type: GameType

    @field_validator("label")
    @classmethod
    def validate_label(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Table label must not be blank")
        return cleaned


class PoolTableResponse(BaseModel):
    """Pool table representation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    venue_id: int
    label: str
    game_type: GameType
    is_active: bool
