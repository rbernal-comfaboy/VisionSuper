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


# Rol requerido para EJECUTAR la transicion hacia cada estado destino. Ej. para llegar a
# EN_REVISION (el operador termina su borrador y lo manda a revisar) el rol requerido es
# OPERADOR_AREA -- quien recibe/revisa despues es FIRMANTE, pero quien dispara ese paso es
# quien preparo el reporte. DEVUELTO (rechazar y devolver a borrador) requiere FIRMANTE/ADMIN;
# antes no tenia rol asignado y cualquier usuario autenticado podia rechazar un reporte.
ROLE_PERMISSIONS = {
    "BORRADOR": ["OPERADOR_AREA", "ADMIN"],
    "EN_REVISION": ["OPERADOR_AREA", "ADMIN"],
    "APROBADO_LIDER": ["FIRMANTE", "ADMIN"],
    "FIRMADO_DIRECTOR": ["FIRMANTE", "ADMIN"],
    "REPORTADO": ["FIRMANTE", "ADMIN"],
    "DEVUELTO": ["FIRMANTE", "ADMIN"],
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
    if not config and target_state == "FIRMADO_DIRECTOR":
        # Sin un WorkflowDefinition personalizado, este estado significa por su propio nombre
        # que el reporte ya fue firmado -- se exige la firma tambien en este flujo por defecto,
        # no solo cuando alguien configura un workflow a medida con "requires_signing".
        requires_sign = True

    if requires_sign:
        # signing_service.py usa los valores reales 'none' | 'local' | 'cloud' al firmar
        # (generate_unsigned / confirm_local_sign / init_cloud_sign). Antes este chequeo
        # comparaba contra 'sin_firma' | 'firma_local' | 'firma_nube_gse', que esos servicios
        # nunca escriben -- por lo que una firma real jamas habria sido reconocida aqui.
        signing_method = getattr(report, "signing_method", None) or "none"
        if signing_method in ("local", "cloud"):
            signed_content = getattr(report, "xml_signed_content", None)
            if not signed_content:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Esta transicion requiere firma digital. Complete el proceso de firma antes de continuar.",
                )
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Esta transicion requiere firma digital. El reporte todavia no ha sido firmado.",
            )

    report.status = target_state

    if target_state in ("REPORTADO", "REPORTED"):
        report.is_locked = True
        # reported_at es DateTime sin timezone; datetime.now(timezone.utc) es aware y
        # asyncpg rechaza mezclar aware/naive contra esa columna -- por eso REPORTADO,
        # el ultimo paso del flujo, fallaba con un 500 siempre que se llegaba hasta aqui.
        report.reported_at = datetime.utcnow()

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
