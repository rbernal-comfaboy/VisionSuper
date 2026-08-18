import hashlib
import json
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth_and_templates import User, TemplateReport
from app.models.reports_and_homologation import GeneratedReportRepository
from app.services.regulatory_spec_service import get_report_structure, validate_records_against_spec
from app.services.xml_builder_service import build_xml_tree, generate_official_filename
from app.services.excel_builder_service import build_report_excel
from app.services.workflow_engine import transition_report_state

# Reglas de integridad referencial entre las 3 estructuras del caso especial
# (empresas -> afiliados -> afiliados a cargo). No se infieren automaticamente porque los
# nombres de los campos de identificacion del padre y del hijo no siguen un patron uniforme
# en el anexo tecnico (2-001A usa "tipo_identificacion"/"numero_identificacion" a secas,
# mientras que sus hijos los referencian como "..._empresa"); son solo 3 casos conocidos,
# por lo que se declaran explicitamente en vez de inferirlos.
CROSS_REFERENCE_RULES: Dict[str, List[Dict[str, Any]]] = {
    "2-002A": [
        {
            "fk_report_code": "2-001A",
            "child_fields": ["tipo_identificacion_empresa", "numero_identificacion_empresa"],
            "parent_fields": ["tipo_identificacion", "numero_identificacion"],
            "label": "empresa",
        },
    ],
    "2-003A": [
        {
            "fk_report_code": "2-001A",
            "child_fields": ["tipo_identificacion_empresa", "numero_identificacion_empresa"],
            "parent_fields": ["tipo_identificacion", "numero_identificacion"],
            "label": "empresa",
        },
        {
            "fk_report_code": "2-002A",
            "child_fields": ["tipo_identificacion_afiliado", "numero_identificacion_afiliado"],
            "parent_fields": ["tipo_identificacion_afiliado", "numero_identificacion_afiliado"],
            "label": "afiliado",
        },
    ],
}


async def ingest_source_records(
    session: AsyncSession,
    report_code: str,
    period: str,
    source_type: str,
    source_label: Optional[str],
    records: List[Dict[str, Any]],
    user: User,
) -> Dict[str, Any]:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")

    for record in records:
        await session.execute(
            text(
                """
                INSERT INTO staging_raw_records
                    (id, report_code, period, source_type, source_label, record_data, created_by_id, created_at)
                VALUES (:id, :report_code, :period, :source_type, :source_label, CAST(:record_data AS JSONB), :user_id, now())
                """
            ),
            {
                "id": str(uuid.uuid4()),
                "report_code": report_code,
                "period": period,
                "source_type": source_type,
                "source_label": source_label,
                "record_data": json.dumps(record),
                "user_id": str(user.id),
            },
        )
    await session.commit()
    return {"ok": True, "inserted": len(records)}


async def get_source_summary(session: AsyncSession, report_code: str, period: str) -> Dict[str, Any]:
    result = await session.execute(
        text(
            "SELECT source_type, source_label, count(*) FROM staging_raw_records "
            "WHERE report_code = :report_code AND period = :period "
            "GROUP BY source_type, source_label ORDER BY source_type"
        ),
        {"report_code": report_code, "period": period},
    )
    sources = [
        {"source_type": r[0], "source_label": r[1], "records": r[2]} for r in result.all()
    ]
    total = await session.execute(
        text("SELECT count(*) FROM staging_raw_records WHERE report_code = :report_code AND period = :period"),
        {"report_code": report_code, "period": period},
    )
    return {"report_code": report_code, "period": period, "sources": sources, "total_raw_records": total.scalar_one()}


async def get_completeness(session: AsyncSession, report_code: str, period: str) -> Dict[str, Any]:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")

    result = await session.execute(
        text("SELECT record_data FROM staging_raw_records WHERE report_code = :report_code AND period = :period"),
        {"report_code": report_code, "period": period},
    )
    raw_records = [r[0] for r in result.all()]

    field_stats = []
    for field in structure.fields:
        with_value = sum(
            1 for rec in raw_records
            if rec.get(field.field_name) not in (None, "")
        )
        field_stats.append(
            {
                "field_name": field.field_name,
                "field_label": field.field_label,
                "is_required": field.is_required,
                "records_with_value": with_value,
                "total_raw_records": len(raw_records),
                "coverage_pct": round(100 * with_value / len(raw_records), 1) if raw_records else 0.0,
            }
        )

    required_missing = [f for f in field_stats if f["is_required"] and f["coverage_pct"] < 100.0]

    return {
        "report_code": report_code,
        "period": period,
        "total_raw_records": len(raw_records),
        "fields": field_stats,
        "ready_to_consolidate": len(raw_records) > 0 and len(required_missing) == 0,
        "required_fields_incomplete": [f["field_name"] for f in required_missing],
    }


