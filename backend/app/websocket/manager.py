"""WebSocket fan-out. The pipeline runs in a worker thread, so publishing is thread-safe."""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .. import database
from ..api.deps import user_from_token

logger = logging.getLogger(__name__)


def _json_default(o):
    if isinstance(o, datetime):
        return (o if o.tzinfo else o.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).isoformat()
    if hasattr(o, "item"):  # numpy scalar
        return o.item()
    raise TypeError(f"not serialisable: {type(o)}")


def dumps(msg: dict) -> str:
    return json.dumps(msg, default=_json_default, separators=(",", ":"))


class ConnectionManager:
    QUEUE_SIZE = 500

    def __init__(self) -> None:
        self._clients: dict["asyncio.Queue[str]", int | None] = {}
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    @property
    def client_count(self) -> int:
        return len(self._clients)

    def register(self, user_id: int | None = None) -> "asyncio.Queue[str]":
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=self.QUEUE_SIZE)
        self._clients[q] = user_id
        return q

    def unregister(self, q: "asyncio.Queue[str]") -> None:
        self._clients.pop(q, None)

    def _fanout(self, payload: str, target_user: int | None) -> None:
        for q, uid in list(self._clients.items()):
            if target_user is not None and uid != target_user:
                continue
            try:
                q.put_nowait(payload)
            except asyncio.QueueFull:  # slow client: drop its oldest message, keep the stream live
                try:
                    q.get_nowait()
                    q.put_nowait(payload)
                except (asyncio.QueueEmpty, asyncio.QueueFull):
                    pass

    def _send(self, msg: dict, target_user: int | None) -> None:
        if not self._clients or self._loop is None or self._loop.is_closed():
            return
        try:
            payload = dumps(msg)
        except TypeError:
            logger.exception("Unserialisable websocket message")
            return
        self._loop.call_soon_threadsafe(self._fanout, payload, target_user)

    def publish(self, msg: dict) -> None:
        """Broadcast to every connected client. Callable from any thread."""
        self._send(msg, None)

    def publish_to_user(self, user_id: int, msg: dict) -> None:
        """Deliver only to the given user's connections (e.g. a personal assignment notification)."""
        self._send(msg, user_id)


manager = ConnectionManager()
router = APIRouter()


@router.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    """Protocol: client connects, sends {"type":"auth","token":"<JWT>"} within 10 s; the server then
    streams events (reading / prediction / alert / alert_update / simulator)."""
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_json(), timeout=10)
    except (asyncio.TimeoutError, WebSocketDisconnect, ValueError):
        await ws.close(code=4401)
        return
    with database.SessionLocal() as db:
        user = user_from_token(db, first.get("token") if isinstance(first, dict) and first.get("type") == "auth" else None)
        uid = user.user_id if user else None
    if uid is None:
        await ws.close(code=4401)
        return

    q = manager.register(uid)
    await ws.send_text(dumps({"type": "hello", "server_time": datetime.now(timezone.utc)}))

    async def sender():
        while True:
            await ws.send_text(await q.get())

    send_task = asyncio.create_task(sender())
    try:
        while True:
            msg = await ws.receive_text()  # keep-alive pings from the client
            if msg == "ping":
                await ws.send_text(dumps({"type": "pong", "server_time": datetime.now(timezone.utc)}))
    except WebSocketDisconnect:
        pass
    except Exception:  # noqa: BLE001
        logger.debug("websocket closed", exc_info=True)
    finally:
        send_task.cancel()
        manager.unregister(q)
