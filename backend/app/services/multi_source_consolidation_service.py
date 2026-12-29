import re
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
from app.services.circular_xsd_service import generate_report_xml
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


async def get_column_mapping(session: AsyncSession, report_code: str, source_type: str) -> Dict[str, Optional[str]]:
    result = await session.execute(
        text(
            "SELECT source_column, field_name FROM source_column_mapping "
            "WHERE report_code = :rc AND source_type = :st"
        ),
        {"rc": report_code, "st": source_type},
    )
    return {r[0]: r[1] for r in result.all()}


async def set_column_mapping(
    session: AsyncSession, report_code: str, source_type: str, mapping: Dict[str, Optional[str]]
) -> Dict[str, Optional[str]]:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")
    valid_field_names = {f.field_name for f in structure.fields}
    for source_column, field_name in mapping.items():
        if field_name and field_name not in valid_field_names:
            raise HTTPException(400, f"'{field_name}' no es un campo valido de '{report_code}'")
        await session.execute(
            text(
                """
                INSERT INTO source_column_mapping (id, report_code, source_type, source_column, field_name, updated_at)
                VALUES (:id, :rc, :st, :col, :field, now())
                ON CONFLICT (report_code, source_type, source_column)
                DO UPDATE SET field_name = :field, updated_at = now()
                """
            ),
            {"id": str(uuid.uuid4()), "rc": report_code, "st": source_type, "col": source_column, "field": field_name},
        )
    await session.commit()
    return await get_column_mapping(session, report_code, source_type)


def _apply_column_mapping(record: Dict[str, Any], mapping: Dict[str, Optional[str]]) -> Dict[str, Any]:
    """Renombra las claves de un registro segun el mapeo guardado (columna de origen -> campo
    regulatorio). Una columna mapeada a None se descarta (\"ignorar columna\"); una columna sin
    entrada en el mapeo se deja tal cual (para no perder datos de fuentes que ya usan el nombre
    correcto o que aun no fueron mapeadas)."""
    if not mapping:
        return record
    out: Dict[str, Any] = {}
    for key, value in record.items():
        if key in mapping:
            target = mapping[key]
            if target:
                out[target] = value
            # target None -> columna ignorada explicitamente, se descarta
        else:
            out[key] = value
    return out


async def remap_existing_records(
    session: AsyncSession, report_code: str, period: str, source_type: str, mapping: Dict[str, Optional[str]]
) -> Dict[str, Any]:
    """Corrige el mapeo de una fuente que ya se cargo con nombres de columna equivocados, sin
    tener que volver a subir el archivo -- renombra las claves de record_data en sitio para
    todas las filas de esa fuente/periodo ya insertadas en staging_raw_records."""
    await set_column_mapping(session, report_code, source_type, mapping)

    result = await session.execute(
        text(
            "SELECT id, record_data FROM staging_raw_records "
            "WHERE report_code = :rc AND period = :period AND source_type = :st"
        ),
        {"rc": report_code, "period": period, "st": source_type},
    )
    rows = result.all()
    for row_id, record_data in rows:
        remapped = _apply_column_mapping(record_data, mapping)
        await session.execute(
            text("UPDATE staging_raw_records SET record_data = CAST(:data AS JSONB) WHERE id = :id"),
            {"data": json.dumps(remapped), "id": str(row_id)},
        )
    await session.commit()
    return {"ok": True, "remapped": len(rows)}


async def _load_homologation_map(session: AsyncSession, category: str) -> Dict[str, str]:
    """Trae de una sola consulta todo el mapa source_code -> target_code de una categoria de
    homologacion. Se usa para poblar un cache por categoria y evitar una consulta SQL por cada
    campo de cada registro (con 1M registros, esa version N+1 significaba millones de
    round-trips secuenciales a la base de datos)."""
    result = await session.execute(
        text(
            "SELECT source_code, target_code FROM master_homologations "
            "WHERE category = :cat AND is_active = TRUE"
        ),
        {"cat": category},
    )
    return {row[0]: row[1] for row in result.all()}


