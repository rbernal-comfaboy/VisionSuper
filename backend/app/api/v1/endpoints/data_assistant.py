import logging
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, desc, func, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.models.data_assistant import (
    DataConnection,
    ConnectionEvent,
    IngestionSchedule,
    EtlPipeline,
    EtlPipelineVersion,
    DataReport,
)
from app.schemas.data_assistant import (
    ConnectionCreate,
    ConnectionUpdate,
    ConnectionResponse,
    ConnectionListResponse,
    ConnectionTestPayload,
    ConnectionTestResult,
    SourceTestPayload,
    ConnectionTestAllResult,
    DatabaseListResult,
    BatchDeletePayload,
    DuplicatePayload,
    ImportPayload,
    ImportResult,
    AuditEventResponse,
    ConnectionTestAllResult,
    ConnectionTestAllItem,
    ScheduleCreate,
    ScheduleUpdate,
    ScheduleResponse,
    ScheduleRunResult,
    EtlPipelineCreate,
    EtlPipelineUpdate,
    EtlPipelineResponse,
    EtlRunResult,
    EtlVersionResponse,
    ReportCreate,
    ReportUpdate,
    ReportResponse,
    TableInfo,
    TablePreview,
)
from app.services import connector_service, ingestion_service, etl_engine, report_service
from app.services.duckdb_service import duckdb_service
from app.services.auth_service import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/data-assistant", tags=["Asistente de Datos"])

MASK = "••••••••"
SECRET_KEYS = ("password", "api_token", "secret", "client_secret", "api_key")


def _redact(value):
    return MASK


def _redact_config(config: dict) -> dict:
    result = {}
    for k, v in (config or {}).items():
        if any(secret in k.lower() for secret in SECRET_KEYS):
            result[k] = MASK if v not in (None, "") else v
        elif k == "headers" and isinstance(v, dict):
            result[k] = {hk: (_redact(hv) if hk.lower() in ("authorization", "x-api-key", "token", "apikey") else hv) for hk, hv in v.items()}
        else:
            result[k] = v
    return result


def _has_masked_secrets(config: dict) -> bool:
    for k, v in (config or {}).items():
        if any(secret in k.lower() for secret in SECRET_KEYS) and v == MASK:
            return True
    return False


def _serialize_connection(c: DataConnection):
    payload = ConnectionResponse.model_validate(c)
    payload.config = _redact_config(c.config)
    return payload


def _serialize_schedule(s: IngestionSchedule):
    return ScheduleResponse.model_validate(s)


async def _audit(db: AsyncSession, action: str, conn_id: uuid.UUID | None = None, user: User | None = None, detail: dict | None = None):
    event = ConnectionEvent(connection_id=conn_id, user_id=user.id if user else None, action=action, detail=detail)
    db.add(event)


async def get_current_admin(user: User = Depends(get_current_user)):
    if user.role is None or user.role.name != "ADMIN":
        raise HTTPException(403, "Solo un Administrador puede realizar esta accion")
    return user


# ---------------- CONNECTIONS ----------------


SOURCE_CONNECTOR_TYPES = {"url", "sheets", "rest", "salesforce"}


def _is_source_connection(conn: DataConnection) -> bool:
    cfg = conn.config or {}
    has_table = bool(cfg.get("table"))
    has_sql = bool(cfg.get("sql"))
    return conn.connector_type in SOURCE_CONNECTOR_TYPES or has_table or has_sql


