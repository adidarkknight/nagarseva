"""WebSocket endpoints for real-time ticket & operational status feeds."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.core.ws_manager import ticket_ws_manager
from app.db.models import Complaint
from app.db.session import get_session_factory

ws_router = APIRouter(tags=["websocket"])


async def _lookup_complaint_snapshot(ticket_or_id: str) -> dict[str, object] | None:
    raw = ticket_or_id.strip()
    comp_uuid: uuid.UUID | None = None
    try:
        comp_uuid = uuid.UUID(raw)
    except ValueError:
        comp_uuid = None

    sf = get_session_factory()
    async with sf() as db:
        if comp_uuid is not None:
            comp = await db.scalar(
                select(Complaint).where(Complaint.id == comp_uuid, Complaint.deleted_at.is_(None))
            )
        else:
            comp = await db.scalar(
                select(Complaint).where(
                    Complaint.ticket_id == raw.upper(), Complaint.deleted_at.is_(None)
                )
            )
        if comp is None:
            return None
        return {
            "complaint_id": str(comp.id),
            "ticket_id": comp.ticket_id,
            "status": comp.status,
            "priority_score": round(comp.priority_score, 2),
            "priority_band": comp.priority_band,
            "supporter_count": comp.supporter_count,
            "delay_reason": comp.delay_reason,
            "sla_due_at": comp.sla_due_at.isoformat() if comp.sla_due_at else None,
        }


@ws_router.websocket("/ws/ticket/{ticket_or_id}")
async def ticket_status_ws(websocket: WebSocket, ticket_or_id: str) -> None:
    """Subscribe to real-time status/priority/note updates for a complaint UUID or ticket ID."""
    snapshot = await _lookup_complaint_snapshot(ticket_or_id)
    if snapshot is None:
        await websocket.close(code=4404)
        return

    room_id = str(snapshot["complaint_id"])
    await ticket_ws_manager.connect(room_id, websocket)
    try:
        await websocket.send_json({"event": "connected", **snapshot})
        while True:
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                await websocket.send_json({"event": "pong", "complaint_id": room_id})
    except WebSocketDisconnect:
        pass
    finally:
        await ticket_ws_manager.disconnect(room_id, websocket)
