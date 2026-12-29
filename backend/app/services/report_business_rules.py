"""Reglas de negocio cruzadas por estructura del anexo tecnico de la Circular SSF.

La validacion generica (validate_records_against_spec) cubre obligatoriedad, longitud,
tipo y tablas de dominio campo a campo. Las reglas de este modulo validan relaciones
ENTRE campos que el anexo exige (por ahora 2-006A COBERTURAS) y se ejecutan despues de
esa validacion generica cuando se valida el registro completo (field_names=None).

Cada regla produce un error con el mismo contrato de la validacion generica:
{"row_index": int, "field_name": str, "message": str}
"""

from typing import Any, Callable, Dict, List, Optional

# Categorias para las cuales la circular no discrimina edad ni sexo: se reporta rango
# de edad "No aplica" (codigo 1 de Tabla 98) y sexo "3" (Tabla 5).
CATEGORIAS_SIN_DISCRIMINACION = {"4", "5", "10", "11"}

# Eventos masivos (abiertos al publico u contratados por empresas): unicos casos con
# participantes > 0.
CATEGORIAS_EVENTOS_MASIVOS = {"5", "11"}

_CONTEOS = ("numero_personas", "participantes", "numero_veces_usado")


def _to_int(value: Any) -> Optional[int]:
    """Convierte un valor reportado a entero sin lanzar excepcion. Devuelve None si el
    valor no es un entero valido (en ese caso ya lo reporto la validacion generica)."""
    if value is None or (isinstance(value, str) and value.strip() == ""):
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return None


