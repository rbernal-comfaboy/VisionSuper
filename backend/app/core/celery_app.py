from celery import Celery
from celery.schedules import crontab

from app.core.config import settings

celery_app = Celery(
    "visionsuper",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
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

celery_app.autodiscover_tasks(["app.services"])

celery_app.conf.beat_schedule = {
    "check-scheduled-ingestions": {
        "task": "check_scheduled_ingestions",
        "schedule": 60.0,
    },
    "check-connection-health": {
        "task": "monitor_connection_health",
        "schedule": 600.0,
    },
}
