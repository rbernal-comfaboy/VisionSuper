"""Estructura 2-006A COBERTURAS y tablas de dominio 15, 98 y 114

Revision ID: 019_cobertura_2006a
Revises: 018_staging_source_index
Create Date: 2026-09-14

Carga el catalogo de la estructura 2-006A COBERTURAS del Capitulo II del Anexo Tecnico de
la Circular Externa 2025-00008 de la SSF (archivo 2-006A, paginas 34-35 del anexo), junto
con las tres tablas de dominio que cita y que aun no estaban cargadas:

- TABLA_15_SERVICIOS_PROGRAMAS (44 servicios/programas cuyos codigos se extrajeron de las
  paginas 245-249 del anexo tal como vienen en docs/circular_ssf_texto_completo.txt).
- TABLA_98_RANGO_EDAD_AJUSTADO (12 rangos; codigo 1 = "No aplica").
- TABLA_114_MODALIDAD_PRESTACION_SERVICIOS_SOCIALES (1 Presencial, 2 Virtual).

Tabla 5 (Sexo) y Tabla 8 (Categoria) ya fueron cargadas en la migracion 012 y se reutilizan.

Los campos de la estructura fijan la obligatoriedad, tipo y longitud maxima que exige el
anexo; las reglas cruzadas de negocio (categoria masiva -> rango "No aplica" y sexo "3",
participantes solo en eventos masivos, numero de veces usado >= personas/participantes,
sin separadores de miles) se validan en report_business_rules.py, que corre despues de la
validacion generica por catalogo.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision: str = "019_cobertura_2006a"
down_revision: Union[str, None] = "018_staging_source_index"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    structures_table = sa.table(
        "regulatory_report_structures",
        sa.column("id", UUID(as_uuid=True)),
        sa.column("code", sa.String),
        sa.column("name", sa.String),
        sa.column("chapter", sa.String),
        sa.column("description", sa.Text),
        sa.column("fk_report_code", sa.String),
    )

    fields_table = sa.table(
        "regulatory_field_specs",
        sa.column("id", UUID(as_uuid=True)),
        sa.column("report_code", sa.String),
        sa.column("field_name", sa.String),
        sa.column("field_label", sa.String),
        sa.column("order_index", sa.Integer),
        sa.column("data_type", sa.String),
        sa.column("max_length", sa.Integer),
        sa.column("is_required", sa.Boolean),
        sa.column("domain_category", sa.String),
        sa.column("fk_field_of_report_code", sa.String),
        sa.column("description", sa.Text),
    )

    homologations_table = sa.table(
        "master_homologations",
        sa.column("id", UUID(as_uuid=True)),
        sa.column("category", sa.String),
        sa.column("source_code", sa.String),
        sa.column("target_code", sa.String),
        sa.column("description", sa.String),
        sa.column("is_active", sa.Boolean),
    )

    import uuid

    def struct(code, name, chapter, description, fk_report_code=None):
        return {
            "id": uuid.uuid4(),
            "code": code,
            "name": name,
            "chapter": chapter,
            "description": description,
            "fk_report_code": fk_report_code,
        }

    op.bulk_insert(
        structures_table,
        [
            struct(
                "2-006A",
                "COBERTURAS",
                "II",
                "Cobertura de los servicios de la Caja de Compensacion Familiar en una "
                "infraestructura dispuesta para ese objetivo. Incluye unicamente los servicios "
                "y programas de la Tabla 15. Bajo la modalidad virtual solo se reportan las "
                "coberturas realizadas con inscripcion previa; no se reportan usuarios anonimos.",
                fk_report_code="2-004A",
            )
        ],
    )

    def field(
        report_code, name, label, order_index, data_type, max_length, required,
        domain_category=None, fk_field_of_report_code=None, description=None,
    ):
        return {
            "id": uuid.uuid4(),
            "report_code": report_code,
            "field_name": name,
            "field_label": label,
            "order_index": order_index,
            "data_type": data_type,
            "max_length": max_length,
            "is_required": required,
            "domain_category": domain_category,
            "fk_field_of_report_code": fk_field_of_report_code,
            "description": description,
        }

    fields_2006a = [
        field(
            "2-006A", "codigo_infraestructura", "Codigo Infraestructura", 1,
            "ALFANUMERICO", 30, True,
            fk_field_of_report_code="2-004A",
            description="Codigo del sitio (infraestructura) donde se prestan los servicios, "
            "asignado en el reporte 2-004 INFRAESTRUCTURA. Si no se reporta de manera exacta "
            "el registro es rechazado. Para infraestructura ocasional la CCF debe crear un codigo.",
        ),
        field(
            "2-006A", "servicio_programa", "Servicio/Programa", 2,
            "NUMERICO", 2, True, "TABLA_15_SERVICIOS_PROGRAMAS",
            description="Programa utilizado por el usuario del servicio (Tabla 15).",
        ),
        field(
            "2-006A", "modalidad_prestacion",
            "Modalidad de prestacion de servicios sociales", 3,
            "NUMERICO", 1, True, "TABLA_114_MODALIDAD_PRESTACION_SERVICIOS_SOCIALES",
            description="Modalidad bajo la cual se prestan los servicios (Tabla 114: "
            "1 Presencial, 2 Virtual). Bajo la modalidad virtual solo se reportan coberturas "
            "con inscripcion previa; no se reportan usuarios anonimos.",
        ),
        field(
            "2-006A", "categoria", "Categoria", 4,
            "NUMERICO", 2, True, "TABLA_8_CATEGORIA",
            description="Categoria del afiliado por rango salarial (Tabla 8). Eventos masivos: "
            "categoria 11 'Abierto al publico'. Servicios contratados por empresas afiliadas o "
            "no: categoria 5 'Empresas'.",
        ),
        field(
            "2-006A", "rango_edad", "Rango de edad", 5,
            "NUMERICO", 2, True, "TABLA_98_RANGO_EDAD_AJUSTADO",
            description="Edad en anios cumplidos en que se clasifica el usuario (Tabla 98). "
            "Si la categoria es 4, 5, 10 u 11, el rango de edad es 1 (No aplica).",
        ),
        field(
            "2-006A", "sexo", "Sexo", 6,
            "NUMERICO", 1, True, "TABLA_5_SEXO",
            description="Sexo de las personas que usaron el servicio (Tabla 5). Si la categoria "
            "es 4, 5, 10 u 11, el sexo es 3.",
        ),
        field(
            "2-006A", "numero_personas", "Numero de personas", 7,
            "NUMERICO", 8, True,
            description="Numero de personas naturales o juridicas que han utilizado el "
            "servicio/programa en un sitio especifico, categoria, rango de edad y sexo. "
            "Sin separador de miles.",
        ),
        field(
            "2-006A", "participantes", "Participantes", 8,
            "NUMERICO", 8, True,
            description="Numero de individuos que asistieron al evento masivo contratado. Si el "
            "servicio se utiliza de manera individual, este campo debe ser 0. Sin separador de miles.",
        ),
        field(
            "2-006A", "numero_veces_usado", "Numero de veces usado", 9,
            "NUMERICO", 8, True,
            description="Numero de veces que cada individuo usó el servicio/programa. Debe ser "
            "mayor o igual a Numero de personas y a Participantes. Registrar 0 cuando no aplica.",
        ),
    ]

    op.bulk_insert(fields_table, fields_2006a)

    def homolog(category, source_code, name):
        return {
            "id": uuid.uuid4(),
            "category": category,
            "source_code": source_code,
            "target_code": source_code,
            "description": name,
            "is_active": True,
        }

    domain_rows = []

    tabla_15 = {
        "1": "SNLA - Salud y Nutricion Ley 21/82 (alimentacion)",
        "2": "EDUCACION - Preescolar Prejardin",
        "3": "EDUCACION - Preescolar Jardin",
        "4": "EDUCACION - Preescolar Transicion",
        "5": "EDUCACION - Educacion Basica Primaria o Ciclo I y II",
        "6": "EDUCACION - Educacion Basica Secundaria o Ciclo III y IV",
        "7": "EDUCACION - Educacion Superior",
        "8": "EDUCACION - Educacion Media Academica",
        "9": "EDUCACION - Educacion Media Tecnica",
        "10": "EDUCACION - Educacion para el trabajo y el desarrollo humano",
        "11": "EDUCACION - Formacion artistica y cultural (trabajo y desarrollo humano - Decreto 2888 de 2007)",
        "12": "EDUCACION INFORMAL - Cursos y talleres",
        "13": "EDUCACION INFORMAL - Seminarios y Conferencias",
        "14": "BIBLIOTECA - Prestamos",
        "15": "BIBLIOTECA - Consultas",
        "16": "BIBLIOTECA - Talleres",
        "17": "RECREACION - Recreacion dirigida",
        "18": "RECREACION - Vacaciones recreativas",
        "19": "RECREACION - Escuelas deportivas",
        "20": "RECREACION - Torneos u otros eventos deportivos",
        "21": "RECREACION - Gimnasio",
        "22": "RECREACION - Otros eventos de tipo social",
        "23": "RECREACION - Servicios de centros recreacionales (recreacion libre)",
        "24": "RECREACION - Servicios de complejos deportivos",
        "25": "RECREACION - Pasadia",
        "26": "PROGRAMAS Y/O CONVENIOS ESPECIALES - Poblacion con discapacidad",
        "27": "PROGRAMAS Y/O CONVENIOS ESPECIALES - Adulto Mayor",
        "28": "CULTURA - Exposiciones Artisticas: Artes Plasticas",
        "29": "CULTURA - Cine y Teatro",
        "30": "CULTURA - Danzas",
        "31": "CULTURA - Conciertos",
        "32": "CULTURA - Conversatorio",
        "33": "TURISMO - Alojamiento",
        "34": "TURISMO - Paquetes turisticos",
        "35": "TURISMO - Camping",
        "36": "EDUCACION - Primera infancia",
        "37": "EDUCACION - Programa con ingles, tecnologia e innovacion",
        "38": "CULTURA - Espectaculos: Artes Escenicas",
        "39": "BIBLIOTECA MOVIL - Prestamos",
        "40": "BIBLIOTECA MOVIL - Consultas",
        "41": "BIBLIOTECA MOVIL - Talleres",
        "42": "BIBLIOTECA VIRTUAL - Consultas",
        "43": "BIBLIOTECA VIRTUAL - Talleres",
        "44": "BIBLIOTECA VIRTUAL - Prestamos",
    }
    tabla_98 = {
        "1": "No aplica",
        "11": "Menos de 1 anio",
        "12": "De 1 a 2 anios",
        "13": "De 3 a 6 anios",
        "14": "De 7 a 9 anios",
        "15": "De 10 a 12 anios",
        "16": "De 13 a 15 anios",
        "17": "De 16 a 17 anios",
        "18": "De 18 a 21 anios",
        "19": "De 22 a 28 anios",
        "20": "De 29 a 49 anios",
        "21": "De 50 a 59 anios",
        "22": "De 60 anios y mas",
    }
    tabla_114 = {
        "1": "Presencial",
        "2": "Virtual",
    }

    domain_tables = {
        "TABLA_15_SERVICIOS_PROGRAMAS": tabla_15,
        "TABLA_98_RANGO_EDAD_AJUSTADO": tabla_98,
        "TABLA_114_MODALIDAD_PRESTACION_SERVICIOS_SOCIALES": tabla_114,
    }

    for category, codes in domain_tables.items():
        for code, name in codes.items():
            domain_rows.append(homolog(category, code, name))

    op.bulk_insert(homologations_table, domain_rows)


def downgrade() -> None:
    op.execute("DELETE FROM master_homologations WHERE category IN ('TABLA_15_SERVICIOS_PROGRAMAS', 'TABLA_98_RANGO_EDAD_AJUSTADO', 'TABLA_114_MODALIDAD_PRESTACION_SERVICIOS_SOCIALES')")
    op.execute("DELETE FROM regulatory_field_specs WHERE report_code = '2-006A'")
    op.execute("DELETE FROM regulatory_report_structures WHERE code = '2-006A'")