def _resolve_field_value(
    field_name: str,
    records_for_key: List[Dict[str, Any]],
    priority_rules: Dict[str, List[str]],
) -> Any:
    priority = priority_rules.get(field_name)
    if priority:
        by_source = {r["source_type"]: r["record_data"].get(field_name) for r in records_for_key}
        for source in priority:
            val = by_source.get(source)
            if val not in (None, ""):
                return val
    for r in records_for_key:
        val = r["record_data"].get(field_name)
        if val not in (None, ""):
            return val
    return None


async def consolidate(
    session: AsyncSession,
    report_code: str,
    period: str,
    key_fields: List[str],
    priority_rules: Optional[Dict[str, List[str]]] = None,
) -> Dict[str, Any]:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")

    valid_field_names = {f.field_name for f in structure.fields}
    priority_rules = priority_rules or {}

    for key_field in key_fields:
        if key_field not in valid_field_names:
            raise HTTPException(400, f"'{key_field}' no es un campo valido de '{report_code}'")
    for field_name in priority_rules:
        if field_name not in valid_field_names:
            raise HTTPException(400, f"'{field_name}' (en priority_rules) no es un campo valido de '{report_code}'")

    result = await session.execute(
        text(
            "SELECT source_type, source_label, record_data FROM staging_raw_records "
            "WHERE report_code = :report_code AND period = :period"
        ),
        {"report_code": report_code, "period": period},
    )
    raw_records = [{"source_type": r[0], "source_label": r[1], "record_data": r[2]} for r in result.all()]

    if not raw_records:
        raise HTTPException(400, f"No hay registros crudos cargados para '{report_code}' / periodo '{period}'")

    groups: Dict[tuple, List[Dict[str, Any]]] = {}
    for rec in raw_records:
        key = tuple(rec["record_data"].get(k) for k in key_fields)
        groups.setdefault(key, []).append(rec)

    consolidated_records = []
    for key, group in groups.items():
        row: Dict[str, Any] = {}
        for field in structure.fields:
            row[field.field_name] = _resolve_field_value(field.field_name, group, priority_rules)
        consolidated_records.append(row)

    spec_errors = await validate_records_against_spec(session, report_code, consolidated_records)
    errors_by_row: Dict[int, List[Dict[str, Any]]] = {}
    for err in spec_errors:
        errors_by_row.setdefault(err["row_index"], []).append(err)

    cross_ref_rules = CROSS_REFERENCE_RULES.get(report_code, [])
    parent_key_cache: Dict[str, set] = {}
    for rule in cross_ref_rules:
        parent_result = await session.execute(
            text("SELECT data_payload FROM staging_consolidated WHERE report_code = :rc AND period = :period"),
            {"rc": rule["fk_report_code"], "period": period},
        )
        parent_keys = {
            tuple(row[0].get(pf) for pf in rule["parent_fields"])
            for row in parent_result.all()
        }
        parent_key_cache[rule["fk_report_code"]] = parent_keys

    for idx, row in enumerate(consolidated_records):
        for rule in cross_ref_rules:
            child_key = tuple(row.get(cf) for cf in rule["child_fields"])
            if child_key not in parent_key_cache[rule["fk_report_code"]]:
                errors_by_row.setdefault(idx, []).append(
                    {
                        "row_index": idx,
                        "field_name": rule["child_fields"][0],
                        "message": (
                            f"No existe un registro de {rule['label']} ({', '.join(str(v) for v in child_key)}) "
                            f"consolidado en '{rule['fk_report_code']}' para el periodo '{period}'."
                        ),
                    }
                )

    await session.execute(
        text("DELETE FROM staging_consolidated WHERE report_code = :report_code AND period = :period"),
        {"report_code": report_code, "period": period},
    )
    for idx, row in enumerate(consolidated_records):
        row_errors = errors_by_row.get(idx, [])
        await session.execute(
            text(
                """
                INSERT INTO staging_consolidated
                    (id, report_code, period, data_payload, is_valid, validation_errors, created_at)
                VALUES (:id, :report_code, :period, CAST(:data_payload AS JSONB), :is_valid, CAST(:validation_errors AS JSONB), now())
                """
            ),
            {
                "id": str(uuid.uuid4()),
                "report_code": report_code,
                "period": period,
                "data_payload": json.dumps(row),
                "is_valid": len(row_errors) == 0,
                "validation_errors": json.dumps(row_errors) if row_errors else None,
            },
        )
    await session.commit()

    total_errors = sum(len(v) for v in errors_by_row.values())
    return {
        "ok": True,
        "report_code": report_code,
        "period": period,
        "raw_records": len(raw_records),
        "consolidated_records": len(consolidated_records),
        "valid_records": len(consolidated_records) - len(errors_by_row),
        "invalid_records": len(errors_by_row),
        "total_errors": total_errors,
    }


