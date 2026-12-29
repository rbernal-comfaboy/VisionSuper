from pydantic import BaseModel
from typing import Optional, List
from uuid import UUID
from datetime import datetime


class HomologationCreate(BaseModel):
    category: str
    source_code: str
    target_code: str
    description: Optional[str] = None


class HomologationUpdate(BaseModel):
    source_code: Optional[str] = None
    target_code: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None


class HomologationResponse(BaseModel):
    id: UUID
    category: str
    source_code: str
    target_code: str
    description: Optional[str] = None
    is_active: bool

    class Config:
        from_attributes = True


class HomologationCategorySummary(BaseModel):
    category: str
    total: int
    active: int


class ReferenceTableCreate(BaseModel):
    category: str
    table_number: Optional[str] = None
    title: str
    kind: str = "validacion"  # "validacion" (lista de codigos validos) | "homologacion" (traduce)
    anexo_report_code: Optional[str] = None
    description: Optional[str] = None


class ReferenceTableUpdate(BaseModel):
    table_number: Optional[str] = None
    title: Optional[str] = None
    kind: Optional[str] = None
    anexo_report_code: Optional[str] = None
    description: Optional[str] = None


class ReferenceTableResponse(BaseModel):
    category: str
    table_number: Optional[str] = None
    title: str
    kind: str
    anexo_report_code: Optional[str] = None
    description: Optional[str] = None
    used_by_fields: List[str] = []

    class Config:
        from_attributes = True


class BulkHomologationItem(BaseModel):
    source_code: str
    target_code: str
    description: Optional[str] = None


class BulkHomologationRequest(BaseModel):
    items: List[BulkHomologationItem]


class ReportCreate(BaseModel):
    template_report_id: UUID
    period: str
    raw_payload_snapshot: Optional[dict] = None
    control_totals: Optional[dict] = {}


class ReportResponse(BaseModel):
    id: UUID
    template_report_id: UUID
    period: str
    version: int
    status: str
    is_locked: bool
    raw_payload_snapshot: Optional[dict] = None
    xml_generated_path: Optional[str] = None
    xml_signed_path: Optional[str] = None
    hash_sha256: Optional[str] = None
    control_totals: dict = {}
    created_by_id: UUID
    created_at: datetime
    reported_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class ReportStatusUpdate(BaseModel):
    status: str
    reason: Optional[str] = None
