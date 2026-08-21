"""Configuracion de estadisticas en vivo por reporte (columnas a sumar)

Revision ID: 017_report_stats_config
Revises: 016_source_column_mapping
Create Date: 2026-08-20

Guarda, una vez por report_code, que columnas numericas se quieren ver sumadas en el panel
de estadisticas en vivo (Wizard Paso 3/4 y Consolidacion), para no tener que re-elegirlas
cada vez que se abre el reporte -- mismo patron que field_source_priority.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision: str = "017_report_stats_config"
down_revision: Union[str, None] = "016_source_column_mapping"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "report_stats_config",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_code", sa.String(length=20), sa.ForeignKey("regulatory_report_structures.code"), nullable=False, unique=True),
        sa.Column("sum_fields", JSONB, nullable=False, server_default="[]"),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.text("now()")),
    )


def downgrade() -> None:
    op.drop_table("report_stats_config")
