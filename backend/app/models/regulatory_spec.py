import uuid
from datetime import datetime
from typing import Optional, List

from sqlalchemy import Numeric, String, Boolean, Integer, ForeignKey, DateTime, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class RegulatoryReportStructure(Base):
    """Catalogo de estructuras de reporte del anexo tecnico de la circular (ej. 2-001A EMPRESAS Y APORTANTES)."""

    __tablename__ = "regulatory_report_structures"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    chapter: Mapped[str] = mapped_column(String(10), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    fk_report_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    # Metadatos oficiales (migracion 026): salen del XSD (raiz, fila, version, contenido) y del
    # PDF del anexo tecnico (periodicidad, plazo, firmantes, formato de entrega).
    xml_root: Mapped[Optional[str]] = mapped_column(String(150))
    xml_row_tag: Mapped[Optional[str]] = mapped_column(String(150))
    schema_version: Mapped[Optional[str]] = mapped_column(String(20))
    xsd_content: Mapped[Optional[str]] = mapped_column(Text)
    periodicity: Mapped[Optional[str]] = mapped_column(String(20))
    deadline_rule: Mapped[Optional[dict]] = mapped_column(JSONB)
    signers: Mapped[Optional[list]] = mapped_column(JSONB)
    delivery_format: Mapped[Optional[str]] = mapped_column(String(10), default="XML")
    applies_to_ccf: Mapped[Optional[bool]] = mapped_column(Boolean, default=True)
    exception_note: Mapped[Optional[str]] = mapped_column(Text)
    metadata_reviewed: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)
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
    min_length: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    numeric_min: Mapped[Optional[float]] = mapped_column(Numeric, nullable=True)
    numeric_max: Mapped[Optional[float]] = mapped_column(Numeric, nullable=True)
    date_format: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    is_required: Mapped[bool] = mapped_column(Boolean, default=False)
    domain_category: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    fk_field_of_report_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text)

    report_structure: Mapped["RegulatoryReportStructure"] = relationship(
        "RegulatoryReportStructure", back_populates="fields"
    )


class RegulatoryMetadataProposal(Base):
    """Propuesta de metadatos extraida automaticamente del PDF del anexo tecnico (etiqueta,
    obligatoriedad, tabla de referencia, periodicidad, plazo, firmantes). El texto del PDF
    sale en columnas desordenadas, asi que nada se aplica al catalogo sin revision humana."""

    __tablename__ = "regulatory_metadata_proposals"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_code: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    field_name: Mapped[Optional[str]] = mapped_column(String(100))
    proposal: Mapped[dict] = mapped_column(JSONB, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="PENDIENTE")
    reviewed_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
