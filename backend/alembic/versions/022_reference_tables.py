"""Metadata de tablas de referencia/dominio de la Circular 08 SSF (Eje 5 del plan de mejoras).

Revision ID: 022_reference_tables
Revises: 021_valid_approval_fix
Create Date: 2026-12-11

Hoy una "categoria" de master_homologations es solo un string libre (ej.
'TABLA_4_TIPO_IDENTIFICACION') sin contexto: no se sabe a que tabla numerada del anexo
tecnico corresponde, ni si es una lista de validez (source_code == target_code, como
DIVIPOLA) o una homologacion real que traduce un codigo a otro (como CIIU). Esta tabla
nueva guarda esa metadata por categoria, sin tocar master_homologations.

Tambien desactiva 'TIPO_DOC' (2 codigos: CC, NIT) -- confirmado huerfano: ningun
RegulatoryFieldSpec.domain_category la referencia, y los datos reales ya cargados en
staging_raw_records usan los codigos numericos de TABLA_4_TIPO_IDENTIFICACION (1, 7, 9, ...),
nunca 'CC'/'NIT'. Se desactiva (is_active=false), no se borra, para poder revertir si alguien
la necesitaba.
"""
from alembic import op
import sqlalchemy as sa

revision = "022_reference_tables"
down_revision = "021_valid_approval_fix"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "reference_tables",
        sa.Column("category", sa.String(100), primary_key=True),
        sa.Column("table_number", sa.String(20), nullable=True),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False, server_default="validacion"),
        sa.Column("anexo_report_code", sa.String(20), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )

    conn = op.get_bind()
    conn.execute(
        sa.text(
            "UPDATE master_homologations SET is_active = false WHERE category = 'TIPO_DOC'"
        )
    )

    # Metadata de las categorias que ya existen hoy, para que la pantalla no las muestre sin
    # contexto desde el primer momento. kind='homologacion' donde source_code != target_code
    # en al menos una fila (traduce), 'validacion' en el resto (solo exige que el codigo exista).
    seed = [
        ("TABLA_4_TIPO_IDENTIFICACION", "Tabla 4", "Tipo de Identificacion", "validacion", None),
        ("TABLA_5_SEXO", "Tabla 5", "Sexo", "validacion", None),
        ("TABLA_6_TIPO_AFILIADO", "Tabla 6", "Tipo de Afiliado", "validacion", None),
        ("TABLA_7_TIPO_CUOTA", "Tabla 7", "Tipo de Cuota", "validacion", None),
        ("TABLA_8_CATEGORIA", "Tabla 8", "Categoria", "validacion", None),
        ("TABLA_9_PARENTESCO", "Tabla 9", "Parentesco", "validacion", None),
        ("TABLA_15_SERVICIOS_PROGRAMAS", "Tabla 15", "Servicios y Programas", "validacion", None),
        ("TABLA_47_NIVEL_ESCOLARIDAD", "Tabla 47", "Nivel de Escolaridad", "validacion", None),
        ("TABLA_59_ESTADO_EMPRESA_APORTANTE", "Tabla 59", "Estado Empresa Aportante", "validacion", None),
        ("TABLA_63_PROGRESIVIDAD", "Tabla 63", "Progresividad", "validacion", None),
        ("TABLA_64_AREA_GEOGRAFICA", "Tabla 64", "Area Geografica", "validacion", None),
        ("TABLA_71_SI_NO", "Tabla 71", "Si/No", "validacion", None),
        ("TABLA_72_TIPO_APORTANTE", "Tabla 72", "Tipo de Aportante", "validacion", None),
        ("TABLA_86_PERTENENCIA_ETNICA", "Tabla 86", "Pertenencia Etnica", "validacion", None),
        ("TABLA_98_RANGO_EDAD_AJUSTADO", "Tabla 98", "Rango de Edad Ajustado", "validacion", "2-006A"),
        ("TABLA_105_ORIENTACION_SEXUAL", "Tabla 105", "Orientacion Sexual", "validacion", None),
        ("TABLA_114_MODALIDAD_PRESTACION_SERVICIOS_SOCIALES", "Tabla 114", "Modalidad Prestacion Servicios Sociales", "validacion", None),
        ("TABLA_1_TIPO_SECTOR", "Tabla 1", "Tipo de Sector", "validacion", None),
        ("CIIU", None, "Clasificacion Industrial Internacional Uniforme", "homologacion", None),
        ("DIVIPOLA", None, "Division Politico-Administrativa (codigo municipio)", "validacion", None),
        ("TIPO_DOC", None, "Tipo de Documento (desactivada: duplicaba Tabla 4 con otros codigos, sin uso)", "homologacion", None),
    ]
    for category, table_number, title, kind, anexo in seed:
        conn.execute(
            sa.text(
                "INSERT INTO reference_tables (category, table_number, title, kind, anexo_report_code, created_at) "
                "VALUES (:c, :n, :t, :k, :a, now()) ON CONFLICT (category) DO NOTHING"
            ),
            {"c": category, "n": table_number, "t": title, "k": kind, "a": anexo},
        )


def downgrade():
    op.drop_table("reference_tables")
    conn = op.get_bind()
    conn.execute(sa.text("UPDATE master_homologations SET is_active = true WHERE category = 'TIPO_DOC'"))
