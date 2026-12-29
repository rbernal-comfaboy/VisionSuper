from celery import Celery
from celery.schedules import crontab

from app.core.config import settings

celery_app = Celery(
    "visionsuper",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    # `autodiscover_tasks(["app.services"])` esperaba un submodulo llamado exactamente
    # "app.services.tasks", que no existe -- por eso ninguna tarea quedaba registrada nunca
    # (ni siquiera las que ya existian). Se listan aqui explicitamente los modulos reales.
    include=[
        "app.core.celery_tasks",
        "app.services.scheduler_tasks",
        "app.services.ssf_catalog_sync_service",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=30 * 60,
    task_soft_time_limit=25 * 60,
    worker_prefetch_multiplier=1,
    worker_max_tasks_per_child=1000,
)

celery_app.conf.beat_schedule = {
    "check-scheduled-ingestions": {
        "task": "check_scheduled_ingestions",
        "schedule": 60.0,
    },
    "check-connection-health": {
        "task": "monitor_connection_health",
        "schedule": 600.0,
    },
    "alert-circular-deadlines": {
        "task": "alert_circular_deadlines",
        "schedule": crontab(hour=7, minute=30),
    },
    "remind-stalled-reports": {
        "task": "remind_stalled_reports",
        "schedule": crontab(hour=8, minute=0),
    },
    # sync-ssf-dimension-catalog (SQL Server EstadisticasSSF) se retiro: el catalogo de
    # dominio ahora se carga directamente desde el texto de la Circular SSF (mas completo y
    # verificado que lo que habia en SQL Server). La tarea sigue existiendo por si se necesita
    # mas adelante, pero ya no corre automaticamente.
}
