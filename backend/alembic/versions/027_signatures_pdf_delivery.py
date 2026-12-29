"""Firma por cada responsable que exige la Circular (Director, Revisor Fiscal, Contador,
Representante Legal), entregas en PDF y roles de firmante.

Revision ID: 027_signatures_pdf_delivery
Revises: 026_circular_structure_meta
Create Date: 2026-12-16
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "027_signatures_pdf_delivery"
down_revision = "026_circular_structure_meta"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "report_signatures",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_id", postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("generated_report_repository.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("signer_role", sa.String(50), nullable=False),
        sa.Column("signer_title", sa.String(100), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("user_name", sa.String(150)),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("signed_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.add_column("generated_report_repository", sa.Column("pdf_content", sa.LargeBinary()))
    op.add_column("generated_report_repository", sa.Column("pdf_filename", sa.String(255)))
    op.execute("""
        INSERT INTO roles (id, name, description, permissions, created_at)
        SELECT uuid_generate_v4(), r.name, r.descr, '{}'::jsonb, now()
        FROM (VALUES ('REVISOR_FISCAL', 'Revisor Fiscal: firma las estructuras que la Circular le exige'),
                     ('CONTADOR', 'Contador: firma las estructuras financieras que la Circular le exige'),
                     ('REPRESENTANTE_LEGAL', 'Representante Legal: firma las estructuras que la Circular le exige'))
             AS r(name, descr)
        WHERE NOT EXISTS (SELECT 1 FROM roles x WHERE x.name = r.name)
    """)


def downgrade():
    op.drop_column("generated_report_repository", "pdf_filename")
    op.drop_column("generated_report_repository", "pdf_content")
    op.drop_table("report_signatures")
