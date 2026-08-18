from typing import Optional

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.multi_source_ingestion import (
    ConsolidateRequest,
    IngestFromEtlRequest,
    IngestSourceRequest,
    ReconcileRequest,
    SubmitToWorkflowRequest,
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
    )


@router.get("/sources/{report_code}/{period}")
async def get_sources(
    report_code: str,
    period: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await svc.get_source_summary(db, report_code, period)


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
