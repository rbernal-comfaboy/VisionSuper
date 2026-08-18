"""Rellena xml_tag en regulatory_field_specs para 2-001A/2-002A/2-003A a partir de las
etiquetas reales observadas en los XML de ejemplo de la SSF (EMPRESAS_Y_APORTANTES_2017C01.xml,
AFILIADOS_2017C01.xml, AFILIADOS_A_CARGO_2017C01.xml), mapeadas por orden posicional (order_index)
ya que la cantidad de tags coincide exactamente con la cantidad de campos de cada estructura.

    docker exec visionsuper_backend python scripts/set_xml_tags.py
"""
import asyncio
import os

import asyncpg

DB_DSN = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")

TAGS = {
    "2-001A": [
        "TIP_IDENTIFICACION", "NUM_IDENTIFICACION", "NOM_EMPRESA", "COD_MUNICIPIO_DANE",
        "DIR_CORRESPONDECIA", "EST_VINCULACION", "TIP_APORTANTE", "TIP_SECTOR",
        "ACT_ECONOMICA", "SIT_EMPRESA_LEY_1429", "PRO_PAGO_LEY_1429", "SIT_EMPRESA_LEY_590",
        "PRO_PAGO_LEY_590", "APO_TOTAL_MENSUAL", "INT_PAGADOS_MORA", "VAL_REINTEGROS",
    ],
    "2-002A": [
        "TIP_IDENTIFICACION_EMPRESA", "NUM_IDENTIFICACION_EMPRESA", "TIP_IDENTIFICACION_AFILIADO",
        "NUM_IDENTIFICACION_AFILIADO", "PRI_NOMBRE", "SEG_NOMBRE", "PRI_APELLIDO", "SEG_APELLIDO",
        "FEC_NACIMIENTO", "GENERO_CCF", "ORI_SEXUAL", "NIVEL_ESCOLARIDAD", "COD_OCUPACION_DANE",
        "FACTOR_VULNERABILIDAD", "ESTADO_CIVIL", "PERTENENCIA_ETNICA", "COD_RESGUARDO",
        "COD_PUB_INDIGENA", "PAIS_RESIDENCIA_BENEFICIARIO", "COD_MUNICIPIO_DANE",
        "ARE_GEOGRAFICA_RESIDENCIA", "COD_MUNICIPIO_LABOR_DANE", "AREA_GEOGRAFICA_LABOR",
        "SAL_BASICO", "TIP_AFILIADO", "CATEGORIA_CCF", "BEN_CUOTA_MONETARIA",
        "ACT_ECONOMICA_PRINCIPAL",
    ],
    "2-003A": [
        "TIP_IDENTIFICACION", "NUM_IDENTIFICACION_EMPRESA", "TIP_IDENTIFICACION_AFILIADO",
        "NUM_IDENTIFICACION_AFILIADO", "TIP_IDENTIFICACION_PERSONA_A_CARGO",
        "NUM_IDENTIFICACION_PERSONA_A_CARGO", "PRI_NOMBRE_PERSONA_A_CARGO",
        "SEG_NOMBRE_PERSONA_A_CARGO", "PRI_APELLIDO_PERSONA_A_CARGO",
        "SEG_APELLIDO_PERSONA_A_CARGO", "FEC_NACIMIENTO_PERSONA_A_CARGO", "CATEGORIA_CCF",
        "GEN_PERSONA_A_CARGO", "PAR_PERSONA_A_CARGO", "COD_MUNICIPIO_RESIDENCIA_DANE",
        "ARE_GEOGRAFICA_RESIDENCIA", "PERTENENCIA_ETNICA", "COD_RESGUARDO", "COD_PUB_INDIGENA",
        "TIP_AFILIADO", "ACT_ECONOMICA_PRINCIPAL", "SECT_PRIMARIO", "DISC_PERSONA_A_CARGO",
        "TIP_CUOTA_MONETARIA_PERSONA_A_CARGO", "VAL_CUOTA_MONETARIA_PERSONA_A_CARGO",
        "NUM_CUOTAS_PAGADAS", "NUM_PERIODOS_PAGADAS",
    ],
}


async def main():
    conn = await asyncpg.connect(DB_DSN)
    try:
        for report_code, tags in TAGS.items():
            fields = await conn.fetch(
                "SELECT id, field_name, order_index FROM regulatory_field_specs "
                "WHERE report_code = $1 ORDER BY order_index",
                report_code,
            )
            if len(fields) != len(tags):
                print(f"[AVISO] {report_code}: {len(fields)} campos en BD vs {len(tags)} tags del XML, se omite")
                continue
            for field, tag in zip(fields, tags):
                await conn.execute(
                    "UPDATE regulatory_field_specs SET xml_tag = $1 WHERE id = $2",
                    tag, field["id"],
                )
            print(f"{report_code}: {len(tags)} xml_tag actualizados")

        rows = await conn.fetch(
            "SELECT report_code, field_name, xml_tag FROM regulatory_field_specs "
            "WHERE report_code IN ('2-001A','2-002A','2-003A') ORDER BY report_code, order_index"
        )
        for r in rows:
            print(dict(r))
    finally:
        await conn.close()


asyncio.run(main())
