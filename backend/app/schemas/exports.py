from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime


class XMLGenerationRequest(BaseModel):
    report_id: str
    template_code: str
    cod_caja: str = Field(..., description="Codigo de la Caja de Compensacion")
    cod_archivo: str = Field(..., description="Codigo del archivo segun Circular")
    periodo: str = Field(..., min_length=2, max_length=2, description="Periodo MM")
    anio: str = Field(..., min_length=4, max_length=4, description="Anio YYYY")
    records: List[Dict[str, Any]] = Field(..., description="Registros para el XML")


class XMLGenerationResponse(BaseModel):
    status: str
    filename: str
    xml_size_bytes: int
    sha256_hash: str
    report_id: str


class SignRequest(BaseModel):
    report_id: str
    pfx_filename: Optional[str] = Field(
        None, description="Nombre del archivo .p12/.pfx en el servidor"
    )
    pfx_password: str = Field(..., description="Password del certificado")


class SignResponse(BaseModel):
    status: str
    sha256_hash: str
    signed_at: str
    report_id: str


class TransitionRequest(BaseModel):
    target_state: str = Field(
        ...,
        description="Estado destino: EN_REVISION, APROBADO_LIDER, FIRMADO_DIRECTOR, DEVUELTO, BORRADOR",
    )
    observations: Optional[str] = None


class TransitionResponse(BaseModel):
    status: str
    report_id: str
    previous_state: str
    new_state: str
    is_locked: bool


class WorkflowStatusResponse(BaseModel):
    report_id: str
    current_state: str
    is_locked: bool
    allowed_next_states: List[str]
    reported_at: Optional[str] = None
