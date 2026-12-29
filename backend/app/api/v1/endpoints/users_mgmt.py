from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.workflow_mgmt import (
    RoleCreate,
    RoleUpdate,
    RoleResponse,
    RoleListResponse,
    UserCreateRequest,
    UserUpdateRequest,
    UserListResponse,
    UserListAllResponse,
)
from app.services.auth_service import get_current_user, get_current_admin, get_password_hash

router = APIRouter(
    prefix="/admin", tags=["Administracion de Usuarios y Roles"]
)


# --- ROLES ---

@router.post("/roles", response_model=RoleResponse)
async def create_role(
    request: RoleCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    result = await db.execute(
        text("""
            INSERT INTO roles (name, description, permissions, module_permissions)
            VALUES (:name, :desc, CAST(:perms AS JSONB), CAST(:mod_perms AS JSONB))
            RETURNING id, name, description, permissions, module_permissions, created_at
        """),
        {
            "name": request.name,
            "desc": request.description,
            "perms": request.permissions,
            "mod_perms": request.module_permissions,
        },
    )
    await db.commit()
    row = result.fetchone()
    return _format_role(row)


@router.get("/roles", response_model=RoleListResponse)
async def list_roles(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT id, name, description, permissions, module_permissions, created_at
            FROM roles ORDER BY name
        """),
    )
    rows = result.fetchall()
    roles = [_format_role(r) for r in rows]
    return {"roles": roles, "total": len(roles)}


@router.get("/roles/{role_id}", response_model=RoleResponse)
async def get_role(
    role_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT id, name, description, permissions, module_permissions, created_at
            FROM roles WHERE id = :rid
        """),
        {"rid": role_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Rol no encontrado")
    return _format_role(row)


@router.put("/roles/{role_id}", response_model=RoleResponse)
async def update_role(
    role_id: str,
    request: RoleUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    fields = []
    params = {"rid": role_id}
    if request.name is not None:
        fields.append("name = :name")
        params["name"] = request.name
    if request.description is not None:
        fields.append("description = :desc")
        params["desc"] = request.description
    if request.permissions is not None:
        fields.append("permissions = CAST(:perms AS JSONB)")
        params["perms"] = request.permissions
    if request.module_permissions is not None:
        fields.append("module_permissions = CAST(:mod_perms AS JSONB)")
        params["mod_perms"] = request.module_permissions

    if not fields:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar")

    set_clause = ", ".join(fields)
    result = await db.execute(
        text(f"""
            UPDATE roles SET {set_clause} WHERE id = :rid
            RETURNING id, name, description, permissions, module_permissions, created_at
        """),
        params,
    )
    await db.commit()
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Rol no encontrado")
    return _format_role(row)


@router.delete("/roles/{role_id}")
async def delete_role(
    role_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    result = await db.execute(
        text("DELETE FROM roles WHERE id = :rid RETURNING id"),
        {"rid": role_id},
    )
    await db.commit()
    if not result.fetchone():
        raise HTTPException(status_code=404, detail="Rol no encontrado")
    return {"status": "ok", "message": "Rol eliminado"}


# --- USERS ---

@router.post("/users", response_model=UserListResponse)
async def create_user(
    request: UserCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    result = await db.execute(
        text("""
            INSERT INTO users (email, hashed_password, full_name, is_active, role_id)
            VALUES (:email, :pwd, :name, :active, :rid)
            RETURNING id, email, full_name, is_active, role_id, created_at
        """),
        {
            "email": request.email,
            "pwd": get_password_hash(request.password),
            "name": request.full_name,
            "active": request.is_active,
            "rid": request.role_id,
        },
    )
    await db.commit()
    row = result.fetchone()
    return await _format_user(row[0], db)


@router.get("/users", response_model=UserListAllResponse)
async def list_users(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        text("""
            SELECT u.id, u.email, u.full_name, u.is_active, u.role_id,
                   r.name as role_name, u.created_at
            FROM users u LEFT JOIN roles r ON u.role_id = r.id
            ORDER BY u.created_at DESC
        """),
    )
    rows = result.fetchall()
    users = [
        {
            "id": str(r[0]),
            "email": r[1],
            "full_name": r[2],
            "is_active": r[3],
            "role_id": str(r[4]) if r[4] else None,
            "role_name": r[5],
            "created_at": r[6].isoformat() if r[6] else None,
        }
        for r in rows
    ]
    return {"users": users, "total": len(users)}


@router.get("/users/{user_id}", response_model=UserListResponse)
async def get_user(
    user_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await _format_user(user_id, db)


@router.put("/users/{user_id}", response_model=UserListResponse)
async def update_user(
    user_id: str,
    request: UserUpdateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    fields = []
    params = {"uid": user_id}
    if request.email is not None:
        fields.append("email = :email")
        params["email"] = request.email
    if request.full_name is not None:
        fields.append("full_name = :name")
        params["name"] = request.full_name
    if request.password is not None:
        fields.append("hashed_password = :pwd")
        params["pwd"] = get_password_hash(request.password)
    if request.role_id is not None:
        fields.append("role_id = :rid")
        params["rid"] = request.role_id
    if request.is_active is not None:
        fields.append("is_active = :active")
        params["active"] = request.is_active

    if not fields:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar")

    set_clause = ", ".join(fields)
    await db.execute(
        text(f"UPDATE users SET {set_clause} WHERE id = :uid"),
        params,
    )
    await db.commit()
    return await _format_user(user_id, db)


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    result = await db.execute(
        text("DELETE FROM users WHERE id = :uid RETURNING id"),
        {"uid": user_id},
    )
    await db.commit()
    if not result.fetchone():
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return {"status": "ok", "message": "Usuario eliminado"}


async def _format_user(user_id: str, db: AsyncSession) -> dict:
    result = await db.execute(
        text("""
            SELECT u.id, u.email, u.full_name, u.is_active, u.role_id,
                   r.name as role_name, u.created_at
            FROM users u LEFT JOIN roles r ON u.role_id = r.id
            WHERE u.id = :uid
        """),
        {"uid": user_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return {
        "id": str(row[0]),
        "email": row[1],
        "full_name": row[2],
        "is_active": row[3],
        "role_id": str(row[4]) if row[4] else None,
        "role_name": row[5],
        "created_at": row[6].isoformat() if row[6] else None,
    }


def _format_role(row) -> dict:
    return {
        "id": str(row[0]),
        "name": row[1],
        "description": row[2],
        "permissions": row[3] if isinstance(row[3], dict) else {},
        "module_permissions": row[4] if isinstance(row[4], dict) else {},
        "created_at": row[5].isoformat() if row[5] else None,
    }
