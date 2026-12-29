from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.models.data_assistant import DataConnection
from app.schemas.regulatory_spec import (
    FieldSpecCreate,
    FieldSpecUpdate,
    ImportXmlRequest,
    RegulatoryFieldSpecResponse,
    RegulatoryReportStructureResponse,
    ValidateRecordsRequest,
    ValidateRecordsResponse,
)
from app.services.auth_service import get_current_admin, get_current_user
from app.services.regulatory_spec_service import (
    add_field,
    delete_field,
    delete_structure,
    get_report_structure,
    import_structure_from_xml,
    list_domain_categories,
    list_report_structures,
    update_field,
    validate_records_against_spec,
)
from app.services.ssf_catalog_sync_service import sync_ssf_dimension_catalog
from app.services import circular_xsd_service as xsd_svc
from app.services import circular_pdf_service as pdf_svc

router = APIRouter(prefix="/regulatory-spec", tags=["Catalogo Regulatorio"])


@router.get("/", response_model=List[RegulatoryReportStructureResponse])
async def list_structures(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await list_report_structures(db)


@router.get("/domain-categories/list")
async def get_domain_categories(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await list_domain_categories(db)


@router.post("/import-xsd/bundled")
async def import_bundled_xsd(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    """Carga/actualiza las 113 estructuras desde los XSD oficiales que trae la aplicacion."""
    return await xsd_svc.import_bundled_xsds(db)


@router.post("/import-xsd")
async def import_xsd_file(
    file: UploadFile = File(...),
    code: str = Form(None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    """Carga una estructura desde un XSD publicado por la Superintendencia (ej. una version
    nueva). El codigo se toma del parametro o del nombre del archivo (ej. 2-001A__...xsd)."""
    report_code = code or xsd_svc.code_from_filename(file.filename or "")
    if not report_code:
        raise HTTPException(400, "Indique el codigo de la estructura (ej. 2-001A)")
    return await xsd_svc.import_structure_from_xsd(db, report_code, await file.read())


@router.post("/pdf-proposals/load")
async def load_pdf_proposals(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    """Carga las propuestas extraidas del PDF del anexo tecnico (quedan PENDIENTES de revision)
    y crea las estructuras que se entregan en PDF."""
    return await pdf_svc.load_proposals(db)


@router.post("/schedule-proposals/load")
async def load_schedule_proposals(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_admin)):
    """Propone periodicidad, plazo y firmantes desde las tablas resumen de la Circular."""
    return await pdf_svc.load_schedule_proposals(db)


@router.post("/schedule-proposals/apply-verified")
async def apply_verified_schedules(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_admin)):
    return await pdf_svc.apply_verified_schedules(db, current_user.id)


@router.get("/review/summary")
async def review_summary(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await pdf_svc.review_summary(db)


@router.get("/{report_code}/proposals")
async def list_report_proposals(
    report_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await pdf_svc.list_proposals(db, report_code)


@router.post("/{report_code}/proposals/{action}")
async def resolve_report_proposals(
    report_code: str,
    action: str,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    """action: apply | reject. payload: {"ids": [...] o null para todas, "overrides": {id: {...}}}"""
    if action not in ("apply", "reject"):
        raise HTTPException(400, "Accion invalida")
    return await pdf_svc.resolve_proposals(
        db, report_code, payload.get("ids"), action, current_user.id, payload.get("overrides"))


@router.put("/{report_code}/meta")
async def update_structure_meta(
    report_code: str,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    return await pdf_svc.update_structure_meta(db, report_code, payload)


@router.post("/import-xml")
async def import_xml(
    request: ImportXmlRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    return await import_structure_from_xml(
        db, request.xml_content, request.code, request.name, request.chapter, request.description,
    )


@router.post("/{report_code}/fields", response_model=RegulatoryFieldSpecResponse)
async def create_field(
    report_code: str,
    request: FieldSpecCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    field = await add_field(db, report_code, request.model_dump())
    return field


@router.put("/{report_code}/fields/{field_name}", response_model=RegulatoryFieldSpecResponse)
async def edit_field(
    report_code: str,
    field_name: str,
    request: FieldSpecUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    field = await update_field(db, report_code, field_name, request.model_dump(exclude_unset=True))
    return field


@router.delete("/{report_code}/fields/{field_name}")
async def remove_field(
    report_code: str,
    field_name: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    await delete_field(db, report_code, field_name)
    return {"status": "ok", "message": f"Campo '{field_name}' eliminado"}


@router.delete("/{report_code}")
async def remove_structure(
    report_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    await delete_structure(db, report_code)
    return {"status": "ok", "message": f"Estructura '{report_code}' eliminada"}


@router.get("/{report_code}", response_model=RegulatoryReportStructureResponse)
async def get_structure(
    report_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    structure = await get_report_structure(db, report_code)
    if structure is None:
        raise HTTPException(status_code=404, detail=f"No hay especificacion cargada para '{report_code}'")
    return structure


@router.post("/validate", response_model=ValidateRecordsResponse)
async def validate_records(
    request: ValidateRecordsRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    errors = await validate_records_against_spec(
        db, request.report_code, request.records, request.field_names, request.context
    )
    return ValidateRecordsResponse(
        is_valid=len(errors) == 0,
        total_records=len(request.records),
        errors=errors,
    )


@router.post("/sync-ssf-catalog/{connection_id}")
async def sync_ssf_catalog(
    connection_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role is None or current_user.role.name != "ADMIN":
        raise HTTPException(403, "Solo un Administrador puede sincronizar el catalogo regulatorio")
    connection = await db.get(DataConnection, connection_id)
    if not connection or connection.deleted_at:
        raise HTTPException(404, "Conexion no encontrada")
    if connection.connector_type != "sqlserver":
        raise HTTPException(400, "La conexion debe ser de tipo sqlserver")
    return await sync_ssf_dimension_catalog(db, connection.config)
