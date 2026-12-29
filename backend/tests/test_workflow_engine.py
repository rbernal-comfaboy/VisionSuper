import uuid

import pytest
from sqlalchemy import select

from app.models.auth_and_templates import Role, TemplateReport, User
from app.models.reports_and_homologation import GeneratedReportRepository
from app.services.workflow_engine import ROLE_PERMISSIONS, VALID_TRANSITIONS, transition_report_state


# --- Sanidad de la configuracion estatica del flujo (sin BD) ---
# Estos son tests de regresion para el bug donde BORRADOR->EN_REVISION exigia el rol
# FIRMANTE (el que aprueba) en vez de OPERADOR_AREA (quien realmente envia el reporte a
# revision), y donde DEVUELTO no tenia ningun rol asignado.

def test_every_non_initial_state_has_role_requirement():
    states_reachable = {t for targets in VALID_TRANSITIONS.values() for t in targets}
    for state in states_reachable:
        assert state in ROLE_PERMISSIONS, f"'{state}' no tiene roles definidos en ROLE_PERMISSIONS"
        assert ROLE_PERMISSIONS[state], f"'{state}' tiene una lista de roles vacia"


def test_operador_area_submits_for_review_not_firmante():
    assert "OPERADOR_AREA" in ROLE_PERMISSIONS["EN_REVISION"]


def test_firmante_approves_and_signs():
    assert "FIRMANTE" in ROLE_PERMISSIONS["APROBADO_LIDER"]
    assert "FIRMANTE" in ROLE_PERMISSIONS["FIRMADO_DIRECTOR"]


def test_devuelto_requires_a_role():
    assert ROLE_PERMISSIONS.get("DEVUELTO")


def test_valid_transitions_are_a_linear_approval_chain():
    assert VALID_TRANSITIONS["BORRADOR"] == ["EN_REVISION"]
    assert "APROBADO_LIDER" in VALID_TRANSITIONS["EN_REVISION"]
    assert "FIRMADO_DIRECTOR" in VALID_TRANSITIONS["APROBADO_LIDER"]
    assert VALID_TRANSITIONS["FIRMADO_DIRECTOR"] == ["REPORTADO"]


# --- Integracion contra la base real: ciclo completo con enforcement de rol y firma ---

async def _get_role(session, name):
    result = await session.execute(select(Role).where(Role.name == name))
    return result.scalar_one()


async def _make_user(session, role, suffix):
    from app.services.auth_service import get_password_hash

    user = User(
        email=f"pytest-{suffix}@visionsuper.local",
        hashed_password=get_password_hash("TestPytest123!"),
        full_name=f"Pytest {role.name}",
        role_id=role.id,
        is_active=True,
    )
    session.add(user)
    await session.flush()
    user.role = role
    return user


@pytest.mark.asyncio
async def test_full_approval_chain_enforces_role_and_signature(db_session, unique_suffix):
    operador_role = await _get_role(db_session, "OPERADOR_AREA")
    firmante_role = await _get_role(db_session, "FIRMANTE")

    operador = await _make_user(db_session, operador_role, f"op-{unique_suffix}")
    firmante = await _make_user(db_session, firmante_role, f"fi-{unique_suffix}")

    template = TemplateReport(
        code=f"TEST-{unique_suffix}",
        name="Pytest Template",
        periodicity="mensual",
        schema_json={},
        is_active=True,
    )
    db_session.add(template)
    await db_session.flush()

    report = GeneratedReportRepository(
        template_report_id=template.id,
        period="01-2026",
        status="BORRADOR",
        raw_payload_snapshot=[],
        control_totals={},
        signing_method="none",
        created_by_id=operador.id,
    )
    db_session.add(report)
    await db_session.commit()

    try:
        # OPERADOR_AREA envia a revision: debe funcionar.
        report = await transition_report_state(db_session, str(report.id), "EN_REVISION", operador)
        assert report.status == "EN_REVISION"

        # OPERADOR_AREA no puede aprobar -- debe rechazarse.
        from fastapi import HTTPException

        with pytest.raises(HTTPException) as exc:
            await transition_report_state(db_session, str(report.id), "APROBADO_LIDER", operador)
        assert exc.value.status_code == 403

        # FIRMANTE si puede aprobar.
        report = await transition_report_state(db_session, str(report.id), "APROBADO_LIDER", firmante)
        assert report.status == "APROBADO_LIDER"

        # Sin firma real, no puede pasar a FIRMADO_DIRECTOR.
        with pytest.raises(HTTPException) as exc:
            await transition_report_state(db_session, str(report.id), "FIRMADO_DIRECTOR", firmante)
        assert exc.value.status_code == 400

        # Con una firma registrada, si puede.
        report.signing_method = "local"
        report.xml_signed_content = "<xml>firmado</xml>"
        await db_session.commit()
        report = await transition_report_state(db_session, str(report.id), "FIRMADO_DIRECTOR", firmante)
        assert report.status == "FIRMADO_DIRECTOR"

        # REPORTADO es el paso final -- regresion del bug de datetime aware/naive.
        report = await transition_report_state(db_session, str(report.id), "REPORTADO", firmante)
        assert report.status == "REPORTADO"
        assert report.is_locked is True
        assert report.reported_at is not None
    finally:
        from sqlalchemy import text as _text
        await db_session.rollback()
        await db_session.execute(_text("DELETE FROM report_audit_log WHERE report_id = :r"), {"r": report.id})
        await db_session.execute(_text("DELETE FROM notification_logs WHERE report_id = :r"), {"r": str(report.id)})
        await db_session.delete(report)
        await db_session.delete(template)
        await db_session.delete(operador)
        await db_session.delete(firmante)
        await db_session.commit()
