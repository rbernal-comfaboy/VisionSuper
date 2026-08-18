"""Agrega xml_tag a regulatory_field_specs

Revision ID: 014_field_spec_xml_tag
Revises: 013_multi_source_staging
Create Date: 2026-08-18

field_name es un identificador legible (snake_case en espanol) usado en la app, pero no
coincide con la etiqueta XML oficial que espera la SSF en el anexo tecnico (ej.
TIP_IDENTIFICACION, COD_MUNICIPIO_DANE). xml_tag guarda ese nombre exacto para que el
generador/importador de XML pueda producir archivos con la estructura oficial.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "014_field_spec_xml_tag"
down_revision: Union[str, None] = "013_multi_source_staging"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("regulatory_field_specs", sa.Column("xml_tag", sa.String(length=100), nullable=True))


def downgrade() -> None:
    op.drop_column("regulatory_field_specs", "xml_tag")
