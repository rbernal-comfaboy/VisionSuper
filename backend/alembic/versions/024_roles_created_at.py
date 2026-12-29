"""Agrega roles.created_at -- /admin/roles devolvia 500 porque las queries pedian esta
columna y nunca existio en la tabla.

Revision ID: 024_roles_created_at
Revises: 023_widen_homolog_desc
Create Date: 2026-12-16
"""
from alembic import op
import sqlalchemy as sa

revision = "024_roles_created_at"
down_revision = "023_widen_homolog_desc"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "roles",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade():
    op.drop_column("roles", "created_at")
