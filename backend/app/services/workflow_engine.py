from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.reports_and_homologation import GeneratedReportRepository
from app.models.auth_and_templates import User
from app.services.notification_service import notify_users_on_transition

VALID_TRANSITIONS = {
    "BORRADOR": ["EN_REVISION"],
    "EN_REVISION": ["APROBADO_LIDER", "DEVUELTO"],
    "DEVUELTO": ["BORRADOR"],
    "APROBADO_LIDER": ["FIRMADO_DIRECTOR", "DEVUELTO"],
    "FIRMADO_DIRECTOR": ["REPORTADO"],
}

ROLE_PERMISSIONS = {
    "BORRADOR": ["OPERADOR_AREA", "ADMIN"],
    "EN_REVISION": ["FIRMANTE", "ADMIN"],
    "APROBADO_LIDER": ["FIRMANTE", "ADMIN"],
    "FIRMADO_DIRECTOR": ["ADMIN"],
    "REPORTADO": ["ADMIN"],
}


async def _get_workflow_config(session: AsyncSession, workflow_def_id: str) -> dict | None:
    result = await session.execute(
        text("SELECT steps_config FROM workflow_definitions WHERE id = :wid"),
        {"wid": workflow_def_id},
    )
    row = result.fetchone()
    if row and row[0]:
        return row[0]
    return None


def _build_transitions_map(steps_config: dict) -> dict:
    transitions = {}
    for t in steps_config.get("transitions", []):
        from_step = t.get("from") or t.get("from_step", "")
        to_step = t.get("to", "")
        allowed = t.get("allowed_roles", [])
        action = t.get("action")
        if from_step not in transitions:
            transitions[from_step] = []
        transitions[from_step].append({
            "to": to_step,
            "allowed_roles": allowed,
            "action": action,
        })
    return transitions


def _build_steps_map(steps_config: dict) -> dict:
    steps = {}
    for s in steps_config.get("steps", []):
        steps[s["id"]] = s
    return steps


async def transition_report_state(
    session: AsyncSession,
    report_id: str,
    target_state: str,
    user: User,
    observations: str = None,
) -> GeneratedReportRepository:
    report = await session.get(GeneratedReportRepository, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")

    current_state = report.status

    if report.is_locked and user.role.name != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="El reporte esta bloqueado. Requiere permiso de Administrador.",
        )

    config = None
    if report.workflow_definition_id:
        config = await _get_workflow_config(session, report.workflow_definition_id)

    if config:
        transitions_map = _build_transitions_map(config)
        allowed = transitions_map.get(current_state, [])
        target = next((t for t in allowed if t["to"] == target_state), None)
        if not target and user.role.name != "ADMIN":
            raise HTTPException(
                status_code=400,
                detail=f"Transicion invalida segun flujo: No se puede pasar de '{current_state}' a '{target_state}'.",
            )
        if target and user.role.name not in target["allowed_roles"] and user.role.name != "ADMIN":
            raise HTTPException(
                status_code=403,
                detail=f"El rol '{user.role.name}' no esta autorizado para esta transicion.",
            )
    else:
        allowed_next_states = VALID_TRANSITIONS.get(current_state, [])
        if target_state not in allowed_next_states and user.role.name != "ADMIN":
            raise HTTPException(
                status_code=400,
                detail=f"Transicion invalida: No se puede pasar de '{current_state}' a '{target_state}'.",
            )
        required_roles = ROLE_PERMISSIONS.get(target_state, [])
        if required_roles and user.role.name not in required_roles and user.role.name != "ADMIN":
            raise HTTPException(
                status_code=403,
                detail=f"El rol '{user.role.name}' no esta autorizado para ejecutar la transicion a '{target_state}'.",
            )

    requires_sign = False
    if config and target and target.get("action") == "sign":
        requires_sign = True
    if config and not requires_sign:
        steps_map = _build_steps_map(config)
        target_step = steps_map.get(target_state)
        if target_step and target_step.get("requires_signing"):
            requires_sign = True

    if requires_sign:
        signing_method = getattr(report, "signing_method", None) or "sin_firma"
        if signing_method in ("firma_local", "firma_nube_gse"):
            signed_content = getattr(report, "xml_signed_content", None)
            if not signed_content:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Esta transicion requiere firma digital. Complete el proceso de firma antes de continuar.",
                )
        elif signing_method != "sin_firma":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Metodo de firma '{signing_method}' no soportado para esta transicion.",
            )

    report.status = target_state

    if target_state in ("REPORTADO", "REPORTED"):
        report.is_locked = True
        report.reported_at = datetime.now(timezone.utc)

    await session.commit()
    await session.refresh(report)

    try:
        template = await session.get(report.__class__, report.id)
        if template:
            tpl_result = await session.execute(
                text("SELECT code FROM template_reports WHERE id = :tid"),
                {"tid": report.template_report_id},
            )
            tpl_row = tpl_result.fetchone()
            report_info = {
                "template_code": tpl_row[0] if tpl_row else "",
                "period": report.period,
            }
            await notify_users_on_transition(
                session, str(report.id), current_state, target_state, report_info,
            )
    except Exception:
        pass

    return report


async def get_workflow_status(
    session: AsyncSession,
    report_id: str,
) -> dict:
    report = await session.get(GeneratedReportRepository, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")

    allowed_next = []
    config = None
    if report.workflow_definition_id:
        config = await _get_workflow_config(session, report.workflow_definition_id)

    if config:
        transitions_map = _build_transitions_map(config)
        allowed = transitions_map.get(report.status, [])
        allowed_next = [t["to"] for t in allowed]
    else:
        allowed_next = VALID_TRANSITIONS.get(report.status, [])

    return {
        "report_id": report_id,
        "current_state": report.status,
        "is_locked": report.is_locked,
        "allowed_next_states": allowed_next,
        "reported_at": report.reported_at.isoformat() if report.reported_at else None,
    }
