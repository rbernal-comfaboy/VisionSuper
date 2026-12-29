import json
import logging
from datetime import datetime
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text

from app.models.reports_and_homologation import GeneratedReportRepository
from app.models.auth_and_templates import User

logger = logging.getLogger(__name__)


async def _record_audit(session: AsyncSession, report: GeneratedReportRepository, action: str,
                         previous_status: str, new_status: str, user: User, extra: dict = None) -> None:
    """Dos acciones (marcar REPORTADO, reabrir por admin) tocan report.status directo sin pasar
    por workflow_engine.transition_report_state -- sin esto quedaban sin rastro en
    report_audit_log, justo lo que se corrigio para las transiciones normales."""
    try:
        await session.execute(
            text(
                "INSERT INTO report_audit_log "
                "(report_id, action, previous_status, new_status, user_id, user_name, metadata) "
                "VALUES (:rid, :action, :prev, :new, :uid, :uname, CAST(:meta AS JSONB))"
            ),
            {
                "rid": report.id, "action": action, "prev": previous_status, "new": new_status,
                "uid": user.id, "uname": user.full_name, "meta": json.dumps(extra or {}),
            },
        )
        await session.commit()
    except Exception:
        logger.exception("No se pudo registrar en report_audit_log la accion %s sobre %s", action, report.id)


async def get_report_by_id(session: AsyncSession, report_id: str) -> GeneratedReportRepository:
    report = await session.get(GeneratedReportRepository, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")
    return report


async def mark_report_as_reported(session: AsyncSession, report_id: str, user: User) -> GeneratedReportRepository:
    report = await get_report_by_id(session, report_id)

    if report.is_locked:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El reporte ya esta bloqueado y no puede ser modificado."
        )

    previous_status = report.status
    report.status = "REPORTADO"
    report.is_locked = True
    report.reported_at = datetime.utcnow()
    await session.commit()
    await session.refresh(report)
    await _record_audit(session, report, "MARK_REPORTED", previous_status, "REPORTADO", user)
    return report


async def unlock_reported_report_by_admin(
    session: AsyncSession,
    report_id: str,
    admin_user: User,
    reason: str
) -> GeneratedReportRepository:
    if admin_user.role.name != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo un Administrador puede realizar o autorizar ajustes en un reporte reportado."
        )

    report = await get_report_by_id(session, report_id)

    previous_status = report.status
    report.is_locked = False
    report.status = "EN_AJUSTE_ADMIN"
    report.locked_by_admin_id = admin_user.id

    await session.commit()
    await session.refresh(report)
    await _record_audit(
        session, report, "UNLOCK_BY_ADMIN", previous_status, "EN_AJUSTE_ADMIN", admin_user,
        extra={"reason": reason},
    )
    return report


async def create_report(session: AsyncSession, report_data: dict, user: User) -> GeneratedReportRepository:
    report = GeneratedReportRepository(
        template_report_id=report_data["template_report_id"],
        period=report_data["period"],
        raw_payload_snapshot=report_data.get("raw_payload_snapshot"),
        control_totals=report_data.get("control_totals", {}),
        created_by_id=user.id,
        status="BORRADOR",
    )
    session.add(report)
    await session.commit()
    await session.refresh(report)
    return report


async def list_reports(
    session: AsyncSession,
    period: str = None,
    status_filter: str = None,
    template_id: str = None
) -> list[GeneratedReportRepository]:
    query = select(GeneratedReportRepository)

    if period:
        query = query.where(GeneratedReportRepository.period == period)
    if status_filter:
        query = query.where(GeneratedReportRepository.status == status_filter)
    if template_id:
        query = query.where(GeneratedReportRepository.template_report_id == template_id)

    query = query.order_by(GeneratedReportRepository.created_at.desc())
    result = await session.execute(query)
    return result.scalars().all()
