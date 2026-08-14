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
