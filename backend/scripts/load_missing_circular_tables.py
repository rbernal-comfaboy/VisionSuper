"""Carga en master_homologations las tablas extraidas por parse_missing_circular_tables.py
(46, 111, 115, 208, 210, S1-S5) y registra en reference_tables toda categoria con valores que
aun no tenga su ficha (incluye los catalogos externos 2, 62, 91, 92, 116, 117).

    docker exec visionsuper_backend python scripts/load_missing_circular_tables.py
"""
import asyncio
import json
import os
import re
import uuid

import asyncpg

JSON_PATH = os.path.join(os.path.dirname(__file__), "..", "app", "data", "circular08_missing_tables.json")
DB_DSN = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")
EXTERNAL_TITLES = {
    "TABLA_2_CIIU_VIGENTE": ("Tabla 2", "CIIU VIGENTE"),
    "TABLA_62_DIVIPOLA_DANE": ("Tabla 62", "DIVIPOLA DANE"),
    "TABLA_91_PAISES": ("Tabla 91", "PAISES"),
    "TABLA_92_OCUPACIONES_CIUO": ("Tabla 92", "OCUPACIONES CIUO"),
    "TABLA_116_RESGUARDOS": ("Tabla 116", "RESGUARDOS"),
    "TABLA_117_PUEBLOS_INDIGENAS": ("Tabla 117", "PUEBLOS INDIGENAS"),
}


def clean(data):
    # Las tablas S se imprimen seguidas: S1 arrastra filas de S2 (codigos >= primer codigo de S2).
    s2 = data.get("TABLA_S2_ESTANDAR_POLITICA_DE_SEGURIDAD", {}).get("rows") or []
    if s2 and "TABLA_S1_ESTANDAR_PROTECCION_DE_DATOS" in data:
        limit = int(s2[0]["code"])
        rows = data["TABLA_S1_ESTANDAR_PROTECCION_DE_DATOS"]["rows"]
        data["TABLA_S1_ESTANDAR_PROTECCION_DE_DATOS"]["rows"] = [r for r in rows if int(r["code"]) < limit]
    for t in data.values():
        for r in t["rows"]:
            r["description"] = re.sub(r"\s*S\d: [A-ZÁÉÍÓÚ ]+$", "", r["description"]).strip()
    return data


async def main():
    data = clean(json.load(open(JSON_PATH, encoding="utf-8")))
    conn = await asyncpg.connect(DB_DSN)
    try:
        for category, t in data.items():
            await conn.execute("DELETE FROM master_homologations WHERE category = $1", category)
            seen = set()
            for r in t["rows"]:
                if r["code"] in seen:
                    continue
                seen.add(r["code"])
                await conn.execute(
                    "INSERT INTO master_homologations (id, category, source_code, target_code, description, is_active, created_at) "
                    "VALUES ($1, $2, $3, $3, $4, TRUE, now())",
                    uuid.uuid4(), category, r["code"], r["description"][:1000] or r["code"],
                )
            await conn.execute(
                "INSERT INTO reference_tables (category, table_number, title, kind, created_at) VALUES ($1, $2, $3, 'validacion', now()) "
                "ON CONFLICT (category) DO UPDATE SET table_number = EXCLUDED.table_number, title = EXCLUDED.title",
                category, t["table_number"], t["title"][:255],
            )
            print(f"{category}: {len(seen)} filas")
        for category, (num, title) in EXTERNAL_TITLES.items():
            n = await conn.fetchval("SELECT count(*) FROM master_homologations WHERE category = $1", category)
            if n:
                await conn.execute(
                    "INSERT INTO reference_tables (category, table_number, title, kind, description, created_at) "
                    "VALUES ($1, $2, $3, 'validacion', 'Catalogo externo cargado desde la fuente oficial', now()) ON CONFLICT (category) DO NOTHING",
                    category, num, title,
                )
        print("reference_tables:", await conn.fetchval("SELECT count(*) FROM reference_tables"),
              "| categorias con valores:", await conn.fetchval("SELECT count(distinct category) FROM master_homologations"),
              "| valores:", await conn.fetchval("SELECT count(*) FROM master_homologations"))
    finally:
        await conn.close()


asyncio.run(main())
