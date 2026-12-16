"""In-process WebSocket room manager for real-time ticket and tanker status feeds."""

from __future__ import annotations

import asyncio
from collections import defaultdict
from datetime import UTC, datetime
from typing import Any

from fastapi import WebSocket


class TicketWebSocketManager:
    """Manages active WebSocket subscribers keyed by canonical complaint UUID string."""

    def __init__(self) -> None:
        self._rooms: dict[str, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, room_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._rooms[room_id].add(websocket)

    async def disconnect(self, room_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            conns = self._rooms.get(room_id)
            if conns is not None:
                conns.discard(websocket)
                if not conns:
                    del self._rooms[room_id]

    async def active_count(self, room_id: str) -> int:
        async with self._lock:
            return len(self._rooms.get(room_id, set()))

    async def broadcast(self, room_id: str, event: str, payload: dict[str, Any]) -> None:
        """Broadcast a JSON status event to all subscribers of `room_id`."""
        async with self._lock:
            targets = list(self._rooms.get(room_id, set()))
        if not targets:
            return

        message = {
            "event": event,
            "complaint_id": room_id,
            "timestamp": datetime.now(UTC).isoformat(),
            **payload,
        }
        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        if stale:
            async with self._lock:
                conns = self._rooms.get(room_id)
                if conns is not None:
                    for ws in stale:
                        conns.discard(ws)
                    if not conns:
                        del self._rooms[room_id]


ticket_ws_manager = TicketWebSocketManager()
