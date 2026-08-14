from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.signing import (
    GenerateUnsignedRequest,
    GenerateUnsignedResponse,
    VerifyUploadResponse,
    ConfirmLocalSignRequest,
    ConfirmLocalSignResponse,
    CloudSignInitResponse,
    CloudSignCallbackRequest,
    CloudSignCallbackResponse,
    SigningStatusResponse,
    VerifyGseResponse,
)
from app.services.auth_service import get_current_user
from app.services.signing_service import (
    generate_unsigned,
    download_xml,
    verify_uploaded_signature,
    confirm_local_sign,
    init_cloud_sign,
    get_signing_status,
    verify_gse_signature,
)

router = APIRouter(
    prefix="/signing", tags=["Firmado Digital (Local y GSE)"]
)


@router.post("/generate-unsigned/{report_id}", response_model=GenerateUnsignedResponse)
async def create_unsigned(
    report_id: str,
    request: GenerateUnsignedRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await generate_unsigned(
        session=db,
        report_id=report_id,
        template_code=request.template_code,
        cod_caja=request.cod_caja,
        cod_archivo=request.cod_archivo,
        periodo=request.periodo,
        anio=request.anio,
        records=request.records,
    )
    return result


@router.get("/download/{report_id}")
async def download_unsigned_xml(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await download_xml(session=db, report_id=report_id)
    return Response(
        content=result["xml_content"],
        media_type="application/xml",
        headers={
            "Content-Disposition": f'attachment; filename="{result["filename"]}"',
            "X-SHA256-Hash": result["sha256_hash"],
        },
    )


@router.post("/verify-upload/{report_id}", response_model=VerifyUploadResponse)
async def verify_signature_upload(
    report_id: str,
    signed_file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    signed_content = (await signed_file.read()).decode("utf-8")
    result = await verify_uploaded_signature(
        session=db,
        report_id=report_id,
        signed_xml_content=signed_content,
    )
    return result


@router.post("/confirm-local/{report_id}", response_model=ConfirmLocalSignResponse)
async def confirm_local_signature(
    report_id: str,
    request: ConfirmLocalSignRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await confirm_local_sign(
        session=db,
        report_id=report_id,
        signed_xml_content=request.signed_xml_content,
        signature_hash=request.signature_hash,
        certificate_info=request.certificate_info,
    )
    return result


@router.post("/cloud-init/{report_id}", response_model=CloudSignInitResponse)
async def init_cloud_signature(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await init_cloud_sign(
        session=db,
        report_id=report_id,
    )
    return result


@router.post("/cloud-callback", response_model=CloudSignCallbackResponse)
async def cloud_sign_callback(
    request: CloudSignCallbackRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.gse_client import GseClient

    gse = GseClient()
    verify_result = await gse.verify_signature(
        request.signed_xml_content,
        request.gse_transaction_id,
    )
    if not verify_result.get("is_valid"):
        raise HTTPException(status_code=400, detail="La firma GSE no paso la verificacion")

    await db.execute(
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
            "signed_xml": request.signed_xml_content,
            "sig_hash": request.signature_hash,
            "ts": request.gse_timestamp,
            "txn": request.gse_transaction_id,
            "cert_info": request.certificate_info,
            "rid": request.report_id,
        },
    )
    await db.commit()

    return {
        "status": "ok",
        "report_id": request.report_id,
        "message": "Firma GSE registrada exitosamente",
    }


@router.get("/status/{report_id}", response_model=SigningStatusResponse)
async def signing_status(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await get_signing_status(session=db, report_id=report_id)


@router.post("/verify-gse/{report_id}", response_model=VerifyGseResponse)
async def verify_gse(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await verify_gse_signature(session=db, report_id=report_id)
