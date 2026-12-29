from pydantic import BaseModel
from typing import Optional, List, Dict, Any


class RegulatoryFieldSpecResponse(BaseModel):
    field_name: str
    field_label: str
    xml_tag: Optional[str] = None
    order_index: int
    data_type: str
    max_length: Optional[int] = None
    min_length: Optional[int] = None
    numeric_min: Optional[float] = None
    numeric_max: Optional[float] = None
    date_format: Optional[str] = None
    is_required: bool
    domain_category: Optional[str] = None
    fk_field_of_report_code: Optional[str] = None
    description: Optional[str] = None

    class Config:
        from_attributes = True


class RegulatoryReportStructureResponse(BaseModel):
    code: str
    name: str
    chapter: str
    description: Optional[str] = None
    fk_report_code: Optional[str] = None
    xml_root: Optional[str] = None
    xml_row_tag: Optional[str] = None
    schema_version: Optional[str] = None
    periodicity: Optional[str] = None
    deadline_rule: Optional[Dict[str, Any]] = None
    signers: Optional[List[str]] = None
    delivery_format: Optional[str] = None
    applies_to_ccf: Optional[bool] = None
    exception_note: Optional[str] = None
    metadata_reviewed: Optional[bool] = None
    fields: List[RegulatoryFieldSpecResponse] = []

    class Config:
        from_attributes = True


class ValidateRecordsRequest(BaseModel):
    report_code: str
    records: List[Dict[str, Any]]
    # Si se pasa, solo se validan estos campos (obligatoriedad incluida) -- para fuentes
    # parciales donde solo un subconjunto de columnas de la plantilla aplica (ver "activar y
    # desactivar campos" en el mapeo de fuentes). Si se omite, se valida contra todos los
    # campos de la estructura (comportamiento de siempre).
    field_names: Optional[List[str]] = None
    # Datos adicionales para reglas de negocio cruzadas (ej. codigos de infraestructura del
    # 2-004A para validar el Codigo Infraestructura de 2-006A). Ver report_business_rules.py.
    context: Optional[Dict[str, Any]] = None


class FieldValidationError(BaseModel):
    row_index: int
    field_name: str
    message: str


class ValidateRecordsResponse(BaseModel):
    is_valid: bool
    total_records: int
    errors: List[FieldValidationError] = []


class ImportXmlRequest(BaseModel):
    code: str
    name: str
    chapter: str = "Personalizado"
    description: Optional[str] = None
    xml_content: str


class FieldSpecCreate(BaseModel):
    field_name: str
    field_label: str
    xml_tag: Optional[str] = None
    order_index: Optional[int] = None
    data_type: str = "ALFANUMERICO"
    max_length: Optional[int] = None
    is_required: bool = False
    domain_category: Optional[str] = None
    fk_field_of_report_code: Optional[str] = None
    description: Optional[str] = None


class FieldSpecUpdate(BaseModel):
    field_label: Optional[str] = None
    xml_tag: Optional[str] = None
    order_index: Optional[int] = None
    data_type: Optional[str] = None
    max_length: Optional[int] = None
    is_required: Optional[bool] = None
    domain_category: Optional[str] = None
    fk_field_of_report_code: Optional[str] = None
    description: Optional[str] = None
