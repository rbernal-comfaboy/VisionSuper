import asyncio
import logging
from datetime import datetime

from app.core.celery_app import celery_app
from app.services import ingestion_service

logger = logging.getLogger(__name__)


def _cron_matches(expr: str, minute: int, hour: int) -> bool:
    parts = expr.strip().split()
    if len(parts) < 5:
        return False
    minute_expr, hour_expr = parts[0], parts[1]

    def match_field(field_expr: str, value: int) -> bool:
        if field_expr == "*":
            return True
        for part in field_expr.split(","):
            part = part.strip()
            if part == "*":
                return True
            if "/" in part:
                base, step = part.split("/")
                step = int(step)
                if base in ("*", "0"):
                    return value % step == 0
                base = int(base)
                if value >= base and (value - base) % step == 0:
                    return True
            elif "-" in part:
                lo, hi = part.split("-")
                if int(lo) <= value <= int(hi):
                    return True
            elif part.isdigit() and int(part) == value:
                return True
        return False

    return match_field(minute_expr, minute) and match_field(hour_expr, hour)


async def _process_due():
    from sqlalchemy import select
    from app.core.database import AsyncSessionLocal
    from app.models.data_assistant import IngestionSchedule, DataConnection
    from datetime import datetime, timezone

    now = datetime.now(timezone.utc)
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(IngestionSchedule).where(
                IngestionSchedule.schedule_type == "cron",
                IngestionSchedule.is_active.is_(True),
            )
        )
        schedules = result.scalars().all()
        ran = []
        for schedule in schedules:
            if schedule.cron_expr and _cron_matches(schedule.cron_expr, now.minute, now.hour):
                conn = await db.get(DataConnection, schedule.connection_id)
                if not conn:
                    continue
                try:
                    result_run = await ingestion_service.run_ingestion(
                        conn, schedule,
                        incremental=schedule.incremental,
                        incremental_column=schedule.incremental_column,
                    )
                    schedule.last_run_at = now.replace(tzinfo=None)
                    schedule.last_run_status = "success" if result_run.get("ok") else "error"
                    schedule.last_run_error = None if result_run.get("ok") else result_run.get("message")
                    ran.append(f"{schedule.name}: {result_run.get('message')}")
                except Exception as e:
                    schedule.last_run_at = now.replace(tzinfo=None)
                    schedule.last_run_status = "error"
                    schedule.last_run_error = str(e)
                    ran.append(f"{schedule.name}: ERROR {e}")
        await db.commit()
        return ran


@celery_app.task(bind=True, name="check_scheduled_ingestions")
def check_scheduled_ingestions(self):
    try:
        ran = asyncio.run(_process_due())
        return {"status": "SUCCESS", "ran": ran}
    except Exception as e:
        logger.exception("check_scheduled_ingestions failed")
        return {"status": "FAILED", "error": str(e)}


async def _monitor_connection_health():
    from sqlalchemy import select
    from app.core.database import AsyncSessionLocal
    from app.models.data_assistant import DataConnection, ConnectionEvent
    from app.services import connector_service

    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(DataConnection).where(
                DataConnection.is_active.is_(True),
                DataConnection.deleted_at.is_(None),
            )
        )
        conns = result.scalars().all()
        results = []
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
                results.append({"id": str(conn.id), "name": conn.name, "ok": ok, "message": message})
            except Exception as e:
                conn.status = "error"
                conn.error_message = str(e)
                results.append({"id": str(conn.id), "name": conn.name, "ok": False, "message": str(e)})
        db.add(
            ConnectionEvent(
                connection_id=None,
                user_id=None,
                action="monitor",
                detail={"checked": len(conns), "ok": sum(1 for r in results if r.get("ok"))},
            )
        )
        await db.commit()
        return {"checked": len(conns), "results": results}


@celery_app.task(bind=True, name="monitor_connection_health")
def monitor_connection_health(self):
    try:
        return asyncio.run(_monitor_connection_health())
    except Exception as e:
        logger.exception("monitor_connection_health failed")
        return {"status": "FAILED", "error": str(e)}


STALLED_DAYS_THRESHOLD = 3


