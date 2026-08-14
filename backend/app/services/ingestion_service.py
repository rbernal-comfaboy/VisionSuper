import logging
import re

from app.services import connector_service
from app.services.duckdb_service import duckdb_service

logger = logging.getLogger(__name__)


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_]+", "_", name.lower()).strip("_")
    return slug or "data"


def raw_table_name(connection_name: str) -> str:
    return f"raw_{slugify(connection_name)}"


async def run_ingestion(connection, schedule, incremental: bool = False, incremental_column: str = None) -> dict:
    table = raw_table_name(connection.name)
    mode = "full"
    last_value = None

    if incremental and incremental_column:
        if duckdb_service.table_exists(table):
            try:
                rows = duckdb_service.query(
                    f'SELECT MAX("{incremental_column}") FROM "{table}"'
                )
                last_value = rows[0][0]
                mode = "incremental"
            except Exception as e:
                logger.warning(f"Incremental max query failed: {e}")

    df = await connector_service.extract_data(
        connection.connector_type,
        connection.config,
        incremental_col=(incremental_column if mode == "incremental" else None),
        last_value=last_value,
    )

    if df is None or len(df) == 0:
        return {"ok": True, "message": "Sin datos nuevos", "table": table, "rows": 0, "mode": mode}

    count = len(df)

    if mode == "incremental":
        duckdb_service.register_temp_df("__new_rows", df)
        duckdb_service.execute(f'INSERT INTO "{table}" SELECT * FROM "__new_rows"')
        duckdb_service.drop_table("__new_rows")
    else:
        duckdb_service.register_df(table, df)

    return {
        "ok": True,
        "message": f"Ingesta {mode} completada: {count} filas",
        "table": table,
        "rows": count,
        "mode": mode,
    }
