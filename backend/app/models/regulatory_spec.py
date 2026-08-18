import uuid
from datetime import datetime
from typing import Optional, List

from sqlalchemy import String, Boolean, Integer, ForeignKey, DateTime, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class RegulatoryReportStructure(Base):
    """Catalogo de estructuras de reporte del anexo tecnico de la circular (ej. 2-001A EMPRESAS Y APORTANTES)."""

    __tablename__ = "regulatory_report_structures"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    chapter: Mapped[str] = mapped_column(String(10), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    fk_report_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)

    # Sin ondelete="CASCADE" a nivel de BD en la migracion 012 (a diferencia de
    # EtlPipeline.versions), asi que aqui NO se usa passive_deletes=True: el ORM debe borrar
    # los campos activamente antes que la estructura, o Postgres rechazaria el DELETE por la FK.
    fields: Mapped[List["RegulatoryFieldSpec"]] = relationship(
        "RegulatoryFieldSpec", back_populates="report_structure", order_by="RegulatoryFieldSpec.order_index",
        cascade="all, delete-orphan",
    )


class RegulatoryFieldSpec(Base):
    """Especificacion de un campo dentro de una estructura de reporte: tipo, longitud, obligatoriedad y tabla de dominio."""

    __tablename__ = "regulatory_field_specs"
    __table_args__ = (UniqueConstraint("report_code", "field_name", name="uq_field_report_field"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_code: Mapped[str] = mapped_column(
        String(20), ForeignKey("regulatory_report_structures.code"), nullable=False, index=True
    )
    field_name: Mapped[str] = mapped_column(String(100), nullable=False)
    field_label: Mapped[str] = mapped_column(String(255), nullable=False)
    xml_tag: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    data_type: Mapped[str] = mapped_column(String(20), nullable=False)
    max_length: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    is_required: Mapped[bool] = mapped_column(Boolean, default=False)
    domain_category: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    fk_field_of_report_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text)

    report_structure: Mapped["RegulatoryReportStructure"] = relationship(
        "RegulatoryReportStructure", back_populates="fields"
    )
