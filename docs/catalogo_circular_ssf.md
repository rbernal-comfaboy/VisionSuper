# Catálogo de la Circular SSF — Anexo Técnico Circular Externa 2025-00008

Fuente: `CIRCULAR SSF.pdf` (322 páginas), texto completo en [circular_ssf_texto_completo.txt](circular_ssf_texto_completo.txt).

Este documento traduce el índice completo del anexo técnico a un catálogo navegable, y detalla a nivel de campo las tres estructuras que el usuario señaló como caso especial (empresas/aportantes → afiliados → afiliados a cargo), como base concreta para modelar la Fase 1 del [plan de mejora](analisis_y_plan_de_mejora.md).

## 1. Estructura general del anexo (9 capítulos)

| Capítulo | Contenido | Rango de páginas |
|---|---|---|
| I | Disposiciones técnicas generales (glosario, denominación de archivos, códigos de período, reglas de validación, seguridad, PQR de calidad) | 12–20 |
| II | **Información estadística** — 10 estructuras: `2-001A EMPRESAS Y APORTANTES`, `2-002A AFILIADOS`, `2-003A AFILIADOS A CARGO`, `2-004A INFRAESTRUCTURA`, `2-005A RECURSO HUMANO`, `2-006A COBERTURAS`, `2-009A EMPRESAS EN MORA`, `2-012B SUBSIDIO EN ESPECIE MICRODATO`, `2-013B CRÉDITO SOCIAL MICRODATO`, `2-014A RECURSOS SERVICIO BIBLIOTECA` | 21–41 |
| III | Información financiera — ~30 estructuras (estados financieros, cuentas por cobrar/pagar, presupuesto, cuota monetaria, actas y soportes en PDF) | 42–56 |
| IV | Información de gestión — ~50 estructuras (población afiliada proyectada, tarifas, contratos/convenios, PQR, procesos judiciales, informes de gestión) | 57–91 |
| V | Información fondos de ley — FONIÑEZ, LEY 115/1994, FOSFEC (protección al cesante), FOVIS (vivienda de interés social) — ~50 estructuras | 92–150 |
| VI | Seguridad de la información — protección de datos, política de seguridad, programa de ciberseguridad | 151–156 |
| VII | Información Cajas de Compensación Familiar — `7-001A CAJAS DE COMPENSACIÓN FAMILIAR`, `7-002A DIRECTIVOS` | 157–160 |
| VIII | Proyectos (incl. proyectos FOVIS) — ~40 estructuras | 161–228 |
| IX | Tablas de referencia — ~130 tablas de dominio (catálogos de códigos) | 229–322 |

En total el anexo define **más de 150 estructuras de reporte** y **más de 130 tablas de referencia**. Modelar el catálogo completo campo por campo es trabajo propio de la Fase 1 del plan de mejora y debe hacerse de forma incremental — no es razonable ni necesario cargarlo todo de una vez. Este documento arranca esa base con las 3 estructuras que motivaron el pedido original del usuario.

## 2. Reglas generales del Capítulo I (aplican a todos los reportes)

- **Campos monetarios**: siempre en pesos, sin decimales ni separadores de miles, valores positivos.
- **Fechas**: formato `AAAAMMDD`, texto de 8 caracteres exactos, sin separadores.
- **Identificaciones**: se reportan sin puntos, comas ni dígito de verificación.
- **REENVÍO**: reenviar información que ya había sido cargada previamente en SIMON (sistema de monitoreo del Subsidio Familiar).
- **ENVÍO EXTEMPORÁNEO**: enviar información que nunca fue cargada previamente en SIMON.
- Existen reglas de completitud/oportunidad, extemporaneidad, horario de reporte y cierre automático (secciones 1-009 a 1-013) que deben incorporarse como validaciones antes de permitir el envío — pendiente de detallar en una siguiente pasada.

## 3. Caso especial detallado: Empresas/Aportantes → Afiliados → Afiliados a Cargo

Esta es la cadena de reportes que el usuario identificó explícitamente como el caso de ingesta multi-fuente con cruces. Las tres estructuras están **encadenadas por clave foránea de identificación**, no son independientes:

```
2-001A EMPRESAS Y APORTANTES  (clave: Tipo+Número de Identificación de la empresa/persona)
        │  (Tipo/Número de Identificación Empresa referencia a 2-001A)
        ▼
2-002A AFILIADOS  (clave: Tipo+Número de Identificación del afiliado; FK a la empresa)
        │  (Tipo/Número de Identificación Afiliado referencia a 2-002A)
        ▼
2-003A AFILIADOS A CARGO  (clave: identificación de la persona a cargo; FK al afiliado)
```

Esto valida el mecanismo ya existente en [`aggregation_service.py`](../backend/app/services/aggregation_service.py) (staging_raw_records → staging_consolidated con reglas de prioridad por fuente): la Fase 3 del plan debe generalizar ese mecanismo para que la clave de cruce entre niveles sea configurable como **Tipo+Número de Identificación**, y que el sistema valide integridad referencial (todo afiliado debe tener una empresa reportada en 2-001A; todo "a cargo" debe tener un afiliado reportado en 2-002A) antes de permitir avanzar el reporte en el workflow.

