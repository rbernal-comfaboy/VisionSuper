# VisionSuper — Análisis del proyecto y plan de mejora (Circular SSF 08)

## Contexto

El usuario siente que perdió el foco del proyecto y pidió un análisis completo más un plan de mejora. La petición original describía, punto por punto, una plataforma que: conecta múltiples fuentes de datos (incluyendo fuentes manuales en línea), tiene un módulo ETL visual tipo Make, genera y mapea reportes XML según la Circular 08 (confirmada como **Circular SSF — Superintendencia del Subsidio Familiar**, PDF ya ubicado en `CIRCULAR SSF.pdf` en la raíz del proyecto), permite exportar a Excel y XML, guarda histórico, tiene workflow de aprobación con roles, y maneja casos especiales de ingesta multi-fuente con cruces de información (reportes de empresas/aportantes/afiliados/afiliados a cargo).

La exploración del código confirmó algo clave: **esto no es un proyecto nuevo por construir — es un proyecto ya construido en un ~70-80% que el usuario no tiene mapeado**. Esa falta de mapa (cero documentación, sin control de versiones) es probablemente la causa raíz de "no estoy bien enfocado": no hay forma de ver de un vistazo qué ya existe, qué es real y qué es simulado, y qué falta. El resultado que pidió el usuario para este plan es **solo el análisis y la hoja de ruta** (no ejecutar código todavía).

## 1. Análisis del estado actual

### Stack y estructura
- **Backend**: FastAPI (async) + SQLAlchemy 2.0 + PostgreSQL + DuckDB (motor analítico embebido para ETL) + Redis/Celery (jobs, scheduler). Alembic con 11 migraciones aplicadas.
- **Frontend**: Next.js 14 (App Router) + React 18 + TypeScript + AG Grid (captura tipo hoja de cálculo) + Tailwind.
- **Infra**: `docker-compose.yml` orquesta Postgres, Redis, backend, celery_worker, celery_beat, frontend. Hay evidencia de que la app se ha corrido de verdad (DuckDB con 2.1MB de datos, celerybeat-schedule vivo).
- **Sin git.** Sin README ni ningún archivo de documentación. Sin tests visibles.

### Qué ya existe y funciona (mapeado a lo que pediste)

| Lo que pediste | Dónde ya existe | Estado |
|---|---|---|
| Conexión a distintas fuentes de datos | [connector_service.py](backend/app/services/connector_service.py) — Postgres, Supabase, MySQL, SQL Server, Informix, REST, CSV/Sheets, Salesforce | Funcional |
| Fuentes de datos manuales/en línea ("combaba") | `dashboard/ingestion/{excel,external-db,web-grid}`, AG Grid como grilla de captura | Funcional |
| Módulo ETL | `etl_engine.py` — compila un DAG (`source`, `join`, `filter`, `function`, `output`) a SQL sobre DuckDB, con tabla de errores (DLQ) por nodo. Modelos `EtlPipeline`/`EtlPipelineVersion` (versionado) | Funcional en backend |
| **Diagrama visual tipo Make** | `dashboard/data-assistant/page.tsx` | **No existe** — es un stub de 16 líneas que solo redirige a "Conexiones". No hay librería de diagramación (React Flow, etc.) instalada en el frontend |
| Cargar XML de la circular y mapearlo | `xml_builder_service.py` genera `<ReporteSuperIntendencia codigoReporte cajaCompensacion periodo anio>` con nombre de archivo oficial | Genera XML genérico con datos de ejemplo (`CCF023`); **no hay mapeo real contra el layout/reglas de la Circular SSF 08** ni validación XSD |
| Descarga en Excel y XML | `openpyxl`/`pandas` en requirements, `report_repository_service.py`, `export_and_workflow.py` | Presente, pendiente de verificar contra el layout real de la circular |
| Histórico de reportes generados | `GeneratedReportRepository` (XML pre/post firma, hashes, totales de control) + `ReportHeader`/`ReportDetail`/`ReportAuditLog` (línea a línea, con auditoría) | Funcional y bien modelado |
| Workflow de aprobación con roles | `workflow_engine.py`: `BORRADOR → EN_REVISION → APROBADO_LIDER → FIRMADO_DIRECTOR → REPORTADO` (o `DEVUELTO`), transiciones controladas por rol, configurable vía `WorkflowDefinition.steps_config` | Funcional |
| Roles y usuarios | `Role` (permissions + module_permissions JSONB) + `User`, JWT, bcrypt | Funcional (RBAC clásico) |
| **Caso especial: reporte de empresas/aportantes/afiliados armado desde varias fuentes manuales que se cruzan** | `staging_raw_records → staging_consolidated` vía [aggregation_service.py](backend/app/services/aggregation_service.py): agrupa por claves, suma columnas numéricas, y **resuelve conflictos de texto entre fuentes por reglas de prioridad** (`text_priority_rules`, ej. qué fuente manda si dos fuentes traen el mismo campo) | **Ya existe el mecanismo base** — es justo el patrón que describiste, pero no está expuesto como una experiencia guiada ni conectado a reglas explícitas de la circular |
| Cuadre contable | [accounting_reconciliation_service.py](backend/app/services/accounting_reconciliation_service.py) — compara total del XML vs. contabilidad, calcula delta | Funcional |
| Firma digital regulatoria | `pki_signer_service.py` + `gse_client.py` (cliente para proveedor cloud "GSE" siguiendo estándar CSC v2) | **Simulado/mock** — certificados y timestamps hardcodeados |

