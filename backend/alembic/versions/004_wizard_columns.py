"""add wizard columns to generated_report_repository

Revision ID: 004
Revises: 003_column_configs
Create Date: 2026-07-27
"""
from alembic import op
import sqlalchemy as sa

revision = "004_wizard_columns"
down_revision = "003_column_configs"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "generated_report_repository",
        sa.Column("wizard_step", sa.Integer, server_default="0"),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("wizard_progress", sa.Integer, server_default="0"),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("observations", sa.Text, nullable=True),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("template_code", sa.String(50), nullable=True),
    )


def downgrade():
    op.drop_column("generated_report_repository", "wizard_step")
    op.drop_column("generated_report_repository", "wizard_progress")
    op.drop_column("generated_report_repository", "observations")
    op.drop_column("generated_report_repository", "template_code")
