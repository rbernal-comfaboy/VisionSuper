"""Prioridad de fuentes por campo para consolidacion multi-fuente

Revision ID: 015_field_source_priority
Revises: 014_field_spec_xml_tag
Create Date: 2026-08-18

Guarda, una sola vez por report_code, el orden de prioridad de source_type para cada campo
(ej. aporte_total_mensual siempre viene de CONTABLE, nunca de GENESYS_2001A) para no tener
que repetirlo a mano en cada llamada a /multi-source/consolidate.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision: str = "015_field_source_priority"
down_revision: Union[str, None] = "014_field_spec_xml_tag"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "field_source_priority",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_code", sa.String(length=20), sa.ForeignKey("regulatory_report_structures.code"), nullable=False),
        sa.Column("field_name", sa.String(length=100), nullable=False),
        sa.Column("priority_order", JSONB, nullable=False),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.text("now()")),
        sa.UniqueConstraint("report_code", "field_name", name="uq_field_source_priority_report_field"),
    )
    op.create_index(
        "ix_field_source_priority_report_code", "field_source_priority", ["report_code"]
    )


def downgrade() -> None:
    op.drop_index("ix_field_source_priority_report_code", table_name="field_source_priority")
    op.drop_table("field_source_priority")
