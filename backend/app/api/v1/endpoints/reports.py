from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.reports import (
    ReportCreate,
    ReportResponse,
    ReportStatusUpdate,
    HomologationCreate,
    HomologationResponse,
)
from app.services.auth_service import get_current_user
from app.services.report_repository_service import (
    create_report,
    get_report_by_id,
    mark_report_as_reported,
    unlock_reported_report_by_admin,
    list_reports,
)
from app.models.reports_and_homologation import MasterHomologation

router = APIRouter(prefix="/reports", tags=["Reportes"])


@router.post("/", response_model=ReportResponse, status_code=status.HTTP_201_CREATED)
async def create_new_report(
    report_data: ReportCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await create_report(db, report_data.model_dump(), current_user)


@router.get("/", response_model=List[ReportResponse])
async def list_all_reports(
    period: Optional[str] = None,
    status_filter: Optional[str] = None,
    template_id: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await list_reports(db, period, status_filter, template_id)


@router.get("/{report_id}", response_model=ReportResponse)
async def get_report(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await get_report_by_id(db, report_id)


@router.post("/{report_id}/submit", response_model=ReportResponse)
async def submit_report(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await mark_report_as_reported(db, report_id, current_user)


@router.post("/{report_id}/unlock", response_model=ReportResponse)
async def unlock_report(
    report_id: str,
    update_data: ReportStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await unlock_reported_report_by_admin(db, report_id, current_user, update_data.reason)
