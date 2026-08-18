"""Carga TABLA_92_OCUPACIONES_CIUO en master_homologations desde Ciuo.csv (formato CUOC/CIUO
del DANE: GranGrupo;SubgrupoPrincipal;Subgrupo;GrupoPrimario;CodigoOcupacionCiuo;NombreOcupacionCiuo).
Usa el codigo de ocupacion (5 digitos, el nivel mas fino) como source_code/target_code.

    docker cp Ciuo.csv visionsuper_backend:/tmp/ciuo.csv
    docker exec visionsuper_backend python scripts/load_ciuo.py
"""
import asyncio
import csv
import os
import uuid

import asyncpg

CSV_PATH = "/tmp/ciuo.csv"
CATEGORY = "TABLA_92_OCUPACIONES_CIUO"

DB_DSN = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")


async def main():
    rows = []
    seen = set()
    with open(CSV_PATH, encoding="utf-8-sig") as f:
        reader = csv.DictReader(f, delimiter=";")
        for r in reader:
            code = r["CodigoOcupacionCiuo"].strip()
            name = r["NombreOcupacionCiuo"].strip()
            if not code or code in seen:
                continue
            seen.add(code)
            rows.append((code, name))
    print(f"Ocupaciones leidas (unicas): {len(rows)}")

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
