import pytest

from app.services.regulatory_spec_service import get_report_structure, validate_records_against_spec

# Estos tests usan el catalogo real de 2-001A cargado por la migracion 012_regulatory_catalog
# (no se inventan datos): 16 campos, con reglas de obligatoriedad, longitud, tipo numerico y
# tablas de dominio ya verificadas contra el texto de la Circular SSF.


@pytest.mark.asyncio
async def test_2001a_structure_is_loaded(db_session):
    structure = await get_report_structure(db_session, "2-001A")
    assert structure is not None
    assert structure.name == "EMPRESAS Y APORTANTES"
    assert len(structure.fields) == 16


@pytest.mark.asyncio
async def test_unknown_report_code_returns_none(db_session):
    structure = await get_report_structure(db_session, "9-999Z")
    assert structure is None


@pytest.mark.asyncio
async def test_valid_record_produces_no_errors(db_session):
    record = {
        "tipo_identificacion": "7",
        "numero_identificacion": "900123456",
        "nombre": "EMPRESA DEMO SAS",
        "estado_vinculacion": "1",
        "tipo_sector": "2",
        "actividad_economica_principal": "6201",
        "situacion_ley_1429": "2",
        "situacion_ley_590": "2",
        "aporte_total_mensual": "1500000",
        "intereses_mora": "0",
        "valor_reintegros": "0",
    }
    errors = await validate_records_against_spec(db_session, "2-001A", [record])
    assert errors == []


@pytest.mark.asyncio
async def test_missing_required_field_is_reported(db_session):
    record = {"tipo_identificacion": "7", "numero_identificacion": "900123456"}
    errors = await validate_records_against_spec(db_session, "2-001A", [record])
    missing_fields = {e["field_name"] for e in errors}
    assert "nombre" in missing_fields
    assert "estado_vinculacion" in missing_fields


@pytest.mark.asyncio
async def test_invalid_domain_code_is_reported(db_session):
    record = {
        "tipo_identificacion": "99",  # no existe en TABLA_4_TIPO_IDENTIFICACION
        "numero_identificacion": "900123456",
        "nombre": "EMPRESA DEMO SAS",
        "estado_vinculacion": "1",
        "tipo_sector": "2",
        "actividad_economica_principal": "6201",
        "situacion_ley_1429": "2",
        "situacion_ley_590": "2",
        "aporte_total_mensual": "1500000",
        "intereses_mora": "0",
        "valor_reintegros": "0",
    }
    errors = await validate_records_against_spec(db_session, "2-001A", [record])
    assert any(e["field_name"] == "tipo_identificacion" for e in errors)


@pytest.mark.asyncio
async def test_non_numeric_value_in_numeric_field_is_reported(db_session):
    record = {
        "tipo_identificacion": "7",
        "numero_identificacion": "900123456",
        "nombre": "EMPRESA DEMO SAS",
        "estado_vinculacion": "1",
        "tipo_sector": "2",
        "actividad_economica_principal": "6201",
        "situacion_ley_1429": "2",
        "situacion_ley_590": "2",
        "aporte_total_mensual": "no-es-un-numero",
        "intereses_mora": "0",
        "valor_reintegros": "0",
    }
    errors = await validate_records_against_spec(db_session, "2-001A", [record])
    assert any(e["field_name"] == "aporte_total_mensual" for e in errors)
