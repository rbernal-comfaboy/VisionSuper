from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import TemplateReport, User, WorkflowDefinition
from app.schemas.template_reports import (
    TemplateReportCreate,
    TemplateReportResponse,
    TemplateReportUpdate,
)
from app.services.auth_service import get_current_admin, get_current_user

router = APIRouter(prefix="/template-reports", tags=["Plantillas de Reporte"])


async def _serialize(session: AsyncSession, template: TemplateReport) -> dict:
    workflow_name = None
    if template.workflow_id:
        workflow = await session.get(WorkflowDefinition, template.workflow_id)
        workflow_name = workflow.name if workflow else None
    schema = template.schema_json or {}
    return {
        "id": template.id,
        "code": template.code,
        "name": template.name,
        "description": template.description,
        "periodicity": template.periodicity,
        "version": template.version,
        "workflow_id": template.workflow_id,
        "workflow_name": workflow_name,
        "regulatory_report_code": schema.get("report_code"),
        "schema_json": schema,
        "is_active": template.is_active,
        "created_at": template.created_at,
        "updated_at": template.updated_at,
    }


@router.get("/", response_model=List[TemplateReportResponse])
async def list_templates(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(TemplateReport).order_by(TemplateReport.code))
    return [await _serialize(db, t) for t in result.scalars().all()]


@router.post("/", response_model=TemplateReportResponse)
async def create_template(
    request: TemplateReportCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    existing = await db.execute(select(TemplateReport).where(TemplateReport.code == request.code))
    if existing.scalar_one_or_none():
        raise HTTPException(400, f"Ya existe una plantilla con el codigo '{request.code}'")

    schema_json = {}
    if request.regulatory_report_code:
        schema_json = {"source": "RegulatoryFieldSpec", "report_code": request.regulatory_report_code}

    template = TemplateReport(
        code=request.code,
        name=request.name,
        description=request.description,
        periodicity=request.periodicity,
        workflow_id=request.workflow_id,
        schema_json=schema_json,
        is_active=request.is_active,
    )
    db.add(template)
    await db.commit()
    await db.refresh(template)
    return await _serialize(db, template)


@router.get("/{template_id}", response_model=TemplateReportResponse)
async def get_template(
    template_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    template = await db.get(TemplateReport, template_id)
    if not template:
        raise HTTPException(404, "Plantilla no encontrada")
    return await _serialize(db, template)


@router.put("/{template_id}", response_model=TemplateReportResponse)
async def update_template(
    template_id: UUID,
    request: TemplateReportUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    template = await db.get(TemplateReport, template_id)
    if not template:
        raise HTTPException(404, "Plantilla no encontrada")

    if request.name is not None:
        template.name = request.name
    if request.description is not None:
        template.description = request.description
    if request.periodicity is not None:
        template.periodicity = request.periodicity
    if request.workflow_id is not None:
        template.workflow_id = request.workflow_id
    if request.regulatory_report_code is not None:
        template.schema_json = {
            "source": "RegulatoryFieldSpec",
            "report_code": request.regulatory_report_code,
        } if request.regulatory_report_code else {}
    if request.is_active is not None:
        template.is_active = request.is_active

    await db.commit()
    await db.refresh(template)
    return await _serialize(db, template)


@router.delete("/{template_id}")
async def delete_template(
    template_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    template = await db.get(TemplateReport, template_id)
    if not template:
        raise HTTPException(404, "Plantilla no encontrada")
    await db.delete(template)
    await db.commit()
    return {"status": "ok", "message": "Plantilla eliminada"}