async def list_consolidated(session: AsyncSession, report_code: str, period: str) -> Dict[str, Any]:
    result = await session.execute(
        text(
            "SELECT data_payload, is_valid, validation_errors FROM staging_consolidated "
            "WHERE report_code = :report_code AND period = :period"
        ),
        {"report_code": report_code, "period": period},
    )
    rows = [
        {"data": r[0], "is_valid": r[1], "errors": r[2]} for r in result.all()
    ]
    return {
        "report_code": report_code,
        "period": period,
        "total": len(rows),
        "valid": sum(1 for r in rows if r["is_valid"]),
        "invalid": sum(1 for r in rows if not r["is_valid"]),
        "records": rows,
    }


async def ingest_from_duckdb_table(
    session: AsyncSession,
    report_code: str,
    period: str,
    source_type: str,
    source_label: Optional[str],
    cache_table: str,
    user: User,
) -> Dict[str, Any]:
    """Toma la salida de un pipeline de ETL Visual (una tabla en DuckDB) y la registra como
    una fuente mas de staging_raw_records -- para que pase por las mismas reglas de
    completitud, validacion y cruce que cualquier otra fuente manual, en vez de quedar como
    un dataset final que nunca paso por el catalogo regulatorio."""
    from app.services.duckdb_service import duckdb_service

    if not duckdb_service.table_exists(cache_table):
        raise HTTPException(404, f"La tabla '{cache_table}' no existe en DuckDB")

    df = duckdb_service.query_df(f'SELECT * FROM "{cache_table}"')
    records = df.to_dict(orient="records")
    if not records:
        raise HTTPException(400, f"La tabla '{cache_table}' no tiene filas")

    return await ingest_source_records(session, report_code, period, source_type, source_label, records, user)


async def get_consolidated_view(
    session: AsyncSession,
    report_code: str,
    period: str,
    filters: Optional[Dict[str, str]] = None,
    only_invalid: bool = False,
) -> Dict[str, Any]:
    """Vista de verificacion: registros consolidados con filtros por columna, conteo y
    sumatoria de los campos numericos segun el catalogo regulatorio."""
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")

    valid_field_names = {f.field_name for f in structure.fields}
    filters = filters or {}
    for field_name in filters:
        if field_name not in valid_field_names:
            raise HTTPException(400, f"'{field_name}' (en filtros) no es un campo valido de '{report_code}'")

    result = await session.execute(
        text(
            "SELECT data_payload, is_valid, validation_errors FROM staging_consolidated "
            "WHERE report_code = :report_code AND period = :period"
        ),
        {"report_code": report_code, "period": period},
    )
    rows = [{"data": r[0], "is_valid": r[1], "errors": r[2]} for r in result.all()]

    for field_name, needle in filters.items():
        needle_lower = str(needle).lower()
        rows = [r for r in rows if needle_lower in str(r["data"].get(field_name, "")).lower()]

    if only_invalid:
        rows = [r for r in rows if not r["is_valid"]]

    numeric_fields = [f.field_name for f in structure.fields if f.data_type == "NUMERICO"]
    totals: Dict[str, float] = {}
    for field_name in numeric_fields:
        total = 0.0
        has_any = False
        for r in rows:
            val = r["data"].get(field_name)
            if val in (None, ""):
                continue
            try:
                total += float(val)
                has_any = True
            except (TypeError, ValueError):
                continue
        if has_any:
            totals[field_name] = total

    return {
        "report_code": report_code,
        "period": period,
        "total": len(rows),
        "valid": sum(1 for r in rows if r["is_valid"]),
        "invalid": sum(1 for r in rows if not r["is_valid"]),
        "totals": totals,
        "records": rows,
    }


