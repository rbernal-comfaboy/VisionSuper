"""Mapeo persistente de columnas de fuente -> campo regulatorio

Revision ID: 016_source_column_mapping
Revises: 015_field_source_priority
Create Date: 2026-08-19

Las fuentes reales (Genesys, contable, consultas SQL) casi nunca traen los nombres internos
exactos de RegulatoryFieldSpec.field_name (ej. traen "NIT" en vez de "numero_identificacion"),
y get_completeness/consolidate comparan por nombre exacto. Esta tabla guarda, una vez por
report_code + source_type, como se traduce cada columna de origen al campo real, para no
tener que remapear cada vez que se carga la misma fuente.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision: str = "016_source_column_mapping"
down_revision: Union[str, None] = "015_field_source_priority"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "source_column_mapping",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_code", sa.String(length=20), sa.ForeignKey("regulatory_report_structures.code"), nullable=False),
        sa.Column("source_type", sa.String(length=50), nullable=False),
        sa.Column("source_column", sa.String(length=150), nullable=False),
        sa.Column("field_name", sa.String(length=100), nullable=True),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.text("now()")),
        sa.UniqueConstraint("report_code", "source_type", "source_column", name="uq_source_column_mapping"),
    )
    op.create_index(
        "ix_source_column_mapping_report_source", "source_column_mapping", ["report_code", "source_type"]
    )


def downgrade() -> None:
    op.drop_index("ix_source_column_mapping_report_source", table_name="source_column_mapping")
    op.drop_table("source_column_mapping")