def validate_cobertura_2006a(
    records: List[Dict[str, Any]],
    context: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Reglas cruzadas de la estructura 2-006A COBERTURAS segun el anexo tecnico.

    context opcional, para integridad referencial con el archivo 2-004 INFRAESTRUCTURA:
      {"codigos_infraestructura": [set|lista de codigos validos del 2-004A]}
    Si se provee, todo codigo_infraestructura debe estar en la lista; si no se provee,
    el cruce no puede verificarse y no genera errores por falta de datos.
    """
    errors: List[Dict[str, Any]] = []

    allowed_infra = set(context.get("codigos_infraestructura", [])) if context else None

    for idx, row in enumerate(records):
        categoria = str(row.get("categoria", "")).strip()

        # 1 y 2: para eventos masivos la circular exige rango "No aplica" y sexo "3".
        if categoria in CATEGORIAS_SIN_DISCRIMINACION:
            rango = str(row.get("rango_edad", "")).strip()
            if rango != "1":
                errors.append(
                    {
                        "row_index": idx,
                        "field_name": "rango_edad",
                        "message": (
                            f"Cuando la categoria es {categoria} el rango de edad debe ser "
                            "'1' (No aplica), segun la circular para la estructura 2-006A."
                        ),
                    }
                )
            sexo = str(row.get("sexo", "")).strip()
            if sexo != "3":
                errors.append(
                    {
                        "row_index": idx,
                        "field_name": "sexo",
                        "message": (
                            f"Cuando la categoria es {categoria} el sexo debe ser '3' "
                            "(No aplica), segun la circular para la estructura 2-006A."
                        ),
                    }
                )

        # 3 y 4: numero de veces usado >= numero de personas y >= participantes.
        veces = _to_int(row.get("numero_veces_usado"))
        personas = _to_int(row.get("numero_personas"))
        participantes = _to_int(row.get("participantes"))

        if veces is not None and personas is not None and veces < personas:
            errors.append(
                {
                    "row_index": idx,
                    "field_name": "numero_veces_usado",
                    "message": (
                        "'Numero de veces usado' debe ser mayor o igual a 'Numero de personas' "
                        f"({veces} < {personas}), segun la circular para la estructura 2-006A."
                    ),
                }
            )
        if veces is not None and participantes is not None and veces < participantes:
            errors.append(
                {
                    "row_index": idx,
                    "field_name": "numero_veces_usado",
                    "message": (
                        "'Numero de veces usado' debe ser mayor o igual a 'Participantes' "
                        f"({veces} < {participantes}), segun la circular para la estructura 2-006A."
                    ),
                }
            )

        # 5: participantes solo aplica a eventos masivos contratados (categoria 5 u 11).
        if participantes is not None and participantes > 0 and categoria not in CATEGORIAS_EVENTOS_MASIVOS:
            errors.append(
                {
                    "row_index": idx,
                    "field_name": "participantes",
                    "message": (
                        "'Participantes' solo se reporta para servicios/programas contratados "
                        "para eventos masivos (categoria 5 'Empresas' u 11 'Abierto al publico'); "
                        f"con categoria {categoria} este campo debe ser 0."
                    ),
                }
            )

        # 6: conteos no negativos.
        for field_name in _CONTEOS:
            valor = _to_int(row.get(field_name))
            if valor is not None and valor < 0:
                errors.append(
                    {
                        "row_index": idx,
                        "field_name": field_name,
                        "message": (
                            f"'{field_name}' no puede ser negativo ({valor}), segun la circular "
                            "para la estructura 2-006A."
                        ),
                    }
                )

        # 7: integridad referencial con 2-004 INFRAESTRUCTURA (si hay datos disponibles).
        if allowed_infra is not None:
            codigo = str(row.get("codigo_infraestructura", "")).strip()
            if codigo and codigo not in allowed_infra:
                errors.append(
                    {
                        "row_index": idx,
                        "field_name": "codigo_infraestructura",
                        "message": (
                            f"'Codigo Infraestructura' = '{codigo}' no corresponde a un codigo "
                            "reportado en 2-004 INFRAESTRUCTURA; el registro sera rechazado."
                        ),
                    }
                )

    return errors


# Tabla 63 PROGRESIVIDAD (cargada en master_homologations): codigo 6 = "No aplica".
PROGRESIVIDAD_NO_APLICA = "6"
# Tabla 71 SI/NO: 1=Si, 2=No, 3=Parcialmente.
SITUACION_NO = "2"


def _situacion_progresividad_consistente(
    row: Dict[str, Any], idx: int, situacion_field: str, progresividad_field: str, ley: str
) -> List[Dict[str, Any]]:
    """Tabla 63 (Progresividad) define el codigo 6 explicitamente como 'persona natural o
    juridica no bajo los lineamientos de la Ley 1429 de 2010 o Ley 590 de 2000' -- por
    definicion de la propia tabla de referencia, situacion='No' (Tabla 71 codigo 2) y
    progresividad distinto de 'No aplica' no pueden coexistir, y viceversa."""
    situacion = str(row.get(situacion_field, "")).strip()
    progresividad = str(row.get(progresividad_field, "")).strip()
    errors: List[Dict[str, Any]] = []
    if situacion == SITUACION_NO and progresividad and progresividad != PROGRESIVIDAD_NO_APLICA:
        errors.append({
            "row_index": idx, "field_name": progresividad_field,
            "message": (
                f"Si '{situacion_field}' = No (Tabla 71), la progresividad de la {ley} debe ser "
                f"'6' (No aplica, Tabla 63) y no '{progresividad}'."
            ),
        })
    elif situacion and situacion != SITUACION_NO and progresividad == PROGRESIVIDAD_NO_APLICA:
        errors.append({
            "row_index": idx, "field_name": progresividad_field,
            "message": (
                f"'{situacion_field}' indica que la empresa si esta acogida a la {ley} "
                "(Tabla 71), por lo que la progresividad no puede ser '6' (No aplica, Tabla 63)."
            ),
        })
    return errors


def validate_empresas_2001a(
    records: List[Dict[str, Any]],
    context: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Reglas cruzadas de la estructura 2-001A EMPRESAS Y APORTANTES, basadas en la propia
    definicion de las tablas de referencia Tabla 63 (Progresividad) y Tabla 71 (Si/No) ya
    cargadas en master_homologations -- no se inventan reglas que el anexo no respalde."""
    errors: List[Dict[str, Any]] = []
    for idx, row in enumerate(records):
        errors.extend(_situacion_progresividad_consistente(
            row, idx, "situacion_ley_1429", "progresividad_ley_1429", "Ley 1429 de 2010"
        ))
        errors.extend(_situacion_progresividad_consistente(
            row, idx, "situacion_ley_590", "progresividad_ley_590", "Ley 590 de 2000"
        ))

        for field_name in ("aporte_total_mensual", "intereses_mora", "valor_reintegros"):
            valor = _to_int(row.get(field_name))
            if valor is not None and valor < 0:
                errors.append({
                    "row_index": idx, "field_name": field_name,
                    "message": f"'{field_name}' no puede ser negativo ({valor}).",
                })
    return errors


def validate_afiliados_2002a(
    records: List[Dict[str, Any]],
    context: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Reglas cruzadas de la estructura 2-002A AFILIADOS. La integridad referencial con la
    empresa (2-001A) ya la cubre CROSS_REFERENCE_RULES en multi_source_consolidation_service;
    aqui solo van relaciones entre campos propios del registro."""
    errors: List[Dict[str, Any]] = []
    for idx, row in enumerate(records):
        salario = _to_int(row.get("salario_basico"))
        if salario is not None and salario < 0:
            errors.append({
                "row_index": idx, "field_name": "salario_basico",
                "message": f"'Salario basico' no puede ser negativo ({salario}).",
            })
    return errors


def validate_personas_cargo_2003a(
    records: List[Dict[str, Any]],
    context: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Reglas cruzadas de la estructura 2-003A PERSONAS A CARGO: si se reporta un tipo de
    cuota monetaria (Tabla 7, distinto de '6' No tiene derecho) el valor de la cuota debe ser
    mayor a cero, y viceversa -- de lo contrario el registro es inconsistente."""
    errors: List[Dict[str, Any]] = []
    NO_TIENE_DERECHO = "6"
    for idx, row in enumerate(records):
        tipo_cuota = str(row.get("tipo_cuota_monetaria", "")).strip()
        valor_cuota = _to_int(row.get("valor_cuota_monetaria"))

        if tipo_cuota and tipo_cuota != NO_TIENE_DERECHO and valor_cuota is not None and valor_cuota <= 0:
            errors.append({
                "row_index": idx, "field_name": "valor_cuota_monetaria",
                "message": (
                    f"Se reporto un tipo de cuota monetaria ({tipo_cuota}, Tabla 7) pero el valor "
                    f"de la cuota es {valor_cuota}; debe ser mayor a cero."
                ),
            })
        if tipo_cuota == NO_TIENE_DERECHO and valor_cuota is not None and valor_cuota > 0:
            errors.append({
                "row_index": idx, "field_name": "valor_cuota_monetaria",
                "message": (
                    "'Tipo de cuota monetaria' = 6 (No tiene derecho, Tabla 7) pero se reporto un "
                    f"valor de cuota mayor a cero ({valor_cuota})."
                ),
            })

        numero_cuotas = _to_int(row.get("numero_cuotas_reconocidas"))
        if numero_cuotas is not None and numero_cuotas < 0:
            errors.append({
                "row_index": idx, "field_name": "numero_cuotas_reconocidas",
                "message": f"'Numero de cuotas reconocidas' no puede ser negativo ({numero_cuotas}).",
            })
    return errors


# Registro de validadores de negocio por estructura. Solo se ejecuta en validacion
# completa (field_names=None). Las estructuras sin regla registrada no agregan errores.
BUSINESS_RULE_VALIDATORS: Dict[str, Callable[[List[Dict[str, Any]], Optional[Dict[str, Any]]], List[Dict[str, Any]]]] = {
    "2-006A": validate_cobertura_2006a,
    "2-001A": validate_empresas_2001a,
    "2-002A": validate_afiliados_2002a,
    "2-003A": validate_personas_cargo_2003a,
}


def validate_business_rules(
    report_code: str,
    records: List[Dict[str, Any]],
    context: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Ejecuta las reglas de negocio cruzadas registradas para una estructura."""
    validator = BUSINESS_RULE_VALIDATORS.get(report_code)
    if validator is None:
        return []
    return validator(records, context)