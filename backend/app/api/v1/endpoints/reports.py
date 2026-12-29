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


_OVERVIEW_SQL = """
    SELECT g.id, COALESCE(t.code, g.template_code) AS code, t.name, g.period, g.status,
           g.is_locked, g.signing_method, g.created_at, g.reported_at, u.full_name,
           (SELECT count(*) FROM staging_consolidated s
             WHERE s.report_code = COALESCE(t.code, g.template_code) AND s.period = g.period) AS records
    FROM generated_report_repository g
    LEFT JOIN template_reports t ON t.id = g.template_report_id
    LEFT JOIN users u ON u.id = g.created_by_id
"""


def _overview_row(r) -> dict:
    return {
        "id": str(r[0]), "report_code": r[1], "template_name": r[2], "period": r[3],
        "status": r[4], "is_locked": bool(r[5]), "signing_method": r[6],
        "created_at": r[7].isoformat() if r[7] else None,
        "reported_at": r[8].isoformat() if r[8] else None,
        "created_by": r[9], "total_records": r[10] or 0,
    }


@router.get("/overview")
async def reports_overview(
    status_filter: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lista real de reportes diligenciados/enviados (generated_report_repository) -- la pantalla
    Reportes leia report_headers, una tabla que el flujo real nunca llena."""
    from sqlalchemy import text as sa_text

    sql = _OVERVIEW_SQL + (" WHERE g.status = :st" if status_filter else "") + " ORDER BY g.created_at DESC"
    result = await db.execute(sa_text(sql), {"st": status_filter} if status_filter else {})
    return {"reports": [_overview_row(r) for r in result.fetchall()]}


@router.get("/summary")
async def reports_summary(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from sqlalchemy import text as sa_text

    counts = await db.execute(sa_text("SELECT status, count(*) FROM generated_report_repository GROUP BY status"))
    by_status = {r[0]: r[1] for r in counts.fetchall()}
    recent = await db.execute(sa_text(_OVERVIEW_SQL + " ORDER BY COALESCE(g.updated_at, g.created_at) DESC LIMIT 5"))
    totals = await db.execute(sa_text(
        "SELECT count(*) FILTER (WHERE is_valid), count(*) FILTER (WHERE NOT is_valid) FROM staging_consolidated"
    ))
    valid, invalid = totals.fetchone()
    return {
        "by_status": by_status,
        "total": sum(by_status.values()),
        "reported": by_status.get("REPORTADO", 0),
        "in_process": sum(v for k, v in by_status.items() if k not in ("REPORTADO",)),
        "returned": by_status.get("DEVUELTO", 0),
        "consolidated_valid": valid or 0,
        "consolidated_invalid": invalid or 0,
        "recent": [_overview_row(r) for r in recent.fetchall()],
    }


@router.get("/{report_id}/detail")
async def report_detail(
    report_id: str,
    limit: int = 500,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from sqlalchemy import text as sa_text
    from app.services.regulatory_spec_service import get_report_structure

    result = await db.execute(sa_text(_OVERVIEW_SQL + " WHERE g.id = :rid"), {"rid": report_id})
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")
    header = _overview_row(row)

    extra = await db.execute(
        sa_text("SELECT observations, COALESCE(hash_sha256, original_hash), xml_generated_content IS NOT NULL, "
                "control_totals, pdf_content IS NOT NULL, pdf_filename "
                "FROM generated_report_repository WHERE id = :rid"),
        {"rid": report_id},
    )
    obs, hash_, has_xml, control_totals, has_pdf, pdf_filename = extra.fetchone()

    structure = await get_report_structure(db, header["report_code"])
    fields = [{"field_name": f.field_name, "field_label": f.field_label} for f in structure.fields] if structure else []

    recs = await db.execute(
        sa_text("SELECT data_payload, is_valid, validation_errors FROM staging_consolidated "
                "WHERE report_code = :rc AND period = :p ORDER BY created_at LIMIT :lim"),
        {"rc": header["report_code"], "p": header["period"], "lim": min(limit, 5000)},
    )
    records = [{"data": r[0] or {}, "is_valid": r[1], "errors": r[2] or []} for r in recs.fetchall()]
    invalid = await db.execute(
        sa_text("SELECT count(*) FROM staging_consolidated WHERE report_code = :rc AND period = :p AND NOT is_valid"),
        {"rc": header["report_code"], "p": header["period"]},
    )

    return {
        **header,
        "observations": obs,
        "hash_sha256": hash_,
        "has_xml": bool(has_xml),
        "has_pdf": bool(has_pdf),
        "pdf_filename": pdf_filename,
        "delivery_format": structure.delivery_format if structure else "XML",
        "control_totals": control_totals or {},
        "invalid_records": invalid.scalar() or 0,
        "fields": fields,
        "records": records,
    }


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
