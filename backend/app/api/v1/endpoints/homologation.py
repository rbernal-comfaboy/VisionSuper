from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select, Integer

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.models.reports_and_homologation import MasterHomologation
from app.schemas.reports import (
    HomologationCategorySummary,
    HomologationCreate,
    HomologationResponse,
    HomologationUpdate,
)
from app.services.auth_service import get_current_admin, get_current_user

router = APIRouter(prefix="/homologation", tags=["Homologacion"])


@router.get("/categories/summary", response_model=List[HomologationCategorySummary])
async def list_categories_summary(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(
            MasterHomologation.category,
            func.count(MasterHomologation.id),
            func.sum(func.cast(MasterHomologation.is_active, Integer)),
        ).group_by(MasterHomologation.category).order_by(MasterHomologation.category)
    )
    return [
        HomologationCategorySummary(category=row[0], total=row[1], active=row[2] or 0)
        for row in result.all()
    ]


@router.post("/", response_model=HomologationResponse, status_code=status.HTTP_201_CREATED)
async def create_homologation(
    data: HomologationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    existing = await db.execute(
        select(MasterHomologation).where(
            MasterHomologation.category == data.category,
            MasterHomologation.source_code == data.source_code,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(400, f"Ya existe el codigo '{data.source_code}' en la categoria '{data.category}'")

    homologation = MasterHomologation(
        category=data.category,
        source_code=data.source_code,
        target_code=data.target_code,
        description=data.description,
        is_active=True,
    )
    db.add(homologation)
    await db.commit()
    await db.refresh(homologation)
    return homologation


@router.get("/", response_model=List[HomologationResponse])
async def list_homologations(
    category: Optional[str] = None,
    include_inactive: bool = False,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(MasterHomologation)
    if not include_inactive:
        query = query.where(MasterHomologation.is_active == True)
    if category:
        query = query.where(MasterHomologation.category == category)
    query = query.order_by(MasterHomologation.category, MasterHomologation.source_code)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{homologation_id}", response_model=HomologationResponse)
async def get_homologation(
    homologation_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    homologation = await db.get(MasterHomologation, homologation_id)
    if not homologation:
        raise HTTPException(status_code=404, detail="Homologacion no encontrada")
    return homologation


@router.put("/{homologation_id}", response_model=HomologationResponse)
async def update_homologation(
    homologation_id: UUID,
    data: HomologationUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    homologation = await db.get(MasterHomologation, homologation_id)
    if not homologation:
        raise HTTPException(status_code=404, detail="Homologacion no encontrada")

    if data.source_code is not None:
        homologation.source_code = data.source_code
    if data.target_code is not None:
        homologation.target_code = data.target_code
    if data.description is not None:
        homologation.description = data.description
    if data.is_active is not None:
        homologation.is_active = data.is_active

    await db.commit()
    await db.refresh(homologation)
    return homologation


@router.delete("/{homologation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_homologation(
    homologation_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    homologation = await db.get(MasterHomologation, homologation_id)
    if not homologation:
        raise HTTPException(status_code=404, detail="Homologacion no encontrada")

    homologation.is_active = False
    await db.commit()
