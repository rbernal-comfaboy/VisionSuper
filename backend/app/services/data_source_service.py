"""Catalogo de Fuentes de datos (estilo Looker/Data Studio).

Conexion  ->  Fuente de datos (consulta guardada + campos detectados)  ->  Reportes.
Una fuente se define una vez y se vincula a los reportes que la usen desde
"Administrar reportes"; asi una misma consulta (p. ej. afiliados del ERP) alimenta varios
reportes sin copiar el SQL."""
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.data_assistant import DataConnection, DataSource, ReportDataSource


def _infer_type(values: List[Any]) -> str:
    vals = [v for v in values if v not in (None, "")]
    if not vals:
        return "texto"
    if all(isinstance(v, bool) for v in vals):
        return "booleano"
    if all(isinstance(v, int) and not isinstance(v, bool) for v in vals):
        return "entero"
    if all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in vals):
        return "decimal"
    if all(isinstance(v, (date, datetime)) for v in vals):
        return "fecha"
    return "texto"


def _fields_from_preview(preview: Dict[str, Any]) -> List[Dict[str, Any]]:
    rows = preview.get("sample_rows") or []
    return [{"name": c, "type": _infer_type([r.get(c) for r in rows])} for c in preview.get("columns", [])]


def default_period() -> str:
    """Periodo de prueba: el mes anterior (el que normalmente se esta reportando)."""
    t = date.today()
    y, m = (t.year, t.month - 1) if t.month > 1 else (t.year - 1, 12)
    return f"{y}-{m:02d}"


MONTHS_BY_PERIODICITY = {"mensual": 1, "trimestral": 3, "semestral": 6, "anual": 12}


def period_placeholders(period: str, periodicity: Optional[str] = None) -> Dict[str, str]:
    """Marcadores que se reemplazan en la consulta de una fuente.

    period es 'AAAA-MM' y, para reportes no mensuales, es el MES DE CORTE (p. ej. 2026-12 para
    el IV trimestre). {fecha_inicio}/{fecha_fin} cubren todo el periodo del reporte segun su
    periodicidad, en formato AAAAMMDD (el que SQL Server, PostgreSQL y MySQL aceptan como fecha):
        mensual 2026-11     -> 20261101 .. 20261130
        trimestral 2026-12  -> 20261001 .. 20261231
        semestral 2026-06   -> 20260101 .. 20260630
        anual 2026-12       -> 20260101 .. 20261231
    Una periodicidad desconocida u ocasional se trata como mensual."""
    from calendar import monthrange

    anio, _, mes = (period or "").partition("-")
    try:
        y, m = int(anio), int(mes)
        if not 1 <= m <= 12:
            raise ValueError
    except ValueError:
        raise HTTPException(400, f"Periodo no valido '{period}': usa AAAA-MM")
    n = MONTHS_BY_PERIODICITY.get((periodicity or "mensual").lower(), 1)
    start_index = y * 12 + (m - 1) - (n - 1)
    sy, sm = divmod(start_index, 12)
    sm += 1
    return {
        "anio": anio, "periodo": mes, "period": period,
        "fecha_inicio": f"{sy:04d}{sm:02d}01",
        "fecha_fin": f"{y:04d}{m:02d}{monthrange(y, m)[1]:02d}",
    }


def render_sql(sql: str, period: str, periodicity: Optional[str] = None) -> str:
    values = period_placeholders(period, periodicity)
    try:
        return sql.format(**values)
    except (KeyError, IndexError, ValueError) as e:
        raise HTTPException(400, f"La consulta tiene un marcador no valido: {e}. Usa {{fecha_inicio}}, {{fecha_fin}}, "
                                 f"{{anio}}, {{periodo}} o {{period}}")


async def _usage(session: AsyncSession) -> Dict[str, List[str]]:
    rows = await session.execute(text(
        "SELECT data_source_id, report_code FROM report_data_sources WHERE data_source_id IS NOT NULL ORDER BY report_code"))
    out: Dict[str, List[str]] = {}
    for ds_id, code in rows.fetchall():
        out.setdefault(str(ds_id), []).append(code)
    return out


def _fmt(ds: DataSource, connection: Optional[DataConnection], reports: List[str]) -> Dict[str, Any]:
    return {
        "id": str(ds.id), "name": ds.name, "description": ds.description,
        "connection_id": str(ds.connection_id),
        "connection_name": connection.name if connection else None,
        "connector_type": connection.connector_type if connection else None,
        "connection_status": connection.status if connection else None,
        "query_sql": ds.query_sql, "fields": ds.fields or [], "sample_rows": ds.sample_rows,
        "last_checked_at": ds.last_checked_at, "last_error": ds.last_error,
        "reports": reports, "created_at": ds.created_at, "updated_at": ds.updated_at,
    }


async def list_data_sources(session: AsyncSession) -> List[Dict[str, Any]]:
    rows = (await session.execute(
        select(DataSource, DataConnection).join(DataConnection, DataConnection.id == DataSource.connection_id)
        .order_by(DataSource.name))).all()
    usage = await _usage(session)
    return [_fmt(ds, conn, usage.get(str(ds.id), [])) for ds, conn in rows]


