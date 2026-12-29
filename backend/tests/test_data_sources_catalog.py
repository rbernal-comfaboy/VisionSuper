"""Catalogo de Fuentes de datos: Conexion -> Fuente -> Reporte, y el linaje del ETL visual."""
import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.models.data_assistant import DataConnection
from app.services import data_source_service as dss
from app.services.multi_source_consolidation_service import (
    create_report_data_source, list_report_data_sources,
)


@pytest.mark.asyncio
async def test_fuente_se_vincula_y_aparece_en_el_linaje(db_session):
    tag = uuid.uuid4().hex[:6]
    conn = DataConnection(name=f"conn_test_{tag}", connector_type="postgres", config={"host": "x"})
    db_session.add(conn)
    await db_session.flush()
    conn_id = str(conn.id)
    await db_session.commit()
    ds_id = None
    try:
        ds = await dss.create_data_source(db_session, {
            "name": f"Fuente test {tag}", "connection_id": conn_id,
            "query_sql": "SELECT * FROM t WHERE anio = {anio} AND mes = {periodo}",
        }, None)
        ds_id = ds["id"]
        with pytest.raises(HTTPException) as dup:
            await dss.create_data_source(db_session, {"name": f"fuente TEST {tag}", "connection_id": conn_id, "query_sql": "x"}, None)
        assert dup.value.status_code == 409

        link = await create_report_data_source(db_session, {"report_code": "2-005A", "data_source_id": ds_id})
        assert link["sql_template"].startswith("SELECT")
        assert link["connection_id"] == conn_id
        assert link["source_type"] == f"FUENTE_TEST_{tag.upper()}"
        with pytest.raises(HTTPException):
            await create_report_data_source(db_session, {"report_code": "2-005A", "data_source_id": ds_id})

        assert any(s["data_source_id"] == ds_id for s in await list_report_data_sources(db_session, "2-005A"))
        assert (await dss.get_data_source(db_session, ds_id))["reports"] == ["2-005A"]
        with pytest.raises(HTTPException) as used:
            await dss.delete_data_source(db_session, ds_id)
        assert used.value.status_code == 409

        lin = await dss.report_lineage(db_session, "2-005A", "2026-01")
        assert any(c["id"] == conn_id for c in lin["connections"])
        assert any(s.get("data_source_id") == ds_id for s in lin["sources"])
        assert lin["report"]["fields"] > 0
    finally:
        await db_session.rollback()
        await db_session.execute(text("DELETE FROM report_data_sources WHERE data_source_id = :d"), {"d": ds_id})
        await db_session.execute(text("DELETE FROM data_sources WHERE id = :d"), {"d": ds_id})
        await db_session.execute(text("DELETE FROM data_connections WHERE id = :c"), {"c": conn_id})
        await db_session.commit()


def test_render_sql_periodo():
    assert dss.render_sql("a={anio} m={periodo} p={period}", "2026-08") == "a=2026 m=08 p=2026-08"
    with pytest.raises(HTTPException):
        dss.render_sql("x={mes}", "2026-08")


def test_configuracion_por_tipo_de_conector():
    from types import SimpleNamespace
    from app.services.multi_source_consolidation_service import _source_config

    sql = _source_config(SimpleNamespace(connector_type="sqlserver", config={"host": "h"}),
                         "SELECT * FROM t ORDER BY a;", "2026-08")
    assert sql["sql"] == "SELECT * FROM t" and sql["host"] == "h"
    sheet = _source_config(SimpleNamespace(connector_type="sheets", config={"url": "https://x/{anio}/{periodo}.csv"}), "", "2026-08")
    assert sheet["url"] == "https://x/2026/08.csv" and "sql" not in sheet
    rest = _source_config(SimpleNamespace(connector_type="rest", config={"url": "u"}), "data.items", "2026-08")
    assert rest["json_path"] == "data.items"
    sf = _source_config(SimpleNamespace(connector_type="salesforce", config={}), "SELECT Id FROM Account", None)
    assert sf["soql"] == "SELECT Id FROM Account"


@pytest.mark.parametrize("period,periodicity,inicio,fin", [
    ("2026-11", "mensual", "20261101", "20261130"),
    ("2026-02", "mensual", "20260201", "20260228"),
    ("2028-02", None, "20280201", "20280229"),
    ("2026-12", "trimestral", "20261001", "20261231"),
    ("2026-03", "trimestral", "20260101", "20260331"),
    ("2026-06", "semestral", "20260101", "20260630"),
    ("2026-12", "anual", "20260101", "20261231"),
    ("2027-01", "trimestral", "20261101", "20270131"),
    ("2026-11", "ocasional", "20261101", "20261130"),
])
def test_rango_de_fechas_por_periodicidad(period, periodicity, inicio, fin):
    v = dss.period_placeholders(period, periodicity)
    assert (v["fecha_inicio"], v["fecha_fin"]) == (inicio, fin)


def test_marcadores_en_la_consulta():
    sql = dss.render_sql("BETWEEN '{fecha_inicio}' AND '{fecha_fin}' -- {anio}/{periodo}", "2026-12", "trimestral")
    assert sql == "BETWEEN '20261001' AND '20261231' -- 2026/12"
    with pytest.raises(HTTPException):
        dss.period_placeholders("2026-13")
