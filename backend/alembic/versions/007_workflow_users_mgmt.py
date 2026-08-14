"""add workflow_definition_id to reports, module_permissions to roles

Revision ID: 007_workflow_users_mgmt
Revises: 006_report_history_tables
Create Date: 2026-07-27
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "007_workflow_users_mgmt"
down_revision = "006_report_history_tables"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "generated_report_repository",
        sa.Column("workflow_definition_id", UUID(as_uuid=True), sa.ForeignKey("workflow_definitions.id"), nullable=True),
    )
    op.add_column(
        "roles",
        sa.Column("module_permissions", JSONB, default={}),
    )


def downgrade():
    op.drop_column("roles", "module_permissions")
    op.drop_column("generated_report_repository", "workflow_definition_id")
