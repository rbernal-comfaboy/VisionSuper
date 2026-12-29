from pydantic import BaseModel
from typing import Optional, List


class TaskAction(BaseModel):
    target_state: str
    label: str
    action_type: Optional[str] = None


class TaskItem(BaseModel):
    report_id: str
    template_code: str
    template_name: Optional[str] = None
    period: str
    status: str
    created_by: Optional[str] = None
    created_at: Optional[str] = None
    signing_method: Optional[str] = None
    signing_status: Optional[str] = None
    workflow_name: Optional[str] = None
    available_actions: List[TaskAction]
    assigned_to_id: Optional[str] = None
    assigned_to_name: Optional[str] = None
    is_mine: bool = False


class TaskListResponse(BaseModel):
    tasks: List[TaskItem]
    total: int
