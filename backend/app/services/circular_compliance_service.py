"""Cumplimiento operativo de la Circular 2025-00008:

- Calendario de vencimientos por estructura (numerales 1-009, 1-010 y 1-012: fecha limite a
  las 5:00 p. m.; despues es extemporaneo y la fecha NO se corre al dia habil siguiente).
- Firma de cada responsable que exige la estructura (1-014): Director Administrativo, Revisor
  Fiscal, Contador, Representante Legal. Cada firma queda atada al hash del contenido; si el
  contenido cambia despues de firmar, la firma deja de contar.
- Estructuras que se entregan en PDF (1-015): se suben, se firman y pasan por el flujo igual
  que las XML.
- Plantillas de reporte para todas las estructuras que aplican a la Caja (1-011 excepciones).
"""
import hashlib
from calendar import monthrange
from datetime import datetime, date
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth_and_templates import TemplateReport, User
from app.models.regulatory_spec import RegulatoryReportStructure
from app.models.reports_and_homologation import GeneratedReportRepository

SIGNER_ROLES = {
    "Director Administrativo": "FIRMANTE",
    "Revisor Fiscal": "REVISOR_FISCAL",
    "Contador": "CONTADOR",
    "Representante Legal": "REPRESENTANTE_LEGAL",
}
CUTOFF_MONTHS = {"trimestral": (3, 6, 9, 12), "semestral": (6, 12), "anual": (12,)}


# ----------------------------------------------------------------------------- plantillas

async def sync_templates(session: AsyncSession) -> Dict[str, Any]:
    """Crea la plantilla de reporte de cada estructura que aun no la tenga y sincroniza
    nombre/periodicidad/activo con el catalogo (activa solo si aplica a la Caja)."""
    structures = (await session.execute(select(RegulatoryReportStructure))).scalars().all()
    templates = {t.code: t for t in (await session.execute(select(TemplateReport))).scalars().all()}
    created = updated = 0
    for st in structures:
        active = st.applies_to_ccf is not False
        periodicity = st.periodicity or "por_definir"
        tpl = templates.get(st.code)
        if tpl is None:
            session.add(TemplateReport(
                code=st.code, name=st.name[:150], periodicity=periodicity, is_active=active,
                schema_json={"source": "RegulatoryFieldSpec", "report_code": st.code,
                             "delivery_format": st.delivery_format or "XML"},
            ))
            created += 1
        else:
            tpl.is_active = active
            if st.periodicity:
                tpl.periodicity = st.periodicity
            updated += 1
    await session.commit()
    return {"created": created, "updated": updated, "total": len(structures)}


# ----------------------------------------------------------------------------- calendario

def _cutoff_period(periodicity: Optional[str], deadline: date) -> str:
    """Periodo que se reporta con un vencimiento dado: el ultimo corte anterior al mes del
    vencimiento segun la periodicidad (mensual: mes anterior)."""
    p = (periodicity or "mensual").lower()
    y, m = deadline.year, deadline.month - 1
    if m == 0:
        y, m = y - 1, 12
    cuts = CUTOFF_MONTHS.get(p)
    if cuts:
        while m not in cuts:
            m -= 1
            if m == 0:
                y, m = y - 1, 12
    return f"{y}-{m:02d}"


def _deadlines_in_month(rule: Optional[Dict[str, Any]], year: int, month: int) -> List[date]:
    if not rule:
        return []
    if rule.get("type") == "monthly":
        day = min(int(rule["day"]), monthrange(year, month)[1])
        return [date(year, month, day)]
    if rule.get("type") == "dates":
        return [date(year, month, min(d, monthrange(year, month)[1])) for mo, d in rule["dates"] if mo == month]
    return []


