# VisionSuper

Motor de captura, gobernanza y generación de reportes regulados para la **Superintendencia del Subsidio Familiar (SSF)** — Circular SSF (ver `CIRCULAR SSF.pdf` en la raíz, texto extraído en [docs/circular_ssf_texto_completo.txt](docs/circular_ssf_texto_completo.txt)).

Este documento existe para que el estado del proyecto sea legible de un vistazo: qué existe, qué es real y qué está simulado, y dónde vive cada pieza. Ver también el análisis y plan de mejora completo en [docs/analisis_y_plan_de_mejora.md](docs/analisis_y_plan_de_mejora.md).

## Stack

- **Backend**: FastAPI (async) + SQLAlchemy 2.0 + PostgreSQL + DuckDB (motor analítico embebido para ETL) + Redis/Celery (jobs y scheduler). Migraciones con Alembic.
- **Frontend**: Next.js 14 (App Router) + React 18 + TypeScript + AG Grid + Tailwind.
- **Infra**: `docker-compose.yml` levanta Postgres, Redis, backend, celery_worker, celery_beat y frontend.

## Cómo correr el proyecto

```bash
docker-compose up --build
```

Backend en `http://localhost:8000`, frontend en `http://localhost:3000`. Variables de entorno en `backend/.env` (ver `.env.example` para la plantilla; **`.env` nunca se versiona**).

## Mapa de módulos → objetivo de negocio

| Módulo de negocio | Backend | Frontend | Estado |
|---|---|---|---|
| Conexión a fuentes de datos externas | [`connector_service.py`](backend/app/services/connector_service.py) — Postgres, Supabase, MySQL, SQL Server, Informix, REST, CSV/Sheets, Salesforce | `dashboard/connections`, `dashboard/sources`, `components/connector-ui.tsx` | Funcional |
| Ingesta manual/en línea (Excel, grilla web, BD externa) | [`ingestion_service.py`](backend/app/services/ingestion_service.py) | `dashboard/ingestion/{excel,external-db,web-grid}` | Funcional |
| Motor ETL (compila DAG a SQL sobre DuckDB) | [`etl_engine.py`](backend/app/services/etl_engine.py), [`duckdb_service.py`](backend/app/services/duckdb_service.py) — nodos `source`, `join`, `filter`, `function`, `output`, con dead-letter queue por nodo | `dashboard/data-assistant` (**stub — redirige a Conexiones, sin lienzo visual**) | Backend funcional, **frontend pendiente (Fase 2 del plan)** |
| Consolidación multi-fuente con reglas de prioridad (empresas/aportantes/afiliados) | [`aggregation_service.py`](backend/app/services/aggregation_service.py) — `staging_raw_records` → `staging_consolidated`, resolución de conflictos por `text_priority_rules` | `dashboard/consolidation` | Mecanismo base funcional, **falta experiencia guiada y enlace a reglas de la circular (Fase 3)** |
| Cuadre contable | [`accounting_reconciliation_service.py`](backend/app/services/accounting_reconciliation_service.py) | — | Funcional |
| Generación de XML oficial | [`xml_builder_service.py`](backend/app/services/xml_builder_service.py) — `<ReporteSuperIntendencia>`, nombre de archivo oficial por caja/periodo/año | `dashboard/reports`, `dashboard/wizard` | Genera XML genérico de ejemplo (`CCF023`); **falta mapeo real contra el layout de la Circular SSF (Fase 1)** |
| Exportación Excel/XML | `openpyxl`/`pandas`, [`report_repository_service.py`](backend/app/services/report_repository_service.py), `export_and_workflow.py` | `dashboard/reports` | Presente, pendiente de validar contra layout real |
| Histórico de reportes generados | Modelos `GeneratedReportRepository`, `ReportHeader`/`ReportDetail`/`ReportAuditLog` | `dashboard/reports/[id]`, `components/reports/AuditLog.tsx` | Funcional |
| Workflow de aprobación | [`workflow_engine.py`](backend/app/services/workflow_engine.py) — `BORRADOR → EN_REVISION → APROBADO_LIDER → FIRMADO_DIRECTOR → REPORTADO` (o `DEVUELTO`), configurable por `WorkflowDefinition.steps_config` | `dashboard/workflow` | Funcional |
| Roles y usuarios (RBAC) | Modelos `Role` (permissions/module_permissions), `User`; JWT + bcrypt | `dashboard/admin`, `dashboard/settings` | Funcional |
| Firma digital regulatoria | [`pki_signer_service.py`](backend/app/services/pki_signer_service.py), [`gse_client.py`](backend/app/services/gse_client.py) (proveedor cloud GSE, estándar CSC v2) | `components/signing/SigningPanel.tsx` | **Simulado (mock)** — certificados/timestamps hardcodeados |
| Notificaciones | [`notification_service.py`](backend/app/services/notification_service.py) | — | Funcional |

## Documentación fuente de verdad

- **Circular SSF**: `CIRCULAR SSF.pdf` (raíz del proyecto, "Anexo Técnico de la Circular Externa 2025-00008" de la Superintendencia del Subsidio Familiar, 322 páginas). Texto completo extraído en [docs/circular_ssf_texto_completo.txt](docs/circular_ssf_texto_completo.txt).
- **Catálogo de la circular**: [docs/catalogo_circular_ssf.md](docs/catalogo_circular_ssf.md) — índice de los 9 capítulos y más de 150 estructuras de reporte, con el detalle campo a campo de la cadena `2-001A Empresas y Aportantes → 2-002A Afiliados → 2-003A Afiliados a Cargo` (el caso especial de ingesta multi-fuente con cruces).
- **Análisis y plan de mejora**: [docs/analisis_y_plan_de_mejora.md](docs/analisis_y_plan_de_mejora.md).

## Notas de estado (para no perder el foco)

- El proyecto **no tenía control de versiones ni documentación** hasta este commit inicial — cualquier decisión de negocio que no esté en este README o en `docs/` solo vive en la cabeza del equipo; hay que ir trasladándola aquí.
- Hay datos de ejemplo/hardcodeados en varias pantallas del frontend (wizard, reports) — no asumir que son datos reales.
- No hay pruebas automatizadas todavía (ver Fase 6 del plan de mejora).
