import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import String, Boolean, Integer, ForeignKey, DateTime, Text
from sqlalchemy.dialects.postgresql import UUID, JSONB
import json
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class MasterHomologation(Base):
    __tablename__ = "master_homologations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    category: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    source_code: Mapped[str] = mapped_column(String(100), nullable=False)
    target_code: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)


class GeneratedReportRepository(Base):
    __tablename__ = "generated_report_repository"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    template_report_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("template_reports.id"))
    period: Mapped[str] = mapped_column(String(10), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(30), default="BORRADOR", index=True)
    is_locked: Mapped[bool] = mapped_column(Boolean, default=False)

    raw_payload_snapshot: Mapped[dict] = mapped_column(JSONB, nullable=True)
    xml_generated_path: Mapped[Optional[str]] = mapped_column(Text)
    xml_signed_path: Mapped[Optional[str]] = mapped_column(Text)
    hash_sha256: Mapped[Optional[str]] = mapped_column(String(64))

    signing_method: Mapped[Optional[str]] = mapped_column(String(20))
    xml_generated_content: Mapped[Optional[str]] = mapped_column(Text)
    xml_signed_content: Mapped[Optional[str]] = mapped_column(Text)
    original_hash: Mapped[Optional[str]] = mapped_column(String(64))
    signature_hash: Mapped[Optional[str]] = mapped_column(String(64))
    certificate_info: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    gse_timestamp: Mapped[Optional[str]] = mapped_column(String(50))
    gse_transaction_id: Mapped[Optional[str]] = mapped_column(String(64))

    control_totals: Mapped[dict] = mapped_column(JSONB, default={})

    workflow_definition_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("workflow_definitions.id"))
    created_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    locked_by_admin_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    reported_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)

    template_report: Mapped["TemplateReport"] = relationship("TemplateReport")
    created_by: Mapped["User"] = relationship("User", foreign_keys=[created_by_id])
    locked_by_admin: Mapped[Optional["User"]] = relationship("User", foreign_keys=[locked_by_admin_id])
