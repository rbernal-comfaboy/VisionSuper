from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.services.auth_service import get_current_user
from app.services.notification_service import send_email, send_telegram, get_notification_config
from app.schemas.notifications import (
    NotificationConfigSave,
    NotificationConfigResponse,
    NotificationConfigListResponse,
    NotificationLogResponse,
    NotificationLogListResponse,
    TestSmtpRequest,
    TestTelegramRequest,
    TestResult,
)

router = APIRouter(prefix="/notifications", tags=["Notificaciones"])


@router.get("/config", response_model=NotificationConfigListResponse)
async def list_configs(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("SELECT id, type, config, is_active, created_at, updated_at FROM notification_configs ORDER BY type"),
    )
    rows = result.fetchall()
    configs = []
    for r in rows:
        configs.append(NotificationConfigResponse(
            id=str(r[0]),
            type=r[1],
            config=r[2] if isinstance(r[2], dict) else {},
            is_active=r[3],
            created_at=r[4].isoformat() if r[4] else None,
            updated_at=r[5].isoformat() if len(r) > 5 and r[5] else None,
        ))
    return {"configs": configs}


@router.get("/config/{config_type}", response_model=NotificationConfigResponse)
async def get_config(
    config_type: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("SELECT id, type, config, is_active, created_at, updated_at FROM notification_configs WHERE type = :type"),
        {"type": config_type},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Configuracion no encontrada")
    return NotificationConfigResponse(
        id=str(row[0]),
        type=row[1],
        config=row[2] if isinstance(row[2], dict) else {},
        is_active=row[3],
        created_at=row[4].isoformat() if row[4] else None,
        updated_at=row[5].isoformat() if len(row) > 5 and row[5] else None,
    )


@router.get("/mine")
async def list_my_notifications(
    limit: int = 30,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Bandeja de notificaciones dentro de la app (Eje 2, #13) -- reutiliza notification_logs
    con notification_type='app' en vez de requerir una tabla nueva."""
    result = await db.execute(
        text("""
            SELECT id, report_id, subject, body, is_read, created_at
            FROM notification_logs
            WHERE notification_type = 'app' AND user_id = :uid
            ORDER BY created_at DESC
            LIMIT :limit
        """),
        {"uid": str(current_user.id), "limit": limit},
    )
    rows = result.fetchall()
    return {
        "notifications": [
            {
                "id": str(r[0]),
                "report_id": str(r[1]) if r[1] else None,
                "subject": r[2],
                "body": r[3],
                "is_read": r[4],
                "created_at": r[5].isoformat() if r[5] else None,
            }
            for r in rows
        ],
    }


@router.get("/mine/unread-count")
async def count_unread_notifications(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text(
            "SELECT count(*) FROM notification_logs "
            "WHERE notification_type = 'app' AND user_id = :uid AND is_read = false"
        ),
        {"uid": str(current_user.id)},
    )
    return {"unread": result.scalar_one()}


@router.post("/mine/{notification_id}/read")
async def mark_notification_read(
    notification_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await db.execute(
        text(
            "UPDATE notification_logs SET is_read = true "
            "WHERE id = :id AND user_id = :uid"
        ),
        {"id": notification_id, "uid": str(current_user.id)},
    )
    await db.commit()
    return {"status": "ok"}


@router.post("/mine/read-all")
async def mark_all_notifications_read(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await db.execute(
        text(
            "UPDATE notification_logs SET is_read = true "
            "WHERE notification_type = 'app' AND user_id = :uid AND is_read = false"
        ),
        {"uid": str(current_user.id)},
    )
    await db.commit()
    return {"status": "ok"}


@router.put("/config/{config_type}", response_model=NotificationConfigResponse)
async def save_config(
    config_type: str,
    request: NotificationConfigSave,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            INSERT INTO notification_configs (type, config, is_active)
            VALUES (:type, CAST(:config AS JSONB), :active)
            ON CONFLICT (type)
            DO UPDATE SET config = CAST(:config AS JSONB), is_active = :active, updated_at = now()
            RETURNING id, type, config, is_active, created_at, updated_at
        """),
        {"type": config_type, "config": request.config, "active": request.is_active},
    )
    await db.commit()
    row = result.fetchone()
    return NotificationConfigResponse(
        id=str(row[0]),
        type=row[1],
        config=row[2] if isinstance(row[2], dict) else {},
        is_active=row[3],
        created_at=row[4].isoformat() if row[4] else None,
        updated_at=row[5].isoformat() if len(row) > 5 and row[5] else None,
    )


@router.post("/test/{config_type}", response_model=TestResult)
async def test_config(
    config_type: str,
    request: TestSmtpRequest | TestTelegramRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if config_type == "smtp":
        if not isinstance(request, TestSmtpRequest):
            raise HTTPException(status_code=400, detail="Cuerpo invalido para prueba SMTP")
        result = await send_email(db, request.to_email, request.subject, request.body)
    elif config_type == "telegram":
        if not isinstance(request, TestTelegramRequest):
            raise HTTPException(status_code=400, detail="Cuerpo invalido para prueba Telegram")
        result = await send_telegram(db, request.chat_id, request.message)
    else:
        raise HTTPException(status_code=400, detail="Tipo de configuracion no soportado")

    return TestResult(success=result["success"], message=result.get("error") or "Prueba exitosa")


@router.get("/logs", response_model=NotificationLogListResponse)
async def list_notification_logs(
    limit: int = 50,
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT id, report_id, notification_type, recipient, subject, body, status, error_message, created_at, sent_at
            FROM notification_logs
            ORDER BY created_at DESC
            LIMIT :lim OFFSET :off
        """),
        {"lim": limit, "off": offset},
    )
    rows = result.fetchall()
    logs = []
    for r in rows:
        logs.append(NotificationLogResponse(
            id=str(r[0]),
            report_id=str(r[1]) if r[1] else None,
            notification_type=r[2],
            recipient=r[3],
            subject=r[4],
            body=r[5],
            status=r[6],
            error_message=r[7],
            created_at=r[8].isoformat() if r[8] else None,
            sent_at=r[9].isoformat() if r[9] else None,
        ))
    return {"logs": logs, "total": len(logs)}
