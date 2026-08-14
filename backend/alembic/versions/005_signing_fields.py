"""add signing fields to generated_report_repository

Revision ID: 005_signing_fields
Revises: 004_wizard_columns
Create Date: 2026-07-27
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "005_signing_fields"
down_revision = "004_wizard_columns"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "generated_report_repository",
        sa.Column("signing_method", sa.String(20), nullable=True),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("xml_generated_content", sa.Text, nullable=True),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("xml_signed_content", sa.Text, nullable=True),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("original_hash", sa.String(64), nullable=True),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("signature_hash", sa.String(64), nullable=True),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("certificate_info", JSONB, nullable=True),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("gse_timestamp", sa.String(50), nullable=True),
    )
    op.add_column(
        "generated_report_repository",
        sa.Column("gse_transaction_id", sa.String(64), nullable=True),
    )


def downgrade():
    op.drop_column("generated_report_repository", "gse_transaction_id")
    op.drop_column("generated_report_repository", "gse_timestamp")
    op.drop_column("generated_report_repository", "certificate_info")
    op.drop_column("generated_report_repository", "signature_hash")
    op.drop_column("generated_report_repository", "original_hash")
    op.drop_column("generated_report_repository", "xml_signed_content")
    op.drop_column("generated_report_repository", "xml_generated_content")
    op.drop_column("generated_report_repository", "signing_method")
