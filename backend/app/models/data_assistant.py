import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import String, Boolean, DateTime, Integer, ForeignKey, Text
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class DataConnection(Base):
    __tablename__ = "data_connections"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    connector_type: Mapped[str] = mapped_column(String(20), nullable=False)
    config: Mapped[dict] = mapped_column(JSONB, nullable=False, default={})
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | ok | error
    error_message: Mapped[Optional[str]] = mapped_column(Text)
    table_count: Mapped[Optional[int]] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False)
    tags: Mapped[list] = mapped_column(JSONB, default=list)
    row_count: Mapped[Optional[int]] = mapped_column(Integer)
    last_tested_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)

    schedules: Mapped[list["IngestionSchedule"]] = relationship("IngestionSchedule", back_populates="connection")
    events: Mapped[list["ConnectionEvent"]] = relationship("ConnectionEvent", back_populates="connection")


class ConnectionEvent(Base):
    __tablename__ = "connection_events"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    connection_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("data_connections.id", ondelete="SET NULL"))
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    action: Mapped[str] = mapped_column(String(30), nullable=False)  # created | updated | tested | deleted | duplicated | imported | test_all | monitor
    detail: Mapped[Optional[dict]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    connection: Mapped[Optional["DataConnection"]] = relationship("DataConnection", back_populates="events")


class IngestionSchedule(Base):
    __tablename__ = "ingestion_schedules"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    connection_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("data_connections.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    schedule_type: Mapped[str] = mapped_column(String(20), default="manual")  # manual | cron | webhook
    cron_expr: Mapped[Optional[str]] = mapped_column(String(100))
    webhook_token: Mapped[Optional[str]] = mapped_column(String(64))
    incremental: Mapped[bool] = mapped_column(Boolean, default=False)
    incremental_column: Mapped[Optional[str]] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_run_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    last_run_status: Mapped[Optional[str]] = mapped_column(String(20))
    last_run_error: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)

    connection: Mapped["DataConnection"] = relationship("DataConnection", back_populates="schedules")


class EtlPipeline(Base):
    __tablename__ = "etl_pipelines"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    nodes_config: Mapped[dict] = mapped_column(JSONB, nullable=False, default={})
    cache_table: Mapped[Optional[str]] = mapped_column(String(120))
    dlq_table: Mapped[Optional[str]] = mapped_column(String(120))
    last_run_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    last_run_status: Mapped[Optional[str]] = mapped_column(String(20))
    last_run_error: Mapped[Optional[str]] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)

    versions: Mapped[list["EtlPipelineVersion"]] = relationship(
        "EtlPipelineVersion", back_populates="pipeline", cascade="all, delete-orphan", passive_deletes=True
    )


class EtlPipelineVersion(Base):
    __tablename__ = "etl_pipeline_versions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    pipeline_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("etl_pipelines.id", ondelete="CASCADE"))
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    nodes_config: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    pipeline: Mapped["EtlPipeline"] = relationship("EtlPipeline", back_populates="versions")


class DataReport(Base):
    __tablename__ = "data_reports"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    pipeline_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("etl_pipelines.id", ondelete="CASCADE"))
    widgets: Mapped[dict] = mapped_column(JSONB, nullable=False, default={})
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)


class DataSource(Base):
    """Fuente de datos del catalogo: una consulta guardada sobre una Conexion, con sus campos
    detectados. Se crea una vez y se reutiliza en los reportes que la necesiten."""

    __tablename__ = "data_sources"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(150), nullable=False, unique=True)
    description: Mapped[Optional[str]] = mapped_column(Text)
    connection_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("data_connections.id", ondelete="RESTRICT"))
    query_sql: Mapped[str] = mapped_column(Text, nullable=False)
    fields: Mapped[Optional[list]] = mapped_column(JSONB)
    sample_rows: Mapped[Optional[int]] = mapped_column(Integer)
    last_checked_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    last_error: Mapped[Optional[str]] = mapped_column(Text)
    created_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)

    connection: Mapped["DataConnection"] = relationship("DataConnection")


class ReportDataSource(Base):
    """Consulta SQL ya guardada contra una Conexion, ligada a un report_code -- para que al
    seleccionar el periodo en el Wizard no haya que volver a escribir el SQL cada vez.
    sql_template admite los placeholders {anio}/{periodo}/{period} que se sustituyen al
    ejecutarla por el periodo real elegido (ej. period="2026-08" -> anio=2026, periodo=08)."""

    __tablename__ = "report_data_sources"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_code: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    connection_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("data_connections.id", ondelete="CASCADE"))
    data_source_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("data_sources.id", ondelete="RESTRICT"))
    label: Mapped[str] = mapped_column(String(100), nullable=False)
    source_type: Mapped[str] = mapped_column(String(50), nullable=False)
    sql_template: Mapped[Optional[str]] = mapped_column(Text)
    group_by: Mapped[Optional[list]] = mapped_column(JSONB)
    sum_fields: Mapped[Optional[list]] = mapped_column(JSONB)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)

    connection: Mapped["DataConnection"] = relationship("DataConnection")
    data_source: Mapped[Optional["DataSource"]] = relationship("DataSource")
