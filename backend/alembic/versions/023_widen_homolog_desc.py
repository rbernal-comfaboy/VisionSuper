"""Amplia master_homologations.description a TEXT (Eje 5): varchar(255) truncaba descripciones
largas de tablas de la Circular 08 con texto legal/explicativo extenso (ej. Tabla 100
Tipologia Derecho de Peticion).

Revision ID: 023_widen_homolog_desc
Revises: 022_reference_tables
Create Date: 2026-12-11
"""
from alembic import op
import sqlalchemy as sa

revision = "023_widen_homolog_desc"
down_revision = "022_reference_tables"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column("master_homologations", "description", type_=sa.Text(), existing_type=sa.String(255))


def downgrade():
    op.alter_column("master_homologations", "description", type_=sa.String(255), existing_type=sa.Text())
