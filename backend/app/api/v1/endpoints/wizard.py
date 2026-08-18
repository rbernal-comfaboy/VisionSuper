import json
from typing import Optional, Dict, Any
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.models.reports_and_homologation import GeneratedReportRepository
from app.services.auth_service import get_current_user
from app.services.workflow_engine import transition_report_state
from app.services.multi_source_consolidation_service import (
    _parse_csv_records,
    _parse_excel_records,
)

router = APIRouter(prefix="/wizard", tags=["Wizard de Diligenciamiento"])


class WizardInitRequest(BaseModel):
    template_code: str
    periodo: str
    anio: str
    cod_caja: str = "CCF023"
    cod_archivo: str = "2-001A"


class WizardSaveStepRequest(BaseModel):
    step: int
    data: Dict[str, Any]


class WizardFinishRequest(BaseModel):
    observations: Optional[str] = None


@router.post("/init")
async def wizard_init(
    request: WizardInitRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    periodo_completo = f"{request.anio}-{request.periodo}"

    tpl_result = await db.execute(
        text("SELECT id, workflow_id FROM template_reports WHERE code = :tpl LIMIT 1"),
        {"tpl": request.template_code},
    )
    tpl_row = tpl_result.fetchone()
    if not tpl_row:
        raise HTTPException(status_code=404, detail="Template no encontrado")

    template_report_id = tpl_row[0]
    workflow_id = tpl_row[1]

    result = await db.execute(
        text("""
            INSERT INTO generated_report_repository
                (template_report_id, template_code, period, status, is_locked,
                 wizard_step, wizard_progress, raw_payload_snapshot, created_by_id,
                 workflow_definition_id)
            VALUES
                (:tpl_id, :tpl_code, :per, 'BORRADOR', false,
                 1, 0, CAST(:meta AS JSONB), :user_id,
                 :wf_id)
            RETURNING id
        """),
        {
            "tpl_id": template_report_id,
            "tpl_code": request.template_code,
            "per": periodo_completo,
            "meta": json.dumps({
                "cod_caja": request.cod_caja,
                "cod_archivo": request.cod_archivo,
                "template_code": request.template_code,
                "periodo": request.periodo,
                "anio": request.anio,
            }),
            "user_id": current_user.id,
            "wf_id": workflow_id,
        },
    )
    await db.commit()
    report_id = result.scalar_one()

    workflow_name = None
    if workflow_id:
        wf_result = await db.execute(
            text("SELECT name FROM workflow_definitions WHERE id = :wid"),
            {"wid": workflow_id},
        )
        wf_row = wf_result.fetchone()
        workflow_name = wf_row[0] if wf_row else None

    return {
        "wizard_id": str(report_id),
        "report_id": str(report_id),
        "current_step": 1,
        "total_steps": 5,
        "status": "BORRADOR",
        "template_code": request.template_code,
        "periodo": periodo_completo,
        "workflow_definition_id": str(workflow_id) if workflow_id else None,
        "workflow_name": workflow_name,
    }


@router.get("/{wizard_id}")
async def wizard_get(
    wizard_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT id, template_code, period, status, is_locked,
                   wizard_step, wizard_progress, raw_payload_snapshot, observations
            FROM generated_report_repository
            WHERE id = :wid
        """),
        {"wid": wizard_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Wizard no encontrado")

    return {
        "wizard_id": str(row[0]),
        "report_id": str(row[0]),
        "template_code": row[1],
        "periodo": row[2],
        "status": row[3],
        "is_locked": row[4],
        "current_step": row[5] or 1,
        "progreso": row[6] or 0,
        "metadata": row[7] or {},
        "observations": row[8],
        "total_steps": 5,
    }


@router.post("/{wizard_id}/step/{step}")
async def wizard_save_step(
    wizard_id: str,
    step: int,
    request: WizardSaveStepRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    progreso = int((step / 5) * 100)

    await db.execute(
        text("""
            UPDATE generated_report_repository
            SET wizard_step = :step,
                wizard_progress = :prog,
                raw_payload_snapshot = CAST(:data AS JSONB)
            WHERE id = :wid
        """),
        {
            "step": step,
            "prog": progreso,
            "data": json.dumps(request.data),
            "wid": wizard_id,
        },
    )
    await db.commit()

    return {
        "wizard_id": wizard_id,
        "current_step": step,
        "progreso": progreso,
        "status": "ok",
    }


@router.post("/{wizard_id}/finish")
async def wizard_finish(
    wizard_id: str,
    request: WizardFinishRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = await transition_report_state(
        session=db,
        report_id=wizard_id,
        target_state="EN_REVISION",
        user=current_user,
        observations=request.observations,
    )

    report.wizard_step = 5
    report.wizard_progress = 100
    if request.observations is not None:
        report.observations = request.observations
    await db.commit()
    await db.refresh(report)

    return {
        "wizard_id": wizard_id,
        "status": "EN_REVISION",
        "progreso": 100,
        "message": "Reporte enviado a aprobacion correctamente",
    }


@router.post("/parse-file")
async def wizard_parse_file(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """Convierte un Excel/CSV a filas (lista de dict) para precargar la grilla del Paso 3 del
    wizard. Solo parsea -- no guarda nada en la base de datos (a diferencia de
    /multi-source/sources/upload, que ademas registra la fuente en staging_raw_records)."""
    content = await file.read()
    lower = file.filename.lower()
    if lower.endswith((".xlsx", ".xls")):
        records = _parse_excel_records(content)
    elif lower.endswith(".csv"):
        records = _parse_csv_records(content)
    else:
        raise HTTPException(400, f"Formato no soportado: '{file.filename}' (use .xlsx o .csv)")

    if not records:
        raise HTTPException(400, f"El archivo '{file.filename}' no contiene filas de datos")

    return {"rows": records, "count": len(records)}


@router.get("/{wizard_id}/progress")
async def wizard_progress(
    wizard_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT wizard_step, wizard_progress, status
            FROM generated_report_repository
            WHERE id = :wid
        """),
        {"wid": wizard_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Wizard no encontrado")

    return {
        "wizard_id": wizard_id,
        "current_step": row[0] or 0,
        "progreso": row[1] or 0,
        "status": row[2],
    }
