from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    Enum as SAEnum,
    ForeignKey,
    String,
    UniqueConstraint,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.db.models.enums import GameType

if TYPE_CHECKING:
    from app.db.models.booking import Booking
    from app.db.models.venue import Venue


class PoolTable(Base):
    __tablename__ = "pool_tables"
    __table_args__ = (
        UniqueConstraint("venue_id", "label", name="uq_pool_tables_venue_label"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column(
        ForeignKey("venues.id", ondelete="CASCADE"),
        nullable=False,
    )
    label: Mapped[str] = mapped_column(String(50), nullable=False)
    game_type: Mapped[GameType] = mapped_column(
        SAEnum(
            GameType,
            name="game_type",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=true(),
    )

    venue: Mapped["Venue"] = relationship(back_populates="tables")
    bookings: Mapped[list["Booking"]] = relationship(
        back_populates="table",
        passive_deletes=True,
    )