### 3.1 — `2-001A EMPRESAS Y APORTANTES`

Personas jurídicas o naturales afiliadas a la Caja de Compensación Familiar bajo cualquier condición legal.

| Campo | Descripción | Tabla de dominio | Tipo | Long. máx. | Obligatorio |
|---|---|---|---|---|---|
| Tipo de Identificación | Tipo de ID de la persona jurídica/natural | Tabla 4: Tipo Identificación | Numérico | 2 | Sí |
| Número de Identificación | ID sin puntos, comas ni dígito de verificación | — | Alfanumérico | 16 | Sí |
| Nombre | Razón social (Cámara de Comercio) o nombres/apellidos completos | — | Texto | 200 | Sí |
| Código municipio | Domicilio de la persona | Tabla 62: DIVIPOLA DANE | Alfanumérico | 5 | No |
| Dirección | Dirección de correspondencia | — | Alfanumérico | 100 | No |
| Estado de vinculación | Situación respecto a la CCF en el periodo | Tabla 59: Estado Empresa/Aportante | Numérico | 1 | Sí |
| Tipo de Aportante | — | Tabla 72: Tipo de Aportante | Numérico | 1 | No |
| Tipo de sector | Sector de la empresa | Tabla 1: Tipo de Sector | Numérico | 1 | Sí |
| Actividad económica principal | Código CIIU vigente a nivel de clase (`0000` si pensionado/facultativo/independiente sin dato) | Tabla 2: CIIU vigente | Alfanumérico | 4 | Sí |
| Situación frente a Ley 1429/2010 | Cobijada o no por la ley | Tabla 71: Sí/No | Numérico | 1 | Sí |
| Progresividad Ley 1429/2010 | % de progresividad en pago de parafiscales | Tabla 63: Progresividad | Numérico | 1 | No |
| Situación frente a Ley 590/2000 | Cobijada o no | Tabla 71: Sí/No | Numérico | 1 | Sí |
| Progresividad Ley 590/2000 | % de progresividad | Tabla 63: Progresividad | Numérico | 1 | No |
| Aporte total mensual | Valor total aportado en el periodo, sin intereses de mora ni reintegros | — | Numérico | 18 | Sí |
| Intereses pagados por mora | Cero si no hay mora en el periodo | — | Numérico | 18 | Sí |
| Valor reintegros | Cero si no hay reintegros en el periodo | — | Numérico | 18 | Sí |

### 3.2 — `2-002A AFILIADOS`

Personas afiliadas y desafiliadas con derecho a subsidio en cuota monetaria, a la fecha de corte.

| Campo | Descripción | Tabla de dominio | Tipo | Long. máx. | Obligatorio |
|---|---|---|---|---|---|
| Tipo Identificación Empresa | **FK a 2-001A** — mismo tipo del afiliado si es independiente/no dependiente | Tabla 4 | Numérico | 2 | Sí |
| Número Identificación Empresa | **FK a 2-001A** | — | Alfanumérico | 16 | Sí |
| Tipo Identificación Afiliado | Clave del afiliado | Tabla 4 | Numérico | 2 | Sí |
| Número Identificación Afiliado | Clave del afiliado | — | Alfanumérico | 15 | Sí |
| Primer Nombre / Segundo Nombre | — | — | Texto | 30 | 1er obligatorio |
| Primer Apellido / Segundo Apellido | — | — | Texto | 30 | 1er obligatorio |
| Fecha de Nacimiento | `AAAAMMDD` | — | Texto | 8 | Sí |
| Sexo | — | Tabla 5: Sexo | Numérico | 1 | Sí |
| Orientación Sexual | — | Tabla 105 | Numérico | 1 | No |
| Nivel de escolaridad | — | Tabla 47 | Numérico | 2 | No |
| Código Ocupación | Clasificación CIUO DANE | Tabla 92 | Numérico | 8 | No |
| Factor de Vulnerabilidad | — | Tabla 94 | Numérico | 2 | No |
| Estado Civil | — | Tabla 93 | Numérico | 1 | No |
| Pertenencia Étnica | — | Tabla 86 | Numérico | 1 | No |
| Resguardo / Pueblo indígena | Si aplica pertenencia étnica indígena | Tablas 116 / 117 | Numérico | 5 | Condicional |
| País de residencia | Solo si tipo de beneficiario = 15 (colombiano en el exterior, Tabla 6) | Tabla 91 | — | 3 | Condicional |
| Código municipio domicilio / labor | — | Tabla 62 | Alfanumérico | 5 | No |
| Área geográfica residencia / labor | Urbana/rural | Tabla 64 | Numérico | 1 | No |
| Salario básico | Salario, mesada pensional o IBC del periodo | — | Numérico | 18 | Sí |
| Tipo de afiliado | Tipo de vinculación ante la CCF | Tabla 6 | Numérico | 2 | Sí |
| Categoría | Según rango salarial | Tabla 8 | Numérico | 2 | Sí |
| Beneficiario de cuota monetaria | Si tiene personas a cargo con derecho | Tabla 71: Sí/No | Numérico | 1 | Sí |
| Actividad económica principal | CIIU vigente del empleador (`0000` si no aplica) | Tabla 2 | Alfanumérico | 4 | Sí |

