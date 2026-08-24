from typing import Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.multi_source_ingestion import (
    ColumnMappingRequest,
    ConsolidateRequest,
    IngestFromEtlRequest,
    IngestFromSqlRequest,
    IngestSourceRequest,
    ManualOverrideRequest,
    MatchPreviewRequest,
    PreviewSqlRequest,
    PriorityRulesRequest,
    ReconcileRequest,
    StatsConfigRequest,
    SubmitToWorkflowRequest,
    UpdateSourceRecordsRequest,
)
from app.services.auth_service import get_current_user
from app.services import multi_source_consolidation_service as svc

router = APIRouter(prefix="/multi-source", tags=["Ingesta Multi-Fuente y Cruces"])


@router.post("/sources")
async def ingest_source(
    request: IngestSourceRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.ingest_source_records(
        db, request.report_code, request.period, request.source_type,
        request.source_label, request.records, current_user,
        request.group_by, request.sum_fields,
    )


@router.get("/sources/{report_code}/{period}")
async def get_sources(
    report_code: str,
    period: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_source_summary(db, report_code, period)


@router.get("/sources/{report_code}/{period}/{source_type}/records")
async def get_source_records(
    report_code: str,
    period: str,
    source_type: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_source_records(db, report_code, period, source_type)


@router.get("/sources/{report_code}/{period}/{source_type}/records-count")
async def count_source_records(
    report_code: str,
    period: str,
    source_type: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    count = await svc.count_source_records(db, report_code, period, source_type)
    return {"count": count}


@router.get("/sources/{report_code}/{period}/{source_type}/records-page")
async def get_source_records_page(
    report_code: str,
    period: str,
    source_type: str,
    after_id: Optional[str] = None,
    offset: Optional[int] = None,
    limit: int = 1000,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_source_records_page(db, report_code, period, source_type, after_id, offset, limit)


@router.patch("/sources/{report_code}/{period}/{source_type}/records")
async def update_source_records(
    report_code: str,
    period: str,
    source_type: str,
    request: UpdateSourceRecordsRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    updates = [u.model_dump() for u in request.updates]
    return await svc.update_source_records(db, report_code, period, source_type, updates)


@router.delete("/sources/{report_code}/{period}/{source_type}")
async def delete_source(
    report_code: str,
    period: str,
    source_type: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.delete_source(db, report_code, period, source_type)


@router.get("/completeness/{report_code}/{period}")
async def get_completeness(
    report_code: str,
    period: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_completeness(db, report_code, period)


@router.post("/consolidate/{report_code}/{period}")
async def consolidate(
    report_code: str,
    period: str,
    request: ConsolidateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.consolidate(db, report_code, period, request.key_fields, request.priority_rules)


@router.get("/consolidated/{report_code}/{period}")
async def get_consolidated(
    report_code: str,
    period: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.list_consolidated(db, report_code, period)


@router.post("/sources/upload/{report_code}/{period}")
async def ingest_from_file(
    report_code: str,
    period: str,
    source_type: str = Form(...),
    source_label: Optional[str] = Form(None),
    group_by: Optional[str] = Form(None),
    sum_fields: Optional[str] = Form(None),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    content = await file.read()
    group_by_list = [f.strip() for f in group_by.split(",") if f.strip()] if group_by else None
    sum_fields_list = [f.strip() for f in sum_fields.split(",") if f.strip()] if sum_fields else None
    return await svc.ingest_from_file(
        db, report_code, period, source_type, source_label, file.filename, content, current_user,
        group_by_list, sum_fields_list,
    )


@router.post("/sources/preview-file")
async def preview_file(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    content = await file.read()
    return await svc.preview_file(file.filename, content)


@router.post("/sources/preview-sql")
async def preview_sql(
    request: PreviewSqlRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.preview_sql(db, request.connection_id, request.sql)


@router.get("/column-mapping/{report_code}/{source_type}")
async def get_column_mapping(
    report_code: str,
    source_type: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_column_mapping(db, report_code, source_type)


@router.put("/column-mapping/{report_code}/{source_type}")
async def set_column_mapping(
    report_code: str,
    source_type: str,
    request: ColumnMappingRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.set_column_mapping(db, report_code, source_type, request.mapping)


@router.post("/sources/remap/{report_code}/{period}/{source_type}")
async def remap_source(
    report_code: str,
    period: str,
    source_type: str,
    request: ColumnMappingRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.remap_existing_records(db, report_code, period, source_type, request.mapping)


@router.post("/sources/match-preview/{report_code}/{period}")
async def match_preview(
    report_code: str,
    period: str,
    request: MatchPreviewRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.match_preview(
        db, report_code, period, request.match_fields, request.records, request.source_type,
    )


@router.get("/stats-config/{report_code}")
async def get_stats_config(
    report_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return {"sum_fields": await svc.get_stats_config(db, report_code)}


@router.put("/stats-config/{report_code}")
async def set_stats_config(
    report_code: str,
    request: StatsConfigRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return {"sum_fields": await svc.set_stats_config(db, report_code, request.sum_fields)}


@router.get("/live-stats/{report_code}/{period}")
async def live_stats(
    report_code: str,
    period: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_live_stats(db, report_code, period)


@router.post("/sources-from-sql/{report_code}/{period}")
async def ingest_from_sql(
    report_code: str,
    period: str,
    request: IngestFromSqlRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.ingest_from_sql(
        db, report_code, period, request.source_type, request.source_label,
        request.connection_id, request.sql, current_user,
        request.group_by, request.sum_fields,
    )


@router.post("/manual-override/{report_code}/{period}")
async def manual_override(
    report_code: str,
    period: str,
    request: ManualOverrideRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.manual_override(
        db, report_code, period, request.key_fields, request.key_values,
        request.field_name, request.value, current_user,
    )


@router.get("/completion-summary/{report_code}/{period}")
async def completion_summary(
    report_code: str,
    period: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_completion_summary(db, report_code, period)


@router.get("/priority-rules/{report_code}")
async def get_priority_rules(
    report_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_priority_rules(db, report_code)


@router.put("/priority-rules/{report_code}")
async def set_priority_rules(
    report_code: str,
    request: PriorityRulesRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.set_priority_rules(db, report_code, request.rules)


@router.post("/sources-from-etl/{report_code}/{period}")
async def ingest_from_etl(
    report_code: str,
    period: str,
    request: IngestFromEtlRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.ingest_from_duckdb_table(
        db, report_code, period, request.source_type, request.source_label, request.cache_table, current_user,
    )


@router.get("/view/{report_code}/{period}")
async def get_view(
    report_code: str,
    period: str,
    only_invalid: bool = False,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    filter_field: Optional[str] = None,
    filter_value: Optional[str] = None,
):
    filters = {filter_field: filter_value} if filter_field and filter_value is not None else None
    return await svc.get_consolidated_view(db, report_code, period, filters, only_invalid)


@router.post("/reconcile/{report_code}/{period}")
async def reconcile(
    report_code: str,
    period: str,
    request: ReconcileRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.reconcile_control_total(db, report_code, period, request.field_name, request.control_total)


@router.post("/submit/{report_code}/{period}")
async def submit(
    report_code: str,
    period: str,
    request: SubmitToWorkflowRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.submit_to_workflow(
        db, report_code, period, request.cod_caja, request.anio, request.periodo_mm, current_user,
    )


@router.get("/download-excel/{report_id}")
async def download_excel(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    data = await svc.download_report_excel(db, report_id)
    return Response(
        content=data["content"],
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{data["filename"]}"'},
    )


@router.get("/history/{report_code}")
async def get_history(
    report_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.list_report_history(db, report_code)
