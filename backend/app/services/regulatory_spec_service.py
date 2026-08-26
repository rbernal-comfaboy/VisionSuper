import re
import xml.etree.ElementTree as ET
from typing import Dict, Any, Iterable, List, Optional

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.regulatory_spec import RegulatoryReportStructure, RegulatoryFieldSpec
from app.models.reports_and_homologation import MasterHomologation


async def get_report_structure(
    session: AsyncSession, report_code: str
) -> Optional[RegulatoryReportStructure]:
    query = (
        select(RegulatoryReportStructure)
        .options(selectinload(RegulatoryReportStructure.fields))
        .where(RegulatoryReportStructure.code == report_code)
    )
    result = await session.execute(query)
    return result.scalar_one_or_none()


async def list_report_structures(session: AsyncSession) -> List[RegulatoryReportStructure]:
    query = select(RegulatoryReportStructure).options(
        selectinload(RegulatoryReportStructure.fields)
    ).order_by(RegulatoryReportStructure.code)
    result = await session.execute(query)
    return result.scalars().all()


async def _valid_domain_codes(session: AsyncSession, category: str) -> Optional[set]:
    """Devuelve el conjunto de codigos validos para una tabla de dominio, o None si la tabla
    aun no ha sido cargada en MasterHomologation (en cuyo caso no se valida por falta de datos,
    no porque el codigo sea invalido)."""
    query = select(MasterHomologation.source_code).where(
        MasterHomologation.category == category, MasterHomologation.is_active == True
    )
    result = await session.execute(query)
    codes = {row[0] for row in result.all()}
    return codes or None


async def validate_records_against_spec(
    session: AsyncSession,
    report_code: str,
    records: List[Dict[str, Any]],
    field_names: Optional[Iterable[str]] = None,
) -> List[Dict[str, Any]]:
    """Valida una lista de registros contra la especificacion de campos de una estructura
    regulatoria (obligatoriedad, longitud maxima, tipo de dato y tabla de dominio).

    field_names: si se pasa, solo se validan esos campos (obligatoriedad incluida) -- se usa
    para fuentes parciales donde solo un subconjunto de columnas de la plantilla aplica (ver
    validate_source en multi_source_consolidation_service.py); si se omite, se valida contra
    todos los campos de la estructura (comportamiento de siempre, ej. captura manual completa).

    Devuelve una lista de errores (vacia si es valido). No lanza excepcion: quien llama decide
    que hacer con los errores (ej. bloquear el envio, generar build_error_xml, etc.).
    """
    structure = await get_report_structure(session, report_code)
    if structure is None:
        return [
            {
                "row_index": -1,
                "field_name": "__report__",
                "message": f"No existe especificacion regulatoria cargada para el reporte '{report_code}'.",
            }
        ]

    fields_to_check = structure.fields
    if field_names is not None:
        allowed = set(field_names)
        fields_to_check = [f for f in structure.fields if f.field_name in allowed]

    domain_cache: Dict[str, Optional[set]] = {}
    errors: List[Dict[str, Any]] = []

    for idx, row in enumerate(records):
        for field in fields_to_check:
            value = row.get(field.field_name)
            is_empty = value is None or (isinstance(value, str) and value.strip() == "")

            if field.is_required and is_empty:
                errors.append(
                    {
                        "row_index": idx,
                        "field_name": field.field_name,
                        "message": f"'{field.field_label}' es obligatorio segun la circular y no fue reportado.",
                    }
                )
                continue

            if is_empty:
                continue

            str_value = str(value)

            if field.max_length and len(str_value) > field.max_length:
                errors.append(
                    {
                        "row_index": idx,
                        "field_name": field.field_name,
                        "message": (
                            f"'{field.field_label}' excede la longitud maxima de "
                            f"{field.max_length} caracteres (tiene {len(str_value)})."
                        ),
                    }
                )

            if field.data_type == "NUMERICO" and not str_value.lstrip("-").isdigit():
                errors.append(
                    {
                        "row_index": idx,
                        "field_name": field.field_name,
                        "message": f"'{field.field_label}' debe ser numerico segun la circular.",
                    }
                )

            if field.domain_category:
                if field.domain_category not in domain_cache:
                    domain_cache[field.domain_category] = await _valid_domain_codes(
                        session, field.domain_category
                    )
                valid_codes = domain_cache[field.domain_category]
                if valid_codes is not None and str_value not in valid_codes:
                    errors.append(
                        {
                            "row_index": idx,
                            "field_name": field.field_name,
                            "message": (
                                f"'{field.field_label}' = '{str_value}' no es un codigo valido de "
                                f"{field.domain_category}."
                            ),
                        }
                    )

    return errors


def _humanize(tag: str) -> str:
    return tag.replace("_", " ").replace("-", " ").strip().capitalize()


def _find_record_elements(root: ET.Element) -> List[ET.Element]:
    """Busca los elementos que representan un registro/fila dentro del XML. Reconoce el
    patron que ya usa xml_builder_service.py (<Registros><Registro>...) y, si no lo
    encuentra, cae a los hijos directos de la raiz como patron generico."""
    records = root.findall(".//Registro")
    if records:
        return records
    return list(root)


