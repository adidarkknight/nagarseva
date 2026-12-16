"""Celery periodic tasks for SLA monitoring and automatic multi-tier escalations."""

from __future__ import annotations

import asyncio

from app.db.session import dispose_engine, get_session_factory
from app.services.sla import run_sla_escalation_sweep
from app.workers.celery_app import celery_app


async def _execute_sweep_async() -> dict[str, int]:
    sf = get_session_factory()
    try:
        async with sf() as db:
            res = await run_sla_escalation_sweep(db, triggered_by="celery_beat")
            return {
                "checked_count": res.checked_count,
                "reminders_sent": res.reminders_sent,
                "escalations_triggered": res.escalations_triggered,
            }
    finally:
        await dispose_engine()


@celery_app.task(name="app.workers.sla_tasks.run_sla_sweep_task")
def run_sla_sweep_task() -> dict[str, int]:
    """Execute one idempotent SLA 50/100/150/200% escalation sweep across open tickets."""
    return asyncio.run(_execute_sweep_async())
