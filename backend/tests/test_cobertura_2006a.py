import pytest

from app.services.regulatory_spec_service import get_report_structure, validate_records_against_spec

# Estos tests usan el catalogo real de 2-006A COBERTURAS cargado por la migracion
# 019_cobertura_2006a (no se inventan datos). Las reglas de negocio quirurgicas que
# validan vienen del texto del anexo (paginas 34-35) y de las tablas 15, 98 y 114.


def _valid_record(**overrides):
    record = {
        "codigo_infraestructura": "INF-001",
        "servicio_programa": "25",
        "modalidad_prestacion": "1",
        "categoria": "1",
        "rango_edad": "20",
        "sexo": "1",
        "numero_personas": "10",
        "participantes": "0",
        "numero_veces_usado": "12",
    }
    record.update(overrides)
    return record


@pytest.mark.asyncio
async def test_2006a_structure_is_loaded(db_session):
    structure = await get_report_structure(db_session, "2-006A")
    assert structure is not None
    assert structure.name == "COBERTURAS"
    assert len(structure.fields) == 9


@pytest.mark.asyncio
async def test_valid_record_produces_no_errors(db_session):
    errors = await validate_records_against_spec(db_session, "2-006A", [_valid_record()])
    assert errors == []


@pytest.mark.asyncio
async def test_invalid_service_programa_is_reported(db_session):
    errors = await validate_records_against_spec(
        db_session, "2-006A", [_valid_record(servicio_programa="99")]
    )
    assert any(e["field_name"] == "servicio_programa" for e in errors)


@pytest.mark.asyncio
async def test_massive_category_requires_rango_no_aplica(db_session):
    errors = await validate_records_against_spec(
        db_session, "2-006A", [_valid_record(categoria="11", rango_edad="20")]
    )
    assert any(e["field_name"] == "rango_edad" for e in errors)


@pytest.mark.asyncio
async def test_massive_category_requires_sexo_3(db_session):
    errors = await validate_records_against_spec(
        db_session, "2-006A", [_valid_record(categoria="11", sexo="1")]
    )
    assert any(e["field_name"] == "sexo" for e in errors)


@pytest.mark.asyncio
async def test_massive_category_valid_when_rango_and_sexo_no_aplican(db_session):
    record = _valid_record(
        categoria="11", rango_edad="1", sexo="3",
        numero_personas="50", participantes="50", numero_veces_usado="60",
    )
    errors = await validate_records_against_spec(db_session, "2-006A", [record])
    assert errors == []


@pytest.mark.asyncio
async def test_veces_usado_must_be_greater_than_personas(db_session):
    errors = await validate_records_against_spec(
        db_session, "2-006A", [_valid_record(numero_personas="15", numero_veces_usado="12")]
    )
    assert any(e["field_name"] == "numero_veces_usado" for e in errors)


@pytest.mark.asyncio
async def test_veces_usado_must_be_greater_than_participantes(db_session):
    record = _valid_record(
        categoria="5", rango_edad="1", sexo="3",
        numero_personas="10", participantes="40", numero_veces_usado="30",
    )
    errors = await validate_records_against_spec(db_session, "2-006A", [record])
    assert any(e["field_name"] == "numero_veces_usado" for e in errors)


@pytest.mark.asyncio
async def test_participantes_only_for_massive_categories(db_session):
    errors = await validate_records_against_spec(
        db_session, "2-006A", [_valid_record(participantes="20", numero_veces_usado="20")]
    )
    assert any(e["field_name"] == "participantes" for e in errors)


@pytest.mark.asyncio
async def test_negative_counts_are_rejected(db_session):
    errors = await validate_records_against_spec(
        db_session, "2-006A", [_valid_record(numero_personas="-5")]
    )
    assert any(e["field_name"] == "numero_personas" for e in errors)


@pytest.mark.asyncio
async def test_confirmatory_context_rejects_unknown_infrastructure_code(db_session):
    errors = await validate_records_against_spec(
        db_session,
        "2-006A",
        [_valid_record(codigo_infraestructura="NO-EXISTE")],
        context={"codigos_infraestructura": ["INF-001", "INF-002"]},
    )
    assert any(e["field_name"] == "codigo_infraestructura" for e in errors)


@pytest.mark.asyncio
async def test_confirmatory_context_accepts_reported_infrastructure(db_session):
    errors = await validate_records_against_spec(
        db_session,
        "2-006A",
        [_valid_record()],
        context={"codigos_infraestructura": ["INF-001"]},
    )
    assert errors == []


@pytest.mark.asyncio
async def test_thousand_separator_is_rejected_as_non_numeric(db_session):
    errors = await validate_records_against_spec(
        db_session, "2-006A", [_valid_record(numero_personas="1.000")]
    )
    assert any(e["field_name"] == "numero_personas" for e in errors)