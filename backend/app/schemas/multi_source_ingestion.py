from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class IngestSourceRequest(BaseModel):
    report_code: str
    period: str
    source_type: str
    source_label: Optional[str] = None
    records: List[Dict[str, Any]]


class ConsolidateRequest(BaseModel):
    key_fields: List[str]
    priority_rules: Optional[Dict[str, List[str]]] = None


class IngestFromEtlRequest(BaseModel):
    source_type: str
    source_label: Optional[str] = None
    cache_table: str


class ReconcileRequest(BaseModel):
    field_name: str
    control_total: float


class SubmitToWorkflowRequest(BaseModel):
    cod_caja: str
    anio: str
    periodo_mm: str


class IngestFromSqlRequest(BaseModel):
    source_type: str
    source_label: Optional[str] = None
    connection_id: str
    sql: str


class ManualOverrideRequest(BaseModel):
    key_fields: List[str]
    key_values: Dict[str, Any]
    field_name: str
    value: Any


class PriorityRulesRequest(BaseModel):
    rules: Dict[str, List[str]]


class PreviewSqlRequest(BaseModel):
    connection_id: str
    sql: str


class ColumnMappingRequest(BaseModel):
    mapping: Dict[str, Optional[str]]
