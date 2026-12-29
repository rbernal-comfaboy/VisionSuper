from datetime import date

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.services import circular_compliance_service as svc
from app.services.auth_service import get_current_admin, get_current_user

router = APIRouter(prefix="/compliance", tags=["Cumplimiento Circular 2025-00008"])


@router.post("/templates/sync")
async def sync_templates(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_admin)):
    return await svc.sync_templates(db)


@router.get("/calendar")
async def get_calendar(
    year: int = None, month: int = None,
    db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user),
):
    today = date.today()
    return await svc.calendar(db, year or today.year, month or today.month)


@router.get("/signatures/{report_id}")
async def get_signatures(report_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await svc.signature_status(db, report_id)


@router.post("/signatures/{report_id}")
async def sign(report_id: str, payload: dict, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await svc.sign_report(db, report_id, payload.get("signer_title", ""), current_user)


@router.post("/pdf/{report_code}/{period}")
async def upload_pdf(
    report_code: str, period: str, file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user),
):
    return await svc.upload_pdf(db, report_code, period, file.filename or "documento.pdf", await file.read(), current_user)


@router.get("/pdf/{report_id}")
async def download_pdf(report_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    content, filename = await svc.download_pdf(db, report_id)
    return Response(content=bytes(content), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})
