"""Initial schema with users, venues, pool_tables, bookings and partial unique slot index

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-11 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


user_role_enum = postgresql.ENUM("player", "owner", "admin", name="user_role", create_type=False)
game_type_enum = postgresql.ENUM("8-ball", "9-ball", "snooker", name="game_type", create_type=False)
booking_status_enum = postgresql.ENUM(
    "confirmed", "cancelled", name="booking_status", create_type=False
)


def upgrade() -> None:
    bind = op.get_bind()
    postgresql.ENUM("player", "owner", "admin", name="user_role").create(bind, checkfirst=True)
    postgresql.ENUM("8-ball", "9-ball", "snooker", name="game_type").create(bind, checkfirst=True)
    postgresql.ENUM("confirmed", "cancelled", name="booking_status").create(bind, checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("google_sub", sa.String(length=64), nullable=False),
        sa.Column(
            "role",
            user_role_enum,
            server_default=sa.text("'player'"),
            nullable=False,
        ),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
        sa.UniqueConstraint("google_sub"),
    )

    op.create_table(
        "venues",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("address", sa.String(length=300), nullable=False),
        sa.Column("city", sa.String(length=80), nullable=False),
        sa.Column("open_time", sa.Time(), nullable=False),
        sa.Column("close_time", sa.Time(), nullable=False),
        sa.Column("price_per_hour", sa.Numeric(precision=8, scale=2), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("price_per_hour > 0", name="ck_venues_price_positive"),
        sa.CheckConstraint("open_time < close_time", name="ck_venues_open_before_close"),
        sa.CheckConstraint(
            "EXTRACT(MINUTE FROM open_time) = 0 AND EXTRACT(SECOND FROM open_time) = 0 "
            "AND EXTRACT(MINUTE FROM close_time) = 0 AND EXTRACT(SECOND FROM close_time) = 0",
            name="ck_venues_whole_hour_bounds",
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_venues_city", "venues", ["city"], unique=False)

    op.create_table(
        "pool_tables",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("venue_id", sa.Integer(), nullable=False),
        sa.Column("label", sa.String(length=50), nullable=False),
        sa.Column("game_type", game_type_enum, nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.ForeignKeyConstraint(["venue_id"], ["venues.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("venue_id", "label", name="uq_pool_tables_venue_label"),
    )

    op.create_table(
        "bookings",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("table_id", sa.Integer(), nullable=False),
        sa.Column("start_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("price_at_booking", sa.Numeric(precision=8, scale=2), nullable=False),
        sa.Column(
            "status",
            booking_status_enum,
            server_default=sa.text("'confirmed'"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "end_time = start_time + INTERVAL '1 hour'",
            name="ck_bookings_one_hour_duration",
        ),
        sa.CheckConstraint("price_at_booking > 0", name="ck_bookings_price_positive"),
        sa.ForeignKeyConstraint(["table_id"], ["pool_tables.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_bookings_user",
        "bookings",
        ["user_id", sa.text("start_time DESC")],
        unique=False,
    )
    op.create_index(
        "ix_bookings_table",
        "bookings",
        ["table_id", "start_time"],
        unique=False,
    )
    op.create_index(
        "uq_active_slot",
        "bookings",
        ["table_id", "start_time"],
        unique=True,
        postgresql_where=sa.text("status = 'confirmed'"),
    )


def downgrade() -> None:
    op.drop_index("uq_active_slot", table_name="bookings")
    op.drop_index("ix_bookings_table", table_name="bookings")
    op.drop_index("ix_bookings_user", table_name="bookings")
    op.drop_table("bookings")

    op.drop_table("pool_tables")

    op.drop_index("ix_venues_city", table_name="venues")
    op.drop_table("venues")

    op.drop_table("users")

    bind = op.get_bind()
    postgresql.ENUM(name="booking_status").drop(bind, checkfirst=True)
    postgresql.ENUM(name="game_type").drop(bind, checkfirst=True)
    postgresql.ENUM(name="user_role").drop(bind, checkfirst=True)
