from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.multi_source_ingestion import ConsolidateRequest, IngestSourceRequest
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
