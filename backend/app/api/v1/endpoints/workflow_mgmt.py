from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.workflow_mgmt import (
    WorkflowCreate,
    WorkflowUpdate,
    WorkflowResponse,
    WorkflowListResponse,
)
from app.services.auth_service import get_current_user, get_current_admin

router = APIRouter(
    prefix="/workflow-definitions", tags=["Gestion de Flujos (Workflow)"]
)


@router.post("/", response_model=WorkflowResponse)
async def create_workflow(
    request: WorkflowCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    steps_config = {
        "steps": [s.model_dump() for s in request.steps],
        "transitions": [t.model_dump(by_alias=True) for t in request.transitions],
    }
    result = await db.execute(
        text("""
            INSERT INTO workflow_definitions (name, description, steps_config, is_active)
            VALUES (:name, :desc, CAST(:config AS JSONB), :active)
            RETURNING id, name, description, steps_config, is_active, created_at, updated_at
        """),
        {
            "name": request.name,
            "desc": request.description,
            "config": steps_config,
            "active": request.is_active,
        },
    )
    await db.commit()
    row = result.fetchone()
    return _format_workflow(row)


@router.get("/", response_model=WorkflowListResponse)
async def list_workflows(
    active_only: bool = False,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    where = "WHERE is_active = true" if active_only else ""
    result = await db.execute(
        text(f"""
            SELECT id, name, description, steps_config, is_active, created_at, updated_at
            FROM workflow_definitions {where}
            ORDER BY created_at DESC
        """),
    )
    rows = result.fetchall()
    workflows = [_format_workflow(r) for r in rows]
    return {"workflows": workflows, "total": len(workflows)}


@router.get("/{workflow_id}", response_model=WorkflowResponse)
async def get_workflow(
    workflow_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT id, name, description, steps_config, is_active, created_at, updated_at
            FROM workflow_definitions WHERE id = :wid
        """),
        {"wid": workflow_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Workflow no encontrado")
    return _format_workflow(row)


@router.put("/{workflow_id}", response_model=WorkflowResponse)
async def update_workflow(
    workflow_id: str,
    request: WorkflowUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    fields = []
    params = {"wid": workflow_id}
    if request.name is not None:
        fields.append("name = :name")
        params["name"] = request.name
    if request.description is not None:
        fields.append("description = :desc")
        params["desc"] = request.description
    if request.is_active is not None:
        fields.append("is_active = :active")
        params["active"] = request.is_active
    if request.steps is not None and request.transitions is not None:
        steps_config = {
            "steps": [s.model_dump() for s in request.steps],
            "transitions": [t.model_dump(by_alias=True) for t in request.transitions],
        }
        fields.append("steps_config = CAST(:config AS JSONB)")
        params["config"] = steps_config

    if not fields:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar")

    fields.append("updated_at = now()")
    set_clause = ", ".join(fields)

    result = await db.execute(
        text(f"""
            UPDATE workflow_definitions
            SET {set_clause}
            WHERE id = :wid
            RETURNING id, name, description, steps_config, is_active, created_at, updated_at
        """),
        params,
    )
    await db.commit()
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Workflow no encontrado")
    return _format_workflow(row)


@router.delete("/{workflow_id}")
async def delete_workflow(
    workflow_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    result = await db.execute(
        text("DELETE FROM workflow_definitions WHERE id = :wid RETURNING id"),
        {"wid": workflow_id},
    )
    await db.commit()
    if not result.fetchone():
        raise HTTPException(status_code=404, detail="Workflow no encontrado")
    return {"status": "ok", "message": "Workflow eliminado"}


def _format_workflow(row) -> dict:
    return {
        "id": str(row[0]),
        "name": row[1],
        "description": row[2],
        "steps_config": row[3] if isinstance(row[3], dict) else {},
        "is_active": row[4],
        "created_at": row[5].isoformat() if row[5] else None,
        "updated_at": row[6].isoformat() if len(row) > 6 and row[6] else None,
    }
