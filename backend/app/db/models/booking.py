from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    Numeric,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.db.models.enums import BookingStatus

if TYPE_CHECKING:
    from app.db.models.pool_table import PoolTable
    from app.db.models.user import User


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint(
            "end_time = start_time + INTERVAL '1 hour'",
            name="ck_bookings_one_hour_duration",
        ),
        CheckConstraint(
            "price_at_booking > 0",
            name="ck_bookings_price_positive",
        ),
        Index("ix_bookings_user", "user_id", text("start_time DESC")),
        Index("ix_bookings_table", "table_id", "start_time"),
        Index(
            "uq_active_slot",
            "table_id",
            "start_time",
            unique=True,
            postgresql_where=text("status = 'confirmed'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
    )
    table_id: Mapped[int] = mapped_column(
        ForeignKey("pool_tables.id"),
        nullable=False,
    )
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    end_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    price_at_booking: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    status: Mapped[BookingStatus] = mapped_column(
        SAEnum(
            BookingStatus,
            name="booking_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=BookingStatus.CONFIRMED,
        server_default=text("'confirmed'"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    user: Mapped["User"] = relationship(back_populates="bookings")
    table: Mapped["PoolTable"] = relationship(back_populates="bookings")
