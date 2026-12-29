import logging
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.reports_and_homologation import GeneratedReportRepository
from app.models.auth_and_templates import User
from app.services.notification_service import notify_users_on_transition

logger = logging.getLogger(__name__)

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

    if target_state == "DEVUELTO" and not (observations and observations.strip()):
        # Antes se podia devolver un reporte sin decir por que -- quien lo retoma en BORRADOR
        # no tenia de donde enterarse que corregir salvo que el revisor hubiera escrito algo
        # por su cuenta.
        raise HTTPException(
            status_code=400,
            detail="Para devolver un reporte debe indicar el motivo en las observaciones.",
        )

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

    is_pdf_delivery = bool((await session.execute(
        text("SELECT pdf_content IS NOT NULL FROM generated_report_repository WHERE id = :r"),
        {"r": report.id},
    )).scalar())

    if requires_sign and is_pdf_delivery:
        # Entregas en PDF (actas, certificaciones): la firma es la del Director registrada
        # sobre el hash del documento (ver circular_compliance_service.sign_report).
        from app.services.circular_compliance_service import signature_status
        st = await signature_status(session, str(report.id))
        director = next((r for r in st["required"] if r["title"] == "Director Administrativo"), None)
        if (director and not director["signed"]) or not st["signatures"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Esta transicion requiere la firma del documento PDF por el Director Administrativo.",
            )
        requires_sign = False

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

    if target_state in ("REPORTADO", "REPORTED"):
        # Circular 1-014: cada archivo debe venir firmado por los responsables que exige su
        # estructura (Director, Revisor Fiscal, Contador...), sobre la version actual.
        from app.services.circular_compliance_service import assert_signatures_complete
        await assert_signatures_complete(session, report)

    report.status = target_state

    if target_state in ("REPORTADO", "REPORTED"):
        report.is_locked = True
        # reported_at es DateTime sin timezone; datetime.now(timezone.utc) es aware y
        # asyncpg rechaza mezclar aware/naive contra esa columna -- por eso REPORTADO,
        # el ultimo paso del flujo, fallaba con un 500 siempre que se llegaba hasta aqui.
        report.reported_at = datetime.utcnow()

    # Roles que pueden ejecutar el SIGUIENTE paso desde el nuevo estado -- es a quien le
    # corresponde actuar ahora, no "todos los usuarios activos" (ver notify_users_on_transition).
    if config:
        transitions_map = _build_transitions_map(config)
        next_roles = sorted({r for t in transitions_map.get(target_state, []) for r in t.get("allowed_roles", [])})
    else:
        next_roles = ROLE_PERMISSIONS.get(target_state, [])

    if target_state == "DEVUELTO":
        # Al devolver, a quien le toca actuar es quien creo el reporte (retoma su borrador),
        # no un rol generico.
        report.assigned_to_id = report.created_by_id
    elif next_roles and report.assigned_to_id is None:
        # Auto-asignacion simple: el primer usuario activo con el rol que exige el siguiente
        # paso, si el reporte todavia no tiene a nadie asignado (un ADMIN puede reasignarlo
        # despues via /tasks/{id}/assign).
        candidate = await session.execute(
            text(
                "SELECT u.id FROM users u JOIN roles r ON u.role_id = r.id "
                "WHERE u.is_active = true AND r.name = ANY(:roles) ORDER BY u.created_at LIMIT 1"
            ),
            {"roles": next_roles},
        )
        candidate_row = candidate.fetchone()
        if candidate_row:
            report.assigned_to_id = candidate_row[0]

    await session.commit()
    await session.refresh(report)

    try:
        # Eje 2, item 16: historial de aprobacion visible (pestaña "Historial" en el detalle
        # del reporte) -- antes el endpoint /report-history/audit-log existia pero nada lo
        # llamaba automaticamente en una transicion real, asi que la pestaña siempre estaba vacia.
        import json as _json
        await session.execute(
            text(
                "INSERT INTO report_audit_log "
                "(report_id, action, previous_status, new_status, user_id, user_name, metadata) "
                "VALUES (:rid, 'TRANSITION', :prev, :new, :uid, :uname, CAST(:meta AS JSONB))"
            ),
            {
                "rid": report.id, "prev": current_state, "new": target_state,
                "uid": user.id, "uname": user.full_name,
                "meta": _json.dumps({"observations": observations} if observations else {}),
            },
        )
        await session.commit()
    except Exception:
        # La transicion ya quedo confirmada arriba; un fallo de auditoria no debe dejar la
        # sesion en estado abortado para lo que sigue (notificaciones).
        await session.rollback()
        logger.exception("No se pudo registrar en report_audit_log la transicion de %s", report.id)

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
                roles=next_roles, assigned_to_id=str(report.assigned_to_id) if report.assigned_to_id else None,
            )
    except Exception:
        await session.rollback()
        logger.exception("No se pudo notificar la transicion del reporte %s", report.id)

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
