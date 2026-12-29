from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.report_history import (
    CreateReportHeaderRequest,
    ReportHeaderResponse,
    ReportDetailResponse,
    ReportAuditLogResponse,
    ReportAuditLogListResponse,
    ReportHeaderListResponse,
    SaveAuditLogRequest,
)
from app.services.auth_service import get_current_user

router = APIRouter(
    prefix="/report-history", tags=["Historial y Almacenamiento de Reportes"]
)

METADATA_COL = "metadata"


@router.post("/headers", response_model=ReportHeaderResponse)
async def create_report_header(
    request: CreateReportHeaderRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            INSERT INTO report_headers
                (report_code, template_code, template_name, period, anio,
                 total_records, control_total, created_by_id)
            VALUES
                (:code, :tpl, :name, :per, :anio,
                 :total, :control, :uid)
            RETURNING id, report_code, template_code, template_name, period, anio,
                      total_records, control_total, status, is_locked,
                      created_by_id, created_at
        """),
        {
            "code": request.report_code,
            "tpl": request.template_code,
            "name": request.template_name,
            "per": request.period,
            "anio": request.anio,
            "total": request.total_records,
            "control": request.control_total,
            "uid": current_user.id,
        },
    )
    await db.commit()
    row = result.fetchone()
    return _format_header(row)


@router.get("/headers", response_model=ReportHeaderListResponse)
async def list_report_headers(
    period: Optional[str] = None,
    status: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conditions = []
    params = {}
    if period:
        conditions.append("period = :per")
        params["per"] = period
    if status:
        conditions.append("status = :st")
        params["st"] = status

    where = " WHERE " + " AND ".join(conditions) if conditions else ""

    result = await db.execute(
        text(f"""
            SELECT id, report_code, template_code, template_name, period, anio,
                   total_records, control_total, status, signing_method, is_locked,
                   created_by_id, created_at, updated_at
            FROM report_headers
            {where}
            ORDER BY created_at DESC
        """),
        params,
    )
    rows = result.fetchall()
    headers = [_format_header(r) for r in rows]

    return {"reports": headers, "total": len(headers)}


@router.get("/headers/{header_id}", response_model=ReportHeaderResponse)
async def get_report_header(
    header_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT id, report_code, template_code, template_name, period, anio,
                   total_records, control_total, status, signing_method, is_locked,
                   created_by_id, created_at, updated_at
            FROM report_headers
            WHERE id = :hid
        """),
        {"hid": header_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Report header no encontrado")
    return _format_header(row)


@router.get("/{header_id}/details", response_model=list[ReportDetailResponse])
async def get_report_details(
    header_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT id, report_header_id, line_number, record_data, validation_status
            FROM report_details
            WHERE report_header_id = :hid
            ORDER BY line_number
        """),
        {"hid": header_id},
    )
    rows = result.fetchall()
    return [
        {
            "id": str(r[0]),
            "report_header_id": str(r[1]),
            "line_number": r[2],
            "record_data": r[3],
            "validation_status": r[4],
        }
        for r in rows
    ]


@router.post("/audit-log", response_model=ReportAuditLogResponse)
async def save_audit_log(
    request: SaveAuditLogRequest,
    req: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            INSERT INTO report_audit_log
                (report_id, action, previous_status, new_status,
                 user_id, user_name, """ + METADATA_COL + """, ip_address)
            VALUES
                (:rid, :action, :prev, :new,
                 :uid, :uname, CAST(:meta AS JSONB), :ip)
            RETURNING id, report_id, action, previous_status, new_status,
                      user_id, user_name, """ + METADATA_COL + """, ip_address, created_at
        """),
        {
            "rid": request.report_id,
            "action": request.action,
            "prev": request.previous_status,
            "new": request.new_status,
            "uid": current_user.id,
            "uname": current_user.full_name,
            "meta": request.extra_data or {},
            "ip": req.client.host if req.client else "unknown",
        },
    )
    await db.commit()
    row = result.fetchone()
    return _format_audit_log(row)


@router.get("/audit-log/{report_id}", response_model=ReportAuditLogListResponse)
async def get_audit_logs(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT id, report_id, action, previous_status, new_status,
                   user_id, user_name, """ + METADATA_COL + """, ip_address, created_at
            FROM report_audit_log
            WHERE report_id = :rid
            ORDER BY created_at DESC
        """),
        {"rid": report_id},
    )
    rows = result.fetchall()
    logs = [_format_audit_log(r) for r in rows]
    return {"audit_logs": logs, "total": len(logs)}


def _format_header(row) -> dict:
    return {
        "id": str(row[0]),
        "report_code": row[1],
        "template_code": row[2],
        "template_name": row[3],
        "period": row[4],
        "anio": row[5],
        "total_records": row[6] or 0,
        "control_total": float(row[7]) if row[7] else 0,
        "status": row[8],
        "signing_method": row[9],
        "is_locked": row[10],
        "created_by_id": str(row[11]),
        "created_at": row[12].isoformat() if row[12] else None,
        "updated_at": row[13].isoformat() if len(row) > 13 and row[13] else None,
    }


def _format_audit_log(row) -> dict:
    return {
        "id": str(row[0]),
        "report_id": str(row[1]),
        "action": row[2],
        "previous_status": row[3],
        "new_status": row[4],
        "user_id": str(row[5]) if row[5] else None,
        "user_name": row[6],
        "extra_data": row[7] if isinstance(row[7], dict) else {},
        "ip_address": row[8],
        "created_at": row[9].isoformat() if row[9] else None,
    }
