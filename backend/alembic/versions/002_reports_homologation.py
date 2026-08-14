"""Add reports repository and homologation tables

Revision ID: 002_reports
Revises: 001_initial
Create Date: 2026-07-24

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision: str = "002_reports"
down_revision: Union[str, None] = "001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "master_homologations",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("category", sa.String(50), index=True, nullable=False),
        sa.Column("source_code", sa.String(100), nullable=False),
        sa.Column("target_code", sa.String(100), nullable=False),
        sa.Column("description", sa.String(255), nullable=True),
        sa.Column("is_active", sa.Boolean, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime, nullable=True),
    )

    op.create_table(
        "generated_report_repository",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("template_report_id", UUID(as_uuid=True), sa.ForeignKey("template_reports.id"), nullable=False),
        sa.Column("period", sa.String(10), index=True, nullable=False),
        sa.Column("version", sa.Integer, server_default=sa.text("1")),
        sa.Column("status", sa.String(30), server_default="BORRADOR", index=True),
        sa.Column("is_locked", sa.Boolean, server_default=sa.text("false")),
        sa.Column("raw_payload_snapshot", JSONB, nullable=True),
        sa.Column("xml_generated_path", sa.Text, nullable=True),
        sa.Column("xml_signed_path", sa.Text, nullable=True),
        sa.Column("hash_sha256", sa.String(64), nullable=True),
        sa.Column("control_totals", JSONB, server_default="{}"),
        sa.Column("created_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("locked_by_admin_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime, server_default=sa.func.now()),
        sa.Column("reported_at", sa.DateTime, nullable=True),
        sa.Column("updated_at", sa.DateTime, nullable=True),
    )

    op.execute("""
        INSERT INTO master_homologations (category, source_code, target_code, description) VALUES
        ('CIIU', '0111', 'A0111', 'Cultivo de arroz'),
        ('CIIU', '0112', 'A0112', 'Cultivo de maiz'),
        ('DIVIPOLA', '11001', '11001', 'Barranquilla'),
        ('DIVIPOLA', '11002', '11002', 'Barbosa'),
        ('TIPO_DOC', 'CC', '11', 'Cedula de Ciudadania'),
        ('TIPO_DOC', 'NIT', '31', 'Nit')
    """)


def downgrade() -> None:
    op.drop_table("generated_report_repository")
    op.drop_table("master_homologations")
