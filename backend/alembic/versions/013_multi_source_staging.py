"""Multi-source staging: staging_data, staging_raw_records, staging_consolidated

Revision ID: 013_multi_source_staging
Revises: 012_regulatory_catalog
Create Date: 2026-08-18

Estas tres tablas eran referenciadas por SQL crudo en ingestion.py, aggregation_service.py
y accounting_reconciliation_service.py pero nunca fueron creadas por ninguna migracion
(cualquier llamado real a esos endpoints habria fallado con "relation does not exist").
Se crean aqui con un diseno JSONB consistente, como base del caso especial de ingesta
multi-fuente con cruce referencial (empresas -> afiliados -> afiliados a cargo).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision: str = "013_multi_source_staging"
down_revision: Union[str, None] = "012_regulatory_catalog"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "staging_data",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_id", UUID(as_uuid=True), sa.ForeignKey("generated_report_repository.id", ondelete="CASCADE"), nullable=False),
        sa.Column("row_index", sa.Integer(), nullable=False),
        sa.Column("raw_data", JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=True, onupdate=sa.func.now()),
        sa.UniqueConstraint("report_id", "row_index", name="uq_staging_data_report_row"),
    )

    op.create_table(
        "staging_raw_records",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_code", sa.String(20), nullable=False, index=True),
        sa.Column("period", sa.String(10), nullable=False, index=True),
        sa.Column("source_type", sa.String(50), nullable=False),
        sa.Column("source_label", sa.String(150), nullable=True),
        sa.Column("record_data", JSONB(), nullable=False),
        sa.Column("created_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index(
        "ix_staging_raw_records_report_period",
        "staging_raw_records",
        ["report_code", "period"],
    )

    op.create_table(
        "staging_consolidated",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_code", sa.String(20), nullable=False, index=True),
        sa.Column("period", sa.String(10), nullable=False, index=True),
        sa.Column("data_payload", JSONB(), nullable=False),
        sa.Column("is_valid", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("validation_errors", JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=True, onupdate=sa.func.now()),
    )
    op.create_index(
        "ix_staging_consolidated_report_period",
        "staging_consolidated",
        ["report_code", "period"],
    )


def downgrade() -> None:
    op.drop_table("staging_consolidated")
    op.drop_table("staging_raw_records")
    op.drop_table("staging_data")
