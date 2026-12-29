"""Catalogo y XML oficiales de la Circular Externa 2025-00008 a partir de los XSD publicados
por la Superintendencia del Subsidio Familiar.

Los XSD (app/data/circular08_xsd, uno por estructura) son la fuente de verdad de:
- la raiz del documento (ej. EMPRESAS_Y_APORTANTES_2017C01) y la etiqueta de cada registro
  (T_EMPRESAS_Y_APORTANTES_2017C01),
- el orden, nombre XML, tipo (integer / decimal / string) y longitud de cada campo.

Etiquetas legibles, obligatoriedad, tablas de referencia, periodicidad, plazos y firmantes NO
estan en el XSD: vienen del PDF del anexo tecnico (ver circular_pdf_service.py).
"""
import os
import re
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from lxml import etree
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.regulatory_spec import RegulatoryFieldSpec, RegulatoryReportStructure

XSD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "circular08_xsd")
XS = "{http://www.w3.org/2001/XMLSchema}"

CHAPTERS = {"2": "II", "3": "III", "4": "IV", "5": "V", "S": "VI", "7": "VII", "P": "VIII"}

# Codigos de periodo del numeral 1-005 del anexo tecnico.
QUARTER_CODES = {1: "20", 2: "21", 3: "22", 4: "23"}
SEMESTER_CODES = {1: "30", 2: "31"}
ANNUAL_CODE = "50"


# ----------------------------------------------------------------------------- XSD parsing

def parse_xsd(content: bytes) -> Dict[str, Any]:
    try:
        root = etree.fromstring(content)
    except etree.XMLSyntaxError as e:
        raise HTTPException(400, f"El XSD no es valido: {e}")
    top = root.find(f"{XS}element")
    if top is None:
        raise HTTPException(400, "El XSD no define un elemento raiz")
    row = top.find(f".//{XS}choice/{XS}element")
    if row is None:
        raise HTTPException(400, "El XSD no define el elemento de registro (xs:choice/xs:element)")

    fields = []
    for i, el in enumerate(row.findall(f"./{XS}complexType/{XS}sequence/{XS}element")):
        restriction = el.find(f".//{XS}restriction")
        base = (restriction.get("base") if restriction is not None else el.get("type")) or "xs:string"
        facets = {c.tag.replace(XS, ""): c.get("value") for c in (restriction if restriction is not None else [])}
        length = facets.get("maxLength") or facets.get("totalDigits")
        if base.endswith("integer"):
            data_type = "NUMERICO"
        elif base.endswith("decimal"):
            data_type = "DECIMAL"
        else:
            data_type = "ALFANUMERICO"
        fields.append({
            "xml_tag": el.get("name"),
            "order_index": i + 1,
            "data_type": data_type,
            "max_length": int(length) if length else None,
            "xsd_min_occurs": el.get("minOccurs", "1"),
        })

    root_name = top.get("name")
    m = re.search(r"_(\d{4}C\d{2})$", root_name)
    return {
        "xml_root": root_name,
        "xml_row_tag": row.get("name"),
        "schema_version": m.group(1) if m else None,
        "fields": fields,
    }


def humanize(tag: str) -> str:
    text = re.sub(r"_\d{4}C\d{2}$", "", tag).replace("_", " ").strip()
    return text[:1].upper() + text[1:].lower()


def code_from_filename(filename: str) -> Optional[str]:
    m = re.match(r"^([0-9PS]-\d{3}[A-Z])", os.path.basename(filename))
    return m.group(1) if m else None


# ----------------------------------------------------------------------------- import

