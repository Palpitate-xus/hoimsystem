"""Capture an LF question exactly as submitted by the adverse-event textarea.

Run from fastapi_be with the backend test dependencies installed:
    python -m pytest -c pyproject.toml -q ../vue3-new-ui/e2e/fixtures/rca-evidence/capture_business.py

The shared entry fixtures also cover CRLF questions passed as component props.
A browser normalizes CRLF to LF on user input. The server freezes these bytes
when it creates a task, so this entry needs its own authentic task and parts.
"""

import base64
import gzip
import hashlib
import json
import os
from pathlib import Path

import pytest

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
pytest_plugins = ["tests.conftest"]

from app import database
from app.ai import runtime
from tests.test_ai_rca_evidence_pipeline import (
    claim_http_task,
    provider_service,
    tracked_factory,
)
from tests.test_ai_rca_evidence_pipeline import (
    grant_case as grant_case,
)
from tests.test_ai_rca_evidence_pipeline import (
    pipeline as pipeline,
)
from tests.test_ai_rca_evidence_pipeline import (
    synthetic_host as synthetic_host,
)


@pytest.mark.asyncio
async def test_capture_business(async_client, pipeline, monkeypatch):
    setup = pipeline
    url = setup["engine"].url
    assert url.get_backend_name() == "sqlite" and url.database == ":memory:"
    headers = setup["headers"]
    case_id = setup["prepared"].binding.case_id
    event_id = setup["case"]["event_id"]
    question = "\ufeff明确人工问题\n🧪"
    selection = {"rca_evidence_case_id": case_id, "question": question}
    packet = {"raw_http_responses": []}

    async def fetch(path, *, body=None):
        method = "POST" if body is not None else "GET"
        response = await async_client.request(method, path, headers=headers, json=body)
        assert response.status_code == 200, (path, response.text)
        envelope = response.json()
        assert envelope["code"] == 200
        packet["raw_http_responses"].append({"path": path, "method": method, "raw_utf8": response.text})
        return envelope

    packet["business_directory"] = await fetch("/api/adverseEvent/getList")
    packet["features"] = await fetch("/api/ai/features")
    prefix = "/api/ai/admin/rca-evidence"
    packet["source_options"] = await fetch(f"{prefix}/options")
    packet["case_directory"] = await fetch(f"{prefix}/events/{event_id}/directory/cases?page=1&page_size=20")
    packet["current_case"] = await fetch(f"{prefix}/cases/{case_id}")
    ack = await fetch("/api/ai/runs", body={"feature_key": "incident_rca", "input": selection, "preview": True})
    assert ack["data"]["status"] == "queued"
    run_id = ack["data"]["run_id"]
    queued = await fetch(f"/api/ai/runs/{run_id}")
    claim = claim_http_task(setup["db"], run_id)
    setup["db"].close()
    sessions = []
    monkeypatch.setattr(database, "SessionLocal", tracked_factory(setup["engine"], sessions))
    transport, calls = provider_service("chat", None, sessions)
    await runtime.execute_claimed(*claim, transport=transport)
    assert len(calls) == 1 and not sessions
    detail = await fetch(f"/api/ai/runs/{run_id}")
    assert detail["data"]["status"] == "succeeded"
    assert detail["data"]["rca_evidence_findings"]["input"] == selection
    parts = {name: await fetch(path) for name, path in detail["data"]["parts"].items()}
    assert set(parts) == {"source", "case", "result", "receipt"}
    packet["states"] = {"queued": {"ack": ack, "detail": queued}, "succeeded": {"detail": detail, "parts": parts}}

    raw = json.dumps(packet, ensure_ascii=False, separators=(",", ":")).encode()
    packed = {
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "gzip_base64": base64.b64encode(gzip.compress(raw, mtime=0)).decode(),
    }
    Path(__file__).with_name("business.packed.json").write_text(json.dumps(packed) + "\n", encoding="utf-8")
