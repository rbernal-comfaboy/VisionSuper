"""Carga TABLA_117_PUEBLOS_INDIGENAS y TABLA_116_RESGUARDOS en master_homologations desde los
CSV suministrados por el usuario (formato "ID;Codigo;Nombre;Exporta;[Describe;]FechaCreacion").

    docker cp PueblosIndigenas.csv visionsuper_backend:/tmp/pueblos_indigenas.csv
    docker cp ResguardosIndigenas.csv visionsuper_backend:/tmp/resguardos.csv
    docker exec visionsuper_backend python scripts/load_indigenas.py
"""
import asyncio
import csv
import os
import uuid

import asyncpg

PUEBLOS_CSV = "/tmp/pueblos_indigenas.csv"
RESGUARDOS_CSV = "/tmp/resguardos.csv"

PUEBLOS_CATEGORY = "TABLA_117_PUEBLOS_INDIGENAS"
RESGUARDOS_CATEGORY = "TABLA_116_RESGUARDOS"

DB_DSN = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")


def read_csv(path):
    rows = []
    with open(path, encoding="utf-8-sig") as f:
        reader = csv.reader(f, delimiter=";")
        next(reader)  # header
        for row in reader:
            if len(row) < 3 or not row[1].strip():
                continue
            code, name = row[1].strip(), row[2].strip()
            rows.append((code, name))
    return rows


async def load_category(conn, category, rows):
    await conn.execute("DELETE FROM master_homologations WHERE category = $1", category)
    for code, text in rows:
        await conn.execute(
            """
            INSERT INTO master_homologations (id, category, source_code, target_code, description, is_active, created_at)
            VALUES ($1, $2, $3, $3, $4, TRUE, now())
            """,
            uuid.uuid4(), category, code, text[:255],
        )
    return len(rows)


async def main():
    pueblos = read_csv(PUEBLOS_CSV)
    resguardos = read_csv(RESGUARDOS_CSV)
    print(f"Pueblos indigenas leidos: {len(pueblos)}")
    print(f"Resguardos leidos: {len(resguardos)}")

    conn = await asyncpg.connect(DB_DSN)
    try:
        n1 = await load_category(conn, PUEBLOS_CATEGORY, pueblos)
        print(f"{PUEBLOS_CATEGORY}: {n1} filas insertadas")
        n2 = await load_category(conn, RESGUARDOS_CATEGORY, resguardos)
        print(f"{RESGUARDOS_CATEGORY}: {n2} filas insertadas")

        total_categories = await conn.fetchval("SELECT count(distinct category) FROM master_homologations")
        total_rows = await conn.fetchval("SELECT count(*) FROM master_homologations")
        print(f"Total final: {total_categories} categorias, {total_rows} filas")
    finally:
        await conn.close()


asyncio.run(main())
