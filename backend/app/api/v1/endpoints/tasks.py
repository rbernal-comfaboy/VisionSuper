from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.services.auth_service import get_current_user
from app.services.workflow_engine import transition_report_state
from app.schemas.tasks import TaskListResponse, TaskItem, TaskAction

router = APIRouter(prefix="/tasks", tags=["Bandeja de Tareas"])


@router.get("/", response_model=TaskListResponse)
async def list_tasks(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_role_name = current_user.role.name

    workflow_configs = await db.execute(
        text("SELECT id, steps_config FROM workflow_definitions WHERE is_active = true"),
    )
    wf_rows = workflow_configs.fetchall()

    transitions_map = {}
    steps_map = {}
    for wf_id, steps_config in wf_rows:
        if not steps_config:
            continue
        transitions_map[str(wf_id)] = steps_config.get("transitions", [])
        steps_map[str(wf_id)] = {s["id"]: s for s in steps_config.get("steps", [])}

    current_user_id = str(current_user.id)

    reports_result = await db.execute(
        text("""
            SELECT r.id, r.status, r.period, r.signing_method, r.xml_signed_content IS NOT NULL as has_signed,
                   r.workflow_definition_id, t.code as template_code, t.name as template_name,
                   u.full_name as created_by_name, r.created_at, w.name as workflow_name
            FROM generated_report_repository r
            JOIN template_reports t ON r.template_report_id = t.id
            JOIN users u ON r.created_by_id = u.id
            LEFT JOIN workflow_definitions w ON r.workflow_definition_id = w.id
            ORDER BY r.created_at DESC
        """),
    )
    reports = reports_result.fetchall()

    tasks = []
    for r in reports:
        rid = str(r[0])
        status = r[1]
        wf_id = str(r[6]) if r[6] else None

        if wf_id and wf_id in transitions_map:
            trans_list = transitions_map[wf_id]
        elif wf_id:
            trans_list = []
        else:
            trans_list = []

        if not trans_list:
            continue

        available_actions = []
        wf_steps = steps_map.get(wf_id, {}) if wf_id else {}
        for t in trans_list:
            from_step = t.get("from") or t.get("from_step", "")
            if from_step == status:
                allowed_roles = t.get("allowed_roles", [])
                if user_role_name in allowed_roles:
                    target_step = wf_steps.get(t["to"], {})
                    assigned_ids = target_step.get("assigned_user_ids", [])
                    if assigned_ids and current_user_id not in assigned_ids:
                        continue
                    action_type = t.get("action")
                    if not action_type and target_step.get("requires_signing"):
                        action_type = "sign"
                    available_actions.append(TaskAction(
                        target_state=t["to"],
                        label=action_type or "approve",
                        action_type=action_type,
                    ))

        if not available_actions:
            continue

        signing_status = "none"
        if r[3]:
            if r[4]:
                signing_status = "signed"
            else:
                signing_status = "pending"

        tasks.append(TaskItem(
            report_id=rid,
            template_code=r[7] or "",
            template_name=r[8] or "",
            period=r[2] or "",
            status=status,
            created_by=r[9] or "",
            created_at=r[10].isoformat() if r[10] else None,
            signing_method=r[3] or "",
            signing_status=signing_status,
            workflow_name=r[11] or "",
            available_actions=available_actions,
        ))

    return TaskListResponse(tasks=tasks, total=len(tasks))


@router.post("/{report_id}/transition")
async def transition_from_task(
    report_id: str,
    target_state: str,
    observations: str = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = await transition_report_state(
        session=db,
        report_id=report_id,
        target_state=target_state,
        user=current_user,
        observations=observations,
    )
    return {
        "status": "ok",
        "report_id": report_id,
        "new_state": report.status,
        "message": f"Reporte movido a {target_state}",
    }
