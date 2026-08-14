import os
import logging
from typing import Dict, Any

import pandas as pd
from sqlalchemy import text

from app.core.celery_app import celery_app
from app.core.database import AsyncSessionLocal

logger = logging.getLogger(__name__)


@celery_app.task(bind=True, name="process_excel_ingestion_task")
def process_excel_ingestion_task(
    self,
    file_path: str,
    report_id: str,
    mapping_rules: Dict[str, str] = None,
):
    try:
        self.update_state(state="PROCESSING", meta={"current": 0, "status": "Leyendo archivo..."})

        chunk_size = 5000
        total_rows = 0

        if file_path.endswith(".csv"):
            reader = pd.read_csv(file_path, chunksize=chunk_size, encoding="utf-8")
        else:
            reader = pd.read_excel(file_path, chunksize=chunk_size, engine="openpyxl")

        for chunk in reader:
            chunk = chunk.where(pd.notnull(chunk), None)

            if mapping_rules:
                chunk = chunk.rename(columns=mapping_rules)

            records = chunk.to_dict(orient="records")
            total_rows += len(records)

            self.update_state(
                state="PROCESSING",
                meta={"current": total_rows, "status": f"Procesando {total_rows} filas..."},
            )

            _insert_batch_sync(report_id, records)

        if os.path.exists(file_path):
            os.remove(file_path)

        return {
            "status": "SUCCESS",
            "message": f"Archivo procesado: {total_rows} registros ingestado",
            "total_rows": total_rows,
        }

    except Exception as e:
        logger.error(f"Excel processing error: {str(e)}")
        return {"status": "FAILED", "error": str(e)}


def _insert_batch_sync(report_id: str, records: list):
    import asyncio

    async def _async_insert():
        from sqlalchemy.ext.asyncio import create_async_engine
        from sqlalchemy.ext.asyncio import async_sessionmaker

        database_url = os.getenv(
            "DATABASE_URL",
            "postgresql+asyncpg://visionsuper_admin:super_secret_pass@postgres:5432/visionsuper_db",
        )

        engine = create_async_engine(database_url)
        async_session = async_sessionmaker(engine, expire_on_commit=False)

        async with async_session() as session:
            for record in records:
                await session.execute(
                    text(
                        """
                        INSERT INTO staging_data (report_id, raw_data)
                        VALUES (:report_id, :raw_data)
                        """
                    ),
                    {"report_id": report_id, "raw_data": record},
                )
            await session.commit()

        await engine.dispose()

    try:
        loop = asyncio.get_event_loop()
        if loop.is_running():
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor() as pool:
                pool.submit(lambda: asyncio.run(_async_insert())).result()
        else:
            loop.run_until_complete(_async_insert())
    except RuntimeError:
        asyncio.run(_async_insert())