### Riesgos y huecos transversales
1. **Sin control de versiones.** Todo el trabajo construido hasta ahora no tiene respaldo histórico ni forma segura de experimentar. Es el riesgo más alto y más barato de resolver.
2. **Cero documentación.** Nada en el código dice explícitamente "esto implementa la Circular SSF 08"; todo se infiere de nombres de campos (`aporte_total`, `num_afiliados`, `cod_caja`, `CCF023`, `nit`). Esto explica la sensación de estar "no enfocado": no hay un mapa fuente de verdad.
3. **La Circular SSF nunca fue traducida a datos.** El PDF (`CIRCULAR SSF.pdf`, 5.6MB) está en el proyecto pero no hay evidencia de que su catálogo de campos, reglas de validación y layout XML se haya volcado a algo que el sistema pueda usar (tablas, JSON de reglas). Hoy el generador de XML usa una estructura genérica, no la real.
4. **El módulo visual de ETL no existe** — es la brecha más visible frente a lo que pediste ("como Make"). El backend ya sabe compilar un DAG; falta el lienzo de arrastrar y soltar.
5. **Sin pruebas automatizadas.** Para un sistema que alimenta reportes regulatorios firmados, esto es un riesgo de integridad.
6. **Datos de ejemplo hardcodeados** en varias pantallas del frontend (wizard, reports) — hay que diferenciar qué es placeholder de qué es real antes de confiar en el sistema.

## 2. Plan de mejora por fases

Prioridad confirmada contigo: **enfoque + reglas del reporte + editor visual ETL primero; firma digital real puede esperar** (hoy funciona simulada para pruebas).

**Fase 0 — Base y enfoque** (la más barata, la de mayor impacto en "sentirse enfocado")
- Inicializar git y hacer commit inicial para proteger el trabajo ya construido.
- Escribir un README/mapa de arquitectura que conecte cada módulo del código con el objetivo de negocio (la tabla de la sección 1 es el punto de partida).
- Extraer el contenido completo de `CIRCULAR SSF.pdf` (texto + tablas) a un documento de trabajo estructurado: catálogo de reportes, catálogo de campos por reporte, layout XML exacto, reglas de validación, periodicidad. Esto se convierte en la fuente de verdad para todo lo demás.

**Fase 1 — Catálogo regulatorio como datos**
- Modelar el catálogo de la circular (reportes, campos, tipos, reglas de validación, reglas de cruce) en base de datos en vez de hardcodeado — extendiendo `TemplateReport.schema_json` y `MasterHomologation`, o un modelo nuevo de "reglas regulatorias".
- Conectar `xml_builder_service.py` a ese catálogo real (reemplazar el `CCF023` de ejemplo) y añadir validación de esquema (XSD o equivalente programático) antes de permitir pasar a `REPORTADO`.

**Fase 2 — Módulo ETL visual (tipo Make)**
- Reemplazar el stub de `dashboard/data-assistant/page.tsx` por un lienzo real de nodos/conexiones (ej. React Flow), conectado a los modelos ya existentes `EtlPipeline`/`EtlPipelineVersion` y al compilador `etl_engine.py` (que ya soporta `source`, `join`, `filter`, `function`, `output` y muestra errores por nodo vía DLQ).

**Fase 3 — Ingesta multi-fuente y cruces (empresas/aportantes/afiliados/afiliados a cargo)**
- Formalizar el mecanismo ya existente (`staging_raw_records` → `staging_consolidated`, `text_priority_rules`) en una experiencia guiada: por reporte, definir qué fuentes manuales/en línea alimentan qué campos, la clave de cruce (NIT, cédula), prioridad entre fuentes, y el % de completitud antes de permitir avanzar.
- Enlazar esas reglas de cruce con el catálogo regulatorio de la Fase 1 (ej. "afiliados a cargo" debe reconciliar contra "afiliados").

**Fase 4 — Workflow y roles**
- Verificar que los pasos y roles de `workflow_engine.py` correspondan exactamente a lo que exige el proceso real de envío a la SSF.
- Pulir la asignación de roles/permisos (`module_permissions`) desde la UI de administración.

**Fase 5 — Exportación, histórico y firma digital**
- Confirmar que la exportación dual (Excel + XML oficial) sale del `GeneratedReportRepository` con el layout real de la circular, y que el histórico (`ReportHeader/Detail/AuditLog`) es consultable por periodo.
- Decidir cuándo pasar la firma digital (GSE/PKI) de simulada a real — no es prioridad inmediata pero queda mapeada.

**Fase 6 — Calidad**
- Pruebas automatizadas para las piezas críticas: `etl_engine.py`, `xml_builder_service.py`, `workflow_engine.py`, reglas de cruce de la Fase 3.

## Entregable de este plan

Como acordamos, el resultado de esta tarea es **el análisis y esta hoja de ruta** (no se toca código todavía). Al aprobar el plan, se presentará este análisis de forma clara en el chat; la ejecución de cualquier fase (empezando por la Fase 0) queda para cuando tú decidas arrancar.
