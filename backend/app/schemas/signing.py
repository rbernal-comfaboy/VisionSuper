from pydantic import BaseModel, Field
from typing import Optional, Dict, Any
from datetime import datetime


class GenerateUnsignedRequest(BaseModel):
    report_id: str
    template_code: str
    cod_caja: str = Field(default="CCF023", description="Codigo de la Caja de Compensacion")
    cod_archivo: str = Field(default="2-001A", description="Codigo del archivo segun Circular")
    periodo: str = Field(..., min_length=2, max_length=2, description="Periodo MM")
    anio: str = Field(..., min_length=4, max_length=4, description="Anio YYYY")
    records: list = Field(default_factory=list, description="Registros para el XML")


class GenerateUnsignedResponse(BaseModel):
    status: str
    filename: str
    sha256_hash: str
    report_id: str
    message: str


class DownloadXmlResponse(BaseModel):
    filename: str
    xml_content: str
    sha256_hash: str
    report_id: str


class VerifyUploadResponse(BaseModel):
    is_valid: bool
    original_hash: str
    extracted_hash: Optional[str] = None
    message: str


class ConfirmLocalSignRequest(BaseModel):
    report_id: str
    signed_xml_content: str
    signature_hash: str
    certificate_info: Optional[Dict[str, Any]] = None


class ConfirmLocalSignResponse(BaseModel):
    status: str
    report_id: str
    message: str


class CloudSignInitResponse(BaseModel):
    status: str
    report_id: str
    gse_auth_url: Optional[str] = None
    message: str


class CloudSignCallbackRequest(BaseModel):
    report_id: str
    gse_transaction_id: str
    signed_xml_content: str
    signature_hash: str
    gse_timestamp: str
    certificate_info: Optional[Dict[str, Any]] = None


class CloudSignCallbackResponse(BaseModel):
    status: str
    report_id: str
    message: str


class SigningStatusResponse(BaseModel):
    report_id: str
    signing_method: Optional[str] = None
    is_signed: bool
    signature_hash: Optional[str] = None
    original_hash: Optional[str] = None
    certificate_info: Optional[Dict[str, Any]] = None
    gse_timestamp: Optional[str] = None
    gse_transaction_id: Optional[str] = None
    signed_at: Optional[str] = None


class VerifyGseResponse(BaseModel):
    is_valid: bool
    message: str
    certificate_info: Optional[Dict[str, Any]] = None
