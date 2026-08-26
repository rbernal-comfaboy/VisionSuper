from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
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
    errors = await validate_records_against_spec(db, request.report_code, request.records, request.field_names)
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