async def reconcile_control_total(
    session: AsyncSession,
    report_code: str,
    period: str,
    field_name: str,
    control_total: float,
) -> Dict[str, Any]:
    """Cuadre contable: compara la suma de un campo numerico ya consolidado (ej.
    aporte_total_mensual) contra una cifra de control independiente (ej. la que registro
    Contabilidad), antes de permitir el envio a aprobacion."""
    view = await get_consolidated_view(session, report_code, period)
    reported_total = view["totals"].get(field_name, 0.0)
    delta = round(abs(reported_total - control_total), 2)
    is_squared = delta == 0.0
    return {
        "report_code": report_code,
        "period": period,
        "field_name": field_name,
        "total_consolidado": round(reported_total, 2),
        "total_control": round(control_total, 2),
        "difference_delta": delta,
        "is_squared": is_squared,
        "message": (
            "Cuadre exitoso: el total consolidado coincide con el total de control."
            if is_squared
            else f"Descuadre: hay una diferencia de {delta} entre lo consolidado y el total de control."
        ),
    }


async def _get_or_create_template_report(session: AsyncSession, report_code: str, report_name: str) -> TemplateReport:
    result = await session.execute(select(TemplateReport).where(TemplateReport.code == report_code))
    template = result.scalar_one_or_none()
    if template:
        return template
    template = TemplateReport(
        code=report_code,
        name=report_name,
        periodicity="mensual",
        schema_json={"source": "RegulatoryFieldSpec", "report_code": report_code},
        is_active=True,
    )
    session.add(template)
    await session.flush()
    return template


async def submit_to_workflow(
    session: AsyncSession,
    report_code: str,
    period: str,
    cod_caja: str,
    anio: str,
    periodo_mm: str,
    user: User,
) -> Dict[str, Any]:
    """Cierra el flujo: toma los registros ya consolidados y validos de staging_consolidated,
    crea (o reutiliza) el GeneratedReportRepository, genera el XML oficial y envia el reporte
    a EN_REVISION en el workflow de aprobacion -- el puente que faltaba entre Consolidacion y
    el modulo de Workflow."""
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")

    view = await get_consolidated_view(session, report_code, period)
    if view["total"] == 0:
        raise HTTPException(400, "No hay registros consolidados para enviar. Consolide primero.")
    if view["invalid"] > 0:
        raise HTTPException(
            400,
            f"Hay {view['invalid']} registro(s) invalido(s) en la consolidacion. "
            "Corrija los errores antes de enviar a aprobacion.",
        )

    valid_records = [r["data"] for r in view["records"] if r["is_valid"]]

    template = await _get_or_create_template_report(session, report_code, structure.name)

    existing = await session.execute(
        text(
            "SELECT id, status FROM generated_report_repository "
            "WHERE template_report_id = :tid AND period = :period ORDER BY created_at DESC LIMIT 1"
        ),
        {"tid": str(template.id), "period": period},
    )
    existing_row = existing.fetchone()
    if existing_row and existing_row[1] not in ("BORRADOR", "DEVUELTO"):
        raise HTTPException(
            400,
            f"Ya existe un reporte para '{report_code}' / periodo '{period}' en estado '{existing_row[1]}'.",
        )

    header_info = {"cod_caja": cod_caja, "periodo": periodo_mm, "anio": anio}
    xml_content = build_xml_tree(report_code, header_info, valid_records)
    filename = generate_official_filename(cod_caja, report_code, periodo_mm, anio)
    sha256_hash = hashlib.sha256(xml_content.encode("utf-8")).hexdigest()

    if existing_row:
        report_id = existing_row[0]
        await session.execute(
            text(
                """
                UPDATE generated_report_repository
                SET raw_payload_snapshot = CAST(:payload AS JSONB),
                    control_totals = CAST(:totals AS JSONB),
                    xml_generated_content = :xml,
                    original_hash = :hash,
                    signing_method = 'none'
                WHERE id = :id
                """
            ),
            {
                "payload": json.dumps(valid_records),
                "totals": json.dumps(view["totals"]),
                "xml": xml_content,
                "hash": sha256_hash,
                "id": str(report_id),
            },
        )
    else:
        report = GeneratedReportRepository(
            template_report_id=template.id,
            period=period,
            status="BORRADOR",
            raw_payload_snapshot=valid_records,
            control_totals=view["totals"],
            xml_generated_content=xml_content,
            original_hash=sha256_hash,
            signing_method="none",
            workflow_definition_id=template.workflow_id,
            created_by_id=user.id,
        )
        session.add(report)
        await session.flush()
        report_id = report.id

    await session.commit()

    updated_report = await transition_report_state(
        session=session,
        report_id=str(report_id),
        target_state="EN_REVISION",
        user=user,
        observations=f"Enviado desde Consolidacion Multi-Fuente ({len(valid_records)} registros).",
    )

    return {
        "ok": True,
        "report_id": str(report_id),
        "report_code": report_code,
        "period": period,
        "status": updated_report.status,
        "records_sent": len(valid_records),
        "filename": filename,
        "sha256_hash": sha256_hash,
    }


