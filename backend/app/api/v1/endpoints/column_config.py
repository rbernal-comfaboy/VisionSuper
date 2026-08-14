from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.column_config import (
    ColumnConfigCreate,
    ColumnConfigResponse,
    ColumnConfigUpsert,
    ColumnDefinition,
)
from app.services.auth_service import get_current_user
from app.services.column_config_service import (
    get_column_config,
    upsert_column_config,
    delete_column_config,
    list_all_configs,
)

router = APIRouter(
    prefix="/column-config", tags=["Configuracion de Columnas WebGrid"]
)


@router.get("/template/{template_code}")
async def get_config(
    template_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    columns = await get_column_config(db, template_code)
    if columns is None:
        raise HTTPException(
            status_code=404,
            detail=f"No hay configuracion para el template '{template_code}'",
        )
    return {"template_code": template_code, "columns": columns}


@router.post("/template/{template_code}", response_model=dict)
async def upsert_config(
    template_code: str,
    request: ColumnConfigUpsert,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    cols_dicts = [col.model_dump() for col in request.columns]
    result = await upsert_column_config(db, template_code, cols_dicts)
    return result


@router.delete("/template/{template_code}")
async def delete_config(
    template_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    deleted = await delete_column_config(db, template_code)
    if not deleted:
        raise HTTPException(
            status_code=404, detail="Configuracion no encontrada"
        )
    return {"status": "deleted", "template_code": template_code}


@router.get("/all")
async def get_all_configs(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await list_all_configs(db)
