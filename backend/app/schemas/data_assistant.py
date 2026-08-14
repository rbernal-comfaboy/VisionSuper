import uuid
from datetime import datetime
from typing import Optional, List, Any

from pydantic import BaseModel


class ConnectionBase(BaseModel):
    name: str
    connector_type: str
    config: dict = {}


class ConnectionCreate(ConnectionBase):
    is_favorite: bool = False
    tags: Optional[List[str]] = None


class ConnectionUpdate(BaseModel):
    name: Optional[str] = None
    config: Optional[dict] = None
    is_active: Optional[bool] = None
    is_favorite: Optional[bool] = None
    tags: Optional[List[str]] = None


class ConnectionResponse(BaseModel):
    id: uuid.UUID
    name: str
    connector_type: str
    config: dict
    status: str
    error_message: Optional[str] = None
    table_count: Optional[int] = None
    is_active: bool
    is_favorite: bool = False
    tags: Optional[List[str]] = None
    row_count: Optional[int] = None
    last_tested_at: Optional[datetime] = None
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class ConnectionListResponse(BaseModel):
    items: List[ConnectionResponse]
    total: int


class ConnectionTestPayload(BaseModel):
    connector_type: str
    config: dict = {}


class SourceTestPayload(BaseModel):
    table: Optional[str] = None
    sql: Optional[str] = None


class ConnectionTestResult(BaseModel):
    ok: bool
    message: str
    tables: Optional[List[str]] = None
    preview_rows: Optional[List[dict]] = None
    columns: Optional[List[str]] = None
    row_count: Optional[int] = None


class ConnectionTestAllItem(BaseModel):
    id: uuid.UUID
    name: str
    ok: bool
    message: str
    table_count: Optional[int] = None


class ConnectionTestAllResult(BaseModel):
    ok: bool
    checked: int
    results: List[ConnectionTestAllItem]


class DatabaseListResult(BaseModel):
    ok: bool
    message: str
    databases: List[str] = []


class BatchDeletePayload(BaseModel):
    ids: List[uuid.UUID]


class DuplicatePayload(BaseModel):
    name: str


class ImportPayload(BaseModel):
    connections: List[dict]


class ImportResult(BaseModel):
    ok: bool
    created: int
    errors: List[str] = []


class AuditEventResponse(BaseModel):
    id: uuid.UUID
    connection_id: Optional[uuid.UUID] = None
    action: str
    detail: Optional[dict] = None
    created_at: datetime

    class Config:
        from_attributes = True


class ScheduleBase(BaseModel):
    connection_id: uuid.UUID
    name: str
    schedule_type: str = "manual"
    cron_expr: Optional[str] = None
    incremental: bool = False
    incremental_column: Optional[str] = None
    is_active: bool = True


class ScheduleCreate(ScheduleBase):
    pass


class ScheduleUpdate(BaseModel):
    name: Optional[str] = None
    schedule_type: Optional[str] = None
    cron_expr: Optional[str] = None
    incremental: Optional[bool] = None
    incremental_column: Optional[str] = None
    is_active: Optional[bool] = None


class ScheduleResponse(BaseModel):
    id: uuid.UUID
    connection_id: uuid.UUID
    name: str
    schedule_type: str
    cron_expr: Optional[str] = None
    webhook_token: Optional[str] = None
    incremental: bool
    incremental_column: Optional[str] = None
    is_active: bool
    last_run_at: Optional[datetime] = None
    last_run_status: Optional[str] = None
    last_run_error: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class ScheduleRunResult(BaseModel):
    ok: bool
    message: str
    table: Optional[str] = None
    rows: Optional[int] = None
    mode: Optional[str] = None


class EtlNode(BaseModel):
    id: str
    type: str  # source | join | function | filter | output
    label: str = ""
    inputs: List[str] = []
    config: dict = {}
    x: float = 0
    y: float = 0


class EtlPipelineCreate(BaseModel):
    name: str
    nodes_config: dict = {}


class EtlPipelineUpdate(BaseModel):
    name: Optional[str] = None
    nodes_config: Optional[dict] = None


class EtlPipelineResponse(BaseModel):
    id: uuid.UUID
    name: str
    nodes_config: dict
    cache_table: Optional[str] = None
    dlq_table: Optional[str] = None
    last_run_at: Optional[datetime] = None
    last_run_status: Optional[str] = None
    last_run_error: Optional[str] = None
    version: int
    created_at: datetime

    class Config:
        from_attributes = True


class EtlRunResult(BaseModel):
    ok: bool
    message: str
    cache_table: Optional[str] = None
    dlq_table: Optional[str] = None
    rows: Optional[int] = None
    dlq_rows: Optional[int] = None
    sql: Optional[str] = None


class EtlVersionResponse(BaseModel):
    id: uuid.UUID
    version: int
    nodes_config: dict
    created_at: datetime

    class Config:
        from_attributes = True


class ReportBase(BaseModel):
    name: str
    pipeline_id: uuid.UUID
    widgets: dict = {}


class ReportCreate(ReportBase):
    pass


class ReportUpdate(BaseModel):
    name: Optional[str] = None
    widgets: Optional[dict] = None


class ReportResponse(BaseModel):
    id: uuid.UUID
    name: str
    pipeline_id: uuid.UUID
    widgets: dict
    created_at: datetime

    class Config:
        from_attributes = True


class WidgetQueryRequest(BaseModel):
    widget: dict


class WidgetQueryResponse(BaseModel):
    ok: bool
    data: Any = None
    error: Optional[str] = None


class TableInfo(BaseModel):
    name: str
    rows: int
    columns: List[str]


class TablePreview(BaseModel):
    columns: List[str]
    rows: List[dict]
    total: int
