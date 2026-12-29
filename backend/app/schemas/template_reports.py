from typing import Optional
from uuid import UUID
from datetime import datetime

from pydantic import BaseModel


class TemplateReportCreate(BaseModel):
    code: str
    name: str
    description: Optional[str] = None
    periodicity: str
    workflow_id: Optional[UUID] = None
    regulatory_report_code: Optional[str] = None
    is_active: bool = True


class TemplateReportUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    periodicity: Optional[str] = None
    workflow_id: Optional[UUID] = None
    regulatory_report_code: Optional[str] = None
    is_active: Optional[bool] = None


class TemplateReportResponse(BaseModel):
    id: UUID
    code: str
    name: str
    description: Optional[str] = None
    periodicity: str
    version: int
    workflow_id: Optional[UUID] = None
    workflow_name: Optional[str] = None
    regulatory_report_code: Optional[str] = None
    schema_json: Optional[dict] = None
    is_active: bool
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True
