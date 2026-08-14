from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List


class NotificationConfigSave(BaseModel):
    config: Dict[str, Any]
    is_active: bool = False


class NotificationConfigResponse(BaseModel):
    id: str
    type: str
    config: Dict[str, Any]
    is_active: bool
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class NotificationConfigListResponse(BaseModel):
    configs: List[NotificationConfigResponse]


class TestSmtpRequest(BaseModel):
    to_email: str
    subject: str = "Prueba de configuracion SMTP"
    body: str = "Este es un mensaje de prueba desde VisionSuper."


class TestTelegramRequest(BaseModel):
    chat_id: str
    message: str = "Prueba de configuracion Telegram desde VisionSuper."


class TestResult(BaseModel):
    success: bool
    message: str


class NotificationLogResponse(BaseModel):
    id: str
    report_id: Optional[str] = None
    notification_type: str
    recipient: str
    subject: str
    body: Optional[str] = None
    status: str
    error_message: Optional[str] = None
    created_at: Optional[str] = None
    sent_at: Optional[str] = None


class NotificationLogListResponse(BaseModel):
    logs: List[NotificationLogResponse]
    total: int
