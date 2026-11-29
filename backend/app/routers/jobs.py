from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.services.job_manager import job_manager

router = APIRouter(tags=["jobs"])


@router.get("/api/jobs")
async def list_jobs() -> list[dict]:
    return await job_manager.list_jobs(limit=50)


@router.post("/api/jobs/{job_id}/cancel")
async def cancel_job(job_id: str) -> dict:
    ok = await job_manager.cancel_job(job_id)
    return {"ok": ok}


@router.websocket("/ws/jobs")
async def ws_jobs(ws: WebSocket) -> None:
    await job_manager.connect_ws(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        job_manager.disconnect_ws(ws)
    except Exception:
        job_manager.disconnect_ws(ws)
