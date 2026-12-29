import os
import logging
from typing import List, Dict, Any

from fastapi import APIRouter, Depends, UploadFile, File, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.models.reports_and_homologation import GeneratedReportRepository
from app.schemas.ingestion import (
    WebGridPayload,
    ExternalQueryRequest,
    ExternalDBCredentials,
    ExternalDBExtractionResponse,
    IngestionTaskResponse,
)
from app.services.auth_service import get_current_user
from app.services.db_extractor_service import (
    execute_external_db_extraction,
    build_connection_string,
    test_external_connection,
)
from app.core.celery_tasks import process_excel_ingestion_task

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ingest", tags=["Ingesta de Datos"])


@router.post("/excel/{report_id}", response_model=IngestionTaskResponse)
async def upload_excel_file(
    report_id: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not file.filename.endswith((".xlsx", ".xls", ".csv")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Formato no soportado. Use .xlsx, .xls o .csv",
        )

    report = await db.get(GeneratedReportRepository, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")

    if report.is_locked:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El reporte esta bloqueado y no permite ingesta de datos",
        )

    upload_dir = "/tmp/uploads"
    os.makedirs(upload_dir, exist_ok=True)
    temp_file_path = os.path.join(upload_dir, f"{report_id}_{file.filename}")

    with open(temp_file_path, "wb") as buffer:
        content = await file.read()
        buffer.write(content)

    task = process_excel_ingestion_task.delay(temp_file_path, report_id, mapping_rules={})

    return IngestionTaskResponse(
        task_id=task.id,
        status="PENDING",
        message=f"Archivo '{file.filename}' enviado a procesamiento asincrono",
    )


@router.post("/web-grid/{instancia_id}")
async def save_web_grid_data(
    instancia_id: str,
    payload: WebGridPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = await db.get(GeneratedReportRepository, instancia_id)
    if not report:
        raise HTTPException(status_code=404, detail="Instancia no encontrada")

    if report.is_locked:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El reporte esta bloqueado (REPORTADO). No se pueden modificar datos.",
        )

    rows_updated = 0
    for row in payload.rows:
        await db.execute(
            text(
                """
                INSERT INTO staging_data (report_id, row_index, raw_data)
                VALUES (:report_id, :row_index, :raw_data)
                ON CONFLICT (report_id, row_index)
                DO UPDATE SET raw_data = :raw_data
                """
            ),
            {
                "report_id": instancia_id,
                "row_index": row.row_index,
                "raw_data": row.cells,
            },
        )
        rows_updated += 1

    await db.commit()

    return {"status": "ok", "rows_updated": rows_updated}


@router.post("/external-db", response_model=ExternalDBExtractionResponse)
async def extract_from_external_db(
    request: ExternalQueryRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    connection_string = build_connection_string(
        db_type=request.credentials.db_type,
        host=request.credentials.host,
        port=request.credentials.port,
        database=request.credentials.database,
        username=request.credentials.username,
        password=request.credentials.password,
    )

    data = await execute_external_db_extraction(
        connection_string=connection_string,
        sql_query=request.sql_query,
        params=request.params,
    )

    return ExternalDBExtractionResponse(
        status="ok",
        row_count=len(data),
        data=data,
    )


@router.post("/external-db/test")
async def test_db_connection(
    credentials: ExternalDBCredentials,
    current_user: User = Depends(get_current_user),
):
    connection_string = build_connection_string(
        db_type=credentials.db_type,
        host=credentials.host,
        port=credentials.port,
        database=credentials.database,
        username=credentials.username,
        password=credentials.password,
    )

    result = await test_external_connection(connection_string)
    return result
