"""Catalogo de Fuentes de datos reutilizables (estilo Looker/Data Studio): Conexion ->
Fuente de datos (consulta guardada con sus campos) -> Reportes que la usan.

report_data_sources pasa a ser el vinculo reporte <-> fuente de datos; las consultas ya
escritas se migran como fuentes del catalogo.

Revision ID: 028_data_sources_catalog
Revises: 027_signatures_pdf_delivery
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "028_data_sources_catalog"
down_revision = "027_signatures_pdf_delivery"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "data_sources",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("name", sa.String(150), nullable=False, unique=True),
        sa.Column("description", sa.Text),
        sa.Column("connection_id", UUID(as_uuid=True), sa.ForeignKey("data_connections.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("query_sql", sa.Text, nullable=False),
        sa.Column("fields", JSONB),
        sa.Column("sample_rows", sa.Integer),
        sa.Column("last_checked_at", sa.DateTime),
        sa.Column("last_error", sa.Text),
        sa.Column("created_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime),
    )
    op.add_column("report_data_sources", sa.Column(
        "data_source_id", UUID(as_uuid=True), sa.ForeignKey("data_sources.id", ondelete="RESTRICT")))
    op.alter_column("report_data_sources", "connection_id", nullable=True)
    op.alter_column("report_data_sources", "sql_template", nullable=True)
    # Migra cada consulta existente a una fuente del catalogo y la vincula.
    op.execute("""
        WITH src AS (
            SELECT id, connection_id, sql_template,
                   label || CASE WHEN row_number() OVER (PARTITION BY label ORDER BY created_at) > 1
                                 THEN ' (' || report_code || ')' ELSE '' END AS name
            FROM report_data_sources WHERE sql_template IS NOT NULL AND connection_id IS NOT NULL
        ), ins AS (
            INSERT INTO data_sources (id, name, connection_id, query_sql)
            SELECT gen_random_uuid(), name, connection_id, sql_template FROM src
            RETURNING id, name
        )
        UPDATE report_data_sources r SET data_source_id = ins.id
        FROM src JOIN ins ON ins.name = src.name WHERE r.id = src.id
    """)


def downgrade():
    op.drop_column("report_data_sources", "data_source_id")
    op.drop_table("data_sources")
