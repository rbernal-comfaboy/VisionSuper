"""connection enhancements: last_tested_at, favorite, tags, row_count, soft delete + audit

Revision ID: 011_connection_enhancements
Revises: 010_connection_table_count
Create Date: 2026-08-05 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB


revision: str = "011_connection_enhancements"
down_revision: Union[str, None] = "010_connection_table_count"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("data_connections", sa.Column("last_tested_at", sa.DateTime(), nullable=True))
    op.add_column("data_connections", sa.Column("is_favorite", sa.Boolean(), nullable=False, server_default=sa.text("false")))
    op.add_column("data_connections", sa.Column("tags", JSONB(), nullable=True))
    op.add_column("data_connections", sa.Column("row_count", sa.Integer(), nullable=True))
    op.add_column("data_connections", sa.Column("deleted_at", sa.DateTime(), nullable=True))
    op.create_table(
        "connection_events",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("connection_id", UUID(as_uuid=True), sa.ForeignKey("data_connections.id", ondelete="SET NULL"), nullable=True),
        sa.Column("user_id", UUID(as_uuid=True), nullable=True),
        sa.Column("action", sa.String(30), nullable=False),
        sa.Column("detail", JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("connection_events")
    op.drop_column("data_connections", "deleted_at")
    op.drop_column("data_connections", "row_count")
    op.drop_column("data_connections", "tags")
    op.drop_column("data_connections", "is_favorite")
    op.drop_column("data_connections", "last_tested_at")
