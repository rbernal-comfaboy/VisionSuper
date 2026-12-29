import pytest
from sqlalchemy import text

from app.services import multi_source_consolidation_service as svc


class _FakeUser:
    def __init__(self, uid):
        self.id = uid


async def _cleanup(db_session, period):
    await db_session.execute(text("DELETE FROM staging_raw_records WHERE period = :p"), {"p": period})
    await db_session.execute(text("DELETE FROM staging_consolidated WHERE period = :p"), {"p": period})
    await db_session.commit()


async def _first_user_id(db_session):
    result = await db_session.execute(text("SELECT id FROM users LIMIT 1"))
    row = result.fetchone()
    assert row, "Se necesita al menos un usuario en la base para este test"
    return row[0]


@pytest.mark.asyncio
async def test_multi_source_merge_completes_a_record(db_session, unique_suffix):
    period = f"T{unique_suffix[:6]}"
    user = _FakeUser(await _first_user_id(db_session))

    try:
        # Dos fuentes parciales para la misma empresa: ninguna sola tiene el registro completo.
        await svc.ingest_source_records(
            db_session, "2-001A", period, "rrhh_manual", "RRHH", user=user,
            records=[{
                "tipo_identificacion": "7", "numero_identificacion": "900000001",
                "nombre": "PYTEST SAS", "tipo_sector": "2", "estado_vinculacion": "1",
            }],
        )
        await svc.ingest_source_records(
            db_session, "2-001A", period, "contabilidad", "Core", user=user,
            records=[{
                "tipo_identificacion": "7", "numero_identificacion": "900000001",
                "actividad_economica_principal": "6201", "situacion_ley_1429": "2",
                "situacion_ley_590": "2", "progresividad_ley_1429": "6", "progresividad_ley_590": "6",
                "aporte_total_mensual": "100000",
                "intereses_mora": "0", "valor_reintegros": "0",
            }],
        )

        result = await svc.consolidate(
            db_session, "2-001A", period, key_fields=["tipo_identificacion", "numero_identificacion"],
        )
        assert result["consolidated_records"] == 1
        assert result["valid_records"] == 1
        assert result["invalid_records"] == 0

        view = await svc.get_consolidated_view(db_session, "2-001A", period)
        merged = view["records"][0]["data"]
        assert merged["nombre"] == "PYTEST SAS"  # vino de la fuente rrhh_manual
        assert merged["aporte_total_mensual"] == "100000"  # vino de la fuente contabilidad
    finally:
        await _cleanup(db_session, period)


@pytest.mark.asyncio
async def test_afiliado_referencing_unknown_empresa_is_rejected(db_session, unique_suffix):
    period = f"T{unique_suffix[:6]}"
    user = _FakeUser(await _first_user_id(db_session))

    try:
        # No se consolida ninguna empresa en 2-001A para este periodo: el afiliado
        # referencia una empresa que no existe.
        await svc.ingest_source_records(
            db_session, "2-002A", period, "nomina", "Nomina", user=user,
            records=[{
                "tipo_identificacion_empresa": "7", "numero_identificacion_empresa": "900999999",
                "tipo_identificacion_afiliado": "1", "numero_identificacion_afiliado": "1010101010",
                "primer_nombre": "JUAN", "primer_apellido": "PEREZ", "fecha_nacimiento": "19900101",
                "sexo": "1", "salario_basico": "2000000", "tipo_afiliado": "1", "categoria": "1",
                "beneficiario_cuota_monetaria": "1", "actividad_economica_principal": "6201",
            }],
        )
        result = await svc.consolidate(
            db_session, "2-002A", period,
            key_fields=["tipo_identificacion_afiliado", "numero_identificacion_afiliado"],
        )
        assert result["invalid_records"] == 1

        view = await svc.get_consolidated_view(db_session, "2-002A", period)
        record = view["records"][0]
        assert record["is_valid"] is False
        assert any("empresa" in e["message"] for e in record["errors"])
    finally:
        await _cleanup(db_session, period)


@pytest.mark.asyncio
async def test_afiliado_referencing_known_empresa_is_accepted(db_session, unique_suffix):
    period = f"T{unique_suffix[:6]}"
    user = _FakeUser(await _first_user_id(db_session))

    try:
        await svc.ingest_source_records(
            db_session, "2-001A", period, "rrhh_manual", "RRHH", user=user,
            records=[{
                "tipo_identificacion": "7", "numero_identificacion": "900111111",
                "nombre": "EMPRESA PADRE SAS", "tipo_sector": "2", "estado_vinculacion": "1",
                "actividad_economica_principal": "6201", "situacion_ley_1429": "2",
                "situacion_ley_590": "2", "progresividad_ley_1429": "6", "progresividad_ley_590": "6",
                "aporte_total_mensual": "500000",
                "intereses_mora": "0", "valor_reintegros": "0",
            }],
        )
        await svc.consolidate(db_session, "2-001A", period, key_fields=["tipo_identificacion", "numero_identificacion"])

        await svc.ingest_source_records(
            db_session, "2-002A", period, "nomina", "Nomina", user=user,
            records=[{
                "tipo_identificacion_empresa": "7", "numero_identificacion_empresa": "900111111",
                "tipo_identificacion_afiliado": "1", "numero_identificacion_afiliado": "2020202020",
                "primer_nombre": "ANA", "primer_apellido": "GOMEZ", "fecha_nacimiento": "19880101",
                "sexo": "2", "salario_basico": "1800000", "tipo_afiliado": "1", "categoria": "1",
                "beneficiario_cuota_monetaria": "1", "actividad_economica_principal": "6201",
            }],
        )
        result = await svc.consolidate(
            db_session, "2-002A", period,
            key_fields=["tipo_identificacion_afiliado", "numero_identificacion_afiliado"],
        )
        assert result["invalid_records"] == 0
        assert result["valid_records"] == 1
    finally:
        await _cleanup(db_session, period)
        await db_session.execute(
            text("DELETE FROM generated_report_repository WHERE period = :p"), {"p": period}
        )
        await db_session.commit()