async def get_data_source(session: AsyncSession, ds_id: str) -> Dict[str, Any]:
    ds = await session.get(DataSource, ds_id)
    if ds is None:
        raise HTTPException(404, "La fuente de datos no existe")
    conn = await session.get(DataConnection, ds.connection_id)
    return _fmt(ds, conn, (await _usage(session)).get(str(ds.id), []))


async def _check_unique(session: AsyncSession, name: str, exclude_id: Optional[str] = None) -> None:
    q = select(func.count()).select_from(DataSource).where(func.lower(DataSource.name) == name.strip().lower())
    if exclude_id:
        q = q.where(DataSource.id != exclude_id)
    if (await session.execute(q)).scalar():
        raise HTTPException(409, f"Ya existe una fuente de datos llamada '{name}'")


async def create_data_source(session: AsyncSession, data: Dict[str, Any], user_id: Any) -> Dict[str, Any]:
    if not (data.get("name") or "").strip() or not data.get("connection_id"):
        raise HTTPException(400, "Nombre y conexion son obligatorios")
    conn = await session.get(DataConnection, data["connection_id"])
    if conn is None:
        raise HTTPException(404, "La conexion indicada no existe")
    from app.services.multi_source_consolidation_service import SQL_CONNECTORS
    if conn.connector_type in SQL_CONNECTORS and not (data.get("query_sql") or "").strip():
        raise HTTPException(400, "Escribe la consulta SQL de la fuente")
    await _check_unique(session, data["name"])
    ds = DataSource(name=data["name"].strip(), description=data.get("description"),
                    connection_id=data["connection_id"], query_sql=(data.get("query_sql") or "").strip(),
                    fields=data.get("fields"), created_by_id=user_id)
    session.add(ds)
    await session.flush()
    new_id = str(ds.id)
    await session.commit()
    return await get_data_source(session, new_id)


async def update_data_source(session: AsyncSession, ds_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
    ds = await session.get(DataSource, ds_id)
    if ds is None:
        raise HTTPException(404, "La fuente de datos no existe")
    if data.get("name") and data["name"].strip() != ds.name:
        await _check_unique(session, data["name"], ds_id)
        ds.name = data["name"].strip()
    for key in ("description", "connection_id", "query_sql", "fields"):
        if key in data and data[key] is not None:
            setattr(ds, key, data[key])
    await session.commit()
    return await get_data_source(session, ds_id)


async def delete_data_source(session: AsyncSession, ds_id: str) -> None:
    ds = await session.get(DataSource, ds_id)
    if ds is None:
        raise HTTPException(404, "La fuente de datos no existe")
    reports = (await _usage(session)).get(ds_id, [])
    if reports:
        raise HTTPException(409, f"La fuente la usan los reportes {', '.join(reports)}; desvinculala primero")
    await session.delete(ds)
    await session.commit()


async def preview(session: AsyncSession, connection_id: str, query_sql: str, period: Optional[str] = None,
                  ds_id: Optional[str] = None, periodicity: Optional[str] = None) -> Dict[str, Any]:
    """Ejecuta la consulta para un periodo (sin guardar datos) y devuelve columnas, tipos y
    muestra. Si es una fuente guardada, actualiza sus campos detectados."""
    from app.services.multi_source_consolidation_service import preview_sql

    period = period or default_period()
    sql = render_sql(query_sql or "", period, periodicity)
    ds = await session.get(DataSource, ds_id) if ds_id else None
    try:
        result = await preview_sql(session, connection_id, sql, period)
    except HTTPException as e:
        if ds:
            ds.last_error, ds.last_checked_at = str(e.detail), datetime.utcnow()
            await session.commit()
        raise
    result["sample_rows"] = (result.get("sample_rows") or [])[:20]
    result["fields"] = _fields_from_preview(result)
    result["period"] = period
    result["rendered_sql"] = sql
    result["placeholders"] = period_placeholders(period, periodicity)
    if ds:
        ds.fields, ds.sample_rows = result["fields"], result.get("total_rows")
        ds.last_checked_at, ds.last_error = datetime.utcnow(), None
        await session.commit()
    return result


async def report_lineage(session: AsyncSession, report_code: str, period: str) -> Dict[str, Any]:
    """Todo lo que alimenta un reporte, para dibujar el grafico ETL:
    Conexiones -> Fuentes de datos -> (mapeo de columnas) -> Reporte -> Consolidado."""
    from app.services.multi_source_consolidation_service import CROSS_REFERENCE_RULES, list_report_data_sources
    from app.services.regulatory_spec_service import get_report_structure

    structure = await get_report_structure(session, report_code)
    links = await list_report_data_sources(session, report_code)

    loaded = {r[0]: {"label": r[1], "rows": r[2], "last_loaded_at": r[3]} for r in (await session.execute(text(
        "SELECT source_type, max(source_label), count(*), max(created_at) FROM staging_raw_records "
        "WHERE report_code = :rc AND period = :p GROUP BY source_type"), {"rc": report_code, "p": period})).fetchall()}
    mapping: Dict[str, List[Dict[str, str]]] = {}
    for st, col, field in (await session.execute(text(
        "SELECT source_type, source_column, field_name FROM source_column_mapping "
        "WHERE report_code = :rc AND field_name IS NOT NULL ORDER BY source_column"), {"rc": report_code})).fetchall():
        mapping.setdefault(st, []).append({"column": col, "field": field})
    consolidated = (await session.execute(text(
        "SELECT count(*), count(*) FILTER (WHERE is_valid) FROM staging_consolidated WHERE report_code = :rc AND period = :p"),
        {"rc": report_code, "p": period})).fetchone()

    connections: Dict[str, Dict[str, Any]] = {}
    sources = []
    for l in links:
        if l["connection_id"]:
            conn = await session.get(DataConnection, l["connection_id"])
            connections[l["connection_id"]] = {
                "id": l["connection_id"], "name": conn.name if conn else l["connection_name"],
                "connector_type": conn.connector_type if conn else None,
                "status": conn.status if conn else None,
                "last_tested_at": conn.last_tested_at if conn else None,
            }
        load = loaded.pop(l["source_type"], None)
        sources.append({**l, "kind": "configurada", "loaded_rows": load["rows"] if load else 0,
                        "last_loaded_at": load["last_loaded_at"] if load else None,
                        "mapping": mapping.get(l["source_type"], [])})
    # Lo que se cargo a mano en el periodo (Excel, carga manual) tambien alimenta el reporte.
    for st, load in loaded.items():
        sources.append({"id": f"manual:{st}", "label": load["label"] or st, "source_type": st, "kind": "manual",
                        "connection_id": None, "is_active": True, "loaded_rows": load["rows"],
                        "last_loaded_at": load["last_loaded_at"], "fields": [], "sql_template": None,
                        "mapping": mapping.get(st, [])})

    fields = structure.fields if structure else []
    covered = {m["field"] for s in sources for m in s["mapping"]}
    return {
        "report": {
            "code": report_code, "name": structure.name if structure else report_code,
            "periodicity": structure.periodicity if structure else None,
            "fields": len(fields), "required": sum(1 for f in fields if f.is_required),
            "covered_fields": len(covered & {f.field_name for f in fields}),
            "missing_required": [f.field_label or f.field_name for f in fields if f.is_required and f.field_name not in covered],
        },
        "period": period,
        "connections": list(connections.values()),
        "sources": sources,
        "consolidated": {"rows": consolidated[0], "valid": consolidated[1]},
        "dependencies": [r["fk_report_code"] for r in CROSS_REFERENCE_RULES.get(report_code, [])],
    }


MAX_VIEW_ROWS = 300_000


def _plain(v: Any) -> Any:
    """Valores serializables y compactos para el visor (Decimal -> numero, fechas -> texto)."""
    from decimal import Decimal
    if v is None or isinstance(v, (bool, int, float, str)):
        return v
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, (date, datetime)):
        return v.isoformat()
    if isinstance(v, (bytes, bytearray)):
        return v.hex()
    return str(v)


