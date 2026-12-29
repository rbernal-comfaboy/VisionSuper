from fastapi import APIRouter

from app.api.v1.endpoints import (
    auth,
    reports,
    homologation,
    ingestion,
    consolidation,
    export_and_workflow,
    column_config,
    wizard,
    signing,
    report_history,
    workflow_mgmt,
    users_mgmt,
    notifications,
    tasks,
    data_assistant,
    regulatory_spec,
    multi_source_ingestion,
    template_reports,
    circular_compliance,
    data_sources,
)

api_router = APIRouter()

api_router.include_router(auth.router)
api_router.include_router(reports.router)
api_router.include_router(homologation.router)
api_router.include_router(ingestion.router)
api_router.include_router(consolidation.router)
api_router.include_router(export_and_workflow.router)
api_router.include_router(column_config.router)
api_router.include_router(wizard.router)
api_router.include_router(signing.router)
api_router.include_router(report_history.router)
api_router.include_router(workflow_mgmt.router)
api_router.include_router(users_mgmt.router)
api_router.include_router(notifications.router)
api_router.include_router(tasks.router)
api_router.include_router(data_assistant.router)
api_router.include_router(data_assistant.router_webhook)
api_router.include_router(regulatory_spec.router)
api_router.include_router(multi_source_ingestion.router)
api_router.include_router(template_reports.router)
api_router.include_router(circular_compliance.router)
api_router.include_router(data_sources.router)


@api_router.get("/status", tags=["Status"])
async def get_status():
    return {"message": "VisionSuper API v1 is operational"}