async def get_report_export_data(session: AsyncSession, report_id: str) -> Dict[str, Any]:
    """Datos comunes para exportar un GeneratedReportRepository (Excel o XML) usando el
    mismo catalogo de campos que lo valido, para que la descarga siempre refleje las
    columnas oficiales de la circular en el orden correcto."""
    result = await session.execute(
        text(
            """
            SELECT g.id, g.period, g.raw_payload_snapshot, t.code, t.name
            FROM generated_report_repository g
            JOIN template_reports t ON t.id = g.template_report_id
            WHERE g.id = :rid
            """
        ),
        {"rid": report_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(404, "Reporte no encontrado")

    report_code = row[3]
    structure = await get_report_structure(session, report_code)
    field_specs = (
        [{"field_name": f.field_name, "field_label": f.field_label} for f in structure.fields]
        if structure
        else []
    )

    return {
        "report_id": str(row[0]),
        "period": row[1],
        "records": row[2] or [],
        "report_code": report_code,
        "report_name": row[4],
        "field_specs": field_specs,
    }


async def download_report_excel(session: AsyncSession, report_id: str) -> Dict[str, Any]:
    data = await get_report_export_data(session, report_id)
    if not data["field_specs"]:
        raise HTTPException(400, f"No hay catalogo regulatorio cargado para '{data['report_code']}'")
    content = build_report_excel(data["report_code"], data["records"], data["field_specs"])
    filename = f"{data['report_code']}_{data['period']}.xlsx".replace("/", "-")
    return {"content": content, "filename": filename}


async def list_report_history(session: AsyncSession, report_code: str) -> Dict[str, Any]:
    """Historico de un reporte (todas las versiones/periodos generados), consultable por
    estructura -- usa GeneratedReportRepository, que es donde submit_to_workflow guarda cada
    envio real, en vez del modelo ReportHeader/ReportDetail que quedo sin usar."""
    result = await session.execute(
        text(
            """
            SELECT g.id, g.period, g.status, g.is_locked, g.control_totals,
                   g.created_at, g.reported_at, u.full_name
            FROM generated_report_repository g
            JOIN template_reports t ON t.id = g.template_report_id
            LEFT JOIN users u ON u.id = g.created_by_id
            WHERE t.code = :report_code
            ORDER BY g.period DESC, g.created_at DESC
            """
        ),
        {"report_code": report_code},
    )
    rows = result.all()
    return {
        "report_code": report_code,
        "total": len(rows),
        "items": [
            {
                "report_id": str(r[0]),
                "period": r[1],
                "status": r[2],
                "is_locked": r[3],
                "control_totals": r[4] or {},
                "created_at": r[5].isoformat() if r[5] else None,
                "reported_at": r[6].isoformat() if r[6] else None,
                "created_by": r[7],
            }
            for r in rows
        ],
    }
