from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class IngestSourceRequest(BaseModel):
    report_code: str
    period: str
    source_type: str
    source_label: Optional[str] = None
    records: List[Dict[str, Any]]
    group_by: Optional[List[str]] = None
    sum_fields: Optional[List[str]] = None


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
    group_by: Optional[List[str]] = None
    sum_fields: Optional[List[str]] = None


class ReportDataSourceCreate(BaseModel):
    report_code: str
    data_source_id: Optional[str] = None
    connection_id: Optional[str] = None
    label: Optional[str] = None
    source_type: Optional[str] = None
    sql_template: Optional[str] = None
    group_by: Optional[List[str]] = None
    sum_fields: Optional[List[str]] = None


class ReportDataSourceUpdate(BaseModel):
    data_source_id: Optional[str] = None
    label: Optional[str] = None
    connection_id: Optional[str] = None
    source_type: Optional[str] = None
    sql_template: Optional[str] = None
    group_by: Optional[List[str]] = None
    sum_fields: Optional[List[str]] = None
    is_active: Optional[bool] = None


class ReportDataSourceResponse(BaseModel):
    id: str
    report_code: str
    connection_id: str
    connection_name: Optional[str] = None
    label: str
    source_type: str
    sql_template: str
    group_by: Optional[List[str]] = None
    sum_fields: Optional[List[str]] = None
    is_active: bool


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


class MatchPreviewRequest(BaseModel):
    match_fields: List[str]
    records: List[Dict[str, Any]]
    source_type: Optional[str] = None


class StatsConfigRequest(BaseModel):
    sum_fields: List[str]


class SourceRecordUpdateItem(BaseModel):
    id: str
    record_data: Dict[str, Any]


class UpdateSourceRecordsRequest(BaseModel):
    updates: List[SourceRecordUpdateItem]
