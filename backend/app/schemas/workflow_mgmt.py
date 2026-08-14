from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List


class WorkflowStep(BaseModel):
    id: str
    name: str
    order: int
    color: str = "bg-slate-500"
    requires_signing: bool = False
    assigned_user_ids: List[str] = []


class WorkflowTransition(BaseModel):
    from_step: str = Field(..., alias="from")
    to: str
    allowed_roles: List[str]
    action: Optional[str] = None  # "sign" para transicion de firma digital, None para normal


class WorkflowCreate(BaseModel):
    name: str
    description: Optional[str] = None
    steps: List[WorkflowStep]
    transitions: List[WorkflowTransition]
    is_active: bool = True


class WorkflowUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    steps: Optional[List[WorkflowStep]] = None
    transitions: Optional[List[WorkflowTransition]] = None
    is_active: Optional[bool] = None


class WorkflowResponse(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    steps_config: Dict[str, Any]
    is_active: bool
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class WorkflowListResponse(BaseModel):
    workflows: List[WorkflowResponse]
    total: int


class RoleCreate(BaseModel):
    name: str
    description: Optional[str] = None
    permissions: Dict[str, Any] = {}
    module_permissions: Dict[str, List[str]] = {}


class RoleUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    permissions: Optional[Dict[str, Any]] = None
    module_permissions: Optional[Dict[str, List[str]]] = None


class RoleResponse(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    permissions: Dict[str, Any] = {}
    module_permissions: Dict[str, List[str]] = {}
    created_at: Optional[str] = None


class RoleListResponse(BaseModel):
    roles: List[RoleResponse]
    total: int


class UserCreateRequest(BaseModel):
    email: str
    password: str
    full_name: str
    role_id: str
    is_active: bool = True


class UserUpdateRequest(BaseModel):
    email: Optional[str] = None
    full_name: Optional[str] = None
    password: Optional[str] = None
    role_id: Optional[str] = None
    is_active: Optional[bool] = None


class UserListResponse(BaseModel):
    id: str
    email: str
    full_name: str
    is_active: bool
    role_name: Optional[str] = None
    role_id: Optional[str] = None
    created_at: Optional[str] = None


class UserListAllResponse(BaseModel):
    users: List[UserListResponse]
    total: int
