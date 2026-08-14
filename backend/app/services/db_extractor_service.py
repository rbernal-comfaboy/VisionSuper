from typing import List, Dict, Any, Optional
from sqlalchemy import create_engine, text
from fastapi import HTTPException, status
import logging

logger = logging.getLogger(__name__)


async def execute_external_db_extraction(
    connection_string: str,
    sql_query: str,
    params: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    try:
        engine = create_engine(
            connection_string,
            execution_options={"isolation_level": "AUTOCOMMIT"},
            pool_pre_ping=True,
            pool_size=1,
            max_overflow=0,
        )

        with engine.connect() as connection:
            result = connection.execute(text(sql_query), params or {})
            columns = result.keys()
            rows = [dict(zip(columns, row)) for row in result.fetchall()]
            logger.info(f"Extraction completed: {len(rows)} rows retrieved")
            return rows

    except Exception as e:
        logger.error(f"Database extraction error: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Error conectando a la base de datos externa: {str(e)}",
        )
    finally:
        if "engine" in locals():
            engine.dispose()


async def test_external_connection(connection_string: str) -> Dict[str, Any]:
    try:
        engine = create_engine(
            connection_string,
            execution_options={"isolation_level": "AUTOCOMMIT"},
            pool_pre_ping=True,
        )

        with engine.connect() as connection:
            result = connection.execute(text("SELECT 1 AS health"))
            result.fetchone()
            engine.dispose()
            return {"status": "ok", "message": "Conexion exitosa"}

    except Exception as e:
        return {"status": "error", "message": str(e)}


def build_connection_string(
    db_type: str,
    host: str,
    port: int,
    database: str,
    username: str,
    password: str,
) -> str:
    drivers = {
        "postgresql": "postgresql+psycopg2",
        "mysql": "mysql+pymysql",
        "sqlserver": "mssql+pyodbc",
        "sqlite": "sqlite",
    }

    driver = drivers.get(db_type)
    if not driver:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Tipo de base de datos no soportado: {db_type}",
        )

    if db_type == "sqlserver":
        return f"{driver}://{username}:{password}@{host}:{port}/{database}?driver=ODBC+Driver+17+for+SQL+Server"
    elif db_type == "sqlite":
        return f"{driver}:///{database}"
    else:
        return f"{driver}://{username}:{password}@{host}:{port}/{database}"