async def _apply_homologations_bulk(
    session: AsyncSession, structure, records: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    """Traduce codigos crudos a los codigos vigentes de master_homologations antes de guardar
    los registros, para los campos que tengan domain_category. Si el valor ya es un target_code
    valido, o no coincide con ningun source_code conocido, se deja tal cual (nunca se inventa un
    codigo -- queda para revision/edicion manual).

    Version por lotes: carga el mapa completo de cada categoria una sola vez (no una consulta
    por campo por registro) y despues solo hace lookups en memoria sobre todos los registros."""
    domain_fields = [f for f in structure.fields if f.domain_category]
    if not domain_fields:
        return records

    maps_by_category: Dict[str, Dict[str, str]] = {}
    for field in domain_fields:
        if field.domain_category not in maps_by_category:
            maps_by_category[field.domain_category] = await _load_homologation_map(session, field.domain_category)

    out_records = []
    for record in records:
        out = dict(record)
        for field in domain_fields:
            value = out.get(field.field_name)
            if value in (None, ""):
                continue
            str_value = str(value)
            target = maps_by_category[field.domain_category].get(str_value)
            if target and target != str_value:
                out[field.field_name] = target
        out_records.append(out)
    return out_records


def _first_non_empty(values: List[Any]) -> Any:
    for v in values:
        if v not in (None, ""):
            return v
    return None


def _aggregate_records(
    records: List[Dict[str, Any]], group_by: List[str], sum_fields: List[str]
) -> List[Dict[str, Any]]:
    """Colapsa varias filas en una sola por cada combinacion de group_by, sumando sum_fields y
    tomando el primer valor no vacio del grupo para el resto de campos -- mismo criterio que
    _resolve_field_value usa en consolidate() para elegir un valor entre varias fuentes."""
    groups: Dict[tuple, List[Dict[str, Any]]] = {}
    order: List[tuple] = []
    for rec in records:
        key = tuple(rec.get(g) for g in group_by)
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(rec)

    aggregated = []
    all_fields: List[str] = []
    seen_fields = set()
    for rec in records:
        for k in rec.keys():
            if k not in seen_fields:
                seen_fields.add(k)
                all_fields.append(k)

    for key in order:
        group = groups[key]
        row: Dict[str, Any] = {}
        for field in all_fields:
            if field in sum_fields:
                total = 0.0
                for r in group:
                    val = r.get(field)
                    if val in (None, ""):
                        continue
                    try:
                        total += float(val)
                    except (TypeError, ValueError):
                        continue
                row[field] = total
            else:
                row[field] = _first_non_empty([r.get(field) for r in group])
        aggregated.append(row)
    return aggregated


_RAW_RECORDS_INSERT_CHUNK_SIZE = 5000


async def _bulk_insert_raw_records(
    session: AsyncSession,
    report_code: str,
    period: str,
    source_type: str,
    source_label: Optional[str],
    records: List[Dict[str, Any]],
    user: User,
) -> None:
    """Inserta los registros en staging_raw_records en lotes de varias filas por sentencia,
    en vez de un INSERT (y un round-trip a la base de datos) por cada fila -- con 1M registros
    la version fila-por-fila tomaba minutos/horas; en lotes de ~5000 son unos cientos de
    sentencias en total."""
    for start in range(0, len(records), _RAW_RECORDS_INSERT_CHUNK_SIZE):
        chunk = records[start:start + _RAW_RECORDS_INSERT_CHUNK_SIZE]
        values_sql = []
        params: Dict[str, Any] = {
            "report_code": report_code,
            "period": period,
            "source_type": source_type,
            "source_label": source_label,
            "user_id": str(user.id),
        }
        for i, record in enumerate(chunk):
            values_sql.append(
                f"(:id{i}, :report_code, :period, :source_type, :source_label, "
                f"CAST(:record_data{i} AS JSONB), :user_id, now())"
            )
            params[f"id{i}"] = str(uuid.uuid4())
            params[f"record_data{i}"] = json.dumps(record, default=str)
        sql = (
            "INSERT INTO staging_raw_records "
            "(id, report_code, period, source_type, source_label, record_data, created_by_id, created_at) "
            "VALUES " + ", ".join(values_sql)
        )
        await session.execute(text(sql), params)
    await session.commit()


async def _assert_period_editable(session: AsyncSession, report_code: str, period: str) -> None:
    """Una vez el reporte de ese periodo ya salio de BORRADOR/DEVUELTO (esta en revision,
    aprobado, firmado o reportado), nadie deberia poder seguir tocando sus datos crudos por
    detras del workflow -- antes solo se bloqueaba crear un SEGUNDO envio duplicado, pero se
    podia seguir ingiriendo/editando/consolidando staging mientras tanto sin que nadie se
    enterara."""
    result = await session.execute(
        text(
            "SELECT g.status FROM generated_report_repository g "
            "JOIN template_reports t ON t.id = g.template_report_id "
            "WHERE t.code = :rc AND g.period = :period "
            "ORDER BY g.created_at DESC LIMIT 1"
        ),
        {"rc": report_code, "period": period},
    )
    row = result.fetchone()
    if row and row[0] not in ("BORRADOR", "DEVUELTO"):
        raise HTTPException(
            409,
            f"Este reporte ya esta en estado '{row[0]}' y fue enviado a flujo de aprobacion -- "
            "no se pueden modificar sus datos de origen. Si hace falta un ajuste, debe devolverse "
            "o un administrador debe reabrirlo primero.",
        )


async def ingest_source_records(
    session: AsyncSession,
    report_code: str,
    period: str,
    source_type: str,
    source_label: Optional[str],
    records: List[Dict[str, Any]],
    user: User,
    group_by: Optional[List[str]] = None,
    sum_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")
    await _assert_period_editable(session, report_code, period)

    # Si ya existe un mapeo guardado para este source_type (de una carga anterior de la misma
    # fuente), se aplica automaticamente -- asi el usuario no tiene que remapear cada vez que
    # sube la misma fuente (ej. el reporte contable mensual siempre trae las mismas columnas).
    column_mapping = await get_column_mapping(session, report_code, source_type)
    if column_mapping:
        records = [_apply_column_mapping(r, column_mapping) for r in records]

    # "Agrupar y sumar": se aplica sobre los nombres de campo ya mapeados, antes de homologar
    # e insertar -- para el caso de una fuente con varias filas por NIT que hay que sumar en
    # una sola fila por NIT antes de cargarla a la plantilla.
    if group_by and sum_fields:
        records = _aggregate_records(records, group_by, sum_fields)

    records = await _apply_homologations_bulk(session, structure, records)

    await _bulk_insert_raw_records(session, report_code, period, source_type, source_label, records, user)
    return {"ok": True, "inserted": len(records)}


async def delete_source(session: AsyncSession, report_code: str, period: str, source_type: str) -> Dict[str, Any]:
    """Borra todos los registros crudos de una fuente puntual (report_code+period+source_type)
    de staging_raw_records. No toca staging_consolidated -- si ya se habia consolidado con esta
    fuente incluida, hay que volver a correr /consolidate despues de borrar para que el
    resultado deje de reflejarla."""
    result = await session.execute(
        text(
            "DELETE FROM staging_raw_records WHERE report_code = :rc AND period = :period AND source_type = :st"
        ),
        {"rc": report_code, "period": period, "st": source_type},
    )
    await session.commit()
    return {"ok": True, "deleted": result.rowcount}


async def match_preview(
    session: AsyncSession,
    report_code: str,
    period: str,
    match_fields: List[str],
    records: List[Dict[str, Any]],
    source_type: Optional[str] = None,
) -> Dict[str, Any]:
    """Modo 'Buscar coincidencia y completar': antes de cargar, compara las claves de los
    registros de esta fuente contra las claves ya vistas en staging_raw_records para el mismo
    reporte/periodo (excluyendo la propia fuente si ya existia, para poder re-analizar sin que
    se cuente a si misma), y devuelve cuantos coinciden (van a completar filas existentes) vs.
    cuantos son nuevos."""
    query = "SELECT record_data FROM staging_raw_records WHERE report_code = :rc AND period = :period"
    params: Dict[str, Any] = {"rc": report_code, "period": period}
    if source_type:
        query += " AND source_type != :st"
        params["st"] = source_type
    result = await session.execute(text(query), params)
    existing_keys = {tuple(row[0].get(f) for f in match_fields) for row in result.all()}

    matched = 0
    new = 0
    for rec in records:
        key = tuple(rec.get(f) for f in match_fields)
        if key in existing_keys:
            matched += 1
        else:
            new += 1
    return {"total": len(records), "matched": matched, "new": new}


async def get_stats_config(session: AsyncSession, report_code: str) -> List[str]:
    result = await session.execute(
        text("SELECT sum_fields FROM report_stats_config WHERE report_code = :rc"),
        {"rc": report_code},
    )
    row = result.fetchone()
    return row[0] if row else []


async def set_stats_config(session: AsyncSession, report_code: str, sum_fields: List[str]) -> List[str]:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")
    valid_field_names = {f.field_name for f in structure.fields}
    for f in sum_fields:
        if f not in valid_field_names:
            raise HTTPException(400, f"'{f}' no es un campo valido de '{report_code}'")

    await session.execute(
        text(
            """
            INSERT INTO report_stats_config (id, report_code, sum_fields, updated_at)
            VALUES (:id, :rc, CAST(:fields AS JSONB), now())
            ON CONFLICT (report_code) DO UPDATE SET sum_fields = CAST(:fields AS JSONB), updated_at = now()
            """
        ),
        {"id": str(uuid.uuid4()), "rc": report_code, "fields": json.dumps(sum_fields)},
    )
    await session.commit()
    return sum_fields


async def get_live_stats(session: AsyncSession, report_code: str, period: str) -> Dict[str, Any]:
    """Estadisticas en vivo mientras se diligencia un reporte: total de registros crudos y
    consolidados, suma de las columnas configuradas (report_stats_config), y cuantos registros
    tienen error por cada campo (agregado de lo que ya calcula consolidate()/
    validate_records_against_spec en staging_consolidated.validation_errors, sin revalidar)."""
    sum_fields = await get_stats_config(session, report_code)

    raw_result = await session.execute(
        text("SELECT record_data FROM staging_raw_records WHERE report_code = :rc AND period = :period"),
        {"rc": report_code, "period": period},
    )
    raw_records = [r[0] for r in raw_result.all()]

    sums: Dict[str, float] = {}
    for field in sum_fields:
        total = 0.0
        for rec in raw_records:
            val = rec.get(field)
            if val in (None, ""):
                continue
            try:
                total += float(val)
            except (TypeError, ValueError):
                continue
        sums[field] = total

    cons_result = await session.execute(
        text(
            "SELECT is_valid, validation_errors FROM staging_consolidated "
            "WHERE report_code = :rc AND period = :period"
        ),
        {"rc": report_code, "period": period},
    )
    cons_rows = cons_result.all()
    error_counts: Dict[str, int] = {}
    for _, errors in cons_rows:
        for err in (errors or []):
            field_name = err.get("field_name")
            error_counts[field_name] = error_counts.get(field_name, 0) + 1

    structure = await get_report_structure(session, report_code)
    field_labels = {f.field_name: f.field_label for f in structure.fields} if structure else {}
    errors_by_field = [
        {"field_name": fn, "field_label": field_labels.get(fn, fn), "count": c}
        for fn, c in sorted(error_counts.items(), key=lambda x: -x[1])
    ]

    return {
        "report_code": report_code,
        "period": period,
        "sum_fields": sum_fields,
        "sums": sums,
        "total_raw_records": len(raw_records),
        "total_consolidated": len(cons_rows),
        "valid_consolidated": sum(1 for v, _ in cons_rows if v),
        "errors_by_field": errors_by_field,
    }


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


async def get_source_records(
    session: AsyncSession, report_code: str, period: str, source_type: str
) -> List[Dict[str, Any]]:
    """Registros ya cargados de una fuente puntual, tal como quedaron en staging_raw_records
    (ya con el mapeo de columnas aplicado) -- para poder abrirlos en la hoja de calculo manual
    y editarlos sin tener que volver a mapear ni a subir el archivo/consulta original."""
    result = await session.execute(
        text(
            "SELECT record_data FROM staging_raw_records "
            "WHERE report_code = :report_code AND period = :period AND source_type = :source_type "
            "ORDER BY id"
        ),
        {"report_code": report_code, "period": period, "source_type": source_type},
    )
    return [r[0] for r in result.all()]


async def count_source_records(session: AsyncSession, report_code: str, period: str, source_type: str) -> int:
    """Conteo rapido (usa el indice por fuente) para que el frontend decida si abrir la fuente
    en la hoja de captura manual (pocos miles de filas) o en la vista paginada de solo lectura
    con edicion por lotes (fuentes grandes, potencialmente ~1M filas)."""
    result = await session.execute(
        text(
            "SELECT count(*) FROM staging_raw_records "
            "WHERE report_code = :report_code AND period = :period AND source_type = :source_type"
        ),
        {"report_code": report_code, "period": period, "source_type": source_type},
    )
    return result.scalar_one()


async def get_source_records_page(
    session: AsyncSession,
    report_code: str,
    period: str,
    source_type: str,
    after_id: Optional[str] = None,
    offset: Optional[int] = None,
    limit: int = 1000,
) -> Dict[str, Any]:
    """Pagina los registros de una fuente. Dos modos, sobre el mismo indice
    ix_staging_raw_records_source_keyset:

    - `after_id` (keyset, id > after_id ORDER BY id LIMIT n): para consumo estrictamente
      secuencial (ej. exportar/recorrer todo el dataset una vez) -- no se degrada con la
      profundidad, pero solo permite avanzar, no pedir un bloque arbitrario.
    - `offset` (ORDER BY id OFFSET o LIMIT n): para acceso aleatorio por indice de fila, que es
      el contrato que necesita un grid virtualizado (ej. AG Grid Infinite Row Model pide bloques
      por [startRow, endRow), incluyendo saltar directo a la mitad del dataset si el usuario
      arrastra la barra de scroll). Con el indice compuesto, el OFFSET solo recorre entradas del
      indice (no trae las filas saltadas), asi que sigue siendo rapido incluso en offsets altos
      dentro de un dataset de ~1M filas."""
    limit = max(1, min(limit, 5000))
    params: Dict[str, Any] = {
        "report_code": report_code, "period": period, "source_type": source_type, "limit": limit,
    }
    where_cursor = ""
    offset_clause = ""
    if after_id:
        where_cursor = "AND id > :after_id"
        params["after_id"] = after_id
    elif offset:
        offset_clause = "OFFSET :offset"
        params["offset"] = max(0, offset)

    result = await session.execute(
        text(
            f"""
            SELECT id, record_data FROM staging_raw_records
            WHERE report_code = :report_code AND period = :period AND source_type = :source_type
            {where_cursor}
            ORDER BY id
            LIMIT :limit
            {offset_clause}
            """
        ),
        params,
    )
    rows = result.all()
    records = [{"id": str(r[0]), **r[1]} for r in rows]
    next_after_id = str(rows[-1][0]) if len(rows) == limit else None
    return {"records": records, "next_after_id": next_after_id, "has_more": next_after_id is not None}


async def get_all_records_page(
    session: AsyncSession,
    report_code: str,
    period: str,
    offset: int,
    limit: int = 1000,
) -> Dict[str, Any]:
    """Igual que get_source_records_page, pero sin filtrar por fuente -- pagina TODOS los
    registros crudos de un reporte/periodo combinados (de todas las fuentes que se hayan
    cargado), para la vista "Ver" de Completitud por campo, que muestra/edita el conjunto
    completo en una sola hoja en vez de fuente por fuente."""
    limit = max(1, min(limit, 5000))
    result = await session.execute(
        text(
            """
            SELECT id, source_type, record_data FROM staging_raw_records
            WHERE report_code = :report_code AND period = :period
            ORDER BY id
            LIMIT :limit OFFSET :offset
            """
        ),
        {"report_code": report_code, "period": period, "limit": limit, "offset": max(0, offset)},
    )
    rows = result.all()
    records = [{"id": str(r[0]), "__source_type": r[1], **r[2]} for r in rows]
    return {"records": records}


async def update_records_any_source(
    session: AsyncSession,
    report_code: str,
    period: str,
    updates: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Como update_source_records, pero para la vista combinada (todas las fuentes): cada fila
    ya se identifica por su id (clave primaria unica), asi que no hace falta saber de que
    fuente vino cada una para poder editarla."""
    updated = 0
    for item in updates:
        result = await session.execute(
            text(
                "UPDATE staging_raw_records SET record_data = CAST(:record_data AS JSONB) "
                "WHERE id = :id AND report_code = :report_code AND period = :period"
            ),
            {
                "id": item["id"],
                "record_data": json.dumps(item["record_data"]),
                "report_code": report_code,
                "period": period,
            },
        )
        updated += result.rowcount
    await session.commit()
    return {"ok": True, "updated": updated}


async def update_source_records(
    session: AsyncSession,
    report_code: str,
    period: str,
    source_type: str,
    updates: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Actualiza puntualmente algunas filas de una fuente ya cargada (cada item trae {id,
    record_data}) -- usado por la vista de "fuente grande" para guardar ediciones hechas sobre
    los bloques de filas ya visitados, sin tener que reenviar el dataset completo. El volumen
    tipico por request es de decenas/cientos de celdas editadas (lo que el usuario alcanzo a
    tocar en pantalla), asi que no hace falta el mismo trato en lotes que el insert masivo."""
    await _assert_period_editable(session, report_code, period)
    updated = 0
    for item in updates:
        result = await session.execute(
            text(
                "UPDATE staging_raw_records SET record_data = CAST(:record_data AS JSONB) "
                "WHERE id = :id AND report_code = :report_code AND period = :period AND source_type = :source_type"
            ),
            {
                "id": item["id"],
                "record_data": json.dumps(item["record_data"]),
                "report_code": report_code,
                "period": period,
                "source_type": source_type,
            },
        )
        updated += result.rowcount
    await session.commit()
    return {"ok": True, "updated": updated}


async def get_completeness(session: AsyncSession, report_code: str, period: str) -> Dict[str, Any]:
    """Cobertura por campo calculada en SQL (un solo GROUP BY por fuente), sin traer los
    registros a Python. Un valor solo cuenta si no es NULL ni texto vacio/solo espacios.
    Ademas marca las fuentes "sin mapear": las que no tienen NINGUNA clave canonica del
    reporte (se cargaron con los encabezados originales del archivo), porque para esas la
    cobertura real siempre sale 0 aunque los datos existan."""
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")

    fields = structure.fields
    params: Dict[str, Any] = {"report_code": report_code, "period": period, "keys": [f.field_name for f in fields]}
    cols = []
    for i, f in enumerate(fields):
        params[f"f{i}"] = f.field_name
        cols.append(
            f"count(*) FILTER (WHERE nullif(trim(record_data->>:f{i}), '') IS NOT NULL) AS c{i}"
        )
    sql = (
        "SELECT source_type, count(*) AS total, "
        "count(*) FILTER (WHERE jsonb_exists_any(record_data, CAST(:keys AS text[]))) AS canonical, "
        + ", ".join(cols)
        + " FROM staging_raw_records WHERE report_code = :report_code AND period = :period GROUP BY source_type ORDER BY source_type"
    )
    rows = (await session.execute(text(sql), params)).all()

    total = sum(r[1] for r in rows)
    sources = []
    for r in rows:
        unmapped = r[2] == 0
        sample_columns: List[str] = []
        if unmapped:
            sample = await session.execute(
                text(
                    "SELECT record_data FROM staging_raw_records WHERE report_code = :rc AND period = :p "
                    "AND source_type = :st LIMIT 1"
                ),
                {"rc": report_code, "p": period, "st": r[0]},
            )
            first = sample.scalar()
            sample_columns = list(first.keys()) if first else []
        sources.append(
            {
                "source_type": r[0],
                "records": r[1],
                "unmapped": unmapped,
                "unmapped_columns": sample_columns,
                "fields": {f.field_name: r[3 + i] for i, f in enumerate(fields)},
            }
        )

    field_stats = []
    for i, field in enumerate(fields):
        with_value = sum(r[3 + i] for r in rows)
        field_stats.append(
            {
                "field_name": field.field_name,
                "field_label": field.field_label,
                "is_required": field.is_required,
                "records_with_value": with_value,
                "total_raw_records": total,
                "coverage_pct": round(100 * with_value / total, 1) if total else 0.0,
                "by_source": {s["source_type"]: s["fields"][field.field_name] for s in sources},
            }
        )

    required_missing = [f for f in field_stats if f["is_required"] and f["coverage_pct"] < 100.0]
    unmapped_sources = [s["source_type"] for s in sources if s["unmapped"]]

    return {
        "report_code": report_code,
        "period": period,
        "total_raw_records": total,
        "fields": field_stats,
        "sources": sources,
        "unmapped_sources": unmapped_sources,
        "ready_to_consolidate": total > 0 and len(required_missing) == 0 and not unmapped_sources,
        "required_fields_incomplete": [f["field_name"] for f in required_missing],
    }


def _norm_col(value: str) -> str:
    import re
    import unicodedata

    text_ = unicodedata.normalize("NFKD", str(value)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", text_)


def _words(value: str) -> List[str]:
    import re
    import unicodedata

    t = unicodedata.normalize("NFKD", str(value)).encode("ascii", "ignore").decode().lower()
    return re.findall(r"[a-z0-9]+", t)


async def auto_remap_source(
    session: AsyncSession, report_code: str, period: str, source_type: str
) -> Dict[str, Any]:
    """Mapea automaticamente una fuente ya cargada con encabezados originales: compara cada
    columna (sin tildes/mayusculas/puntuacion) con el nombre o la etiqueta de cada campo del
    reporte -- tambien si la columna empieza por 'Suma de' (tablas dinamicas) -- y aplica
    remap_existing_records con lo que haya coincidido."""
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")
    sample = await session.execute(
        text(
            "SELECT record_data FROM staging_raw_records WHERE report_code = :rc AND period = :p "
            "AND source_type = :st LIMIT 1"
        ),
        {"rc": report_code, "p": period, "st": source_type},
    )
    first = sample.scalar()
    if not first:
        raise HTTPException(404, f"La fuente '{source_type}' no tiene registros en {period}")

    by_norm: Dict[str, str] = {}
    for f in structure.fields:
        by_norm[_norm_col(f.field_name)] = f.field_name
        by_norm[_norm_col(f.field_label)] = f.field_name
    mapping: Dict[str, Optional[str]] = {}
    used = set()
    for col in first.keys():
        n = _norm_col(col)
        target = by_norm.get(n) or (by_norm.get(n[6:]) if n.startswith("sumade") else None)
        if not target:
            # Coincidencia por palabras: todas las palabras de la etiqueta del campo estan en la
            # columna (ej. "Situacion de la Empresa frente a la Ley 590 de 2000"); gana la
            # etiqueta mas larga.
            col_words = set(_words(col))
            best = 0
            for f in structure.fields:
                lw = _words(f.field_label)
                if lw and set(lw) <= col_words and len(lw) > best:
                    best, target = len(lw), f.field_name
        if target and target not in used:
            mapping[col] = target
            used.add(target)
    if not mapping:
        raise HTTPException(400, "No se encontro ninguna columna que coincida con los campos del reporte")
    result = await remap_existing_records(session, report_code, period, source_type, mapping)
    return {**result, "mapped_columns": len(mapping), "unmatched_columns": [c for c in first.keys() if c not in mapping]}


async def get_priority_rules(session: AsyncSession, report_code: str) -> Dict[str, List[str]]:
    result = await session.execute(
        text("SELECT field_name, priority_order FROM field_source_priority WHERE report_code = :rc"),
        {"rc": report_code},
    )
    return {r[0]: r[1] for r in result.all()}


async def set_priority_rules(
    session: AsyncSession, report_code: str, rules: Dict[str, List[str]]
) -> Dict[str, Any]:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")
    valid_field_names = {f.field_name for f in structure.fields}
    for field_name in rules:
        if field_name not in valid_field_names:
            raise HTTPException(400, f"'{field_name}' no es un campo valido de '{report_code}'")

    for field_name, order in rules.items():
        await session.execute(
            text(
                """
                INSERT INTO field_source_priority (id, report_code, field_name, priority_order, updated_at)
                VALUES (:id, :report_code, :field_name, CAST(:priority_order AS JSONB), now())
                ON CONFLICT (report_code, field_name)
                DO UPDATE SET priority_order = CAST(:priority_order AS JSONB), updated_at = now()
                """
            ),
            {
                "id": str(uuid.uuid4()),
                "report_code": report_code,
                "field_name": field_name,
                "priority_order": json.dumps(order),
            },
        )
    await session.commit()
    return await get_priority_rules(session, report_code)


def _resolve_field_value(
    field_name: str,
    records_for_key: List[Dict[str, Any]],
    priority_rules: Dict[str, List[str]],
) -> Any:
    # Una correccion manual (source_type "MANUAL") siempre gana, independientemente de si el
    # campo tiene reglas de prioridad configuradas -- es la fuente mas confiable por definicion
    # (alguien la reviso a mano) y no debe perderse en la proxima re-consolidacion.
    for r in records_for_key:
        if r["source_type"] == "MANUAL":
            val = r["record_data"].get(field_name)
            if val not in (None, ""):
                return val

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


def _detect_conflicts_and_duplicates(
    group: List[Dict[str, Any]], field_names: List[str]
) -> Dict[str, Any]:
    """Para una llave de cruce (un grupo de registros crudos de distintas fuentes que
    comparten key_fields): detecta (a) duplicados -- la MISMA fuente aporta mas de una fila
    para esa llave, lo que hoy se fusiona en silencio al agrupar -- y (b) conflictos -- dos
    fuentes DISTINTAS traen valores distintos para el mismo campo, resueltos por prioridad sin
    que quede visible cual se descarto. No cambia el resultado de la consolidacion, solo lo
    hace visible."""
    by_source: Dict[str, int] = {}
    for r in group:
        by_source[r["source_type"]] = by_source.get(r["source_type"], 0) + 1
    duplicate_sources = {s: n for s, n in by_source.items() if n > 1}

    field_conflicts: Dict[str, Dict[str, Any]] = {}
    for field in field_names:
        values_by_source: Dict[str, Any] = {}
        for r in group:
            val = r["record_data"].get(field)
            if val not in (None, ""):
                values_by_source[r["source_type"]] = val
        distinct_values = {str(v) for v in values_by_source.values()}
        if len(distinct_values) > 1:
            field_conflicts[field] = values_by_source

    return {"duplicate_sources": duplicate_sources, "field_conflicts": field_conflicts}


async def consolidate(
    session: AsyncSession,
    report_code: str,
    period: str,
    key_fields: List[str],
    priority_rules: Optional[Dict[str, List[str]]] = None,
) -> Dict[str, Any]:
    await _assert_period_editable(session, report_code, period)
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")

    valid_field_names = {f.field_name for f in structure.fields}
    if priority_rules is None:
        priority_rules = await get_priority_rules(session, report_code)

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

    all_field_names = [f.field_name for f in structure.fields]
    consolidated_records = []
    conflicts_summary: Dict[str, int] = {}
    duplicates_summary: Dict[str, int] = {}
    conflict_keys = 0
    for key, group in groups.items():
        row: Dict[str, Any] = {}
        for field in structure.fields:
            row[field.field_name] = _resolve_field_value(field.field_name, group, priority_rules)
        consolidated_records.append(row)

        info = _detect_conflicts_and_duplicates(group, all_field_names)
        if info["field_conflicts"]:
            conflict_keys += 1
            for field in info["field_conflicts"]:
                conflicts_summary[field] = conflicts_summary.get(field, 0) + 1
        for source in info["duplicate_sources"]:
            duplicates_summary[source] = duplicates_summary.get(source, 0) + info["duplicate_sources"][source]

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
        # Visibilidad de lo que antes se resolvia en silencio al agrupar por llave (Eje 4,
        # V5/V3 del plan de mejoras): cuantas llaves tuvieron valores distintos entre fuentes
        # por campo (conflicts_by_field), y cuantas filas "de mas" aporto cada fuente para una
        # misma llave (duplicates_by_source, ej. el mismo NIT repetido dos veces en su propio
        # archivo).
        "conflict_keys": conflict_keys,
        "conflicts_by_field": conflicts_summary,
        "duplicates_by_source": duplicates_summary,
    }


async def preview_validation(
    session: AsyncSession, report_code: str, period: str, key_fields: List[str]
) -> Dict[str, Any]:
    """Corre la misma logica de consolidate() (agrupar por llave, resolver valores, validar)
    pero SIN escribir en staging_consolidated -- para que el usuario pueda revisar los errores
    de todo el dataset combinado antes de decidir consolidar de verdad (Eje 4, V6)."""
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")

    priority_rules = await get_priority_rules(session, report_code)
    valid_field_names = {f.field_name for f in structure.fields}
    for key_field in key_fields:
        if key_field not in valid_field_names:
            raise HTTPException(400, f"'{key_field}' no es un campo valido de '{report_code}'")

    result = await session.execute(
        text(
            "SELECT source_type, source_label, record_data FROM staging_raw_records "
            "WHERE report_code = :report_code AND period = :period"
        ),
        {"report_code": report_code, "period": period},
    )
    raw_records = [{"source_type": r[0], "source_label": r[1], "record_data": r[2]} for r in result.all()]
    if not raw_records:
        return {"total_raw_records": 0, "consolidated_records": 0, "valid_records": 0, "invalid_records": 0, "errors_by_field": {}}

    groups: Dict[tuple, List[Dict[str, Any]]] = {}
    for rec in raw_records:
        key = tuple(rec["record_data"].get(k) for k in key_fields)
        groups.setdefault(key, []).append(rec)

    consolidated_records = []
    for group in groups.values():
        row = {field.field_name: _resolve_field_value(field.field_name, group, priority_rules) for field in structure.fields}
        consolidated_records.append(row)

    spec_errors = await validate_records_against_spec(session, report_code, consolidated_records)
    errors_by_field: Dict[str, int] = {}
    for err in spec_errors:
        errors_by_field[err["field_name"]] = errors_by_field.get(err["field_name"], 0) + 1
    invalid_rows = {err["row_index"] for err in spec_errors}

    return {
        "total_raw_records": len(raw_records),
        "consolidated_records": len(consolidated_records),
        "valid_records": len(consolidated_records) - len(invalid_rows),
        "invalid_records": len(invalid_rows),
        "total_errors": len(spec_errors),
        "errors_by_field": dict(sorted(errors_by_field.items(), key=lambda kv: -kv[1])),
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


async def ingest_from_sql(
    session: AsyncSession,
    report_code: str,
    period: str,
    source_type: str,
    source_label: Optional[str],
    connection_id: str,
    sql: str,
    user: User,
    group_by: Optional[List[str]] = None,
    sum_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Ejecuta una consulta SQL puntual contra una conexion ya guardada (misma que usa ETL
    Visual) y registra el resultado como una fuente mas -- para el caso de "faltan empresas,
    se consulta la base de datos" sin tener que armar un pipeline visual completo para una
    consulta de una sola vez."""
    records = await _run_sql_query(session, connection_id, sql)
    return await ingest_source_records(
        session, report_code, period, source_type, source_label, records, user, group_by, sum_fields
    )


SQL_CONNECTORS = {"postgres", "supabase", "mysql", "sqlserver", "informix"}


def _source_config(connection, query: str, period: Optional[str] = None, periodicity: Optional[str] = None) -> Dict[str, Any]:
    """Configuracion de extraccion segun el conector:
    - bases de datos: la consulta es SQL;
    - Salesforce: la consulta es SOQL;
    - REST: la consulta (opcional) es la ruta JSON hasta la lista de registros;
    - URL / Google Sheets: no hay consulta; la URL puede llevar {anio}/{periodo}/{period}.
    Los valores de texto de la conexion admiten los mismos marcadores del periodo."""
    config = dict(connection.config or {})
    if period:
        from app.services.data_source_service import period_placeholders
        values = period_placeholders(period, periodicity)
        for k, v in list(config.items()):
            if isinstance(v, str) and "{" in v:
                try:
                    config[k] = v.format(**values)
                except (KeyError, IndexError, ValueError):
                    pass
    query = (query or "").strip()
    ctype = connection.connector_type
    if ctype in SQL_CONNECTORS:
        clean = query.rstrip(";").strip()
        config["sql"] = re.sub(r"\s+ORDER\s+BY\s+[^()]+$", "", clean, flags=re.IGNORECASE)
    elif ctype == "salesforce" and query:
        config["soql"] = query
    elif ctype == "rest" and query:
        config["json_path"] = query
    return config


async def _run_sql_query(session: AsyncSession, connection_id: str, sql: str, period: Optional[str] = None) -> List[Dict[str, Any]]:
    from app.models.data_assistant import DataConnection
    from app.services import connector_service

    connection = await session.get(DataConnection, connection_id)
    if connection is None or not connection.is_active:
        raise HTTPException(404, f"No existe la conexion '{connection_id}'")

    config = _source_config(connection, sql, period)
    try:
        df = await connector_service.extract_data(connection.connector_type, config)
    except Exception as e:
        raise HTTPException(400, f"Error ejecutando la consulta: {e}")

    records = df.to_dict(orient="records")
    if not records:
        raise HTTPException(400, "La consulta no devolvio filas")
    return records


def _parse_excel_records(content: bytes) -> List[Dict[str, Any]]:
    from openpyxl import load_workbook
    import io

    wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]
    rows = ws.iter_rows(values_only=True)
    header = [str(h).strip() for h in next(rows) if h is not None]
    records = []
    for row in rows:
        if row is None or all(v is None for v in row):
            continue
        record = {header[i]: row[i] for i in range(len(header)) if i < len(row)}
        records.append(record)
    return records


def _parse_csv_records(content: bytes) -> List[Dict[str, Any]]:
    import csv
    import io

    text_content = content.decode("utf-8-sig")
    delimiter = ";" if text_content.split("\n", 1)[0].count(";") >= text_content.split("\n", 1)[0].count(",") else ","
    reader = csv.DictReader(io.StringIO(text_content), delimiter=delimiter)
    return [dict(row) for row in reader]


def _parse_xml_records(content: bytes) -> List[Dict[str, Any]]:
    import xml.etree.ElementTree as ET

    from app.services.regulatory_spec_service import _find_record_elements

    root = ET.fromstring(content)
    record_elements = _find_record_elements(root)
    records = []
    for el in record_elements:
        records.append({child.tag: (child.text or "").strip() for child in el})
    return records


def _parse_file_records(filename: str, content: bytes) -> List[Dict[str, Any]]:
    lower = filename.lower()
    if lower.endswith((".xlsx", ".xls")):
        records = _parse_excel_records(content)
    elif lower.endswith(".csv"):
        records = _parse_csv_records(content)
    elif lower.endswith(".xml"):
        records = _parse_xml_records(content)
    else:
        raise HTTPException(400, f"Formato de archivo no soportado: '{filename}' (use .xlsx, .csv o .xml)")

    if not records:
        raise HTTPException(400, f"El archivo '{filename}' no contiene filas de datos")
    return records


def _preview_records(records: List[Dict[str, Any]], sample_size: int = 5) -> Dict[str, Any]:
    columns: List[str] = []
    seen = set()
    for r in records[:sample_size]:
        for k in r.keys():
            if k not in seen:
                seen.add(k)
                columns.append(k)
    return {"columns": columns, "sample_rows": records[:sample_size], "total_rows": len(records)}


async def preview_file(filename: str, content: bytes) -> Dict[str, Any]:
    """Parsea un archivo sin insertar nada -- para mostrar las columnas detectadas y dejar que
    el usuario las mapee a los campos reales antes de cargar la fuente de verdad."""
    records = _parse_file_records(filename, content)
    return _preview_records(records)


async def preview_sql(session: AsyncSession, connection_id: str, sql: str, period: Optional[str] = None) -> Dict[str, Any]:
    """Ejecuta la consulta sin insertar nada, mismo proposito que preview_file pero para la
    fuente 'Consulta SQL'."""
    from app.models.data_assistant import DataConnection
    from app.services import connector_service

    connection = await session.get(DataConnection, connection_id)
    if connection is None or not connection.is_active:
        raise HTTPException(404, f"No existe la conexion '{connection_id}'")
    config = _source_config(connection, sql, period)
    try:
        df = await connector_service.extract_data(connection.connector_type, config)
    except Exception as e:
        raise HTTPException(400, f"Error ejecutando la consulta: {e}")

    records = df.to_dict(orient="records")
    if not records:
        raise HTTPException(400, "La consulta no devolvio filas")
    return _preview_records(records)


async def ingest_from_file(
    session: AsyncSession,
    report_code: str,
    period: str,
    source_type: str,
    source_label: Optional[str],
    filename: str,
    content: bytes,
    user: User,
    group_by: Optional[List[str]] = None,
    sum_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Sube un archivo (Excel/CSV/XML) directamente como fuente, sin tener que pegar JSON a
    mano -- mismo camino de ingest_source_records despues de convertir el archivo a filas."""
    records = _parse_file_records(filename, content)
    return await ingest_source_records(
        session, report_code, period, source_type, source_label, records, user, group_by, sum_fields
    )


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
    from app.models.regulatory_spec import RegulatoryReportStructure

    structure = (await session.execute(
        select(RegulatoryReportStructure).where(RegulatoryReportStructure.code == report_code))).scalar_one_or_none()
    template = TemplateReport(
        code=report_code,
        name=report_name,
        periodicity=(structure.periodicity if structure and structure.periodicity else "mensual"),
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

    generated = await generate_report_xml(session, report_code, valid_records, period, cod_caja)
    xml_content = generated["xml"]
    filename = generated["filename"]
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


async def download_blank_template(session: AsyncSession, report_code: str) -> Dict[str, Any]:
    """Plantilla Excel vacia con las columnas exactas (mismo orden/encabezado) del reporte --
    al cargarla de vuelta, auto_remap_source deberia emparejar 100% sin intervencion manual
    porque los encabezados ya son field_label tal cual."""
    structure = await get_report_structure(session, report_code)
    if not structure or not structure.fields:
        raise HTTPException(400, f"No hay catalogo regulatorio cargado para '{report_code}'")
    field_specs = [{"field_name": f.field_name, "field_label": f.field_label} for f in structure.fields]
    content = build_report_excel(report_code, [], field_specs)
    filename = f"plantilla_{report_code}.xlsx".replace("/", "-")
    return {"content": content, "filename": filename}


async def manual_override(
    session: AsyncSession,
    report_code: str,
    period: str,
    key_fields: List[str],
    key_values: Dict[str, Any],
    field_name: str,
    value: Any,
    user: User,
) -> Dict[str, Any]:
    """Completa/corrige un campo de un registro puntual (identificado por su clave de cruce,
    ej. tipo+numero de identificacion) sin tener que re-subir todo un archivo. Se guarda como
    un registro sintetico mas en staging_raw_records con source_type='MANUAL', que
    _resolve_field_value siempre prioriza -- por eso sobrevive a futuras re-consolidaciones.
    No consolida automaticamente: el llamador debe volver a invocar /consolidate para que el
    cambio se refleje en staging_consolidated."""
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe especificacion regulatoria para '{report_code}'")
    valid_field_names = {f.field_name for f in structure.fields}
    if field_name not in valid_field_names:
        raise HTTPException(400, f"'{field_name}' no es un campo valido de '{report_code}'")
    for kf in key_fields:
        if kf not in valid_field_names:
            raise HTTPException(400, f"'{kf}' (clave) no es un campo valido de '{report_code}'")
        if kf not in key_values:
            raise HTTPException(400, f"Falta el valor de la clave '{kf}'")

    record = {**key_values, field_name: value}
    return await ingest_source_records(session, report_code, period, "MANUAL", f"Correccion manual de {user.email}", [record], user)


async def get_completion_summary(session: AsyncSession, report_code: str, period: str) -> Dict[str, Any]:
    """Resumen de avance del diligenciamiento: cuantos registros consolidados estan 100%
    completos vs cuantos tienen campos faltantes/invalidos, y el detalle de que falta en cada
    uno -- reformatea lo que consolidate() ya calculo y guardo en validation_errors, sin
    volver a validar nada."""
    result = await session.execute(
        text(
            "SELECT data_payload, is_valid, validation_errors FROM staging_consolidated "
            "WHERE report_code = :report_code AND period = :period"
        ),
        {"report_code": report_code, "period": period},
    )
    rows = result.all()

    incomplete = []
    for r in rows:
        data, is_valid, errors = r[0], r[1], r[2]
        if is_valid:
            continue
        incomplete.append(
            {
                "record": data,
                "missing_fields": [
                    {"field_name": e["field_name"], "message": e["message"]}
                    for e in (errors or [])
                ],
            }
        )

    total = len(rows)
    complete = sum(1 for r in rows if r[1])
    return {
        "report_code": report_code,
        "period": period,
        "total": total,
        "complete": complete,
        "incomplete": total - complete,
        "incomplete_records": incomplete,
    }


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


# --- Fuentes de datos configurables por reporte (ejecucion automatica al elegir periodo) ---

def _format_report_data_source(ds) -> Dict[str, Any]:
    """El vinculo reporte <-> fuente. Si apunta a una Fuente de datos del catalogo, la conexion
    y la consulta salen de ella (una sola definicion para todos los reportes que la usan)."""
    src = ds.data_source
    conn = src.connection if src else ds.connection
    return {
        "id": str(ds.id),
        "report_code": ds.report_code,
        "data_source_id": str(ds.data_source_id) if ds.data_source_id else None,
        "data_source_name": src.name if src else None,
        "connection_id": str(src.connection_id if src else ds.connection_id) if (src or ds.connection_id) else None,
        "connection_name": conn.name if conn else None,
        "connector_type": conn.connector_type if conn else None,
        "label": ds.label,
        "source_type": ds.source_type,
        "sql_template": src.query_sql if src else ds.sql_template,
        "fields": (src.fields if src else None) or [],
        "group_by": ds.group_by,
        "sum_fields": ds.sum_fields,
        "is_active": ds.is_active,
    }


async def _load_rds(session: AsyncSession, ds_id) -> Any:
    from sqlalchemy.orm import selectinload
    from app.models.data_assistant import ReportDataSource, DataSource

    return (await session.execute(
        select(ReportDataSource).where(ReportDataSource.id == ds_id).options(
            selectinload(ReportDataSource.connection),
            selectinload(ReportDataSource.data_source).selectinload(DataSource.connection),
        ).execution_options(populate_existing=True))).scalar_one_or_none()


def _source_type_from(name: str) -> str:
    import unicodedata
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return (re.sub(r"[^A-Za-z0-9]+", "_", plain).strip("_").upper() or "FUENTE")[:50]


async def create_report_data_source(session: AsyncSession, data: Dict[str, Any]) -> Dict[str, Any]:
    """Vincula una Fuente de datos del catalogo a un reporte (data_source_id). Se mantiene la
    forma antigua (connection_id + sql_template) por compatibilidad."""
    from app.models.data_assistant import ReportDataSource, DataConnection, DataSource

    src = None
    if data.get("data_source_id"):
        src = await session.get(DataSource, data["data_source_id"])
        if src is None:
            raise HTTPException(404, "La fuente de datos indicada no existe")
        dup = (await session.execute(text(
            "SELECT 1 FROM report_data_sources WHERE report_code = :rc AND data_source_id = :d"),
            {"rc": data["report_code"], "d": data["data_source_id"]})).first()
        if dup:
            raise HTTPException(409, f"La fuente '{src.name}' ya esta vinculada a {data['report_code']}")
    else:
        if not data.get("connection_id") or not data.get("sql_template"):
            raise HTTPException(400, "Selecciona una fuente de datos")
        if await session.get(DataConnection, data["connection_id"]) is None:
            raise HTTPException(404, "La conexion indicada no existe")

    label = (data.get("label") or (src.name if src else "")).strip()[:100]
    source_type = (data.get("source_type") or _source_type_from(label)).strip()[:50]
    taken = (await session.execute(text(
        "SELECT 1 FROM report_data_sources WHERE report_code = :rc AND source_type = :st"),
        {"rc": data["report_code"], "st": source_type})).first()
    if taken:
        raise HTTPException(409, f"El identificador '{source_type}' ya se usa en {data['report_code']}")

    ds = ReportDataSource(
        report_code=data["report_code"],
        data_source_id=src.id if src else None,
        connection_id=None if src else data["connection_id"],
        label=label,
        source_type=source_type,
        sql_template=None if src else data["sql_template"],
        group_by=data.get("group_by"),
        sum_fields=data.get("sum_fields"),
    )
    session.add(ds)
    await session.flush()
    new_id = ds.id
    await session.commit()
    return _format_report_data_source(await _load_rds(session, new_id))


async def list_report_data_sources(session: AsyncSession, report_code: str) -> List[Dict[str, Any]]:
    from sqlalchemy.orm import selectinload
    from app.models.data_assistant import ReportDataSource, DataSource

    result = await session.execute(
        select(ReportDataSource)
        .where(ReportDataSource.report_code == report_code)
        .options(selectinload(ReportDataSource.connection),
                 selectinload(ReportDataSource.data_source).selectinload(DataSource.connection))
        .order_by(ReportDataSource.label)
        .execution_options(populate_existing=True)
    )
    return [_format_report_data_source(ds) for ds in result.scalars().unique().all()]


async def update_report_data_source(session: AsyncSession, ds_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
    from app.models.data_assistant import ReportDataSource

    ds = await session.get(ReportDataSource, ds_id)
    if ds is None:
        raise HTTPException(404, "La fuente de datos no existe")
    for field in ("label", "connection_id", "source_type", "sql_template", "group_by", "sum_fields",
                  "is_active", "data_source_id"):
        if data.get(field) is not None:
            setattr(ds, field, data[field])
    if data.get("data_source_id"):
        ds.connection_id, ds.sql_template = None, None
    rds_id = ds.id
    await session.commit()
    return _format_report_data_source(await _load_rds(session, rds_id))


async def delete_report_data_source(session: AsyncSession, ds_id: str) -> None:
    from app.models.data_assistant import ReportDataSource

    ds = await session.get(ReportDataSource, ds_id)
    if ds is None:
        raise HTTPException(404, "La fuente de datos no existe")
    await session.delete(ds)
    await session.commit()


def _period_placeholders(period: str) -> Dict[str, str]:
    """period viene como 'AAAA-MM' (ej. '2026-08') -- se exponen ambas partes para que el
    sql_template pueda usar {anio}/{periodo} o el periodo completo con {period}."""
    anio, _, mes = (period or "").partition("-")
    return {"anio": anio, "periodo": mes, "period": period}


async def run_report_data_sources(
    session: AsyncSession, report_code: str, period: str, user: User, only_missing: bool = False
) -> Dict[str, Any]:
    """Se dispara al seleccionar el periodo en el paso 1 del Wizard: ejecuta cada fuente de
    datos activa configurada para este reporte, parametrizada con el periodo elegido. Si una
    fuente falla (conexion caida, SQL invalido para ese periodo, etc.) no debe tumbar las
    demas -- se reporta el detalle por fuente."""
    sources = await list_report_data_sources(session, report_code)
    active = [s for s in sources if s["is_active"]]
    from app.services.data_source_service import period_placeholders
    from app.services.regulatory_spec_service import get_report_structure

    structure = await get_report_structure(session, report_code)
    placeholders = period_placeholders(period, structure.periodicity if structure else None)

    loaded = await session.execute(
        text("SELECT DISTINCT source_type FROM staging_raw_records WHERE report_code = :rc AND period = :p"),
        {"rc": report_code, "p": period},
    )
    already_loaded = {r[0] for r in loaded.fetchall()}

    results = []
    for src in active:
        if only_missing and src["source_type"] in already_loaded:
            results.append({"label": src["label"], "ok": True, "skipped": True, "inserted": 0})
            continue
        try:
            sql = (src["sql_template"] or "").format(**placeholders)
            await _assert_period_editable(session, report_code, period)
            records = await _run_sql_query(session, src["connection_id"], sql, period)
            # La carga agrega registros; una fuente configurada debe comportarse como un
            # "refrescar", asi que se reemplaza lo que esa misma fuente ya habia traido -- y solo
            # despues de que la consulta respondio, para no perder datos si la conexion falla.
            if src["source_type"] in already_loaded:
                await delete_source(session, report_code, period, src["source_type"])
            res = await ingest_source_records(
                session, report_code, period, src["source_type"], src["label"],
                records, user, src.get("group_by"), src.get("sum_fields"),
            )
            results.append({"label": src["label"], "ok": True, "inserted": res.get("inserted", 0)})
        except HTTPException as e:
            results.append({"label": src["label"], "ok": False, "error": e.detail})
        except Exception as e:
            results.append({"label": src["label"], "ok": False, "error": str(e)})

    return {"report_code": report_code, "period": period, "sources_run": len(active), "results": results}
