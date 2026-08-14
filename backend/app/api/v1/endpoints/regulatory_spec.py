from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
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
