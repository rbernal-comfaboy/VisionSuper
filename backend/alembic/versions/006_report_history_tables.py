"""create report_headers, report_details, report_audit_log

Revision ID: 006_report_history_tables
Revises: 005_signing_fields
Create Date: 2026-07-27
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "006_report_history_tables"
down_revision = "005_signing_fields"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "report_headers",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_code", sa.String(50), unique=True, nullable=False, index=True),
        sa.Column("template_code", sa.String(50), nullable=False),
        sa.Column("template_name", sa.String(150), nullable=True),
        sa.Column("period", sa.String(10), nullable=False, index=True),
        sa.Column("anio", sa.String(4), nullable=True),
        sa.Column("total_records", sa.Integer, default=0),
        sa.Column("control_total", sa.Numeric(18, 2), default=0),
        sa.Column("status", sa.String(30), default="BORRADOR", index=True),
        sa.Column("signing_method", sa.String(20), nullable=True),
        sa.Column("is_locked", sa.Boolean, default=False),
        sa.Column("created_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime, nullable=True),
    )

    op.create_table(
        "report_details",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_header_id", UUID(as_uuid=True), sa.ForeignKey("report_headers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("line_number", sa.Integer, nullable=False),
        sa.Column("record_data", JSONB, nullable=False),
        sa.Column("validation_status", sa.String(30), default="PENDIENTE"),
    )

    op.create_table(
        "report_audit_log",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_id", UUID(as_uuid=True), nullable=False, index=True),
        sa.Column("action", sa.String(50), nullable=False),
        sa.Column("previous_status", sa.String(30), nullable=True),
        sa.Column("new_status", sa.String(30), nullable=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("user_name", sa.String(150), nullable=True),
        sa.Column("metadata", JSONB, nullable=True),
        sa.Column("ip_address", sa.String(50), nullable=True),
        sa.Column("created_at", sa.DateTime, server_default=sa.text("now()")),
    )


def downgrade():
    op.drop_table("report_audit_log")
    op.drop_table("report_details")
    op.drop_table("report_headers")
