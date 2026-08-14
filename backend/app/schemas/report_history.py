from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime


class ReportHeaderResponse(BaseModel):
    id: str
    report_code: str
    template_code: str
    template_name: Optional[str] = None
    period: str
    anio: Optional[str] = None
    total_records: int = 0
    control_total: float = 0
    status: str
    signing_method: Optional[str] = None
    is_locked: bool = False
    created_by_id: str
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class ReportDetailResponse(BaseModel):
    id: str
    report_header_id: str
    line_number: int
    record_data: Dict[str, Any]
    validation_status: str


class ReportAuditLogResponse(BaseModel):
    id: str
    report_id: str
    action: str
    previous_status: Optional[str] = None
    new_status: Optional[str] = None
    user_id: Optional[str] = None
    user_name: Optional[str] = None
    extra_data: Optional[Dict[str, Any]] = Field(None, alias="metadata")
    ip_address: Optional[str] = None
    created_at: Optional[str] = None

    class Config:
        populate_by_name = True


class ReportAuditLogListResponse(BaseModel):
    audit_logs: List[ReportAuditLogResponse]
    total: int


class ReportHeaderListResponse(BaseModel):
    reports: List[ReportHeaderResponse]
    total: int


class CreateReportHeaderRequest(BaseModel):
    report_code: str
    template_code: str
    template_name: Optional[str] = None
    period: str
    anio: Optional[str] = None
    total_records: int = 0
    control_total: float = 0


class SaveAuditLogRequest(BaseModel):
    report_id: str
    action: str
    previous_status: Optional[str] = None
    new_status: Optional[str] = None
    extra_data: Optional[Dict[str, Any]] = Field(None, alias="metadata")
