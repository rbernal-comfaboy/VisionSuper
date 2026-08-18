"""Carga TABLA_91_PAISES en master_homologations desde paises_dian.csv (tabla oficial de
codigos de paises de la DIAN, la misma que usa la circular SSF para 'pais_residencia').

    docker cp paises_dian.csv visionsuper_backend:/tmp/paises_dian.csv
    docker exec visionsuper_backend python scripts/load_paises.py
"""
import asyncio
import csv
import os
import uuid

import asyncpg

CSV_PATH = "/tmp/paises_dian.csv"
CATEGORY = "TABLA_91_PAISES"

DB_DSN = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")


async def main():
    rows = []
    with open(CSV_PATH, encoding="utf-8") as f:
        reader = csv.reader(f, delimiter=";")
        for row in reader:
            if len(row) < 2:
                continue
            rows.append((row[0].strip(), row[1].strip()))
    print(f"Paises leidos: {len(rows)}")

    conn = await asyncpg.connect(DB_DSN)
    try:
        await conn.execute("DELETE FROM master_homologations WHERE category = $1", CATEGORY)
        for code, name in rows:
            await conn.execute(
                """
                INSERT INTO master_homologations (id, category, source_code, target_code, description, is_active, created_at)
                VALUES ($1, $2, $3, $3, $4, TRUE, now())
                """,
                uuid.uuid4(), CATEGORY, code, name[:255],
            )
        total_categories = await conn.fetchval("SELECT count(distinct category) FROM master_homologations")
        total_rows = await conn.fetchval("SELECT count(*) FROM master_homologations")
        print(f"{CATEGORY}: {len(rows)} filas insertadas")
        print(f"Total final: {total_categories} categorias, {total_rows} filas")
    finally:
        await conn.close()


asyncio.run(main())