async def import_structure_from_xsd(
    session: AsyncSession, code: str, content: bytes, name: Optional[str] = None
) -> Dict[str, Any]:
    """Crea o actualiza la estructura `code` con lo que dice el XSD oficial. Lo que viene del
    XSD (raiz, fila, version, orden, etiqueta XML, tipo y longitud) se sobrescribe siempre,
    porque es oficial; etiquetas, obligatoriedad, dominios y descripciones que ya haya
    editado un administrador se conservan."""
    parsed = parse_xsd(content)
    result = await session.execute(
        select(RegulatoryReportStructure)
        .options(selectinload(RegulatoryReportStructure.fields))
        .where(RegulatoryReportStructure.code == code)
    )
    structure = result.scalar_one_or_none()
    created = structure is None
    if created:
        structure = RegulatoryReportStructure(
            code=code,
            name=name or humanize(parsed["xml_root"]).upper(),
            chapter=CHAPTERS.get(code[0], "?"),
            delivery_format="XML",
            applies_to_ccf=True,
            metadata_reviewed=False,
        )
        session.add(structure)
        await session.flush()
        existing_fields: List[RegulatoryFieldSpec] = []
    else:
        existing_fields = sorted(structure.fields, key=lambda f: f.order_index or 0)

    structure.xml_root = parsed["xml_root"]
    structure.xml_row_tag = parsed["xml_row_tag"]
    structure.schema_version = parsed["schema_version"]
    structure.xsd_content = content.decode("utf-8", errors="replace")

    by_tag = {f.xml_tag: f for f in existing_fields if f.xml_tag}
    untagged = [f for f in existing_fields if not f.xml_tag]
    added, updated = 0, 0
    used_ids = set()

    for spec in parsed["fields"]:
        field = by_tag.get(spec["xml_tag"])
        if field is None and untagged:
            # Estructuras cargadas antes del XSD (sin xml_tag): se emparejan por posicion,
            # que es como se definieron a partir del mismo anexo tecnico.
            pos = spec["order_index"] - 1
            candidates = [f for f in untagged if (f.order_index or 0) - 1 == pos and f.id not in used_ids]
            field = candidates[0] if candidates else None
        if field is None:
            field = RegulatoryFieldSpec(
                report_code=code,
                field_name=spec["xml_tag"].lower(),
                field_label=humanize(spec["xml_tag"]),
                is_required=False,
            )
            session.add(field)
            added += 1
        else:
            updated += 1
        used_ids.add(field.id)
        field.xml_tag = spec["xml_tag"]
        field.order_index = spec["order_index"]
        field.data_type = spec["data_type"]
        field.max_length = spec["max_length"]

    orphan = [f.field_name for f in existing_fields if f.id not in used_ids]
    await session.commit()
    return {
        "code": code,
        "created": created,
        "fields_added": added,
        "fields_updated": updated,
        "fields_not_in_xsd": orphan,
        "xml_root": parsed["xml_root"],
        "schema_version": parsed["schema_version"],
    }


async def import_bundled_xsds(session: AsyncSession) -> Dict[str, Any]:
    """Carga los 113 XSD oficiales que vienen con la aplicacion."""
    results = []
    for fname in sorted(os.listdir(XSD_DIR)):
        if not fname.lower().endswith(".xsd"):
            continue
        code = fname.split("__")[0]
        with open(os.path.join(XSD_DIR, fname), "rb") as fh:
            results.append(await import_structure_from_xsd(session, code, fh.read()))
    return {
        "structures": len(results),
        "created": sum(1 for r in results if r["created"]),
        "fields_added": sum(r["fields_added"] for r in results),
        "fields_updated": sum(r["fields_updated"] for r in results),
        "with_orphan_fields": {r["code"]: r["fields_not_in_xsd"] for r in results if r["fields_not_in_xsd"]},
    }


# ----------------------------------------------------------------------------- XML oficial

def _format_value(value: Any, data_type: str) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        value = value.strip()
        if value == "":
            return ""
    if data_type == "NUMERICO":
        # Circular 1-008: valores monetarios en pesos, sin decimales ni separadores. Solo se
        # quita el ".0" de un entero que llego como float/decimal; un valor con fraccion real
        # se deja tal cual para que la validacion XSD lo rechace en vez de redondearlo.
        text_value = str(value)
        if re.fullmatch(r"-?\d+\.0", text_value) or isinstance(value, (int, float, Decimal)):
            try:
                d = Decimal(text_value)
                if d == d.to_integral_value():
                    return str(int(d))
            except InvalidOperation:
                pass
    return str(value)


