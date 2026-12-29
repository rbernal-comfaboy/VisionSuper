"""Crea la plantilla de reporte 2-006A COBERTURAS en template_reports.

Revision ID: 020_template_report_2006a
Revises: 019_cobertura_2006a
Create Date: 2026-09-14

La migracion 019 cargo la estructura 2-006A en el catalogo regulatorio
(regulatory_report_structures), que es lo que alimenta la validacion. Pero la
pantalla "Plantillas de Reporte" lista template_reports, una tabla distinta
(registros operativos de captura/consolidacion). Esta migracion registra la
plantilla equivalente a las que ya existen creadas a mano (2-001A/2-002A/2-003A)
para que 2-006A aparezca en esa pantalla sin pasos manuales.
"""
from alembic import op

revision = "020_template_report_2006a"
down_revision = "019_cobertura_2006a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        INSERT INTO template_reports (code, name, description, version, periodicity, schema_json, is_active)
        SELECT '2-006A', 'Coberturas', 'Estructura 2-006A COBERTURAS (Circular SSF)', 1, 'MENSUAL',
               '{"source": "RegulatoryFieldSpec", "report_code": "2-006A"}', true
        WHERE NOT EXISTS (
            SELECT 1 FROM template_reports WHERE code = '2-006A'
        )
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DELETE FROM template_reports
        WHERE code = '2-006A' AND schema_json->>'report_code' = '2-006A'
        """
    )