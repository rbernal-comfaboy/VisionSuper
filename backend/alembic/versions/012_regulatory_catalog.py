"""Regulatory catalog: report structures, field specs, and SSF domain tables (Tablas 1,4-9,47,59,63,64,71,72,86,105)

Revision ID: 012_regulatory_catalog
Revises: 011_connection_enhancements
Create Date: 2026-08-14

Carga el catalogo de las 3 estructuras del caso especial (2-001A Empresas y Aportantes,
2-002A Afiliados, 2-003A Afiliados a Cargo) segun el Anexo Tecnico de la Circular Externa
2025-00008 de la SSF, junto con las tablas de dominio pequenas que citan (extraidas
directamente del texto del anexo, ver docs/catalogo_circular_ssf.md). Las tablas de dominio
externas de gran tamano (CIIU, DIVIPOLA, paises, ocupaciones CIUO, resguardos, pueblos
indigenas) y dos tablas con extraccion incompleta del PDF (Estado Civil, Factor de
Vulnerabilidad) NO se cargan aqui a proposito -- se documentan como pendientes para no
inventar codigos regulatorios.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision: str = "012_regulatory_catalog"
down_revision: Union[str, None] = "011_connection_enhancements"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "regulatory_report_structures",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("code", sa.String(20), nullable=False, index=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("chapter", sa.String(10), nullable=False),
        sa.Column("description", sa.Text, nullable=True),
        sa.Column("fk_report_code", sa.String(20), nullable=True),
        sa.Column("created_at", sa.DateTime, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime, nullable=True),
        sa.UniqueConstraint("code", name="uq_regulatory_report_structures_code"),
    )

    op.create_table(
        "regulatory_field_specs",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("report_code", sa.String(20), sa.ForeignKey("regulatory_report_structures.code"), nullable=False, index=True),
        sa.Column("field_name", sa.String(100), nullable=False),
        sa.Column("field_label", sa.String(255), nullable=False),
        sa.Column("order_index", sa.Integer, server_default="0"),
        sa.Column("data_type", sa.String(20), nullable=False),
        sa.Column("max_length", sa.Integer, nullable=True),
        sa.Column("is_required", sa.Boolean, server_default=sa.text("false")),
        sa.Column("domain_category", sa.String(100), nullable=True),
        sa.Column("fk_field_of_report_code", sa.String(20), nullable=True),
        sa.Column("description", sa.Text, nullable=True),
        sa.UniqueConstraint("report_code", "field_name", name="uq_field_report_field"),
    )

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
                "2-001A",
                "EMPRESAS Y APORTANTES",
                "II",
                "Personas juridicas o naturales afiliadas a la Caja de Compensacion Familiar "
                "bajo cualquier condicion legal, de acuerdo con las normas vigentes.",
            ),
            struct(
                "2-002A",
                "AFILIADOS",
                "II",
                "Personas afiliadas y desafiliadas con derecho a subsidio en cuota monetaria, "
                "a la fecha de corte.",
                fk_report_code="2-001A",
            ),
            struct(
                "2-003A",
                "AFILIADOS A CARGO",
                "II",
                "Grupo familiar a cargo de los afiliados reportados en 2-002A, a la fecha de corte.",
                fk_report_code="2-002A",
            ),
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

    fields_2001a = [
        field("2-001A", "tipo_identificacion", "Tipo de Identificacion", 1, "NUMERICO", 2, True, "TABLA_4_TIPO_IDENTIFICACION"),
        field("2-001A", "numero_identificacion", "Numero de Identificacion", 2, "ALFANUMERICO", 16, True),
        field("2-001A", "nombre", "Nombre", 3, "TEXTO", 200, True),
        field("2-001A", "codigo_municipio", "Codigo municipio", 4, "ALFANUMERICO", 5, False, "TABLA_62_DIVIPOLA_DANE"),
        field("2-001A", "direccion", "Direccion", 5, "ALFANUMERICO", 100, False),
        field("2-001A", "estado_vinculacion", "Estado de vinculacion", 6, "NUMERICO", 1, True, "TABLA_59_ESTADO_EMPRESA_APORTANTE"),
        field("2-001A", "tipo_aportante", "Tipo de Aportante", 7, "NUMERICO", 1, False, "TABLA_72_TIPO_APORTANTE"),
        field("2-001A", "tipo_sector", "Tipo de sector", 8, "NUMERICO", 1, True, "TABLA_1_TIPO_SECTOR"),
        field("2-001A", "actividad_economica_principal", "Actividad economica principal", 9, "ALFANUMERICO", 4, True, "TABLA_2_CIIU_VIGENTE"),
        field("2-001A", "situacion_ley_1429", "Situacion frente a la Ley 1429 de 2010", 10, "NUMERICO", 1, True, "TABLA_71_SI_NO"),
        field("2-001A", "progresividad_ley_1429", "Progresividad Ley 1429 de 2010", 11, "NUMERICO", 1, False, "TABLA_63_PROGRESIVIDAD"),
        field("2-001A", "situacion_ley_590", "Situacion frente a la Ley 590 de 2000", 12, "NUMERICO", 1, True, "TABLA_71_SI_NO"),
        field("2-001A", "progresividad_ley_590", "Progresividad Ley 590 de 2000", 13, "NUMERICO", 1, False, "TABLA_63_PROGRESIVIDAD"),
        field("2-001A", "aporte_total_mensual", "Aporte total mensual", 14, "NUMERICO", 18, True),
        field("2-001A", "intereses_mora", "Intereses pagados por mora", 15, "NUMERICO", 18, True),
        field("2-001A", "valor_reintegros", "Valor reintegros", 16, "NUMERICO", 18, True),
    ]

    fields_2002a = [
        field("2-002A", "tipo_identificacion_empresa", "Tipo Identificacion Empresa", 1, "NUMERICO", 2, True, "TABLA_4_TIPO_IDENTIFICACION", fk_field_of_report_code="2-001A"),
        field("2-002A", "numero_identificacion_empresa", "Numero Identificacion Empresa", 2, "ALFANUMERICO", 16, True, fk_field_of_report_code="2-001A"),
        field("2-002A", "tipo_identificacion_afiliado", "Tipo Identificacion Afiliado", 3, "NUMERICO", 2, True, "TABLA_4_TIPO_IDENTIFICACION"),
        field("2-002A", "numero_identificacion_afiliado", "Numero Identificacion Afiliado", 4, "ALFANUMERICO", 15, True),
        field("2-002A", "primer_nombre", "Primer Nombre", 5, "TEXTO", 30, True),
        field("2-002A", "segundo_nombre", "Segundo Nombre", 6, "TEXTO", 30, False),
        field("2-002A", "primer_apellido", "Primer Apellido", 7, "TEXTO", 30, True),
        field("2-002A", "segundo_apellido", "Segundo Apellido", 8, "TEXTO", 30, False),
        field("2-002A", "fecha_nacimiento", "Fecha de Nacimiento", 9, "TEXTO", 8, True, description="Formato AAAAMMDD"),
        field("2-002A", "sexo", "Sexo", 10, "NUMERICO", 1, True, "TABLA_5_SEXO"),
        field("2-002A", "orientacion_sexual", "Orientacion Sexual", 11, "NUMERICO", 1, False, "TABLA_105_ORIENTACION_SEXUAL"),
        field("2-002A", "nivel_escolaridad", "Nivel de escolaridad", 12, "NUMERICO", 2, False, "TABLA_47_NIVEL_ESCOLARIDAD"),
        field("2-002A", "codigo_ocupacion", "Codigo Ocupacion", 13, "NUMERICO", 8, False, "TABLA_92_OCUPACIONES_CIUO"),
        field("2-002A", "factor_vulnerabilidad", "Factor de Vulnerabilidad", 14, "NUMERICO", 2, False, "TABLA_94_FACTOR_VULNERABILIDAD"),
        field("2-002A", "estado_civil", "Estado Civil", 15, "NUMERICO", 1, False, "TABLA_93_ESTADO_CIVIL"),
        field("2-002A", "pertenencia_etnica", "Pertenencia Etnica", 16, "NUMERICO", 1, False, "TABLA_86_PERTENENCIA_ETNICA"),
        field("2-002A", "resguardo", "Resguardo", 17, "NUMERICO", 5, False, "TABLA_116_RESGUARDOS"),
        field("2-002A", "pueblo_indigena", "Pueblo indigena", 18, "NUMERICO", 5, False, "TABLA_117_PUEBLOS_INDIGENAS"),
        field("2-002A", "pais_residencia", "Nombre del pais residencia", 19, "ALFANUMERICO", 3, False, "TABLA_91_PAISES"),
        field("2-002A", "codigo_municipio_domicilio", "Codigo municipio domicilio", 20, "ALFANUMERICO", 5, False, "TABLA_62_DIVIPOLA_DANE"),
        field("2-002A", "area_geografica_residencia", "Area geografica de residencia", 21, "NUMERICO", 1, False, "TABLA_64_AREA_GEOGRAFICA"),
        field("2-002A", "codigo_municipio_labor", "Codigo municipio lugar de trabajo", 22, "ALFANUMERICO", 5, False, "TABLA_62_DIVIPOLA_DANE"),
        field("2-002A", "area_geografica_labor", "Area geografica de labor", 23, "NUMERICO", 1, False, "TABLA_64_AREA_GEOGRAFICA"),
        field("2-002A", "salario_basico", "Salario basico", 24, "NUMERICO", 18, True),
        field("2-002A", "tipo_afiliado", "Tipo de afiliado", 25, "NUMERICO", 2, True, "TABLA_6_TIPO_AFILIADO"),
        field("2-002A", "categoria", "Categoria", 26, "NUMERICO", 2, True, "TABLA_8_CATEGORIA"),
        field("2-002A", "beneficiario_cuota_monetaria", "Beneficiario de cuota monetaria", 27, "NUMERICO", 1, True, "TABLA_71_SI_NO"),
        field("2-002A", "actividad_economica_principal", "Actividad economica principal", 28, "ALFANUMERICO", 4, True, "TABLA_2_CIIU_VIGENTE"),
    ]

    fields_2003a = [
        field("2-003A", "tipo_identificacion_empresa", "Tipo de identificacion de la Empresa", 1, "NUMERICO", 2, True, "TABLA_4_TIPO_IDENTIFICACION", fk_field_of_report_code="2-001A"),
        field("2-003A", "numero_identificacion_empresa", "Numero de identificacion Empresa", 2, "ALFANUMERICO", 16, True, fk_field_of_report_code="2-001A"),
        field("2-003A", "tipo_identificacion_afiliado", "Tipo de Identificacion Afiliado", 3, "NUMERICO", 2, True, "TABLA_4_TIPO_IDENTIFICACION", fk_field_of_report_code="2-002A"),
        field("2-003A", "numero_identificacion_afiliado", "Numero de Identificacion Afiliado", 4, "ALFANUMERICO", 15, True, fk_field_of_report_code="2-002A"),
        field("2-003A", "tipo_identificacion_persona_cargo", "Tipo de Identificacion de la persona a cargo", 5, "NUMERICO", 2, True, "TABLA_4_TIPO_IDENTIFICACION"),
        field("2-003A", "numero_identificacion_persona_cargo", "Numero de Identificacion de la persona a cargo", 6, "ALFANUMERICO", 15, True),
        field("2-003A", "primer_nombre_cargo", "Primer Nombre de la persona a cargo", 7, "TEXTO", 30, True),
        field("2-003A", "segundo_nombre_cargo", "Segundo Nombre de la persona a cargo", 8, "TEXTO", 30, False),
        field("2-003A", "primer_apellido_cargo", "Primer Apellido de la persona a cargo", 9, "TEXTO", 30, True),
        field("2-003A", "segundo_apellido_cargo", "Segundo Apellido de la persona a cargo", 10, "TEXTO", 30, False),
        field("2-003A", "fecha_nacimiento_cargo", "Fecha de nacimiento de la persona a cargo", 11, "TEXTO", 8, True, description="Formato AAAAMMDD"),
        field("2-003A", "categoria", "Categoria", 12, "NUMERICO", 2, True, "TABLA_8_CATEGORIA"),
        field("2-003A", "sexo_cargo", "Sexo de la persona a cargo", 13, "NUMERICO", 1, True, "TABLA_5_SEXO"),
        field("2-003A", "parentesco", "Parentesco de la persona a cargo", 14, "NUMERICO", 2, True, "TABLA_9_PARENTESCO"),
        field("2-003A", "codigo_municipio_residencia_cargo", "Codigo municipio de residencia de la persona a cargo", 15, "ALFANUMERICO", 5, False, "TABLA_62_DIVIPOLA_DANE"),
        field("2-003A", "area_geografica_residencia_cargo", "Area Geografica de Residencia de la persona a cargo", 16, "NUMERICO", 1, False, "TABLA_64_AREA_GEOGRAFICA"),
        field("2-003A", "grupo_etnico_cargo", "Grupo etnico al que pertenece", 17, "NUMERICO", 1, False, "TABLA_86_PERTENENCIA_ETNICA"),
        field("2-003A", "resguardo_cargo", "Resguardo", 18, "NUMERICO", 5, False, "TABLA_116_RESGUARDOS"),
        field("2-003A", "pueblo_indigena_cargo", "Pueblo indigena", 19, "NUMERICO", 5, False, "TABLA_117_PUEBLOS_INDIGENAS"),
        field("2-003A", "tipo_afiliado", "Tipo de afiliado", 20, "NUMERICO", 2, True, "TABLA_6_TIPO_AFILIADO"),
        field("2-003A", "actividad_economica_principal", "Actividad economica principal", 21, "ALFANUMERICO", 4, True, "TABLA_2_CIIU_VIGENTE"),
        field("2-003A", "sector_primario", "Sector Primario", 22, "NUMERICO", 1, True, "TABLA_71_SI_NO"),
        field("2-003A", "condicion_discapacidad", "Condicion de discapacidad de la persona a cargo", 23, "NUMERICO", 1, True, "TABLA_71_SI_NO"),
        field("2-003A", "tipo_cuota_monetaria", "Tipo de cuota monetaria pagada a la persona a cargo", 24, "NUMERICO", 2, True, "TABLA_7_TIPO_CUOTA"),
        field("2-003A", "valor_cuota_monetaria", "Valor de la cuota monetaria pagada a la persona a cargo", 25, "NUMERICO", 18, True),
        field("2-003A", "numero_cuotas_reconocidas", "Numero de cuotas reconocidas", 26, "NUMERICO", 4, True),
    ]

    op.bulk_insert(fields_table, fields_2001a + fields_2002a + fields_2003a)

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

    tabla_1 = {
        "1": "OFICIAL / PUBLICO", "2": "PRIVADO", "3": "MIXTO",
        "4": "NO APLICA (CUANDO SE TRATE DE APORTANTES - PERSONAS NATURALES)",
    }
    tabla_4 = {
        "1": "Cedula de Ciudadania", "2": "Tarjeta de Identidad", "3": "Registro Civil",
        "4": "Cedula de Extranjeria", "5": "NUIP", "6": "Pasaporte", "7": "NIT",
        "8": "Carne Diplomatico", "9": "Permiso Especial de Permanencia (P.E.P)",
        "10": "Certificado cabildo", "11": "Identificacion dada por la Secretaria de Educacion",
        "12": "Tarjeta de movilidad fronteriza (TMF)", "13": "Visa",
        "14": "ID extranjeros diferente a la cedula de extranjeria (solo para FONINEZ)",
        "15": "Permiso Especial de Permanencia Temporal",
    }
    tabla_5 = {
        "1": "Hombre", "2": "Mujer",
        "3": "No aplica (reporte de coberturas cuando el servicio sea prestado de forma masiva)",
        "4": "Indeterminado",
    }
    tabla_6 = {
        "1": "Dependientes (No incluye servicio domestico ni madre comunitaria)",
        "2": "Servicio Domestico", "3": "Madre Comunitaria", "4": "Pensionados aportes 0.6%",
        "5": "Pensionados aportes 2%", "6": "Facultativos (No incluye independientes)",
        "7": "Independiente aporte 0.6% (No incluye taxistas)",
        "8": "Independiente aporte 2% (No incluye taxistas)", "9": "Fidelidad por mas de 25 anios",
        "10": "Desafiliado con derecho temporal a subsidio en cuota monetaria (No FOSFEC)",
        "11": "Pensionados con el 0%", "12": "Taxistas independientes",
        "13": "Dependiente categoria C con derecho temporal a subsidio en cuota monetaria",
        "14": "Fidelidad por desempleo", "15": "Colombiano residente en el extranjero",
    }
    tabla_7 = {
        "1": "Cuota monetaria", "2": "Cuota discapacidad", "3": "Cuota sector agropecuario",
        "4": "Cuota discapacidad sector agropecuario",
        "5": "Auxilio extraordinario por muerte de afiliado o beneficiario", "6": "No tiene derecho",
        "7": "Subsidio extraordinario por muerte de afiliado o beneficiario del sector agropecuario",
        "8": "Subsidio extraordinario por muerte de afiliado o beneficiario con discapacidad",
        "9": "Subsidio extraordinario por muerte de afiliado o beneficiario con discapacidad del sector agropecuario",
    }
    tabla_8 = {
        "1": "A", "2": "B", "3": "C", "4": "D", "5": "Empresas",
        "6": "Fondos de Ley (Solo aplica para el reporte de cobertura en Servicios Sociales)",
        "7": "Alianza Categoria A (alianzas entre Cajas de Compensacion)",
        "8": "Alianza Categoria B (alianzas entre Cajas de Compensacion)",
        "9": "Alianza Categoria C (alianzas entre Cajas de Compensacion)",
        "10": "Convenios y Facultativos", "11": "Abierto al Publico",
        "12": "Empresa no afiliada (solo para reporte de tarifas e ingreso por tarifas)",
    }
    tabla_9 = {
        "1": "Hijos", "2": "Padres", "3": "Hermano", "4": "Hijastro",
        "5": "Conyuge o companiero (a) permanente", "6": "Dependientes por custodia legal o judicial",
        "7": "Abuelo/a (Solo aplica para Fovis y FONINEZ)", "8": "Nieto/a (Solo aplica para Fovis)",
        "9": "Tio/a (Solo aplica para Fovis y FONINEZ)", "10": "Sobrino/a (Solo aplica para Fovis y FONINEZ)",
        "11": "Bisabuelo/a (Solo aplica para Fovis y FONINEZ)", "12": "Bisnieto/a (Solo aplica para Fovis)",
        "13": "Suegro/a (Solo aplica para Fovis y FONINEZ)", "14": "Cuniado/a (Solo aplica para Fovis y FONINEZ)",
        "15": "Nuera (Solo aplica para Fovis y FONINEZ)", "16": "Yerno (Solo aplica para Fovis y FONINEZ)",
        "17": "Padres Adoptivos (Solo aplica para Fovis)", "18": "Hijos adoptivos (Solo aplica para Fovis)",
        "19": "Titular (Solo aplica para Fovis)", "20": "Empleada o niniera (Solo aplica para FONINEZ)",
        "21": "Amigo (a) (Solo aplica para FONINEZ)", "22": "Madre Comunitaria (Solo aplica para FONINEZ)",
        "23": "Madrina / Padrino (Solo aplica para FONINEZ)", "24": "Primo (a) (Solo aplica para FONINEZ)",
        "25": "Cuidador: Conyuge o Companiero Permanente - Ley 2225 de 2022", "26": "Padre de crianza",
        "27": "Hijo de crianza",
    }
    tabla_47 = {
        "1": "Preescolar", "2": "Basica", "3": "Secundaria", "4": "Media", "6": "Basica adultos",
        "7": "Secundaria adultos", "8": "Media adultos", "9": "Primera Infancia",
        "10": "Tecnico profesional", "11": "Profesional Universitario", "12": "Posgrado/Maestria",
        "13": "Ninguno", "14": "Informacion no disponible", "15": "Secundaria normalista",
        "16": "Sin estudios formales", "17": "Tecnologo",
    }
    tabla_59 = {
        "1": "Afiliada(o): empresas vigentes a la fecha de corte, incluyendo empresas en mora",
        "2": "Expulsada(o): expulsadas por autorizacion del Consejo Directivo (con aportes/cuota monetaria por integridad referencial)",
        "4": "Retirada(o): retiradas voluntariamente (con aportes/cuota monetaria por integridad referencial)",
    }
    tabla_63 = {
        "1": "0%", "2": "25%", "3": "50%", "4": "75%",
        "5": "100% (se sigue reportando la persona juridica para conocer si estuvo acogida a la Ley 1429 o 590)",
        "6": "No aplica (persona natural o juridica no bajo lineamientos de la Ley 1429 de 2010 o Ley 590 de 2000)",
    }
    tabla_64 = {"1": "Urbana", "2": "Rural"}
    tabla_71 = {"1": "Si", "2": "No", "3": "Parcialmente"}
    tabla_72 = {"1": "Empresa o Empleador", "2": "Pensionado", "3": "Independiente", "4": "Facultativo", "5": "N/A"}
    tabla_86 = {
        "1": "Afrocolombiano", "2": "Comunidad negra", "3": "Indigena", "4": "Palanquero",
        "5": "Raizal del archipielago de San Andres, Providencia y Santa Catalina",
        "6": "Room/gitano", "7": "No se auto reconoce en ninguno de los anteriores", "8": "No disponible",
    }
    tabla_105 = {"1": "Heterosexual", "2": "Homosexual", "3": "Bisexual", "4": "Informacion no disponible"}

    domain_tables = {
        "TABLA_1_TIPO_SECTOR": tabla_1,
        "TABLA_4_TIPO_IDENTIFICACION": tabla_4,
        "TABLA_5_SEXO": tabla_5,
        "TABLA_6_TIPO_AFILIADO": tabla_6,
        "TABLA_7_TIPO_CUOTA": tabla_7,
        "TABLA_8_CATEGORIA": tabla_8,
        "TABLA_9_PARENTESCO": tabla_9,
        "TABLA_47_NIVEL_ESCOLARIDAD": tabla_47,
        "TABLA_59_ESTADO_EMPRESA_APORTANTE": tabla_59,
        "TABLA_63_PROGRESIVIDAD": tabla_63,
        "TABLA_64_AREA_GEOGRAFICA": tabla_64,
        "TABLA_71_SI_NO": tabla_71,
        "TABLA_72_TIPO_APORTANTE": tabla_72,
        "TABLA_86_PERTENENCIA_ETNICA": tabla_86,
        "TABLA_105_ORIENTACION_SEXUAL": tabla_105,
    }

    for category, codes in domain_tables.items():
        for code, name in codes.items():
            domain_rows.append(homolog(category, code, name))

    op.bulk_insert(homologations_table, domain_rows)


def downgrade() -> None:
    op.execute(
        "DELETE FROM master_homologations WHERE category LIKE 'TABLA_%'"
    )
    op.drop_table("regulatory_field_specs")
    op.drop_table("regulatory_report_structures")