def build_official_xml(structure: RegulatoryReportStructure, records: List[Dict[str, Any]]) -> str:
    """Genera el XML con la forma exacta del XSD oficial:
    <RAIZ><T_RAIZ><CAMPO>valor</CAMPO>...</T_RAIZ>...</RAIZ>, campos en el orden del XSD y
    todas las etiquetas presentes (el XSD las declara con minOccurs=1)."""
    if not structure.xml_root or not structure.xml_row_tag:
        raise HTTPException(
            400,
            f"La estructura {structure.code} no tiene cargado su XSD oficial. "
            "Importelo desde el Catalogo Regulatorio.",
        )
    fields = sorted(structure.fields, key=lambda f: f.order_index or 0)
    missing_tag = [f.field_name for f in fields if not f.xml_tag]
    if missing_tag:
        raise HTTPException(400, f"Campos de {structure.code} sin etiqueta XML oficial: {missing_tag}")

    root = etree.Element(structure.xml_root)
    for rec in records:
        row = etree.SubElement(root, structure.xml_row_tag)
        for f in fields:
            value = rec.get(f.field_name, rec.get(f.xml_tag))
            etree.SubElement(row, f.xml_tag).text = _format_value(value, f.data_type)
    return etree.tostring(root, pretty_print=True, xml_declaration=True, encoding="UTF-8").decode("utf-8")


def validate_xml_against_xsd(structure: RegulatoryReportStructure, xml_content: str, limit: int = 200) -> List[Dict[str, Any]]:
    """Valida el XML contra el XSD oficial (nivel 1 de la jerarquia de validacion de 1-008).
    Devuelve errores con fila (1-based) y campo cuando se pueden deducir."""
    if not structure.xsd_content:
        return [{"row": None, "field": None, "message": f"La estructura {structure.code} no tiene XSD cargado."}]
    schema = etree.XMLSchema(etree.fromstring(structure.xsd_content.encode("utf-8")))
    doc = etree.fromstring(xml_content.encode("utf-8"))
    if schema.validate(doc):
        return []

    # Indice linea -> (fila, campo) para traducir el error de lxml a algo entendible.
    line_map: Dict[int, Tuple[int, str]] = {}
    for i, row in enumerate(doc):
        for el in row:
            line_map[el.sourceline] = (i + 1, el.tag)
    errors = []
    for err in list(schema.error_log)[:limit]:
        row, field = line_map.get(err.line, (None, None))
        errors.append({"row": row, "field": field, "message": err.message})
    return errors


# ----------------------------------------------------------------------------- periodos

def period_code(periodicity: Optional[str], period: str) -> Tuple[str, str]:
    """Traduce el periodo interno (AAAA-MM, mes de corte) al par (codigo_periodo, anio) del
    numeral 1-005: meses 01-12, trimestres 20-23, semestres 30-31, anual 50."""
    m = re.match(r"^(\d{4})-(\d{2})$", period or "")
    if not m:
        raise HTTPException(400, f"Periodo invalido '{period}' (se espera AAAA-MM)")
    year, month = m.group(1), int(m.group(2))
    p = (periodicity or "mensual").lower()
    if p.startswith("trimes"):
        return QUARTER_CODES[(month - 1) // 3 + 1], year
    if p.startswith("semes"):
        return SEMESTER_CODES[1 if month <= 6 else 2], year
    if p.startswith("anual"):
        return ANNUAL_CODE, year
    return f"{month:02d}", year


def official_filename(cod_caja: str, report_code: str, periodicity: Optional[str], period: str) -> str:
    """Nombre oficial (1-004): Cod_Caja + Cod_archivo + Periodo + Anio."""
    code, year = period_code(periodicity, period)
    return f"{cod_caja}{report_code}{code}{year}.xml"


async def generate_report_xml(
    session: AsyncSession,
    report_code: str,
    records: List[Dict[str, Any]],
    period: str,
    cod_caja: str,
) -> Dict[str, Any]:
    """Punto unico para producir el XML de cualquier estructura: lo arma segun el XSD oficial,
    lo valida contra ese XSD y calcula el nombre oficial del archivo. Si el XML no cumple el
    XSD se rechaza (422) con los errores por fila y campo -- SIMON lo rechazaria igual."""
    from app.services.regulatory_spec_service import get_report_structure

    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe la estructura regulatoria '{report_code}'")
    if (structure.delivery_format or "XML") != "XML":
        raise HTTPException(400, f"La estructura {report_code} se entrega en {structure.delivery_format}, no en XML")

    xml_content = build_official_xml(structure, records)
    errors = validate_xml_against_xsd(structure, xml_content)
    if errors:
        raise HTTPException(
            422,
            detail={
                "message": f"El XML de {report_code} no cumple el XSD oficial ({structure.schema_version}).",
                "errors": errors,
            },
        )
    return {
        "xml": xml_content,
        "filename": official_filename(cod_caja, report_code, structure.periodicity, period),
        "structure": structure,
    }