### 3.3 — `2-003A AFILIADOS A CARGO`

Grupo familiar a cargo de los afiliados reportados en `2-002A`, a la fecha de corte.

| Campo | Descripción | Tabla de dominio | Tipo | Long. máx. | Obligatorio |
|---|---|---|---|---|---|
| Tipo/Número Identificación Empresa | **FK a 2-001A** | Tabla 4 | Numérico/Alfanumérico | 2/16 | Sí |
| Tipo/Número Identificación Afiliado | **FK a 2-002A** | Tabla 4 | Numérico/Alfanumérico | 2/15 | Sí |
| Tipo/Número Identificación persona a cargo | Clave de la persona a cargo | Tabla 4 | Numérico/Alfanumérico | 2/15 | Sí |
| Nombres/Apellidos de la persona a cargo | — | — | Texto | 30 c/u | 1er nombre/apellido obligatorio |
| Fecha de nacimiento persona a cargo | `AAAAMMDD` | — | Texto | 8 | Sí |
| Categoría | Rango salarial del afiliado titular | Tabla 8 | Numérico | 2 | Sí |
| Sexo persona a cargo | — | Tabla 5 | Numérico | 1 | Sí |
| Parentesco | Relación con el afiliado titular | Tabla 9 | Numérico | 2 | Sí |
| Código municipio / área geográfica residencia | — | Tablas 62 / 64 | — | 5 / 1 | No |
| Grupo étnico / Resguardo / Pueblo indígena | — | Tablas 86 / 116 / 117 | Numérico | 1/5/5 | Condicional |
| Tipo de afiliado | Del titular | Tabla 6 | Numérico | 2 | Sí |
| Actividad económica principal | Del empleador del titular | Tabla 2 | Alfanumérico | 4 | Sí |
| Sector Primario | — | Tabla 71: Sí/No | Numérico | 1 | Sí |
| Condición de discapacidad | — | Tabla 71: Sí/No | Numérico | 1 | Sí |
| Tipo de cuota monetaria pagada | — | Tabla 7 | Numérico | 2 | Sí |
| Valor de la cuota monetaria pagada | Cero si no tiene derecho | — | Numérico | 18 | Sí |
| Número de cuotas reconocidas | En el periodo reportado | — | Numérico | — | Sí |

## 4. Tablas de referencia citadas por estas 3 estructuras (Capítulo IX)

Tabla 1 (Tipo Sector), Tabla 2 (CIIU vigente), Tabla 4 (Tipo Identificación), Tabla 5 (Sexo), Tabla 6 (Tipo de Afiliado), Tabla 7 (Tipo de Cuota), Tabla 8 (Categoría), Tabla 9 (Parentesco), Tabla 47 (Nivel de Escolaridad), Tabla 59 (Estado Empresa y/o Aportante), Tabla 62 (DIVIPOLA DANE), Tabla 63 (Progresividad), Tabla 64 (Área Geográfica), Tabla 71 (Sí/No), Tabla 72 (Tipo de Aportante), Tabla 86 (Pertenencia Étnica), Tabla 91 (Países), Tabla 92 (Ocupaciones CIUO), Tabla 93 (Estado Civil), Tabla 94 (Factor de Vulnerabilidad), Tabla 105 (Orientación Sexual), Tabla 116 (Resguardos), Tabla 117 (Pueblos Indígenas).

Estas tablas de dominio son un candidato natural para vivir en `MasterHomologation` (ya existe en el modelo de datos) — cada tabla de referencia es un mapeo código→descripción que el sistema ya sabe representar.

## 5. Siguiente paso sugerido (Fase 1)

1. Crear un modelo de "estructura regulatoria" (`RegulatoryReportSpec` o extender `TemplateReport.schema_json`) que represente cada fila de las tablas de arriba (campo, tabla de dominio, tipo, longitud, obligatoriedad) de forma que `xml_builder_service.py` pueda generar y validar el XML a partir de esos datos en vez de la estructura genérica actual.
2. Cargar las tablas de dominio citadas (4, 5, 6, 7, 8, 9, 59, 62, 63, 64, 71, 72, 86, 91, 92, 93, 94, 105, 116, 117, 1, 2, 47) en `MasterHomologation`.
3. Repetir esta misma extracción estructurada para el resto del Capítulo II y, según prioridad de negocio, los Capítulos III–VIII — se recomienda hacerlo estructura por estructura conforme se vayan necesitando para no invertir tiempo en reportes que no estén en el alcance inmediato.
