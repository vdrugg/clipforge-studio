from __future__ import annotations

import asyncio
import json
import traceback
import uuid
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable

from fastapi import WebSocket

from app.db.database import execute, fetch_all, fetch_one


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class JobContext:
    def __init__(self, manager: "JobManager", job_id: str) -> None:
        self._manager = manager
        self.job_id = job_id
        self._cancel_event = asyncio.Event()

    @property
    def cancelled(self) -> bool:
        return self._cancel_event.is_set()

    def cancel(self) -> None:
        self._cancel_event.set()

    async def update(
        self,
        progress: float | None = None,
        message: str | None = None,
        log_line: str | None = None,
    ) -> None:
        await self._manager._update_job(
            self.job_id,
            progress=progress,
            message=message,
            log_line=log_line,
        )


class JobManager:
    def __init__(self) -> None:
        self._tasks: dict[str, asyncio.Task] = {}
        self._contexts: dict[str, JobContext] = {}
        self._subscribers: set[WebSocket] = set()

    async def connect_ws(self, ws: WebSocket) -> None:
        await ws.accept()
        self._subscribers.add(ws)
        jobs = await self.list_jobs(limit=40)
        await ws.send_json({"type": "snapshot", "jobs": jobs})

    def disconnect_ws(self, ws: WebSocket) -> None:
        self._subscribers.discard(ws)

    async def _broadcast(self, payload: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for ws in list(self._subscribers):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self._subscribers.discard(ws)

    async def list_jobs(self, limit: int = 40) -> list[dict]:
        rows = await fetch_all(
            "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", (limit,)
        )
        for r in rows:
            try:
                r["result"] = json.loads(r.get("result_json") or "{}")
            except Exception:
                r["result"] = {}
        return rows

    async def get_job(self, job_id: str) -> dict | None:
        row = await fetch_one("SELECT * FROM jobs WHERE id = ?", (job_id,))
        if row:
            try:
                row["result"] = json.loads(row.get("result_json") or "{}")
            except Exception:
                row["result"] = {}
        return row

    async def _update_job(
        self,
        job_id: str,
        *,
        status: str | None = None,
        progress: float | None = None,
        message: str | None = None,
        log_line: str | None = None,
        result: dict | None = None,
        error: str | None = None,
    ) -> None:
        row = await fetch_one("SELECT * FROM jobs WHERE id = ?", (job_id,))
        if not row:
            return
        new_status = status if status is not None else row["status"]
        new_progress = (
            max(0.0, min(100.0, float(progress)))
            if progress is not None
            else row["progress"]
        )
        new_message = message if message is not None else row["message"]
        new_logs = row["logs"] or ""
        if log_line:
            new_logs = (new_logs + "\n" + log_line).strip()[-16000:]
        new_result_json = (
            json.dumps(result, ensure_ascii=False)
            if result is not None
            else row["result_json"]
        )
        new_error = error if error is not None else row["error"]
        now = utc_now()

        await execute(
            """
            UPDATE jobs
            SET status = ?, progress = ?, message = ?, logs = ?,
                result_json = ?, error = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                new_status,
                new_progress,
                new_message,
                new_logs,
                new_result_json,
                new_error,
                now,
                job_id,
            ),
        )
        updated = await self.get_job(job_id)
        if updated:
            await self._broadcast({"type": "job_update", "job": updated})

    async def enqueue(
        self,
        kind: str,
        title: str,
        worker: Callable[[JobContext], Awaitable[dict[str, Any]]],
    ) -> dict:
        job_id = uuid.uuid4().hex[:12]
        now = utc_now()
        await execute(
            """
            INSERT INTO jobs (id, kind, title, status, progress, message, logs, result_json, error, created_at, updated_at)
            VALUES (?, ?, ?, 'queued', 0.0, 'В очереди', '', '{}', '', ?, ?)
            """,
            (job_id, kind, title, now, now),
        )
        ctx = JobContext(self, job_id)
        self._contexts[job_id] = ctx

        async def _runner() -> None:
            try:
                await self._update_job(
                    job_id, status="running", progress=2.0, message="Запуск задачи..."
                )
                result = await worker(ctx)
                if ctx.cancelled:
                    await self._update_job(
                        job_id, status="cancelled", message="Отменено пользователем"
                    )
                else:
                    await self._update_job(
                        job_id,
                        status="completed",
                        progress=100.0,
                        message="Готово",
                        result=result or {},
                    )
            except asyncio.CancelledError:
                await self._update_job(
                    job_id, status="cancelled", message="Отменено пользователем"
                )
            except Exception as exc:
                tb = traceback.format_exc()
                await self._update_job(
                    job_id,
                    status="failed",
                    message=f"Ошибка: {exc}",
                    error=str(exc),
                    log_line=tb[-4000:],
                )
            finally:
                self._tasks.pop(job_id, None)
                self._contexts.pop(job_id, None)

        task = asyncio.create_task(_runner())
        self._tasks[job_id] = task
        job = await self.get_job(job_id)
        if job:
            await self._broadcast({"type": "job_update", "job": job})
        return job or {"id": job_id}

    async def cancel_job(self, job_id: str) -> bool:
        ctx = self._contexts.get(job_id)
        task = self._tasks.get(job_id)
        if ctx:
            ctx.cancel()
        if task and not task.done():
            task.cancel()
            return True
        return False


job_manager = JobManager()
