"""Metadatos oficiales de la Circular 2025-00008 por estructura (raiz XML, version de esquema,
XSD, periodicidad, plazo, firmantes, formato de entrega) y propuestas de metadatos extraidas
del PDF del anexo tecnico pendientes de revision humana.

Revision ID: 026_circular_structure_meta
Revises: 025_report_data_sources
Create Date: 2026-12-16
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "026_circular_structure_meta"
down_revision = "025_report_data_sources"
branch_labels = None
depends_on = None

COLS = [
    ("xml_root", sa.String(150)),
    ("xml_row_tag", sa.String(150)),
    ("schema_version", sa.String(20)),
    ("xsd_content", sa.Text()),
    ("periodicity", sa.String(20)),
    ("deadline_rule", postgresql.JSONB()),
    ("signers", postgresql.JSONB()),
    ("delivery_format", sa.String(10)),
    ("applies_to_ccf", sa.Boolean()),
    ("exception_note", sa.Text()),
    ("metadata_reviewed", sa.Boolean()),
]


def upgrade():
    for name, typ in COLS:
        op.add_column("regulatory_report_structures", sa.Column(name, typ, nullable=True))
    op.execute("UPDATE regulatory_report_structures SET delivery_format='XML', applies_to_ccf=true, metadata_reviewed=false")
    op.alter_column("regulatory_report_structures", "name", type_=sa.String(255))

    op.create_table(
        "regulatory_metadata_proposals",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_code", sa.String(20), nullable=False, index=True),
        sa.Column("field_name", sa.String(100)),
        sa.Column("proposal", postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="PENDIENTE"),
        sa.Column("reviewed_by_id", postgresql.UUID(as_uuid=True)),
        sa.Column("reviewed_at", sa.DateTime()),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )


def downgrade():
    op.drop_table("regulatory_metadata_proposals")
    for name, _ in COLS:
        op.drop_column("regulatory_report_structures", name)