async def fetch_records(session: AsyncSession, ds_id: str, period: Optional[str] = None,
                        periodicity: Optional[str] = None) -> Dict[str, Any]:
    """Ejecuta la fuente para un periodo y devuelve TODOS sus registros (hasta MAX_VIEW_ROWS)
    en forma compacta {columns, rows: [[...]]}, para el visor y la tabla dinamica. No carga
    nada en el reporte."""
    import time
    from app.services.multi_source_consolidation_service import _run_sql_query

    ds = await session.get(DataSource, ds_id)
    if ds is None:
        raise HTTPException(404, "La fuente de datos no existe")
    connection_id, query_sql = str(ds.connection_id), ds.query_sql
    period = period or default_period()
    values = period_placeholders(period, periodicity)
    sql = render_sql(query_sql or "", period, periodicity)
    started = time.monotonic()
    try:
        records = await _run_sql_query(session, connection_id, sql, period)
    except HTTPException as e:
        ds = await session.get(DataSource, ds_id)
        ds.last_error, ds.last_checked_at = str(e.detail), datetime.utcnow()
        await session.commit()
        raise
    elapsed = round(time.monotonic() - started, 2)

    columns: List[str] = []
    seen = set()
    for r in records[:50]:
        for k in r:
            if k not in seen:
                seen.add(k)
                columns.append(k)
    truncated = len(records) > MAX_VIEW_ROWS
    rows = [[_plain(r.get(c)) for c in columns] for r in records[:MAX_VIEW_ROWS]]

    sample = [dict(zip(columns, row)) for row in rows[:50]]
    fields = [{"name": c, "type": _infer_type([s[c] for s in sample])} for c in columns]
    ds = await session.get(DataSource, ds_id)
    ds.fields, ds.sample_rows = fields, len(records)
    ds.last_checked_at, ds.last_error = datetime.utcnow(), None
    await session.commit()
    return {"columns": columns, "fields": fields, "rows": rows, "total_rows": len(records),
            "truncated": truncated, "period": period, "placeholders": values, "elapsed_seconds": elapsed}
