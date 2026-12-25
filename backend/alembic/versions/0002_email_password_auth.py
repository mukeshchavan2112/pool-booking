"""Extend users table for email/password authentication and verification/reset tokens

Revision ID: 0002_email_password_auth
Revises: 0001_initial_schema
Create Date: 2026-12-25 00:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0002_email_password_auth"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        "users",
        "google_sub",
        existing_type=sa.String(length=64),
        nullable=True,
    )
    op.add_column("users", sa.Column("password_hash", sa.String(length=255), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "email_verified",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
    )
    op.add_column(
        "users",
        sa.Column("email_verification_token_hash", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("email_verification_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("password_reset_token_hash", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("password_reset_expires_at", sa.DateTime(timezone=True), nullable=True),
    )

    # Existing Google OAuth users passed verify_google_id_token (which strictly enforces
    # email_verified=True from Google). Pending/seed placeholders stay unverified (false).
    op.execute(
        sa.text(
            """
            UPDATE users
            SET email_verified = TRUE
            WHERE google_sub IS NOT NULL
              AND google_sub NOT LIKE 'pending:%'
              AND google_sub NOT LIKE 'seed-%'
            """
        )
    )


def downgrade() -> None:
    # Fails safely in PostgreSQL if any password-only users exist with google_sub IS NULL.
    op.drop_column("users", "password_reset_expires_at")
    op.drop_column("users", "password_reset_token_hash")
    op.drop_column("users", "email_verification_expires_at")
    op.drop_column("users", "email_verification_token_hash")
    op.drop_column("users", "email_verified")
    op.drop_column("users", "password_hash")
    op.alter_column(
        "users",
        "google_sub",
        existing_type=sa.String(length=64),
        nullable=False,
    )
