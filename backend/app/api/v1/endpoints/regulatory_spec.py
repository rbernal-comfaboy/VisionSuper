from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.models.data_assistant import DataConnection
from app.schemas.regulatory_spec import (
    RegulatoryReportStructureResponse,
    ValidateRecordsRequest,
    ValidateRecordsResponse,
)
from app.services.auth_service import get_current_user
from app.services.regulatory_spec_service import (
    get_report_structure,
    list_report_structures,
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
    errors = await validate_records_against_spec(db, request.report_code, request.records)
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
