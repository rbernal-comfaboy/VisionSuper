import hashlib
from datetime import datetime, timezone
from typing import Optional, Dict, Any, Tuple

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from app.services.circular_xsd_service import generate_report_xml
from app.services.gse_client import GseClient
from app.services.regulatory_spec_service import validate_records_against_spec


def compute_sha256(content: str) -> str:
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


async def generate_unsigned(
    session: AsyncSession,
    report_id: str,
    template_code: str,
    cod_caja: str,
    cod_archivo: str,
    periodo: str,
    anio: str,
    records: list,
) -> dict:
    validation_errors = await validate_records_against_spec(session, cod_archivo, records)
    if validation_errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": f"Los registros no cumplen las reglas de la Circular SSF para '{cod_archivo}'.",
                "errors": validation_errors,
            },
        )

    period_row = await session.execute(
        text("SELECT period FROM generated_report_repository WHERE id = :rid"), {"rid": report_id}
    )
    period = period_row.scalar() or f"{anio}-{str(periodo).zfill(2)}"
    generated = await generate_report_xml(session, cod_archivo, records, period, cod_caja)
    xml_content = generated["xml"]
    filename = generated["filename"]
    sha256_hash = compute_sha256(xml_content)

    await session.execute(
        text("""
            UPDATE generated_report_repository
            SET xml_generated_content = :xml,
                original_hash = :hash,
                signing_method = 'none'
            WHERE id = :rid
        """),
        {
            "xml": xml_content,
            "hash": sha256_hash,
            "rid": report_id,
        },
    )
    await session.commit()

    return {
        "status": "ok",
        "filename": filename,
        "sha256_hash": sha256_hash,
        "report_id": report_id,
        "message": "XML generado sin firma",
    }


async def download_xml(
    session: AsyncSession,
    report_id: str,
) -> dict:
    result = await session.execute(
        text("""
            SELECT xml_generated_content, original_hash
            FROM generated_report_repository
            WHERE id = :rid
        """),
        {"rid": report_id},
    )
    row = result.fetchone()
    if not row or not row[0]:
        raise HTTPException(status_code=404, detail="XML no generado para este reporte")

    return {
        "filename": f"reporte_{report_id}.xml",
        "xml_content": row[0],
        "sha256_hash": row[1] or compute_sha256(row[0]),
        "report_id": report_id,
    }


async def verify_uploaded_signature(
    session: AsyncSession,
    report_id: str,
    signed_xml_content: str,
) -> dict:
    result = await session.execute(
        text("""
            SELECT xml_generated_content, original_hash
            FROM generated_report_repository
            WHERE id = :rid
        """),
        {"rid": report_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")

    original_xml = row[0]
    original_hash = row[1]

    if not original_xml:
        raise HTTPException(status_code=400, detail="XML original no generado. Genere el XML primero.")

    extracted_hash = compute_sha256(signed_xml_content)
    is_valid = (original_hash or compute_sha256(original_xml)) == extracted_hash

    return {
        "is_valid": is_valid,
        "original_hash": original_hash or compute_sha256(original_xml),
        "extracted_hash": extracted_hash,
        "message": "Firma verificada correctamente" if is_valid
                   else "El contenido firmado no coincide con el XML original",
    }


async def confirm_local_sign(
    session: AsyncSession,
    report_id: str,
    signed_xml_content: str,
    signature_hash: str,
    certificate_info: Optional[Dict[str, Any]] = None,
) -> dict:
    result = await session.execute(
        text("""
            SELECT xml_generated_content, original_hash
            FROM generated_report_repository
            WHERE id = :rid
        """),
        {"rid": report_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")

    original_xml = row[0]
    if not original_xml:
        raise HTTPException(status_code=400, detail="XML original no generado")

    original_hash = row[1] or compute_sha256(original_xml)
    extracted_hash = compute_sha256(signed_xml_content)

    if original_hash != extracted_hash:
        raise HTTPException(
            status_code=400,
            detail="El contenido firmado no coincide con el XML original. Verifique el archivo.",
        )

    await session.execute(
        text("""
            UPDATE generated_report_repository
            SET signing_method = 'local',
                xml_signed_content = :signed_xml,
                signature_hash = :sig_hash,
                certificate_info = :cert_info
            WHERE id = :rid
        """),
        {
            "signed_xml": signed_xml_content,
            "sig_hash": signature_hash,
            "cert_info": certificate_info,
            "rid": report_id,
        },
    )
    await session.commit()

    return {
        "status": "ok",
        "report_id": report_id,
        "message": "Firma local confirmada y almacenada",
    }


async def init_cloud_sign(
    session: AsyncSession,
    report_id: str,
    gse_credentials: Optional[Dict[str, Any]] = None,
) -> dict:
    result = await session.execute(
        text("""
            SELECT xml_generated_content
            FROM generated_report_repository
            WHERE id = :rid
        """),
        {"rid": report_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")

    xml_content = row[0]
    if not xml_content:
        raise HTTPException(status_code=400, detail="XML original no generado")

    gse = GseClient()
    sign_result = await gse.sign_document(xml_content, gse_credentials or {})

    await session.execute(
        text("""
            UPDATE generated_report_repository
            SET signing_method = 'cloud',
                xml_signed_content = :signed_xml,
                signature_hash = :sig_hash,
                gse_timestamp = :ts,
                gse_transaction_id = :txn,
                certificate_info = :cert_info
            WHERE id = :rid
        """),
        {
            "signed_xml": sign_result["signed_xml"],
            "sig_hash": sign_result["signature_hash"],
            "ts": sign_result.get("gse_timestamp", ""),
            "txn": sign_result.get("transaction_id", ""),
            "cert_info": sign_result.get("certificate_info"),
            "rid": report_id,
        },
    )
    await session.commit()

    return {
        "status": "ok",
        "report_id": report_id,
        "message": "Documento firmado exitosamente con GSE",
    }


async def get_signing_status(
    session: AsyncSession,
    report_id: str,
) -> dict:
    result = await session.execute(
        text("""
            SELECT signing_method, xml_signed_content, signature_hash,
                   original_hash, certificate_info, gse_timestamp,
                   gse_transaction_id
            FROM generated_report_repository
            WHERE id = :rid
        """),
        {"rid": report_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")

    is_signed = row[1] is not None

    return {
        "report_id": report_id,
        "signing_method": row[0],
        "is_signed": is_signed,
        "signature_hash": row[2],
        "original_hash": row[3],
        "certificate_info": row[4],
        "gse_timestamp": row[5],
        "gse_transaction_id": row[6],
        "signed_at": datetime.now(timezone.utc).isoformat() if is_signed else None,
    }


async def verify_gse_signature(
    session: AsyncSession,
    report_id: str,
) -> dict:
    result = await session.execute(
        text("""
            SELECT xml_signed_content, gse_transaction_id, certificate_info
            FROM generated_report_repository
            WHERE id = :rid
        """),
        {"rid": report_id},
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")

    if not row[0]:
        raise HTTPException(status_code=400, detail="No hay documento firmado para verificar")

    gse = GseClient()
    verify_result = await gse.verify_signature(
        row[0],
        row[1] or "",
    )

    return {
        "is_valid": verify_result.get("is_valid", False),
        "message": verify_result.get("message", "Verificacion completada"),
        "certificate_info": row[2],
    }
