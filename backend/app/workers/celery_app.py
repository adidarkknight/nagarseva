"""Celery application and Beat schedule configuration for background civic automation."""

from __future__ import annotations

import ssl

from celery import Celery

from app.core.config import settings


def _celery_ssl_options(url: str) -> dict[str, object] | None:
    if url.strip().lower().startswith("rediss://"):
        return {"ssl_cert_reqs": ssl.CERT_REQUIRED}
    return None


broker_url = settings.CELERY_BROKER_URL or settings.normalized_redis_url
result_backend = settings.CELERY_RESULT_BACKEND or broker_url

celery_app = Celery(
    "nagarseva",
    broker=broker_url,
    backend=result_backend,
    include=["app.workers.sla_tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="Asia/Kolkata",
    enable_utc=True,
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "sla-escalation-sweep-every-5-minutes": {
            "task": "app.workers.sla_tasks.run_sla_sweep_task",
            "schedule": 300.0,
        },
        "auto-resolve-unconfirmed-every-15-minutes": {
            "task": "app.workers.sla_tasks.run_auto_resolve_task",
            "schedule": 900.0,
        },
    },
)

broker_ssl = _celery_ssl_options(broker_url)
if broker_ssl:
    celery_app.conf.broker_use_ssl = broker_ssl
backend_ssl = _celery_ssl_options(result_backend)
if backend_ssl:
    celery_app.conf.redis_backend_use_ssl = backend_ssl
