from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from uuid import UUID


class ExternalDBCredentials(BaseModel):
    db_type: str = Field(..., description="postgresql, mysql, sqlserver, sqlite")
    host: str
    port: int
    database: str
    username: str
    password: str


class ExternalQueryRequest(BaseModel):
    credentials: ExternalDBCredentials
    sql_query: str
    params: Optional[Dict[str, Any]] = None


class WebGridRow(BaseModel):
    row_index: int
    cells: Dict[str, Any]


class WebGridPayload(BaseModel):
    instancia_id: str
    template_code: str
    rows: List[WebGridRow]
    period: str


class IngestionTaskResponse(BaseModel):
    task_id: str
    status: str
    message: str


class ExternalDBExtractionResponse(BaseModel):
    status: str
    row_count: int
    data: List[Dict[str, Any]]
