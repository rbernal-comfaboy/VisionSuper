from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.services import data_source_service as svc
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/data-sources", tags=["Fuentes de datos"])


class DataSourceIn(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    connection_id: Optional[str] = None
    query_sql: Optional[str] = None
    fields: Optional[List[Dict[str, Any]]] = None


class PreviewIn(BaseModel):
    connection_id: str
    query_sql: Optional[str] = ""
    period: Optional[str] = None
    periodicity: Optional[str] = None


@router.get("/")
async def list_sources(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await svc.list_data_sources(db)


@router.post("/")
async def create_source(payload: DataSourceIn, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await svc.create_data_source(db, payload.model_dump(), current_user.id)


@router.post("/preview")
async def preview_query(payload: PreviewIn, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await svc.preview(db, payload.connection_id, payload.query_sql, payload.period, periodicity=payload.periodicity)


@router.get("/lineage/{report_code}/{period}")
async def lineage(report_code: str, period: str, db: AsyncSession = Depends(get_db),
                  current_user: User = Depends(get_current_user)):
    return await svc.report_lineage(db, report_code, period)


@router.get("/{ds_id}")
async def get_source(ds_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await svc.get_data_source(db, ds_id)


@router.post("/{ds_id}/preview")
async def preview_source(ds_id: str, period: Optional[str] = None, periodicity: Optional[str] = None,
                         db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = await svc.get_data_source(db, ds_id)
    return await svc.preview(db, ds["connection_id"], ds["query_sql"], period, ds_id, periodicity)


@router.post("/{ds_id}/records")
async def source_records(ds_id: str, period: Optional[str] = None, periodicity: Optional[str] = None,
                         db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Todos los registros que trae la fuente para el periodo (para el visor y la tabla dinamica)."""
    return await svc.fetch_records(db, ds_id, period, periodicity)


@router.put("/{ds_id}")
async def update_source(ds_id: str, payload: DataSourceIn, db: AsyncSession = Depends(get_db),
                        current_user: User = Depends(get_current_user)):
    return await svc.update_data_source(db, ds_id, payload.model_dump(exclude_unset=True))


@router.delete("/{ds_id}")
async def delete_source(ds_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await svc.delete_data_source(db, ds_id)
    return {"ok": True}
