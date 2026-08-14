"""create column_configs table

Revision ID: 003
Revises: 002_reports_homologation
Create Date: 2026-07-27
"""
from alembic import op
import sqlalchemy as sa

revision = "003_column_configs"
down_revision = "002_reports"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "column_configs",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("template_code", sa.String(100), unique=True, index=True),
        sa.Column("config_json", sa.Text, nullable=False, server_default="[]"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        ),
    )

    op.execute("""
        INSERT INTO column_configs (template_code, config_json, created_at, updated_at)
        VALUES (
            'CE_2025_00008',
            '[
                {
                    "field": "entidad",
                    "header_name": "Entidad",
                    "data_type": "string",
                    "width": 180,
                    "editable": true,
                    "required": true,
                    "default_value": "",
                    "validation": {"type": "required"},
                    "auto_format": null
                },
                {
                    "field": "tipo_aporte",
                    "header_name": "Tipo Aporte",
                    "data_type": "string",
                    "width": 160,
                    "editable": true,
                    "required": true,
                    "default_value": "1",
                    "validation": {"type": "enum", "params": {"allowed_values": ["1", "2", "3"]}, "message": "Solo se permite 1, 2 o 3"},
                    "auto_format": null
                },
                {
                    "field": "num_afiliados",
                    "header_name": "No. Afiliados",
                    "data_type": "integer",
                    "width": 140,
                    "editable": true,
                    "required": true,
                    "default_value": 0,
                    "validation": {"type": "numeric_range", "params": {"min": 0, "max": 999999, "decimals": 0}},
                    "auto_format": {"type": "pad_left", "char": "0", "length": 8}
                },
                {
                    "field": "aporte_total",
                    "header_name": "Aporte Total",
                    "data_type": "decimal",
                    "width": 160,
                    "editable": true,
                    "required": true,
                    "default_value": 0,
                    "validation": {"type": "numeric_range", "params": {"min": 0, "max": 999999999999, "decimals": 2}},
                    "auto_format": null
                },
                {
                    "field": "razon_social",
                    "header_name": "Razon Social",
                    "data_type": "string",
                    "width": 200,
                    "editable": true,
                    "required": true,
                    "default_value": "",
                    "validation": {"type": "text_length", "params": {"min": 2, "max": 100}},
                    "auto_format": {"type": "uppercase"}
                },
                {
                    "field": "nit",
                    "header_name": "NIT",
                    "data_type": "string",
                    "width": 140,
                    "editable": true,
                    "required": true,
                    "default_value": "",
                    "validation": {"type": "regex_pattern", "params": {"pattern": "^\\\\d{9}-\\\\d$"}, "message": "Formato: 123456789-0"},
                    "auto_format": null
                },
                {
                    "field": "fecha_aporte",
                    "header_name": "Fecha Aporte",
                    "data_type": "date",
                    "width": 140,
                    "editable": true,
                    "required": true,
                    "default_value": "",
                    "validation": {"type": "date", "params": {"format": "YYYY-MM-DD", "min": "2020-01-01", "max": "2030-12-31"}},
                    "auto_format": null
                },
                {
                    "field": "codigo_caja",
                    "header_name": "Codigo Caja",
                    "data_type": "string",
                    "width": 120,
                    "editable": true,
                    "required": true,
                    "default_value": "CCF023",
                    "validation": {"type": "text_length", "params": {"exact": 7, "pad_char": "0", "pad_side": "left"}},
                    "auto_format": {"type": "pad_left", "char": "0", "length": 7}
                }
            ]',
            NOW(),
            NOW()
        )
    """)


def downgrade():
    op.drop_table("column_configs")
