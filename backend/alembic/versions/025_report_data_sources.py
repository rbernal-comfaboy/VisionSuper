"""Crea report_data_sources: consultas SQL ya guardadas contra una Conexion, ligadas a un
report_code -- para ejecutarlas automaticamente al seleccionar el periodo en el Wizard.

Revision ID: 025_report_data_sources
Revises: 024_roles_created_at
Create Date: 2026-12-16
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "025_report_data_sources"
down_revision = "024_roles_created_at"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "report_data_sources",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("report_code", sa.String(20), nullable=False),
        sa.Column("connection_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("data_connections.id", ondelete="CASCADE"), nullable=False),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("source_type", sa.String(50), nullable=False),
        sa.Column("sql_template", sa.Text(), nullable=False),
        sa.Column("group_by", postgresql.JSONB()),
        sa.Column("sum_fields", postgresql.JSONB()),
        sa.Column("is_active", sa.Boolean(), server_default="true"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime()),
    )
    op.create_index("ix_report_data_sources_report_code", "report_data_sources", ["report_code"])


def downgrade():
    op.drop_index("ix_report_data_sources_report_code", table_name="report_data_sources")
    op.drop_table("report_data_sources")
