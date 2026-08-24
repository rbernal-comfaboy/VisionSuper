"""Indice de staging_raw_records por fuente, para paginar por keyset a gran volumen

Revision ID: 018_staging_source_index
Revises: 017_report_stats_config
Create Date: 2026-08-24

El indice existente (report_code, period) no cubre source_type, que es el filtro que
usan get_source_records/delete_source/el propio insert -- con volumenes grandes (~1M
filas) esas consultas terminaban escaneando de mas. Se agrega (report_code, period,
source_type, id) para que tanto el filtro por fuente como la paginacion por keyset
(id > :ultimo_id ORDER BY id LIMIT :n) usen indice.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "018_staging_source_index"
down_revision: Union[str, None] = "017_report_stats_config"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(
        "ix_staging_raw_records_source_keyset",
        "staging_raw_records",
        ["report_code", "period", "source_type", "id"],
    )


def downgrade() -> None:
    op.drop_index("ix_staging_raw_records_source_keyset", table_name="staging_raw_records")
