"""Plazos de la Circular 2025-00008: tablas resumen extraidas y reglas de plazo."""
import json
import os
from datetime import date

import pytest

from app.services.circular_compliance_service import _deadlines_in_month
from app.services.circular_pdf_service import SCHEDULE_FILE, _schedule_proposal, parse_deadline

SCHEDULE = json.load(open(SCHEDULE_FILE, encoding="utf-8"))


@pytest.mark.parametrize("code,periodicity,deadline", [
    ("2-001A", "mensual", {"type": "monthly", "day": 20}),
    ("2-006A", "mensual", {"type": "monthly", "day": 25}),
    ("2-005A", "semestral", {"type": "dates", "dates": [[1, 25], [7, 25]]}),
    ("3-015A", "trimestral", {"type": "dates", "dates": [[2, 28], [4, 30], [7, 31], [10, 31]]}),
    ("4-087A", "trimestral", {"type": "dates", "dates": [[2, 28], [4, 30], [7, 31], [10, 31]]}),
    ("7-001A", "mensual", {"type": "monthly", "day": 31}),
    ("5-310A", "anual", {"type": "dates", "dates": [[2, 22]]}),
])
def test_tabla_resumen_conocida(code, periodicity, deadline):
    v = SCHEDULE[code]
    assert v["periodicity"] == periodicity
    for k, val in deadline.items():
        assert v["deadline_rule"][k] == val


def test_firmantes_y_obligacion():
    assert set(SCHEDULE["3-015A"]["signers"]) == {"Director Administrativo", "Contador", "Revisor Fiscal"}
    assert SCHEDULE["4-088A"]["periodicity"] == "ocasional"
    assert SCHEDULE["2-001A"]["applies_all"] is True


def test_cobertura_minima():
    complete = [c for c, v in SCHEDULE.items() if v["periodicity"] and v["deadline_rule"] and not v["incomplete"]]
    assert len(complete) >= 150


def test_parse_deadline_formatos():
    assert parse_deadline("Día 20 del mes")["day"] == 20
    assert parse_deadline("Último día del mes")["day"] == 31
    assert parse_deadline("Enero 25 y Julio 25")["dates"] == [[1, 25], [7, 25]]
    assert parse_deadline("Dentro de los tres (3) días siguientes")["within_days"] == 3
    assert parse_deadline("Cuando suceda")["type"] == "event"


def test_ultimo_dia_se_ajusta_al_mes():
    assert _deadlines_in_month({"type": "monthly", "day": 31}, 2027, 2) == [date(2027, 2, 28)]
    assert _deadlines_in_month({"type": "event"}, 2027, 2) == []


def test_propuesta_no_verifica_si_contradice_la_ficha():
    table = {"periodicity": "anual", "deadline_rule": {"type": "dates", "dates": [[2, 28]]}, "deadline_text": "Febrero 28"}
    assert _schedule_proposal("X", table, {"periodicity": "anual"})["verified"] is True
    assert _schedule_proposal("X", table, {"periodicity": "mensual"})["verified"] is False
    assert _schedule_proposal("X", {**table, "incomplete": True}, None)["verified"] is False