async def import_structure_from_xml(
    session: AsyncSession,
    xml_content: str,
    code: str,
    name: str,
    chapter: str,
    description: Optional[str] = None,
) -> Dict[str, Any]:
    """Crea una RegulatoryReportStructure y sus RegulatoryFieldSpec en modo borrador a partir
    de un XML de ejemplo, para dar de alta un reporte nuevo sin tener que escribir una
    migracion a mano. El tipo de dato se adivina por el contenido observado; is_required
    siempre queda en False y domain_category vacio -- un administrador debe completarlos
    despues (ver update_field) antes de confiar en la validacion contra este catalogo."""
    if len(code) > 20:
        raise HTTPException(400, f"El codigo no puede tener mas de 20 caracteres (tiene {len(code)})")
    if len(chapter) > 10:
        raise HTTPException(400, f"El capitulo no puede tener mas de 10 caracteres (tiene {len(chapter)})")

    existing = await session.execute(
        select(RegulatoryReportStructure).where(RegulatoryReportStructure.code == code)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(400, f"Ya existe una estructura regulatoria con el codigo '{code}'")

    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError as e:
        raise HTTPException(400, f"El XML no es valido: {e}")

    record_elements = _find_record_elements(root)
    if not record_elements:
        raise HTTPException(
            400,
            "No se encontraron registros de ejemplo en el XML (se busca <Registro> o hijos "
            "directos de la raiz). Sube un XML con al menos un registro de muestra.",
        )

    field_order: List[str] = []
    seen = set()
    samples: Dict[str, List[str]] = {}
    for record_el in record_elements:
        for child in record_el:
            tag = child.tag
            if tag not in seen:
                seen.add(tag)
                field_order.append(tag)
            if child.text and child.text.strip():
                samples.setdefault(tag, []).append(child.text.strip())

    structure = RegulatoryReportStructure(
        code=code,
        name=name,
        chapter=chapter,
        description=description or f"Estructura importada desde un XML de ejemplo ({len(record_elements)} registro(s)).",
    )
    session.add(structure)
    await session.flush()

    for idx, tag in enumerate(field_order, start=1):
        values = samples.get(tag, [])
        is_numeric = bool(values) and all(v.lstrip("-").isdigit() for v in values)
        max_len = max((len(v) for v in values), default=None)
        session.add(
            RegulatoryFieldSpec(
                report_code=code,
                field_name=tag,
                field_label=_humanize(tag),
                xml_tag=tag,
                order_index=idx,
                data_type="NUMERICO" if is_numeric else "ALFANUMERICO",
                max_length=(max_len * 2) if max_len else None,
                is_required=False,
                domain_category=None,
            )
        )

    await session.commit()

    return {
        "ok": True,
        "report_code": code,
        "fields_created": len(field_order),
        "records_sampled": len(record_elements),
        "message": (
            f"Estructura '{code}' creada con {len(field_order)} campo(s) en modo borrador. "
            "Revisa y completa cada campo (obligatoriedad, longitud, tabla de dominio) antes "
            "de usarla para validar reportes reales."
        ),
    }


async def add_field(session: AsyncSession, report_code: str, field_data: Dict[str, Any]) -> RegulatoryFieldSpec:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe la estructura '{report_code}'")
    if any(f.field_name == field_data["field_name"] for f in structure.fields):
        raise HTTPException(400, f"El campo '{field_data['field_name']}' ya existe en '{report_code}'")

    next_order = max((f.order_index for f in structure.fields), default=0) + 1
    field = RegulatoryFieldSpec(
        report_code=report_code,
        field_name=field_data["field_name"],
        field_label=field_data["field_label"],
        xml_tag=field_data.get("xml_tag"),
        order_index=field_data.get("order_index") or next_order,
        data_type=field_data.get("data_type", "ALFANUMERICO"),
        max_length=field_data.get("max_length"),
        is_required=field_data.get("is_required", False),
        domain_category=field_data.get("domain_category"),
        fk_field_of_report_code=field_data.get("fk_field_of_report_code"),
        description=field_data.get("description"),
    )
    session.add(field)
    await session.commit()
    await session.refresh(field)
    return field


async def update_field(
    session: AsyncSession, report_code: str, field_name: str, field_data: Dict[str, Any]
) -> RegulatoryFieldSpec:
    result = await session.execute(
        select(RegulatoryFieldSpec).where(
            RegulatoryFieldSpec.report_code == report_code,
            RegulatoryFieldSpec.field_name == field_name,
        )
    )
    field = result.scalar_one_or_none()
    if field is None:
        raise HTTPException(404, f"El campo '{field_name}' no existe en '{report_code}'")

    for attr in (
        "field_label", "xml_tag", "order_index", "data_type", "max_length",
        "is_required", "domain_category", "fk_field_of_report_code", "description",
    ):
        if attr in field_data and field_data[attr] is not None:
            setattr(field, attr, field_data[attr])

    await session.commit()
    await session.refresh(field)
    return field


async def delete_field(session: AsyncSession, report_code: str, field_name: str) -> None:
    result = await session.execute(
        select(RegulatoryFieldSpec).where(
            RegulatoryFieldSpec.report_code == report_code,
            RegulatoryFieldSpec.field_name == field_name,
        )
    )
    field = result.scalar_one_or_none()
    if field is None:
        raise HTTPException(404, f"El campo '{field_name}' no existe en '{report_code}'")
    await session.delete(field)
    await session.commit()


async def delete_structure(session: AsyncSession, report_code: str) -> None:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe la estructura '{report_code}'")
    await session.delete(structure)
    await session.commit()


async def list_domain_categories(session: AsyncSession) -> List[str]:
    result = await session.execute(
        select(MasterHomologation.category).where(MasterHomologation.is_active == True).distinct()
    )
    return sorted(r[0] for r in result.all())
