from typing import Dict, Any, List, Optional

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
    session: AsyncSession, report_code: str, records: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    """Valida una lista de registros contra la especificacion de campos de una estructura
    regulatoria (obligatoriedad, longitud maxima, tipo de dato y tabla de dominio).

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

    domain_cache: Dict[str, Optional[set]] = {}
    errors: List[Dict[str, Any]] = []

    for idx, row in enumerate(records):
        for field in structure.fields:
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
