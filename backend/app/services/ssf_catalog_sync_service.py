import asyncio
import logging
from typing import Any, Dict, List

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

# Mapeo de las tablas DIM_* del warehouse EstadisticasSSF hacia el mismo nombre de categoria
# (TABLA_<numero>_<nombre>) ya usado por RegulatoryFieldSpec.domain_category, para las tablas
# cuyo numero de "Tabla N" del anexo tecnico fue verificado contra el texto de la Circular SSF
# (ver migracion 012_regulatory_catalog.py). El resto de tablas DIM_* del warehouse no tiene un
# numero de tabla verificado todavia, asi que se sincronizan usando el nombre DIM_* tal cual como
# categoria -- evita inventar un numero de tabla que no se ha confirmado contra el documento oficial.
KNOWN_TABLE_CATEGORY_MAP: Dict[str, str] = {
    "DIM_TIPO_SECTOR": "TABLA_1_TIPO_SECTOR",
    "DIM_TIPO_IDENTIFICACION": "TABLA_4_TIPO_IDENTIFICACION",
    "DIM_SEXO": "TABLA_5_SEXO",
    "DIM_TIPO_AFILIADO": "TABLA_6_TIPO_AFILIADO",
    "DIM_TIPO_CUOTA": "TABLA_7_TIPO_CUOTA",
    "DIM_CATEGORIA": "TABLA_8_CATEGORIA",
    "DIM_PARENTESCO": "TABLA_9_PARENTESCO",
    "DIM_NIVEL_ESCOLARIDAD": "TABLA_47_NIVEL_ESCOLARIDAD",
    "DIM_ESTADO_EMPRESAS_APORTANTES": "TABLA_59_ESTADO_EMPRESA_APORTANTE",
    "DIM_PROGRESIVIDAD": "TABLA_63_PROGRESIVIDAD",
    "DIM_AREA_GEOGRAFICA": "TABLA_64_AREA_GEOGRAFICA",
    "DIM_SI_NO": "TABLA_71_SI_NO",
    "DIM_TIPO_APORTANTE": "TABLA_72_TIPO_APORTANTE",
    "DIM_PERTENENCIA_ETNICA": "TABLA_86_PERTENENCIA_ETNICA",
    "DIM_ESTADO_CIVIL": "TABLA_93_ESTADO_CIVIL",
    "DIM_FACTOR_VULNERABILIDAD": "TABLA_94_FACTOR_VULNERABILIDAD",
    "DIM_ORIENTACION_SEXUAL": "TABLA_105_ORIENTACION_SEXUAL",
}

# Tablas del warehouse que no son catalogos de codigo/descripcion validos todavia para uso
# regulatorio (vacias o con cobertura insuficiente) -- se sincronizan igual (por transparencia,
# "seguimos" segun lo acordado) pero quedan documentadas aqui como pendientes de otra fuente.
KNOWN_INCOMPLETE_TABLES = {
    "DIM_CCF": "vacia en el origen (0 filas); falta cargar el catalogo real de Cajas de Compensacion",
    "DIM_DIVIPOLA": "solo 6 filas en el origen; falta el catalogo completo DANE (~1122 municipios)",
}


def _category_for_table(table_name: str) -> str:
    return KNOWN_TABLE_CATEGORY_MAP.get(table_name, table_name)


def _fetch_all_dimension_tables_sync(config: Dict[str, Any]) -> Dict[str, List[Dict[str, Any]]]:
    import pymssql

    conn = pymssql.connect(
        host=config.get("host", "localhost"),
        port=int(config.get("port", 1433)),
        user=config.get("user"),
        password=config.get("password"),
        database=config.get("database"),
        login_timeout=15,
        timeout=60,
    )
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES "
            "WHERE TABLE_TYPE='BASE TABLE' AND TABLE_NAME LIKE 'DIM_%' ORDER BY TABLE_NAME"
        )
        table_names = [r[0] for r in cur.fetchall()]

        result: Dict[str, List[Dict[str, Any]]] = {}
        for table_name in table_names:
            cur.execute(f'SELECT * FROM "{table_name}"')
            cols = [d[0] for d in cur.description]
            rows = cur.fetchall()
            entries = []
            for row in rows:
                code = row[0]
                if code is None:
                    continue
                label_parts = [str(v) for v in row[1:] if v not in (None, "")]
                description = " - ".join(label_parts) if label_parts else ""
                entries.append({"source_code": str(code), "description": description[:255]})
            result[table_name] = entries
        cur.close()
        return result
    finally:
        conn.close()


async def sync_ssf_dimension_catalog(session: AsyncSession, config: Dict[str, Any]) -> Dict[str, Any]:
    """Sincroniza (full refresh) las tablas DIM_* del warehouse EstadisticasSSF hacia
    master_homologations, para usarlas como tablas de dominio de RegulatoryFieldSpec."""
    tables_data = await asyncio.to_thread(_fetch_all_dimension_tables_sync, config)

    categories_synced = 0
    rows_synced = 0
    empty_tables: List[str] = []

    for table_name, entries in tables_data.items():
        category = _category_for_table(table_name)
        await session.execute(
            text("DELETE FROM master_homologations WHERE category = :category"),
            {"category": category},
        )
        if not entries:
            empty_tables.append(table_name)
            continue
        for entry in entries:
            await session.execute(
                text(
                    """
                    INSERT INTO master_homologations (category, source_code, target_code, description, is_active)
                    VALUES (:category, :source_code, :source_code, :description, TRUE)
                    """
                ),
                {
                    "category": category,
                    "source_code": entry["source_code"],
                    "description": entry["description"],
                },
            )
            rows_synced += 1
        categories_synced += 1

    await session.commit()

    logger.info(
        "SSF catalog sync: %s categorias, %s filas, %s tablas vacias en origen",
        categories_synced, rows_synced, len(empty_tables),
    )

    return {
        "ok": True,
        "tables_found": len(tables_data),
        "categories_synced": categories_synced,
        "rows_synced": rows_synced,
        "empty_tables": empty_tables,
        "known_incomplete": KNOWN_INCOMPLETE_TABLES,
    }


async def _run_scheduled_sync() -> Dict[str, Any]:
    from sqlalchemy import select
    from app.core.database import AsyncSessionLocal
    from app.models.data_assistant import DataConnection

    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(DataConnection).where(
                DataConnection.connector_type == "sqlserver",
                DataConnection.config["database"].astext == "EstadisticasSSF",
                DataConnection.deleted_at.is_(None),
            )
        )
        connection = result.scalars().first()
        if not connection:
            return {"ok": False, "message": "No hay una DataConnection sqlserver hacia EstadisticasSSF configurada"}
        return await sync_ssf_dimension_catalog(db, connection.config)


from app.core.celery_app import celery_app  # noqa: E402


@celery_app.task(bind=True, name="sync_ssf_dimension_catalog_task")
def sync_ssf_dimension_catalog_task(self):
    try:
        return asyncio.run(_run_scheduled_sync())
    except Exception as e:
        logger.exception("sync_ssf_dimension_catalog_task failed")
        return {"ok": False, "error": str(e)}