async def _remind_stalled_reports():
    """Eje 2, item 14: antes un reporte podia quedar asignado a alguien y nunca mas recibir
    aviso -- quien lo tenia asignado solo se enteraba si entraba a la Bandeja por su cuenta.
    Reenvia la notificacion de 'tienes un reporte pendiente' para cualquier reporte que lleve
    mas de STALLED_DAYS_THRESHOLD dias sin cambiar de estado (updated_at), usando el mismo
    notify_users_on_transition ya filtrado por assigned_to_id."""
    from sqlalchemy import select, text as sa_text
    from app.core.database import AsyncSessionLocal
    from app.models.reports_and_homologation import GeneratedReportRepository
    from app.services.notification_service import notify_users_on_transition

    reminded = []
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            sa_text(
                "SELECT r.id, r.status, r.period, r.assigned_to_id, r.updated_at, t.code "
                "FROM generated_report_repository r "
                "LEFT JOIN template_reports t ON t.id = r.template_report_id "
                "WHERE r.status NOT IN ('REPORTADO', 'REPORTED') "
                "AND r.assigned_to_id IS NOT NULL "
                "AND r.updated_at < now() - (:days || ' days')::interval"
            ),
            {"days": STALLED_DAYS_THRESHOLD},
        )
        rows = result.fetchall()
        for report_id, status_, period, assigned_to_id, updated_at, template_code in rows:
            try:
                await notify_users_on_transition(
                    db, str(report_id), status_, status_,
                    {"template_code": template_code or "", "period": period, "is_reminder": True},
                    roles=None, assigned_to_id=str(assigned_to_id),
                )
                reminded.append(str(report_id))
            except Exception:
                logger.exception("No se pudo recordar el reporte %s", report_id)
    return {"reminded": reminded, "threshold_days": STALLED_DAYS_THRESHOLD}


@celery_app.task(bind=True, name="remind_stalled_reports")
def remind_stalled_reports(self):
    try:
        return asyncio.run(_remind_stalled_reports())
    except Exception as e:
        logger.exception("remind_stalled_reports failed")
        return {"status": "FAILED", "error": str(e)}


async def _alert_circular_deadlines():
    """Aviso diario de vencimientos de la Circular 2025-00008 a 10, 5 y 1 dia(s) (numeral
    1-010: hay al menos 10 dias para preparar el reporte y no se debe dejar para el ultimo dia).
    Notifica dentro de la app (y por correo si esta configurado) a administradores y
    operadores de area."""
    from sqlalchemy import text as sa_text
    from app.core.database import AsyncSessionLocal
    from app.services.circular_compliance_service import upcoming_deadline_alerts
    from app.services.notification_service import _log_notification, get_notification_config, send_email

    sent = 0
    async with AsyncSessionLocal() as db:
        alerts = await upcoming_deadline_alerts(db)
        if not alerts:
            return {"alerts": 0}
        users = (await db.execute(sa_text(
            "SELECT u.id, u.email FROM users u JOIN roles r ON r.id = u.role_id "
            "WHERE u.is_active AND r.name IN ('ADMIN', 'OPERADOR_AREA')"))).fetchall()
        smtp = await get_notification_config(db, "smtp")
        for a in alerts:
            subject = f"Vence en {a['days_left']} dia(s): {a['code']} {a['name']} (periodo {a['period']})"
            body = (f"La estructura {a['code']} vence el {a['deadline'][:10]} a las 5:00 p. m. "
                    f"Estado del reporte: {a['report_status'] or 'sin iniciar'}.")
            for uid, email in users:
                try:
                    await _log_notification(db, "app", str(uid), subject, body, "sent", report_id=a.get("report_id"), user_id=str(uid))
                    if smtp:
                        await send_email(db, email, subject, f"<p>{body}</p>", report_id=a.get("report_id"))
                    sent += 1
                except Exception:
                    logger.exception("No se pudo avisar el vencimiento de %s", a["code"])
        await db.commit()
    return {"alerts": len(alerts), "notifications": sent}


@celery_app.task(bind=True, name="alert_circular_deadlines")
def alert_circular_deadlines(self):
    try:
        return asyncio.run(_alert_circular_deadlines())
    except Exception as e:
        logger.exception("alert_circular_deadlines failed")
        return {"status": "FAILED", "error": str(e)}