async def calendar(session: AsyncSession, year: int, month: int) -> Dict[str, Any]:
    structures = (await session.execute(
        select(RegulatoryReportStructure).where(RegulatoryReportStructure.applies_to_ccf.isnot(False))
    )).scalars().all()
    status_rows = await session.execute(text("""
        SELECT COALESCE(t.code, g.template_code), g.period, g.status, g.reported_at, g.id
        FROM generated_report_repository g LEFT JOIN template_reports t ON t.id = g.template_report_id
    """))
    latest: Dict[tuple, tuple] = {}
    for code, period, st, reported_at, rid in status_rows.fetchall():
        latest[(code, period)] = (st, reported_at, str(rid))

    now = datetime.now()
    items, undefined, by_event = [], [], []
    for st in structures:
        dls = _deadlines_in_month(st.deadline_rule, year, month)
        if st.deadline_rule and st.deadline_rule.get("type") in ("event", "text"):
            # Ocasionales (actas, modificaciones, pagos...): no tienen fecha fija; el plazo corre
            # desde que ocurre el hecho (p. ej. "dentro de los 3 dias siguientes").
            by_event.append({"code": st.code, "name": st.name, "delivery_format": st.delivery_format or "XML",
                             "rule_text": st.deadline_rule.get("text"), "within_days": st.deadline_rule.get("within_days"),
                             "signers": st.signers or []})
            continue
        if not st.deadline_rule:
            undefined.append({"code": st.code, "name": st.name, "periodicity": st.periodicity,
                              "delivery_format": st.delivery_format or "XML"})
            continue
        for dl in dls:
            limit = datetime(dl.year, dl.month, dl.day, int((st.deadline_rule or {}).get("hour", 17)))
            period = _cutoff_period(st.periodicity, dl)
            state, reported_at, report_id = latest.get((st.code, period), (None, None, None))
            if state == "REPORTADO":
                situation = "EXTEMPORANEO" if reported_at and reported_at > limit else "CUMPLIDO"
            elif now > limit:
                situation = "VENCIDO"
            elif (limit - now).days <= 10:
                situation = "POR_VENCER"
            else:
                situation = "PENDIENTE"
            items.append({
                "code": st.code, "name": st.name, "periodicity": st.periodicity,
                "delivery_format": st.delivery_format or "XML", "deadline": limit.isoformat(),
                "period": period, "report_status": state, "report_id": report_id,
                "situation": situation, "days_left": (limit - now).days, "signers": st.signers or [],
            })
    items.sort(key=lambda i: (i["deadline"], i["code"]))
    by_event.sort(key=lambda i: i["code"])
    return {"year": year, "month": month, "items": items, "without_deadline": undefined, "by_event": by_event}


async def upcoming_deadline_alerts(session: AsyncSession, days: tuple = (10, 5, 1)) -> List[Dict[str, Any]]:
    """Vencimientos a exactamente 10, 5 o 1 dia(s) sin reportar (para el aviso diario)."""
    today = date.today()
    out = []
    for offset in range(0, 2):
        y, m = today.year, today.month + offset
        if m > 12:
            y, m = y + 1, m - 12
        cal = await calendar(session, y, m)
        for item in cal["items"]:
            left = (datetime.fromisoformat(item["deadline"]).date() - today).days
            if left in days and item["report_status"] != "REPORTADO":
                out.append({**item, "days_left": left})
    return out


# ----------------------------------------------------------------------------- firmas

async def content_hash(session: AsyncSession, report_id: str) -> Optional[str]:
    """Hash de lo que se entrega: el PDF o el XML generado (se lee por SQL porque pdf_content
    es una columna diferida y no se puede cargar perezosamente en async)."""
    row = (await session.execute(text(
        "SELECT pdf_content, xml_generated_content FROM generated_report_repository WHERE id = :r"),
        {"r": report_id})).fetchone()
    if not row:
        return None
    if row[0]:
        return hashlib.sha256(bytes(row[0])).hexdigest()
    return hashlib.sha256(row[1].encode("utf-8")).hexdigest() if row[1] else None


async def _structure_for_report(session: AsyncSession, report: GeneratedReportRepository) -> Optional[RegulatoryReportStructure]:
    code = (await session.execute(
        text("SELECT code FROM template_reports WHERE id = :t"), {"t": report.template_report_id})).scalar()
    if not code:
        return None
    return (await session.execute(
        select(RegulatoryReportStructure).where(RegulatoryReportStructure.code == code))).scalar_one_or_none()


async def signature_status(session: AsyncSession, report_id: str) -> Dict[str, Any]:
    report = await session.get(GeneratedReportRepository, report_id)
    if report is None:
        raise HTTPException(404, "Reporte no encontrado")
    structure = await _structure_for_report(session, report)
    # Sin firmantes configurados en el catalogo no se exige nada adicional (flujo de siempre).
    required = (structure.signers if structure and structure.signers else [])
    current = await content_hash(session, report_id)
    rows = (await session.execute(text(
        "SELECT signer_title, signer_role, user_name, content_hash, signed_at FROM report_signatures "
        "WHERE report_id = :r ORDER BY signed_at"), {"r": report_id})).fetchall()
    signatures = [{"signer_title": r[0], "signer_role": r[1], "user_name": r[2], "valid": r[3] == current,
                   "signed_at": r[4].isoformat()} for r in rows]
    valid_titles = {s["signer_title"] for s in signatures if s["valid"]}
    return {
        "report_id": report_id,
        "content_hash": current,
        "required": [{"title": t, "role": SIGNER_ROLES.get(t, t), "signed": t in valid_titles} for t in required],
        "signatures": signatures,
        "complete": not required or (bool(current) and all(t in valid_titles for t in required)),
    }


