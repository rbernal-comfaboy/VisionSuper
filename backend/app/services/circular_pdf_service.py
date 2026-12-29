"""Propuestas de metadatos extraidas del PDF del anexo tecnico (ver
scripts/extract_circular_pdf.py) y su revision/aplicacion al Catalogo Regulatorio.

El texto del PDF viene en columnas; el extractor alinea cada bloque con el campo del XSD por
longitud, pero puede equivocarse. Por eso nada se aplica sin que un administrador lo revise:
las propuestas quedan PENDIENTE y se aplican o rechazan campo por campo o por estructura."""
import json
import os
import re
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.regulatory_spec import RegulatoryMetadataProposal, RegulatoryReportStructure
from app.services.regulatory_spec_service import get_report_structure

METADATA_FILE = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "circular08_pdf_metadata.json")
# Tablas resumen de plazos por capitulo (scripts/extract_circular_schedule.py)
SCHEDULE_FILE = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "circular08_schedule.json")
MONTHS = {m: i + 1 for i, m in enumerate(
    ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
     "septiembre", "octubre", "noviembre", "diciembre"])}


def parse_deadline(text_value: Optional[str]) -> Optional[Dict[str, Any]]:
    """'Dia 20 del mes' -> {"type": "monthly", "day": 20};
    'Enero 25 y Julio 25' -> {"type": "dates", "dates": [[1, 25], [7, 25]]}. Hora limite 5 p. m.
    (numeral 1-012)."""
    if not text_value:
        return None
    t = text_value.lower()
    if re.search(r"(último|ultimo)\s+d[ií]a|d[ií]a\s+fin\s+del\s+mes", t):
        return {"type": "monthly", "day": 31, "hour": 17, "text": text_value}
    m = re.search(r"dentro\s+de\s+los\s+(?:[a-zñ]+\s*)?\(?(\d+)\)?\s+d[ií]as", t)
    if m:
        return {"type": "event", "within_days": int(m.group(1)), "hour": 17, "text": text_value}
    if re.search(r"cuando\s+suceda|cada\s+(?:vez|que)|por\s+evento", t):
        return {"type": "event", "hour": 17, "text": text_value}
    m = re.search(r"d[ií]a\s+(\d+)", t)
    if m:
        return {"type": "monthly", "day": int(m.group(1)), "hour": 17, "text": text_value}
    dates = [[MONTHS[mo], int(d)] for mo, d in re.findall(r"(" + "|".join(MONTHS) + r")\s+(\d+)", t)]
    if dates:
        return {"type": "dates", "dates": dates, "hour": 17, "text": text_value}
    return {"type": "text", "text": text_value}


