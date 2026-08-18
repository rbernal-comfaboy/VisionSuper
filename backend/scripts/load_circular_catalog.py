"""Carga en master_homologations las tablas de dominio extraidas por parse_circular_tables.py.
Se ejecuta DENTRO del contenedor del backend (necesita hablar con Postgres):

    docker exec visionsuper_backend python scripts/load_circular_catalog.py

Espera el JSON generado por parse_circular_tables.py en scripts/_tables_parsed.json (copiar ahi
desde el host antes de correr). Borra las categorias sin verificar/de ejemplo (DIM_*, CIIU,
DIVIPOLA, TIPO_DOC) y carga cada tabla "limpia" (sin suspect_reason) que no este ya cubierta por
ALREADY_LOADED (las 17 tablas cargadas y verificadas a mano en la migracion 012) ni en EXCLUDE
(tablas externas al catalogo del DANE, o sin contenido util en el anexo)."""
import asyncio
import json
import os
import re
import unicodedata
import uuid

import asyncpg

JSON_PATH = os.path.join(os.path.dirname(__file__), "_tables_parsed.json")

ALREADY_LOADED = {1, 4, 5, 6, 7, 8, 9, 47, 59, 63, 64, 71, 72, 86, 93, 94, 105}
EXCLUDE = {2, 62, 91, 92, 115, 116, 117}

DB_DSN = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")


def slugify(name: str, budget: int) -> str:
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    name = re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_").upper()
    name = re.sub(r"_+", "_", name)
    return name[:budget]


async def main():
    with open(JSON_PATH, encoding="utf-8") as f:
        data = json.load(f)

    to_load = []
    for num_str, t in data["tables"].items():
        num = int(num_str)
        if num in ALREADY_LOADED or num in EXCLUDE:
            continue
        if t["suspect_reason"]:
            continue
        prefix = f"TABLA_{num}_"
        category = prefix + slugify(t["name"], 50 - len(prefix))
        to_load.append((category, num, t["name"], t["rows"]))

    conn = await asyncpg.connect(DB_DSN)
    try:
        # limpiar categorias sin verificar / de ejemplo (DIM_*, CIIU, DIVIPOLA, TIPO_DOC)
        deleted = await conn.execute(
            "DELETE FROM master_homologations WHERE category LIKE 'DIM_%' OR category IN ('CIIU','DIVIPOLA','TIPO_DOC')"
        )
        print("Borrado (categorias sin verificar):", deleted)

        rows_inserted = 0
        for category, num, name, rows in to_load:
            await conn.execute("DELETE FROM master_homologations WHERE category = $1", category)
            for code, text in rows:
                await conn.execute(
                    """
                    INSERT INTO master_homologations (id, category, source_code, target_code, description, is_active, created_at)
                    VALUES ($1, $2, $3, $3, $4, TRUE, now())
                    """,
                    uuid.uuid4(), category, code, text[:255],
                )
                rows_inserted += 1
        print(f"Tablas nuevas cargadas: {len(to_load)}, filas insertadas: {rows_inserted}")

        total_categories = await conn.fetchval("SELECT count(distinct category) FROM master_homologations")
        total_rows = await conn.fetchval("SELECT count(*) FROM master_homologations")
        print(f"Total final: {total_categories} categorias, {total_rows} filas")
    finally:
        await conn.close()


asyncio.run(main())