async def sign_report(session: AsyncSession, report_id: str, signer_title: str, user: User) -> Dict[str, Any]:
    report = await session.get(GeneratedReportRepository, report_id)
    if report is None:
        raise HTTPException(404, "Reporte no encontrado")
    if report.status not in ("APROBADO_LIDER", "FIRMADO_DIRECTOR"):
        raise HTTPException(409, "Solo se firma un reporte aprobado por el lider (antes de reportarlo).")
    status = await signature_status(session, report_id)
    req = next((r for r in status["required"] if r["title"] == signer_title), None)
    if req is None:
        raise HTTPException(400, f"La estructura no exige la firma de '{signer_title}'")
    if req["signed"]:
        raise HTTPException(409, f"'{signer_title}' ya firmo esta version del reporte")
    role = user.role.name if user.role else None
    if role != req["role"] and role != "ADMIN":
        raise HTTPException(403, f"Solo un usuario con rol {req['role']} puede firmar como {signer_title}")
    if not status["content_hash"]:
        raise HTTPException(400, "El reporte no tiene contenido generado (XML o PDF) para firmar")
    await session.execute(text("""
        INSERT INTO report_signatures (id, report_id, signer_role, signer_title, user_id, user_name, content_hash, signed_at)
        VALUES (uuid_generate_v4(), :r, :role, :title, :uid, :uname, :h, now())
    """), {"r": report_id, "role": req["role"], "title": signer_title, "uid": user.id,
           "uname": user.full_name, "h": status["content_hash"]})
    await session.commit()
    return await signature_status(session, report_id)


async def assert_signatures_complete(session: AsyncSession, report: GeneratedReportRepository) -> None:
    """Se llama antes de pasar a REPORTADO: deben estar todas las firmas exigidas por la
    Circular sobre la version actual del contenido."""
    status = await signature_status(session, str(report.id))
    if not status["complete"]:
        missing = [r["title"] for r in status["required"] if not r["signed"]]
        raise HTTPException(400, "Faltan firmas exigidas por la Circular (1-014): " + ", ".join(missing))


# ----------------------------------------------------------------------------- entregas PDF

async def upload_pdf(session: AsyncSession, report_code: str, period: str, filename: str,
                     content: bytes, user: User) -> Dict[str, Any]:
    from app.services.multi_source_consolidation_service import _get_or_create_template_report

    if not content.startswith(b"%PDF"):
        raise HTTPException(400, "El archivo no es un PDF valido")
    structure = (await session.execute(
        select(RegulatoryReportStructure).where(RegulatoryReportStructure.code == report_code))).scalar_one_or_none()
    if structure is None:
        raise HTTPException(404, f"No existe la estructura '{report_code}'")
    if (structure.delivery_format or "XML") != "PDF":
        raise HTTPException(400, f"La estructura {report_code} se entrega en XML, no en PDF")
    template = await _get_or_create_template_report(session, report_code, structure.name)
    report = (await session.execute(
        select(GeneratedReportRepository)
        .where(GeneratedReportRepository.template_report_id == template.id, GeneratedReportRepository.period == period)
        .order_by(GeneratedReportRepository.created_at.desc())
    )).scalars().first()
    if report and report.status not in ("BORRADOR", "DEVUELTO"):
        raise HTTPException(409, f"El documento de {period} ya esta en estado {report.status}; no se puede reemplazar")
    if report is None:
        report = GeneratedReportRepository(
            template_report_id=template.id, period=period, status="BORRADOR",
            created_by_id=user.id, template_code=report_code, signing_method="none",
        )
        session.add(report)
    report.pdf_content = content
    report.pdf_filename = filename
    report.original_hash = hashlib.sha256(content).hexdigest()
    await session.commit()
    return {"report_id": str(report.id), "status": report.status, "filename": filename,
            "size": len(content), "hash": report.original_hash}


async def download_pdf(session: AsyncSession, report_id: str):
    row = (await session.execute(text(
        "SELECT pdf_content, pdf_filename FROM generated_report_repository WHERE id = :r"), {"r": report_id})).fetchone()
    if not row or not row[0]:
        raise HTTPException(404, "El reporte no tiene PDF")
    return row[0], row[1] or "documento.pdf"
