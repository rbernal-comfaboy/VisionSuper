from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.models.reports_and_homologation import MasterHomologation
from app.schemas.reports import HomologationCreate, HomologationResponse
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/homologation", tags=["Homologacion"])


@router.post("/", response_model=HomologationResponse, status_code=status.HTTP_201_CREATED)
async def create_homologation(
    data: HomologationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
    category: str = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(MasterHomologation).where(MasterHomologation.is_active == True)
    if category:
        query = query.where(MasterHomologation.category == category)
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


@router.delete("/{homologation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_homologation(
    homologation_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role.name != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo ADMIN puede eliminar registros de homologacion"
        )

    homologation = await db.get(MasterHomologation, homologation_id)
    if not homologation:
        raise HTTPException(status_code=404, detail="Homologacion no encontrada")

    homologation.is_active = False
    await db.commit()