def _schedule_proposal(code: str, table: Optional[Dict[str, Any]], sheet: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Propuesta de periodicidad/plazo/firmantes. Prioriza la tabla resumen del capitulo (trae
    plazo, firmantes y obligacion); la ficha de la estructura queda como respaldo y contraste."""
    sheet = sheet or {}
    if not table and not sheet:
        return None
    if table:
        rule = dict(table["deadline_rule"]) if table.get("deadline_rule") else None
        if rule:
            rule.update({"hour": 17, "text": table.get("deadline_text"), "source": "tabla resumen"})
        per = table.get("periodicity")
        consistent = not sheet.get("periodicity") or sheet.get("periodicity") == per
        return {
            "periodicity": per, "deadline_rule": rule, "signers": table.get("signers") or sheet.get("signers"),
            "signers_inferred": not table.get("signers"),
            "obligation": table.get("obligation"), "applies_all": table.get("applies_all"),
            "origin": "tabla resumen", "source_line": table.get("source_line"),
            "sheet_periodicity": sheet.get("periodicity"),
            "incomplete": bool(table.get("incomplete")),
            # verificada: tiene periodicidad y plazo completo, y no contradice la ficha
            "verified": bool(per and rule and not table.get("incomplete") and consistent),
        }
    rule = parse_deadline(sheet.get("deadline_text"))
    if rule:
        rule["source"] = "ficha"
    return {
        "periodicity": sheet.get("periodicity"), "deadline_rule": rule, "signers": sheet.get("signers"),
        "signers_inferred": sheet.get("signers_inferred", False), "source_text": sheet.get("source_text"),
        "origin": "ficha", "verified": False,
    }


async def load_schedule_proposals(session: AsyncSession) -> Dict[str, Any]:
    """Reemplaza SOLO las propuestas de estructura pendientes (plazos), sin tocar las de campos
    ni lo ya revisado. Estructuras que ya tienen plazo aplicado no se vuelven a proponer."""
    if not os.path.exists(SCHEDULE_FILE):
        raise HTTPException(404, "No se encontro el archivo de plazos extraido del PDF")
    table = json.load(open(SCHEDULE_FILE, encoding="utf-8"))
    sheets = {}
    if os.path.exists(METADATA_FILE):
        sheets = {c: (v.get("schedule") or {}) for c, v in json.load(open(METADATA_FILE, encoding="utf-8"))["structures"].items()}
    structures = (await session.execute(select(RegulatoryReportStructure))).scalars().all()
    await session.execute(text(
        "DELETE FROM regulatory_metadata_proposals WHERE status = 'PENDIENTE' AND field_name IS NULL"))
    created = verified = 0
    for st in structures:
        if st.deadline_rule and st.periodicity:
            continue
        prop = _schedule_proposal(st.code, table.get(st.code), sheets.get(st.code))
        if not prop:
            continue
        session.add(RegulatoryMetadataProposal(report_code=st.code, field_name=None, status="PENDIENTE", proposal=prop))
        created += 1
        verified += 1 if prop.get("verified") else 0
        st.metadata_reviewed = False
    await session.commit()
    return {"schedule_proposals": created, "verified": verified, "structures": len(structures)}


async def apply_verified_schedules(session: AsyncSession, user_id: Any) -> Dict[str, Any]:
    """Aplica en bloque las propuestas de plazo marcadas como verificadas."""
    proposals = (await session.execute(select(RegulatoryMetadataProposal).where(
        RegulatoryMetadataProposal.status == "PENDIENTE", RegulatoryMetadataProposal.field_name.is_(None)))).scalars().all()
    structures = {s.code: s for s in (await session.execute(select(RegulatoryReportStructure))).scalars().all()}
    applied = []
    for p in proposals:
        if not (p.proposal or {}).get("verified"):
            continue
        st = structures.get(p.report_code)
        if not st:
            continue
        st.periodicity = p.proposal["periodicity"]
        st.deadline_rule = p.proposal["deadline_rule"]
        if p.proposal.get("signers"):
            st.signers = p.proposal["signers"]
        p.status, p.reviewed_by_id, p.reviewed_at = "APLICADA", user_id, datetime.utcnow()
        applied.append(p.report_code)
    await session.flush()
    for code in applied:
        pending = (await session.execute(text(
            "SELECT count(*) FROM regulatory_metadata_proposals WHERE report_code = :c AND status = 'PENDIENTE'"),
            {"c": code})).scalar()
        structures[code].metadata_reviewed = pending == 0
    await session.commit()
    return {"applied": len(applied), "codes": applied}


async def _table_categories(session: AsyncSession) -> Dict[str, str]:
    rows = await session.execute(text("SELECT table_number, category FROM reference_tables"))
    out = {}
    for num, cat in rows.fetchall():
        m = re.search(r"(S?\d+)", num or "")
        if m:
            out[m.group(1)] = cat
    return out


async def load_proposals(session: AsyncSession) -> Dict[str, Any]:
    """Reemplaza las propuestas PENDIENTES con las del archivo extraido del PDF."""
    if not os.path.exists(METADATA_FILE):
        raise HTTPException(404, "No se encontro el archivo de metadatos extraidos del PDF")
    data = json.load(open(METADATA_FILE, encoding="utf-8"))
    tables = await _table_categories(session)
    existing_codes = set((await session.execute(select(RegulatoryReportStructure.code))).scalars().all())

    # Estructuras que la Circular pide en PDF (actas, certificaciones, politicas...): no tienen
    # XSD, se crean como estructuras de entrega "PDF" para que entren al calendario y al flujo.
    from app.services.circular_xsd_service import CHAPTERS
    pdf_created = 0
    for item in data.get("pdf_only", []):
        if item["code"] in existing_codes:
            continue
        session.add(RegulatoryReportStructure(
            code=item["code"], name=item["title"][:255], chapter=CHAPTERS.get(item["code"][0], "?"),
            delivery_format="PDF", applies_to_ccf=True, metadata_reviewed=False,
        ))
        existing_codes.add(item["code"])
        pdf_created += 1
    await session.flush()

    await session.execute(text("DELETE FROM regulatory_metadata_proposals WHERE status = 'PENDIENTE'"))
    created = 0
    for code, st in data["structures"].items():
        if code not in existing_codes:
            continue
        for f in st["fields"]:
            if f.get("not_found_in_pdf"):
                continue
            table = f.get("table_number")
            session.add(RegulatoryMetadataProposal(
                report_code=code, field_name=f["xml_tag"], status="PENDIENTE",
                proposal={
                    "field_label": f.get("field_label"),
                    "description": f.get("description"),
                    "is_required": f.get("is_required"),
                    "table_number": table,
                    "table_name": f.get("table_name"),
                    "domain_category": tables.get(table) if table else None,
                    "table_missing": bool(table and table not in tables),
                    "length_matches": f.get("length_matches"),
                },
            ))
            created += 1
    await session.commit()
    sched = await load_schedule_proposals(session)
    return {"proposals": created + sched["schedule_proposals"], "structures": len(data["structures"]),
            "pdf_structures_created": pdf_created, "schedule_verified": sched["verified"]}


async def list_proposals(session: AsyncSession, report_code: str) -> Dict[str, Any]:
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe la estructura '{report_code}'")
    rows = (await session.execute(
        select(RegulatoryMetadataProposal)
        .where(RegulatoryMetadataProposal.report_code == report_code)
        .order_by(RegulatoryMetadataProposal.created_at)
    )).scalars().all()
    by_tag = {f.xml_tag: f for f in structure.fields}
    items = []
    for p in rows:
        current = None
        if p.field_name is None:
            current = {"periodicity": structure.periodicity, "deadline_rule": structure.deadline_rule, "signers": structure.signers}
        elif p.field_name in by_tag:
            f = by_tag[p.field_name]
            current = {"field_label": f.field_label, "description": f.description, "is_required": f.is_required,
                       "domain_category": f.domain_category, "order_index": f.order_index}
        items.append({"id": str(p.id), "field_name": p.field_name, "status": p.status, "proposal": p.proposal, "current": current})
    items.sort(key=lambda i: (i["field_name"] is not None, (i["current"] or {}).get("order_index") or 0))
    return {"report_code": report_code, "metadata_reviewed": structure.metadata_reviewed, "items": items}


async def resolve_proposals(
    session: AsyncSession, report_code: str, ids: Optional[List[str]], action: str, user_id: Any,
    overrides: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """action = 'apply' | 'reject'. ids=None => todas las pendientes de la estructura.
    overrides: {proposal_id: {campo: valor}} para corregir la propuesta antes de aplicarla."""
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe la estructura '{report_code}'")
    q = select(RegulatoryMetadataProposal).where(
        RegulatoryMetadataProposal.report_code == report_code, RegulatoryMetadataProposal.status == "PENDIENTE")
    proposals = (await session.execute(q)).scalars().all()
    if ids is not None:
        wanted = set(ids)
        proposals = [p for p in proposals if str(p.id) in wanted]

    by_tag = {f.xml_tag: f for f in structure.fields}
    done = 0
    for p in proposals:
        data = {**p.proposal, **((overrides or {}).get(str(p.id)) or {})}
        if action == "apply":
            if p.field_name is None:
                if data.get("periodicity"):
                    structure.periodicity = data["periodicity"]
                if data.get("deadline_rule"):
                    structure.deadline_rule = data["deadline_rule"]
                if data.get("signers"):
                    structure.signers = data["signers"]
            else:
                field = by_tag.get(p.field_name)
                if field is None:
                    continue
                if data.get("field_label"):
                    field.field_label = data["field_label"][:255]
                if data.get("description"):
                    field.description = data["description"]
                if data.get("is_required") is not None:
                    field.is_required = bool(data["is_required"])
                if data.get("domain_category"):
                    field.domain_category = data["domain_category"]
            p.status = "APLICADA"
        else:
            p.status = "RECHAZADA"
        p.reviewed_by_id = user_id
        p.reviewed_at = datetime.utcnow()
        done += 1

    await session.flush()
    pending = (await session.execute(text(
        "SELECT count(*) FROM regulatory_metadata_proposals WHERE report_code = :c AND status = 'PENDIENTE'"),
        {"c": report_code})).scalar()
    structure.metadata_reviewed = pending == 0
    await session.commit()
    return {"resolved": done, "pending": pending, "metadata_reviewed": structure.metadata_reviewed}


async def review_summary(session: AsyncSession) -> List[Dict[str, Any]]:
    rows = await session.execute(text("""
        SELECT s.code, s.name, s.chapter, s.metadata_reviewed, s.periodicity, s.delivery_format, s.applies_to_ccf,
               s.deadline_rule, s.signers, s.exception_note,
               (SELECT p.proposal FROM regulatory_metadata_proposals p WHERE p.report_code = s.code
                  AND p.status = 'PENDIENTE' AND p.field_name IS NULL LIMIT 1),
               (SELECT count(*) FROM regulatory_metadata_proposals p WHERE p.report_code = s.code AND p.status = 'PENDIENTE'),
               (SELECT count(*) FROM regulatory_field_specs f WHERE f.report_code = s.code),
               (SELECT count(*) FROM regulatory_field_specs f WHERE f.report_code = s.code AND f.domain_category IS NOT NULL)
        FROM regulatory_report_structures s ORDER BY s.code
    """))
    return [
        {"code": r[0], "name": r[1], "chapter": r[2], "metadata_reviewed": bool(r[3]), "periodicity": r[4],
         "delivery_format": r[5] or "XML", "applies_to_ccf": r[6] is not False,
         "deadline_rule": r[7], "signers": r[8] or [], "exception_note": r[9], "schedule_proposal": r[10],
         "pending": r[11], "fields": r[12], "fields_with_domain": r[13]}
        for r in rows.fetchall()
    ]


async def update_structure_meta(session: AsyncSession, report_code: str, data: Dict[str, Any]) -> Dict[str, Any]:
    """Edicion manual de periodicidad, plazo, firmantes, formato y si aplica a la Caja
    (excepciones del numeral 1-011)."""
    structure = await get_report_structure(session, report_code)
    if structure is None:
        raise HTTPException(404, f"No existe la estructura '{report_code}'")
    for key in ("periodicity", "deadline_rule", "signers", "delivery_format", "applies_to_ccf", "exception_note", "name"):
        if key in data:
            setattr(structure, key, data[key])
    if "deadline_text" in data:
        rule = parse_deadline(data["deadline_text"])
        if rule:
            rule["source"] = "manual"
        structure.deadline_rule = rule
    await session.commit()
    return {"code": structure.code, "periodicity": structure.periodicity, "deadline_rule": structure.deadline_rule,
            "signers": structure.signers, "delivery_format": structure.delivery_format,
            "applies_to_ccf": structure.applies_to_ccf, "exception_note": structure.exception_note}
