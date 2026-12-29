import smtplib
import json
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import Optional
from datetime import datetime, timezone

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def get_notification_config(db: AsyncSession, config_type: str) -> Optional[dict]:
    result = await db.execute(
        text("SELECT config, is_active FROM notification_configs WHERE type = :type"),
        {"type": config_type},
    )
    row = result.fetchone()
    if row and row[1]:
        return row[0]
    return None


async def send_email(
    db: AsyncSession,
    to_email: str,
    subject: str,
    body: str,
    report_id: Optional[str] = None,
) -> dict:
    config = await get_notification_config(db, "smtp")
    if not config:
        return {"success": False, "error": "SMTP no configurado o inactivo"}

    try:
        smtp_host = config.get("host", "")
        smtp_port = config.get("port", 587)
        smtp_user = config.get("username", "")
        smtp_pass = config.get("password", "")
        smtp_from = config.get("from_email", smtp_user)
        use_tls = config.get("use_tls", True)

        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = smtp_from
        msg["To"] = to_email
        msg.attach(MIMEText(body, "html", "utf-8"))

        if use_tls:
            server = smtplib.SMTP(smtp_host, smtp_port)
            server.starttls()
        else:
            server = smtplib.SMTP_SSL(smtp_host, smtp_port)

        if smtp_user and smtp_pass:
            server.login(smtp_user, smtp_pass)
        server.sendmail(smtp_from, to_email, msg.as_string())
        server.quit()

        await _log_notification(db, "smtp", to_email, subject, body, "sent", report_id=report_id)
        return {"success": True, "error": None}
    except Exception as e:
        error_msg = str(e)
        await _log_notification(db, "smtp", to_email, subject, body, "failed", error_msg, report_id=report_id)
        return {"success": False, "error": error_msg}


async def send_telegram(
    db: AsyncSession,
    chat_id: str,
    message: str,
    report_id: Optional[str] = None,
) -> dict:
    config = await get_notification_config(db, "telegram")
    if not config:
        return {"success": False, "error": "Telegram no configurado o inactivo"}

    try:
        bot_token = config.get("bot_token", "")
        api_url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
        payload = {"chat_id": chat_id, "text": message, "parse_mode": "HTML"}

        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(api_url, json=payload)
            result = resp.json()

        if result.get("ok"):
            await _log_notification(db, "telegram", chat_id, "Notificacion Telegram", message, "sent", report_id=report_id)
            return {"success": True, "error": None}
        else:
            error_msg = result.get("description", "Error desconocido")
            await _log_notification(db, "telegram", chat_id, "Notificacion Telegram", message, "failed", error_msg, report_id=report_id)
            return {"success": False, "error": error_msg}
    except Exception as e:
        error_msg = str(e)
        await _log_notification(db, "telegram", chat_id, "Notificacion Telegram", message, "failed", error_msg, report_id=report_id)
        return {"success": False, "error": error_msg}


async def notify_users_on_transition(
    db: AsyncSession,
    report_id: str,
    from_state: str,
    to_state: str,
    report_info: dict,
    roles: Optional[list] = None,
    assigned_to_id: Optional[str] = None,
):
    """Notifica el cambio de estado de un reporte. Antes se mandaba a TODOS los usuarios
    activos de la plataforma sin importar su rol -- un OPERADOR_AREA recibia el correo de que
    el reporte llego a FIRMADO_DIRECTOR, que no le corresponde revisar, y nadie distinguia a
    quien le tocaba actuar. Ahora, si se pasa `roles` (los roles que pueden ejecutar el
    siguiente paso) o `assigned_to_id` (a quien quedo asignado el reporte), solo se notifica a
    ese subconjunto; sin ninguno de los dos, cae al comportamiento anterior (todos los activos)
    para no dejar de notificar transiciones que no pasan por el motor de asignacion."""
    if roles or assigned_to_id:
        conditions = []
        params: dict = {}
        if assigned_to_id:
            conditions.append("u.id = :assigned_to_id")
            params["assigned_to_id"] = assigned_to_id
        if roles:
            conditions.append("r.name = ANY(:roles)")
            params["roles"] = roles
        where_extra = " OR ".join(conditions)
        users_result = await db.execute(
            text(f"""
                SELECT u.email, u.full_name, u.id
                FROM users u
                JOIN roles r ON u.role_id = r.id
                WHERE u.is_active = true AND ({where_extra})
            """),
            params,
        )
    else:
        users_result = await db.execute(
            text("""
                SELECT u.email, u.full_name, u.id
                FROM users u
                JOIN roles r ON u.role_id = r.id
                WHERE u.is_active = true
            """),
        )
    users = users_result.fetchall()

    is_reminder = bool(report_info.get("is_reminder"))
    if is_reminder:
        subject = f"Recordatorio: reporte {report_info.get('template_code', '')} pendiente de {to_state}"
        plain = (
            f"El reporte {report_info.get('template_code', '')} (periodo {report_info.get('period', '')}) "
            f"sigue en estado {to_state} sin movimiento. Recuerda que esta asignado a ti."
        )
    else:
        subject = f"Reporte {report_info.get('template_code', '')} - {to_state}"
        plain = (
            f"Cambio de estado en reporte {report_info.get('template_code', '')} "
            f"(periodo {report_info.get('period', '')}): {from_state} -> {to_state}."
        )
    html = f"""
    <h2>Cambio de Estado en Reporte</h2>
    <p><strong>Template:</strong> {report_info.get('template_code', '')}</p>
    <p><strong>Periodo:</strong> {report_info.get('period', '')}</p>
    <p><strong>Estado Anterior:</strong> {from_state}</p>
    <p><strong>Estado Actual:</strong> {to_state}</p>
    <p><strong>Reporte ID:</strong> {report_id}</p>
    <hr>
    <p style="color:#888;font-size:12px;">VisionSuper - Plataforma Enterprise</p>
    """

    smtp_config = await get_notification_config(db, "smtp")
    telegram_config = await get_notification_config(db, "telegram")

    for user in users:
        email, full_name, user_id = user[0], user[1], user[2]
        if smtp_config:
            await send_email(db, email, subject, html, report_id=report_id)
        # Notificacion dentro de la app (bandeja de avisos), independiente de si el correo
        # esta configurado -- antes la unica senal de que algo paso era un correo que puede
        # ir a spam o no revisarse.
        await _log_notification(db, "app", str(user_id), subject, plain, "sent", report_id=report_id, user_id=str(user_id))
        if telegram_config and telegram_config.get("chat_id_by_user", {}).get(str(user_id)):
            await send_telegram(db, telegram_config["chat_id_by_user"][str(user_id)], plain, report_id=report_id)


async def _log_notification(
    db: AsyncSession,
    notification_type: str,
    recipient: str,
    subject: str,
    body: Optional[str],
    status: str,
    error_message: Optional[str] = None,
    report_id: Optional[str] = None,
    user_id: Optional[str] = None,
):
    await db.execute(
        text("""
            INSERT INTO notification_logs (id, report_id, notification_type, recipient, subject, body, status, error_message, user_id, created_at, sent_at)
            VALUES (gen_random_uuid(), :rid, :ntype, :rec, :subj, :body, CAST(:status AS VARCHAR), :err, :uid, now(), CASE WHEN CAST(:status AS VARCHAR) = 'sent' THEN now() ELSE NULL END)
        """),
        {
            "rid": report_id,
            "ntype": notification_type,
            "rec": recipient,
            "subj": subject,
            "body": body,
            "status": status,
            "err": error_message,
            "uid": user_id,
        },
    )
    await db.commit()
