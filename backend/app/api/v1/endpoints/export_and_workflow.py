from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.exports import (
    XMLGenerationRequest,
    XMLGenerationResponse,
    SignRequest,
    SignResponse,
    TransitionRequest,
    TransitionResponse,
    WorkflowStatusResponse,
)
from app.services.auth_service import get_current_user
from app.services.xml_builder_service import build_error_xml
from app.services.circular_xsd_service import generate_report_xml
from app.services.pki_signer_service import sign_xml_document
from app.services.workflow_engine import transition_report_state, get_workflow_status
from app.services.regulatory_spec_service import validate_records_against_spec

router = APIRouter(
    prefix="/workflow", tags=["Flujo de Aprobacion y Firmado"]
)


@router.post("/generate-xml", response_model=XMLGenerationResponse)
async def generate_xml_report(
    request: XMLGenerationRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    validation_errors = await validate_records_against_spec(
        db, request.cod_archivo, request.records
    )
    if validation_errors:
        raise HTTPException(
            status_code=422,
            detail={
                "message": f"Los registros no cumplen las reglas de la Circular SSF para '{request.cod_archivo}'.",
                "errors": validation_errors,
            },
        )

    generated = await generate_report_xml(
        db, request.cod_archivo, request.records, f"{request.anio}-{request.periodo}", request.cod_caja
    )
    filename = generated["filename"]
    xml_content = generated["xml"]

    sha256_hash = __import__("hashlib").sha256(xml_content.encode("utf-8")).hexdigest()

    return XMLGenerationResponse(
        status="ok",
        filename=filename,
        xml_size_bytes=len(xml_content.encode("utf-8")),
        sha256_hash=sha256_hash,
        report_id=request.report_id,
    )


@router.get("/download-xml/{report_id}")
async def download_xml(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Descarga el XML oficial ya generado para el reporte (antes devolvia un XML vacio con
    caja/archivo/periodo fijos por defecto)."""
    from sqlalchemy import text

    row = (await db.execute(
        text("SELECT COALESCE(xml_signed_content, xml_generated_content), period, template_code "
             "FROM generated_report_repository WHERE id = :rid"),
        {"rid": report_id},
    )).fetchone()
    if not row or not row[0]:
        raise HTTPException(404, "El reporte no tiene XML generado")
    return Response(
        content=row[0],
        media_type="application/xml",
        headers={"Content-Disposition": f'attachment; filename="{row[2] or "reporte"}_{row[1]}.xml"'},
    )


@router.post("/sign/{report_id}", response_model=SignResponse)
async def sign_report(
    report_id: str,
    pfx_password: str = Form(...),
    pfx_file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pfx_bytes = await pfx_file.read()

    mock_xml = f"<ReporteSuperIntendencia codigoReporte='{report_id}'/>"

    signed_xml, sha256_hash = await sign_xml_document(
        mock_xml, pfx_bytes, pfx_password
    )

    return SignResponse(
        status="ok",
        sha256_hash=sha256_hash,
        signed_at=__import__("datetime")
        .datetime.now(__import__("datetime").timezone.utc)
        .isoformat(),
        report_id=report_id,
    )


@router.post("/transition/{report_id}", response_model=TransitionResponse)
async def change_report_status(
    report_id: str,
    request: TransitionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = await transition_report_state(
        session=db,
        report_id=report_id,
        target_state=request.target_state,
        user=current_user,
        observations=request.observations,
    )

    return TransitionResponse(
        status="ok",
        report_id=report_id,
        previous_state="unknown",
        new_state=report.status,
        is_locked=report.is_locked,
    )


@router.get("/status/{report_id}", response_model=WorkflowStatusResponse)
async def get_status(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await get_workflow_status(db, report_id)


@router.get("/transitions")
async def get_valid_transitions():
    return {
        "valid_transitions": {
            k: v for k, v in __import__(
                "app.services.workflow_engine", fromlist=["VALID_TRANSITIONS"]
            ).VALID_TRANSITIONS.items()
        }
    }
