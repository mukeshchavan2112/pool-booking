from datetime import datetime, time
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Time,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.db.models.pool_table import PoolTable
    from app.db.models.user import User


class Venue(Base):
    __tablename__ = "venues"
    __table_args__ = (
        CheckConstraint("price_per_hour > 0", name="ck_venues_price_positive"),
        CheckConstraint("open_time < close_time", name="ck_venues_open_before_close"),
        CheckConstraint(
            "EXTRACT(MINUTE FROM open_time) = 0 AND EXTRACT(SECOND FROM open_time) = 0 "
            "AND EXTRACT(MINUTE FROM close_time) = 0 AND EXTRACT(SECOND FROM close_time) = 0",
            name="ck_venues_whole_hour_bounds",
        ),
        Index("ix_venues_city", "city"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    address: Mapped[str] = mapped_column(String(300), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    open_time: Mapped[time] = mapped_column(Time, nullable=False)
    close_time: Mapped[time] = mapped_column(Time, nullable=False)
    price_per_hour: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=true(),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    owner: Mapped["User"] = relationship(back_populates="venues")
    tables: Mapped[list["PoolTable"]] = relationship(
        back_populates="venue",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
