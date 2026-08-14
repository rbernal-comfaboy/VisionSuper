from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from decimal import Decimal


class AggregationRequest(BaseModel):
    template_code: str
    period: str
    group_by_keys: List[str] = Field(
        ..., description="Llaves de agrupacion, ej: ['entidad', 'tipo_aporte']"
    )
    sum_columns: List[str] = Field(
        ..., description="Columnas a sumar, ej: ['aporte_total', 'num_afiliados']"
    )
    text_priority_rules: Optional[Dict[str, List[str]]] = Field(
        default={},
        description="Reglas de resolucion de texto por prioridad de fuente",
    )


class AggregationResponse(BaseModel):
    status: str
    rows_consolidated: int
    template_code: str
    period: str


class ReconciliationRequest(BaseModel):
    report_id: str
    control_total: float = Field(
        ..., description="Total contable de la semilla (debe cuadrar con el desglose)"
    )


class ReconciliationResponse(BaseModel):
    status: str
    is_squared: bool
    total_contabilidad: float
    total_reporte_xml: float
    difference_delta: float
    message: str


class AccountingBreakdownItem(BaseModel):
    entidad: str
    total_aporte: float


class AccountingBreakdownResponse(BaseModel):
    report_id: str
    breakdown: List[AccountingBreakdownItem]
    grand_total: float
