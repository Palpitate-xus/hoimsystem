"""Ephemeral FastAPI server for local integration tests. No existing database or network service is used."""

import os
import secrets
import socket
import sys
import tempfile
import threading
import time
from contextlib import chdir, contextmanager
from pathlib import Path

import uvicorn

BACKEND = Path(__file__).resolve().parents[1] / "fastapi_be"


def with_frontend(app, directory: Path):
    """Serve a prebuilt SPA alongside the API for same-origin browser checks."""
    from fastapi.staticfiles import StaticFiles

    assets = StaticFiles(directory=directory, html=True)

    async def serve(scope, receive, send):
        if scope["type"] == "lifespan" or scope.get("path", "").startswith("/api/"):
            await app(scope, receive, send)
        else:
            await assets(scope, receive, send)

    return serve


@contextmanager
def isolated_his(*, frontend: Path | None = None):
    """Use once per test process. The backend binds settings and database at import time."""
    with socket.socket() as sock, tempfile.TemporaryDirectory() as temp, chdir(temp):
        sock.bind(("127.0.0.1", 0))
        base = f"http://127.0.0.1:{sock.getsockname()[1]}"
        os.environ.update(
            DATABASE_URL=f"sqlite:///{temp}/check.db",
            ENVIRONMENT="development",
            ALLOWED_ORIGINS=base,
            SECRET_KEY=secrets.token_urlsafe(38),
            SCHEDULER_ENABLED="false",
            AUTO_CREATE_SCHEMA="false",
            REDIS_URL="",
            LIS_OUTBOUND_URL="",
            PACS_OUTBOUND_URL="",
            PAYMENT_OUTBOUND_URL="",
            MEDICAL_INSURANCE_OUTBOUND_URL="",
        )
        sys.path.insert(0, str(BACKEND))
        from app.main import app
        from app.database import engine
        from app.db_migrate import migrate

        if str(engine.url) != os.environ["DATABASE_URL"]:
            raise RuntimeError("expected an isolated SQLite database")
        if migrate() != "bootstrapped":
            raise RuntimeError("expected a fresh migrated test database")
        application = with_frontend(app, frontend) if frontend else app
        server = uvicorn.Server(
            uvicorn.Config(
                application, log_level="warning", timeout_graceful_shutdown=2
            )
        )
        thread = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                if not thread.is_alive():
                    raise RuntimeError("server failed")
                time.sleep(0.1)
            if not server.started:
                raise RuntimeError("server startup timeout")
            yield base + "/api", temp
        finally:
            server.should_exit = True
            thread.join(7)
            engine.dispose()
