"""add table_count to data_connections

Revision ID: 010_connection_table_count
Revises: 009_data_assistant
Create Date: 2026-08-04 17:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "010_connection_table_count"
down_revision: Union[str, None] = "009_data_assistant"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("data_connections", sa.Column("table_count", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("data_connections", "table_count")
