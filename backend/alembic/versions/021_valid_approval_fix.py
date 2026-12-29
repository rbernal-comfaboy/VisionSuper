"""Columnas de soporte para el plan de mejoras: validacion mas estricta, asignacion de
reportes y notificaciones internas.

Revision ID: 021_valid_approval_fix
Revises: 020_template_report_2006a
Create Date: 2026-12-11

- regulatory_field_specs: min_length (longitud minima), numeric_min/numeric_max (rango),
  date_format (formato esperado para FECHA). Todas opcionales -- un campo sin configurar
  simplemente no aplica esa regla (compatibilidad total con los datos ya cargados).
- generated_report_repository: assigned_to_id, para "a quien le toca" un reporte en
  revision/aprobacion (Eje 2 del plan de mejoras).
- notification_logs: user_id (a quien pertenece, cuando el destinatario es un usuario
  interno en vez de un correo/chat externo) e is_read, para la bandeja de notificaciones
  dentro de la app (no solo correo/telegram).
"""
from alembic import op
import sqlalchemy as sa

revision = "021_valid_approval_fix"
down_revision = "020_template_report_2006a"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("regulatory_field_specs", sa.Column("min_length", sa.Integer(), nullable=True))
    op.add_column("regulatory_field_specs", sa.Column("numeric_min", sa.Numeric(), nullable=True))
    op.add_column("regulatory_field_specs", sa.Column("numeric_max", sa.Numeric(), nullable=True))
    op.add_column("regulatory_field_specs", sa.Column("date_format", sa.String(20), nullable=True))

    op.add_column(
        "generated_report_repository",
        sa.Column("assigned_to_id", sa.dialects.postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
    )

    op.add_column("notification_logs", sa.Column("user_id", sa.dialects.postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("notification_logs", sa.Column("is_read", sa.Boolean(), nullable=False, server_default="false"))


def downgrade():
    op.drop_column("notification_logs", "is_read")
    op.drop_column("notification_logs", "user_id")
    op.drop_column("generated_report_repository", "assigned_to_id")
    op.drop_column("regulatory_field_specs", "date_format")
    op.drop_column("regulatory_field_specs", "numeric_max")
    op.drop_column("regulatory_field_specs", "numeric_min")
    op.drop_column("regulatory_field_specs", "min_length")
