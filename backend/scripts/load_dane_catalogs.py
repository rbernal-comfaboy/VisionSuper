"""Carga en master_homologations los catalogos externos del DANE (DIVIPOLA municipios y CIIU)
que la circular no trae en su propio texto (solo remite a "consultar portal DANE").

Se ejecuta DENTRO del contenedor del backend, con los archivos fuente ya copiados a /tmp:

    docker cp MunicipioDane.csv visionsuper_backend:/tmp/municipios.csv
    docker cp ciiu.xlsx visionsuper_backend:/tmp/ciiu.xlsx
    docker exec visionsuper_backend python scripts/load_dane_catalogs.py

Reemplaza por completo el contenido de las categorias TABLA_62_DIVIPOLA_DANE y
TABLA_2_CIIU_VIGENTE (las mismas que ya estaban referenciadas por RegulatoryFieldSpec
pero sin datos, ver EXCLUDE en load_circular_catalog.py)."""
import asyncio
import csv
import os
import uuid

import asyncpg
import openpyxl

MUNICIPIOS_CSV = "/tmp/municipios.csv"
CIIU_XLSX = "/tmp/ciiu.xlsx"

DIVIPOLA_CATEGORY = "TABLA_62_DIVIPOLA_DANE"
CIIU_CATEGORY = "TABLA_2_CIIU_VIGENTE"

DB_DSN = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")


def read_municipios():
    rows = []
    with open(MUNICIPIOS_CSV, encoding="utf-8-sig") as f:
        reader = csv.reader(f, delimiter=";")
        header = next(reader)
        for row in reader:
            if len(row) < 2 or not row[0].strip():
                continue
            code, name = row[0].strip(), row[1].strip()
            rows.append((code, name))
    return rows


def read_ciiu():
    wb = openpyxl.load_workbook(CIIU_XLSX, read_only=True)
    ws = wb[wb.sheetnames[0]]
    rows = []
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i == 0:
            continue
        if not row or not row[0]:
            continue
        code, desc = str(row[0]).strip(), (str(row[1]).strip() if row[1] else "")
        rows.append((code, desc))
    return rows


async def load_category(conn, category, rows):
    await conn.execute("DELETE FROM master_homologations WHERE category = $1", category)
    inserted = 0
    for code, text in rows:
        await conn.execute(
            """
            INSERT INTO master_homologations (id, category, source_code, target_code, description, is_active, created_at)
            VALUES ($1, $2, $3, $3, $4, TRUE, now())
            """,
            uuid.uuid4(), category, code, text[:255],
        )
        inserted += 1
    return inserted


async def main():
    municipios = read_municipios()
    ciiu = read_ciiu()
    print(f"Municipios leidos: {len(municipios)}")
    print(f"CIIU leidos: {len(ciiu)}")

    conn = await asyncpg.connect(DB_DSN)
    try:
        n1 = await load_category(conn, DIVIPOLA_CATEGORY, municipios)
        print(f"{DIVIPOLA_CATEGORY}: {n1} filas insertadas")
        n2 = await load_category(conn, CIIU_CATEGORY, ciiu)
        print(f"{CIIU_CATEGORY}: {n2} filas insertadas")

        total_categories = await conn.fetchval("SELECT count(distinct category) FROM master_homologations")
        total_rows = await conn.fetchval("SELECT count(*) FROM master_homologations")
        print(f"Total final: {total_categories} categorias, {total_rows} filas")
    finally:
        await conn.close()


asyncio.run(main())