@router.get("/connections", response_model=ConnectionListResponse)
async def list_connections(
    search: str | None = None,
    connector_type: str | None = None,
    status: str | None = None,
    favorite: bool | None = None,
    only_sources: bool = False,
    page: int = 1,
    page_size: int = 50,
    sort: str = "name",
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = select(DataConnection).where(DataConnection.deleted_at.is_(None))
    if search:
        q = q.where(DataConnection.name.ilike(f"%{search}%"))
    if connector_type:
        q = q.where(DataConnection.connector_type == connector_type)
    if status:
        q = q.where(DataConnection.status == status)
    if favorite:
        q = q.where(DataConnection.is_favorite.is_(True))
    if only_sources:
        q = q.where(
            or_(
                DataConnection.connector_type.in_(SOURCE_CONNECTOR_TYPES),
                DataConnection.config["table"].astext.is_not(None),
                DataConnection.config["sql"].astext.is_not(None),
                DataConnection.config["table"].astext != "",
                DataConnection.config["sql"].astext != "",
            )
        )
    total = (await db.execute(select(func.count()).select_from(q.subquery()))).scalar()
    sort_col = {
        "name": DataConnection.name,
        "created_at": DataConnection.created_at,
        "last_tested_at": DataConnection.last_tested_at,
    }.get(sort, DataConnection.name)
    order = desc(sort_col) if sort in ("created_at", "last_tested_at") else sort_col.asc()
    q = q.order_by(DataConnection.is_favorite.desc(), order)
    result = await db.execute(q.offset((page - 1) * page_size).limit(page_size))
    items = [_serialize_connection(c) for c in result.scalars().all()]
    return ConnectionListResponse(items=items, total=total)


@router.post("/connections", response_model=ConnectionResponse)
async def create_connection(
    payload: ConnectionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if _has_masked_secrets(payload.config):
        raise HTTPException(400, "Debe ingresar las credenciales (password/token)")
    conn = DataConnection(
        name=payload.name,
        connector_type=payload.connector_type,
        config=payload.config or {},
        status="pending",
        is_favorite=payload.is_favorite,
        tags=payload.tags or [],
    )
    db.add(conn)
    await db.commit()
    await db.refresh(conn)
    await _audit(db, "created", conn.id, user, {"name": conn.name, "connector_type": conn.connector_type})
    await db.commit()
    return _serialize_connection(conn)


@router.put("/connections/{conn_id}", response_model=ConnectionResponse)
async def update_connection(
    conn_id: uuid.UUID,
    payload: ConnectionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conn = await db.get(DataConnection, conn_id)
    if not conn or conn.deleted_at:
        raise HTTPException(404, "Conexion no encontrada")
    if payload.name is not None:
        conn.name = payload.name
    if payload.config is not None:
        merged = dict(conn.config or {})
        for k, v in payload.config.items():
            if any(secret in k.lower() for secret in SECRET_KEYS) and v == MASK:
                continue
            merged[k] = v
        conn.config = merged
    if payload.is_active is not None:
        conn.is_active = payload.is_active
    if payload.is_favorite is not None:
        conn.is_favorite = payload.is_favorite
    if payload.tags is not None:
        conn.tags = payload.tags
    await db.commit()
    await db.refresh(conn)
    await _audit(db, "updated", conn.id, user, {"name": conn.name})
    await db.commit()
    return _serialize_connection(conn)


@router.delete("/connections/{conn_id}")
async def delete_connection(
    conn_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_admin),
):
    conn = await db.get(DataConnection, conn_id)
    if not conn or conn.deleted_at:
        raise HTTPException(404, "Conexion no encontrada")
    conn.deleted_at = datetime.utcnow()
    await _audit(db, "deleted", conn.id, user, {"name": conn.name})
    await db.commit()
    return {"ok": True}


@router.post("/connections/batch-delete")
async def batch_delete_connections(
    payload: BatchDeletePayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_admin),
):
    deleted = 0
    for conn_id in payload.ids:
        conn = await db.get(DataConnection, conn_id)
        if conn and not conn.deleted_at:
            conn.deleted_at = datetime.utcnow()
            await _audit(db, "deleted", conn.id, user, {"name": conn.name})
            deleted += 1
    await db.commit()
    return {"ok": True, "deleted": deleted}


@router.post("/connections/{conn_id}/duplicate", response_model=ConnectionResponse)
async def duplicate_connection(
    conn_id: uuid.UUID,
    payload: DuplicatePayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conn = await db.get(DataConnection, conn_id)
    if not conn or conn.deleted_at:
        raise HTTPException(404, "Conexion no encontrada")
    new_conn = DataConnection(
        name=payload.name or f"{conn.name} (copia)",
        connector_type=conn.connector_type,
        config=dict(conn.config or {}),
        status="pending",
        tags=conn.tags or [],
    )
    db.add(new_conn)
    await db.commit()
    await db.refresh(new_conn)
    await _audit(db, "duplicated", new_conn.id, user, {"source_id": str(conn.id)})
    await db.commit()
    return _serialize_connection(new_conn)


@router.post("/connections/test-config", response_model=ConnectionTestResult)
async def test_connection_config(
    payload: ConnectionTestPayload,
    _: User = Depends(get_current_user),
):
    ok, message, tables, preview, columns, row_count = await connector_service.validate_connection(
        payload.connector_type, payload.config, payload.config.get("table")
    )
    return ConnectionTestResult(ok=ok, message=message, tables=tables, preview_rows=preview, columns=columns, row_count=row_count)


@router.post("/connections/{conn_id}/test-source", response_model=ConnectionTestResult)
async def test_connection_source(
    conn_id: uuid.UUID,
    payload: SourceTestPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conn = await db.get(DataConnection, conn_id)
    if not conn or conn.deleted_at:
        raise HTTPException(404, "Conexion no encontrada")
    target_config = dict(conn.config or {})
    if payload.table:
        target_config["table"] = payload.table
        target_config.pop("sql", None)
    if payload.sql:
        target_config["sql"] = payload.sql
        target_config.pop("table", None)
    ok, message, tables, preview, columns, row_count = await connector_service.validate_connection(
        conn.connector_type, target_config, payload.table
    )
    return ConnectionTestResult(ok=ok, message=message, tables=tables, preview_rows=preview, columns=columns, row_count=row_count)


@router.post("/connections/{conn_id}/test", response_model=ConnectionTestResult)
async def test_connection(
    conn_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conn = await db.get(DataConnection, conn_id)
    if not conn or conn.deleted_at:
        raise HTTPException(404, "Conexion no encontrada")
    ok, message, tables, preview, columns, row_count = await connector_service.validate_connection(
        conn.connector_type, conn.config, conn.config.get("table")
    )
    conn.status = "ok" if ok else "error"
    conn.error_message = None if ok else message
    conn.table_count = len(tables) if ok and tables else None
    conn.row_count = row_count if ok else None
    conn.last_tested_at = datetime.utcnow()
    await _audit(db, "tested", conn.id, user, {"ok": ok, "message": message})
    await db.commit()
    return ConnectionTestResult(ok=ok, message=message, tables=tables, preview_rows=preview, columns=columns, row_count=row_count)


@router.post("/connections/test-all", response_model=ConnectionTestAllResult)
async def test_all_connections(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    result_rows = await db.execute(select(DataConnection).where(DataConnection.deleted_at.is_(None)))
    conns = result_rows.scalars().all()
    results = []
    ok_all = True
    for conn in conns:
        try:
            ok, message, tables, preview, columns, row_count = await connector_service.validate_connection(
                conn.connector_type, conn.config, conn.config.get("table")
            )
            conn.status = "ok" if ok else "error"
            conn.error_message = None if ok else message
            conn.table_count = len(tables) if ok and tables else None
            conn.row_count = row_count if ok else None
            conn.last_tested_at = datetime.utcnow()
            results.append(ConnectionTestAllItem(id=conn.id, name=conn.name, ok=ok, message=message, table_count=conn.table_count))
            if not ok:
                ok_all = False
        except Exception as e:
            conn.status = "error"
            conn.error_message = str(e)
            results.append(ConnectionTestAllItem(id=conn.id, name=conn.name, ok=False, message=str(e)))
            ok_all = False
    await _audit(db, "test_all", None, user, {"checked": len(conns), "ok": sum(1 for r in results if r.ok)})
    await db.commit()
    return ConnectionTestAllResult(ok=ok_all, checked=len(conns), results=results)


@router.post("/connections/databases", response_model=DatabaseListResult)
async def list_connection_databases(
    payload: ConnectionTestPayload,
    _: User = Depends(get_current_user),
):
    ok, message, databases = await connector_service.list_databases(payload.connector_type, payload.config)
    return DatabaseListResult(ok=ok, message=message, databases=databases)


@router.post("/connections/import", response_model=ImportResult)
async def import_connections(
    payload: ImportPayload,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_admin),
):
    created = 0
    errors = []
    for item in payload.connections:
        try:
            name = item.get("name")
            ctype = item.get("connector_type")
            config = item.get("config") or {}
            if not name or not ctype:
                errors.append(f"{name or '?'}: falta nombre o tipo")
                continue
            if _has_masked_secrets(config):
                errors.append(f"{name}: credenciales incompletas, se omitio")
                continue
            db.add(DataConnection(name=name, connector_type=ctype, config=config, status="pending", tags=item.get("tags") or []))
            created += 1
        except Exception as e:
            errors.append(f"{item.get('name', '?')}: {e}")
    await db.commit()
    await _audit(db, "imported", None, user, {"created": created, "errors": len(errors)})
    await db.commit()
    return ImportResult(ok=errors == [], created=created, errors=errors)


@router.get("/connections/export", response_model=list[ConnectionResponse])
async def export_connections(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(select(DataConnection).where(DataConnection.deleted_at.is_(None)))
    return [_serialize_connection(c) for c in result.scalars().all()]


@router.get("/connections/audit", response_model=list[AuditEventResponse])
async def list_connection_audit(
    limit: int = 50,
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(
        select(ConnectionEvent).order_by(desc(ConnectionEvent.created_at)).offset(offset).limit(limit)
    )
    return [AuditEventResponse.model_validate(e) for e in result.scalars().all()]


# ---------------- SCHEDULES ----------------


@router.get("/schedules", response_model=list[ScheduleResponse])
async def list_schedules(
    connection_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = select(IngestionSchedule).options(selectinload(IngestionSchedule.connection))
    if connection_id:
        q = q.where(IngestionSchedule.connection_id == connection_id)
    result = await db.execute(q.order_by(IngestionSchedule.created_at))
    return [_serialize_schedule(s) for s in result.scalars().all()]


@router.post("/schedules", response_model=ScheduleResponse)
async def create_schedule(
    payload: ScheduleCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    conn = await db.get(DataConnection, payload.connection_id)
    if not conn:
        raise HTTPException(404, "Conexion no encontrada")
    token = None
    if payload.schedule_type == "webhook":
        token = uuid.uuid4().hex[:24]
    schedule = IngestionSchedule(
        connection_id=payload.connection_id,
        name=payload.name,
        schedule_type=payload.schedule_type,
        cron_expr=payload.cron_expr,
        webhook_token=token,
        incremental=payload.incremental,
        incremental_column=payload.incremental_column,
        is_active=payload.is_active,
    )
    db.add(schedule)
    await db.commit()
    await db.refresh(schedule)
    return _serialize_schedule(schedule)


@router.put("/schedules/{schedule_id}", response_model=ScheduleResponse)
async def update_schedule(
    schedule_id: uuid.UUID,
    payload: ScheduleUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    schedule = await db.get(IngestionSchedule, schedule_id)
    if not schedule:
        raise HTTPException(404, "Regla no encontrada")
    for field in ("name", "schedule_type", "cron_expr", "incremental", "incremental_column", "is_active"):
        value = getattr(payload, field, None)
        if value is not None:
            setattr(schedule, field, value)
    await db.commit()
    await db.refresh(schedule)
    return _serialize_schedule(schedule)


@router.delete("/schedules/{schedule_id}")
async def delete_schedule(
    schedule_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    schedule = await db.get(IngestionSchedule, schedule_id)
    if not schedule:
        raise HTTPException(404, "Regla no encontrada")
    await db.delete(schedule)
    await db.commit()
    return {"ok": True}


@router.post("/schedules/{schedule_id}/run", response_model=ScheduleRunResult)
async def run_schedule_now(
    schedule_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    schedule = await db.get(IngestionSchedule, schedule_id)
    if not schedule:
        raise HTTPException(404, "Regla no encontrada")
    conn = await db.get(DataConnection, schedule.connection_id)
    if not conn:
        raise HTTPException(404, "Conexion no encontrada")
    from datetime import datetime
    try:
        result = await ingestion_service.run_ingestion(
            conn, schedule, incremental=schedule.incremental, incremental_column=schedule.incremental_column
        )
        schedule.last_run_at = datetime.utcnow()
        schedule.last_run_status = "success" if result.get("ok") else "error"
        schedule.last_run_error = None if result.get("ok") else result.get("message")
        await db.commit()
        return ScheduleRunResult(**result)
    except Exception as e:
        logger.exception("run_schedule_now failed")
        schedule.last_run_at = datetime.utcnow()
        schedule.last_run_status = "error"
        schedule.last_run_error = str(e)
        await db.commit()
        return ScheduleRunResult(ok=False, message=str(e))


@router.post("/schedules/{schedule_id}/regenerate-token", response_model=ScheduleResponse)
async def regenerate_webhook_token(
    schedule_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    schedule = await db.get(IngestionSchedule, schedule_id)
    if not schedule:
        raise HTTPException(404, "Regla no encontrada")
    schedule.webhook_token = uuid.uuid4().hex[:24]
    await db.commit()
    await db.refresh(schedule)
    return _serialize_schedule(schedule)


# ---------------- DUCKDB ----------------


@router.get("/tables", response_model=list[TableInfo])
async def list_tables(_: User = Depends(get_current_user)):
    return [TableInfo(**t) for t in duckdb_service.list_tables()]


@router.get("/tables/{table_name}/preview", response_model=TablePreview)
async def preview_table(table_name: str, limit: int = 100, _: User = Depends(get_current_user)):
    result = duckdb_service.preview(table_name, limit)
    return TablePreview(**result)


# ---------------- ETL PIPELINES ----------------


@router.get("/pipelines", response_model=list[EtlPipelineResponse])
async def list_pipelines(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(select(EtlPipeline).order_by(EtlPipeline.created_at))
    return [EtlPipelineResponse.model_validate(p) for p in result.scalars().all()]


@router.post("/pipelines", response_model=EtlPipelineResponse)
async def create_pipeline(
    payload: EtlPipelineCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    pipeline = EtlPipeline(name=payload.name, nodes_config=payload.nodes_config or {}, version=1)
    db.add(pipeline)
    await db.commit()
    await db.refresh(pipeline)
    return EtlPipelineResponse.model_validate(pipeline)


@router.put("/pipelines/{pipeline_id}", response_model=EtlPipelineResponse)
async def update_pipeline(
    pipeline_id: uuid.UUID,
    payload: EtlPipelineUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    pipeline = await db.get(EtlPipeline, pipeline_id)
    if not pipeline:
        raise HTTPException(404, "Pipeline no encontrado")
    if payload.name is not None:
        pipeline.name = payload.name
    if payload.nodes_config is not None:
        pipeline.nodes_config = payload.nodes_config
    await db.commit()
    await db.refresh(pipeline)
    return EtlPipelineResponse.model_validate(pipeline)


@router.delete("/pipelines/{pipeline_id}")
async def delete_pipeline(
    pipeline_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    pipeline = await db.get(EtlPipeline, pipeline_id)
    if not pipeline:
        raise HTTPException(404, "Pipeline no encontrado")
    await db.delete(pipeline)
    await db.commit()
    return {"ok": True}


@router.post("/pipelines/{pipeline_id}/run", response_model=EtlRunResult)
async def run_pipeline(
    pipeline_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    pipeline = await db.get(EtlPipeline, pipeline_id)
    if not pipeline:
        raise HTTPException(404, "Pipeline no encontrado")
    result = etl_engine.run_pipeline(pipeline)
    from datetime import datetime
    pipeline.last_run_at = datetime.utcnow()
    pipeline.last_run_status = "success" if result.get("ok") else "error"
    pipeline.last_run_error = None if result.get("ok") else result.get("message")
    if result.get("ok"):
        pipeline.cache_table = result["cache_table"]
        pipeline.dlq_table = result.get("dlq_table")
        pipeline.version += 1
        version = EtlPipelineVersion(
            pipeline_id=pipeline.id,
            version=pipeline.version,
            nodes_config=pipeline.nodes_config,
        )
        db.add(version)
    await db.commit()
    return EtlRunResult(**result)


@router.get("/pipelines/{pipeline_id}/versions", response_model=list[EtlVersionResponse])
async def list_pipeline_versions(
    pipeline_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(
        select(EtlPipelineVersion)
        .where(EtlPipelineVersion.pipeline_id == pipeline_id)
        .order_by(desc(EtlPipelineVersion.version))
    )
    return [EtlVersionResponse.model_validate(v) for v in result.scalars().all()]


@router.post("/pipelines/{pipeline_id}/restore/{version_id}", response_model=EtlPipelineResponse)
async def restore_pipeline_version(
    pipeline_id: uuid.UUID,
    version_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    version = await db.get(EtlPipelineVersion, version_id)
    if not version or version.pipeline_id != pipeline_id:
        raise HTTPException(404, "Version no encontrada")
    pipeline = await db.get(EtlPipeline, pipeline_id)
    pipeline.nodes_config = version.nodes_config
    pipeline.version += 1
    new_version = EtlPipelineVersion(
        pipeline_id=pipeline.id,
        version=pipeline.version,
        nodes_config=pipeline.nodes_config,
    )
    db.add(new_version)
    await db.commit()
    await db.refresh(pipeline)
    return EtlPipelineResponse.model_validate(pipeline)


# ---------------- REPORTS ----------------


@router.get("/reports", response_model=list[ReportResponse])
async def list_reports(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(select(DataReport).order_by(DataReport.created_at))
    return [ReportResponse.model_validate(r) for r in result.scalars().all()]


@router.post("/reports", response_model=ReportResponse)
async def create_report(
    payload: ReportCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    report = DataReport(name=payload.name, pipeline_id=payload.pipeline_id, widgets=payload.widgets or {})
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return ReportResponse.model_validate(report)


@router.put("/reports/{report_id}", response_model=ReportResponse)
async def update_report(
    report_id: uuid.UUID,
    payload: ReportUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    report = await db.get(DataReport, report_id)
    if not report:
        raise HTTPException(404, "Reporte no encontrado")
    if payload.name is not None:
        report.name = payload.name
    if payload.widgets is not None:
        report.widgets = payload.widgets
    await db.commit()
    await db.refresh(report)
    return ReportResponse.model_validate(report)


@router.delete("/reports/{report_id}")
async def delete_report(
    report_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    report = await db.get(DataReport, report_id)
    if not report:
        raise HTTPException(404, "Reporte no encontrado")
    await db.delete(report)
    await db.commit()
    return {"ok": True}


@router.post("/reports/{report_id}/query")
async def query_report_widget(
    report_id: uuid.UUID,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    report = await db.get(DataReport, report_id)
    if not report:
        raise HTTPException(404, "Reporte no encontrado")
    pipeline = await db.get(EtlPipeline, report.pipeline_id)
    if not pipeline or not pipeline.cache_table:
        raise HTTPException(400, "El pipeline no tiene tabla cache generada")
    widget = payload.get("widget") or {}
    return report_service.query_widget(pipeline.cache_table, widget)


# ---------------- WEBHOOK ----------------

router_webhook = APIRouter(tags=["Asistente de Datos"])


@router_webhook.post("/webhook/{token}")
async def trigger_webhook(
    token: str,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(IngestionSchedule).where(IngestionSchedule.webhook_token == token))
    schedule = result.scalar_one_or_none()
    if not schedule or not schedule.is_active:
        raise HTTPException(404, "Webhook no valido")
    conn = await db.get(DataConnection, schedule.connection_id)
    if not conn:
        raise HTTPException(404, "Conexion no encontrada")
    from datetime import datetime
    try:
        ingest_result = await ingestion_service.run_ingestion(
            conn, schedule, incremental=schedule.incremental, incremental_column=schedule.incremental_column
        )
        schedule.last_run_at = datetime.utcnow()
        schedule.last_run_status = "success" if ingest_result.get("ok") else "error"
        schedule.last_run_error = None if ingest_result.get("ok") else ingest_result.get("message")
        await db.commit()
        return {"ok": True, **ingest_result}
    except Exception as e:
        schedule.last_run_at = datetime.utcnow()
        schedule.last_run_status = "error"
        schedule.last_run_error = str(e)
        await db.commit()
        return {"ok": False, "message": str(e)}
