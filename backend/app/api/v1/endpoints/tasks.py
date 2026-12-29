from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.services.auth_service import get_current_user
from app.services.workflow_engine import transition_report_state, VALID_TRANSITIONS, ROLE_PERMISSIONS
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
                   u.full_name as created_by_name, r.created_at, w.name as workflow_name,
                   r.assigned_to_id, a.full_name as assigned_to_name
            FROM generated_report_repository r
            JOIN template_reports t ON r.template_report_id = t.id
            JOIN users u ON r.created_by_id = u.id
            LEFT JOIN workflow_definitions w ON r.workflow_definition_id = w.id
            LEFT JOIN users a ON r.assigned_to_id = a.id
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
        else:
            # Sin workflow_definition propio (la mayoria de los reportes hoy), el reporte usa
            # el flujo por defecto (VALID_TRANSITIONS/ROLE_PERMISSIONS de workflow_engine.py).
            # Antes esta rama dejaba trans_list=[] y el "if not trans_list: continue" de abajo
            # ocultaba por completo estos reportes de la Bandeja -- nadie los veia como
            # pendientes aunque les tocara aprobarlos o firmarlos.
            trans_list = [
                {"from": status, "to": to_state, "allowed_roles": ROLE_PERMISSIONS.get(to_state, [])}
                for to_state in VALID_TRANSITIONS.get(status, [])
            ]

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
                    if not action_type and not wf_id and t["to"] == "FIRMADO_DIRECTOR":
                        # Flujo por defecto: FIRMADO_DIRECTOR siempre exige firma (ver
                        # workflow_engine.transition_report_state), aunque no haya un
                        # workflow_definition propio con requires_signing.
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
            # Indices reales de la consulta SELECT de arriba (confirmados fila por fila
            # contra la base): antes esta construccion usaba indices corridos en +1
            # (template_code=r[7] en vez de r[6], etc.) -- nunca se habia notado porque el
            # "if not trans_list: continue" de mas arriba dejaba la Bandeja vacia para casi
            # todo reporte (ver #9), asi que este bloque casi nunca se alcanzaba.
            template_code=r[6] or "",
            template_name=r[7] or "",
            period=r[2] or "",
            status=status,
            created_by=r[8] or "",
            created_at=r[9].isoformat() if r[9] else None,
            signing_method=r[3] or "",
            signing_status=signing_status,
            workflow_name=r[10] or "",
            available_actions=available_actions,
            assigned_to_id=str(r[11]) if r[11] else None,
            assigned_to_name=r[12] or None,
            is_mine=str(r[11]) == current_user_id if r[11] else False,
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


@router.post("/{report_id}/assign")
async def assign_task(
    report_id: str,
    assigned_to_id: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Asigna (o quita la asignacion con assigned_to_id=None) un reporte a un usuario -- la
    base de 'reportes que se le asignen' (Eje 2, #11). Cualquier usuario autenticado puede
    tomar un reporte para si mismo (assigned_to_id = su propio id); asignarselo a otra persona
    requiere ADMIN, para que un usuario no reasigne el trabajo de otro sin permiso."""
    if assigned_to_id and assigned_to_id != str(current_user.id) and current_user.role.name != "ADMIN":
        raise HTTPException(403, "Solo un administrador puede asignar un reporte a otro usuario")
    result = await db.execute(
        text("UPDATE generated_report_repository SET assigned_to_id = :aid WHERE id = :rid RETURNING id"),
        {"aid": assigned_to_id, "rid": report_id},
    )
    if not result.fetchone():
        raise HTTPException(404, "Reporte no encontrado")
    await db.commit()
    return {"status": "ok", "report_id": report_id, "assigned_to_id": assigned_to_id}
