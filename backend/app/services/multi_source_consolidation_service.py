import json
import uuid
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth_and_templates import User
from app.services.regulatory_spec_service import get_report_structure, validate_records_against_spec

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
