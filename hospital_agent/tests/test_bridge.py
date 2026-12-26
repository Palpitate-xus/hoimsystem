"""Exercise the public stdio protocol against a controlled, loopback-only HIS."""

import asyncio
import io
import json
import signal
from contextlib import redirect_stdout
from types import SimpleNamespace
import os
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from mcp import Client, StdioServerParameters

from hoim_agent.digest import counts, monitor, snapshot
from hoim_agent.gateway import Rejected, Settings, api_base, audit
from hoim_agent.server import DESCRIPTIONS, REQUIREMENTS
from hoim_agent.worklists import WORKLISTS


CASE = {"patient_id": 42, "admission_id": "A1"}
SUMMARY = {"patient_id": 42, "encounter_ref": "A1"}
DATA = {
    "/medicalRecord/getList": {"uuid": "M1", "registration_uuid": "R1", "status_text": "草稿"},
    "/admission/getInpatientList": {**CASE, "days": 3},
    "/inpatientOrder/getList": {**CASE, "order_id": "O1", "status_text": "执行中"},
    "/nursingRecord/getList": {**CASE, "record_id": "N1", "pulse": 78},
    "/imaging/order/list": {"imaging_order_id": "I1", "modality": "CT", "status_text": "待报告"},
    "/labResult/getList": {"id": "L1", "audit_status": 0},
    "/pharmacy/dispenseList": {"uuid": "P1", "status": 1},
}
LEAK = "private-information-REDACT"
TOKEN = "test.hidden.credential"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, code: int, body: dict):
        payload = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        if code == 302:
            self.send_header("Location", "/api/unapproved")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.posts.append((self.path, body))
        if self.server.drop_submission:
            self.close_connection = True
            return
        self.do_GET()

    def do_GET(self):
        state = self.server
        url = urlsplit(self.path)
        path = url.path.removeprefix("/api")
        state.calls.append((path, parse_qs(url.query), self.headers.get("x-request-id")))
        if not url.path.startswith("/api/") or self.headers.get("accesstoken") != TOKEN:
            return self.respond(401, {"detail": LEAK})
        if path == "/access/me":
            if state.denied:
                return self.respond(state.denied, {"detail": LEAK})
            return self.respond(
                200,
                {
                    "code": 200,
                    "data": {
                        "permission_codes": sorted(state.codes),
                        "version": state.version,
                        "data_scope": "existing",
                    },
                },
            )
        if state.error:
            return self.respond(state.error, {"code": state.error, "msg": LEAK})
        if path in DATA:
            row = {
                "patient_name": LEAK,
                "note": LEAK,
                "symptom": LEAK,
                "viewer_url": LEAK,
                "patient_identity": LEAK,
                "patient_id": 42,
                **DATA[path],
                **state.override,
            }
            return self.respond(200, {"code": 200, "data": [row], "total": state.totals.get(path, 1)})
        if path == "/ai/features":
            data = [
                {
                    "key": "patient_summary",
                    "provider_configured": True,
                    "validation_status": state.validation,
                    "enabled": True,
                }
            ]
        elif path == "/ai/encounters":
            data = [SUMMARY]
        elif path in ("/ai/runs", "/ai/runs/AIRUN"):
            data = {
                **SUMMARY,
                "run_id": "AIRUN",
                "feature_key": "patient_summary",
                "preview": 0,
                "status": "queued" if path == "/ai/runs" else "succeeded",
                "context_metadata": LEAK,
                "result": {"summary": "合成草稿", "sections": [LEAK], "warnings": [], "missing_data": ["核对资料"]},
                **state.override,
            }
        else:
            return self.respond(404, {"detail": LEAK})
        self.respond(200, {"code": 200, "data": data})


class ConfigurationTests(unittest.TestCase):
    def test_endpoint_validation(self):
        self.assertEqual(api_base("https://his.internal/api/"), "https://his.internal/api")
        self.assertEqual(api_base("http://[::1]:51800/api"), "http://[::1]:51800/api")
        for bad in (
            "http://example.org/api",
            "http://localhost.example.org/api",
            "https://user@his/api",
            "http://localhost:5@remote/api",
            "https://his/api?url=",
            "https://host/api/v2",
            "https://his/api#fragment",
            "file:///api",
        ):
            with self.subTest(url=bad), self.assertRaises(ValueError):
                api_base(bad)

    def test_private_regular_audit_destination_required(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "audit"
            path.write_text("test")
            path.chmod(0o644)
            with self.assertRaises(Rejected):
                audit(path, "trace", "unknown", "started")
            link = Path(directory) / "link"
            link.symlink_to(path)
            with self.assertRaises(Rejected):
                audit(link, "trace", "unknown", "started")
            self.assertEqual(path.read_text(), "test")

    def test_invalid_allowlist_does_not_enable_everything(self):
        with (
            patch.dict(
                os.environ,
                {
                    "HOIM_API_BASE": "http://127.0.0.1/api",
                    "HOIM_ACCESS_TOKEN": TOKEN,
                    "HOIM_AUDIT_FILE": "/example",
                    "HOIM_TOOLS": "unrecognized",
                },
                clear=True,
            ),
            self.assertRaises(ValueError),
        ):
            Settings.load(set(DESCRIPTIONS))


class ProtocolTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.audit = Path(self.temp.name) / "audit.jsonl"
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.http.codes = {f"MCP {name}" for name in DESCRIPTIONS} | set.union(*REQUIREMENTS.values())
        self.http.calls, self.http.posts, self.http.override = [], [], {}
        self.http.drop_submission = False
        self.http.version = "initial"
        self.http.totals = {}
        self.http.denied = self.http.error = 0
        self.http.validation = "validated"
        thread = threading.Thread(target=self.http.serve_forever, kwargs={"poll_interval": 0.025}, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 5)
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)

    def client(self, **options):
        env = {
            "HOIM_API_BASE": f"http://127.0.0.1:{self.http.server_port}/api",
            "HOIM_ACCESS_TOKEN": TOKEN,
            "HOIM_AUDIT_FILE": str(self.audit),
            **options,
        }
        return Client(
            StdioServerParameters(command=sys.executable, args=["-m", "hoim_agent"], env=env), read_timeout_seconds=30
        )

    async def expect_rejection(self, client, tool, code, **kwargs):
        result = await client.call_tool(tool, kwargs)
        self.assertTrue(result.is_error, result)
        self.assertEqual(json.loads(result.content[0].text)["error"], code)
        self.assertNotIn(LEAK, str(result))

    async def test_watch_suppresses_initial_and_unchanged_totals_and_exits_on_scope_change(self):
        intervals = []

        async def tick(seconds):
            intervals.append(seconds)
            if len(intervals) == 2:
                self.http.totals["/pharmacy/dispenseList"] = 3
            if len(intervals) == 3:
                self.http.version = "narrower-scope"
            if len(intervals) > 3:
                self.fail("continued after a policy change")

        output = io.StringIO()
        async with self.client(HOIM_WATCH="1") as client:
            result = await client.call_tool("list_admissions", {"page_size": 1})
            self.assertEqual(set(result.structured_content), {"request_id", "total"})
            with patch("hoim_agent.digest.asyncio", SimpleNamespace(sleep=tick)), redirect_stdout(output):
                with self.assertRaises(RuntimeError):
                    await monitor(client, 60)
        self.assertEqual(intervals, [60, 60, 60])
        self.assertEqual(
            json.loads(output.getvalue()), {"changes": {"list_pharmacy_queue": {"previous": 1, "current": 3}}}
        )
        self.assertFalse(self.http.posts)
        self.assertIn("permissions_changed", self.audit.read_text())
        self.assertFalse(any(path.startswith(("/inpatientOrder", "/nursingRecord")) for path, _, _ in self.http.calls))

    async def test_watch_stops_on_expired_token(self):
        async with self.client(HOIM_WATCH="1", HOIM_TOOLS="list_admissions") as client:
            self.assertEqual(await counts(client), {"list_admissions": 1})
            self.http.denied = 401
            with self.assertRaises(RuntimeError):
                await counts(client)
        self.assertIn("login_required", self.audit.read_text())

    async def test_watch_cli_reaps_child_when_stopped(self):
        process = await asyncio.create_subprocess_exec(
            sys.executable,
            "-m",
            "hoim_agent.digest",
            "--watch",
            "30",
            env={
                "HOIM_API_BASE": f"http://127.0.0.1:{self.http.server_port}/api",
                "HOIM_ACCESS_TOKEN": TOKEN,
                "HOIM_AUDIT_FILE": str(self.audit),
                "HOIM_TOOLS": "list_admissions",
            },
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            async with asyncio.timeout(40):
                while not self.audit.exists() or self.audit.read_text().count('"outcome": "ok"') < 3:
                    if process.returncode is not None:
                        self.fail("watch stopped unexpectedly")
                    await asyncio.sleep(0.1)
            children = Path(f"/proc/{process.pid}/task/{process.pid}/children").read_text().split()
            self.assertEqual(len(children), 1)
            process.send_signal(signal.SIGTERM)
            stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=15)
            self.assertEqual((process.returncode, stdout, stderr), (0, b"", b""))
            self.assertFalse(Path("/proc", children[0]).exists())
        finally:
            if process.returncode is None:
                process.kill()
                await process.wait()

    async def test_read_only_discovery_projection_and_digest(self):
        async with self.client() as client:
            tools = (await client.list_tools()).tools
            self.assertEqual({tool.name for tool in tools}, set(WORKLISTS))
            self.assertTrue(all(tool.annotations.read_only_hint for tool in tools))
            for tool in tools:
                self.assertFalse(tool.input_schema["additionalProperties"])
            digest = await snapshot(client)
            self.assertEqual({section["tool"] for section in digest["sections"]}, set(WORKLISTS))
            self.assertEqual(
                {row["references"][0]["ref"] for row in digest["sections"]}, {"M1", "A1", "O1", "N1", "I1", "L1", "P1"}
            )
            self.assertNotIn("patient_id", str(digest))
            self.assertNotIn(LEAK, str(digest))
            result = await client.call_tool("list_imaging_orders", {"page": 2, "page_size": 1})
            self.assertEqual(result.structured_content["items"], [])
            self.assertEqual(result.structured_content["total"], 1)
            result = await client.call_tool("list_nursing_records", CASE)
            self.assertEqual(result.structured_content["items"][0]["pulse"], 78)
            self.assertNotIn(LEAK, str(result))
            self.assertEqual(self.http.calls[-1][1], {"admission_id": ["A1"], "patient_id": ["42"]})
            self.assertFalse(self.http.posts)
        text = self.audit.read_text()
        self.assertNotIn(LEAK, text)
        self.assertNotIn(TOKEN, text)
        self.assertNotIn("A1", text)
        entries = [json.loads(line) for line in text.splitlines()]
        self.assertTrue(all(entry["outcome"] in {"started", "ok"} for entry in entries))
        self.assertEqual({trace for _, _, trace in self.http.calls}, {entry["request_id"] for entry in entries})

    async def test_deny_revoked_invalid_and_redirected_requests(self):
        async with self.client(HOIM_TOOLS="list_admissions,list_nursing_records") as client:
            self.assertEqual(len((await client.list_tools()).tools), 2)
            await self.expect_rejection(client, "list_lab_results", "access_denied")
            await self.expect_rejection(client, "list_admissions", "invalid_parameters", page_size=26)
            await self.expect_rejection(client, "list_admissions", "invalid_parameters", url=LEAK)
            self.http.codes.remove("MCP list_admissions")
            await self.expect_rejection(client, "list_admissions", "access_denied")
            self.http.codes.remove("GET /api/nursingRecord/getList")
            await self.expect_rejection(client, "list_nursing_records", "access_denied", **CASE)
            self.assertTrue(all(path == "/access/me" for path, _, _ in self.http.calls))
            self.http.codes.add("GET /api/nursingRecord/getList")
            self.http.override = {"admission_id": "wrong"}
            await self.expect_rejection(client, "list_nursing_records", "scope_mismatch", **CASE)
            self.http.error = 302
            await self.expect_rejection(client, "list_nursing_records", "upstream_rejected", **CASE)
            self.assertNotIn("/unapproved", [path for path, _, _ in self.http.calls])
            self.http.error = 403
            await self.expect_rejection(client, "list_nursing_records", "access_denied", **CASE)
            self.http.denied = 401
            await self.expect_rejection(client, "list_nursing_records", "login_required", **CASE)
        self.assertNotIn(LEAK, self.audit.read_text())

    async def test_rate_limit_inconsistent_total_and_unavailable_audit(self):
        async with self.client() as client:
            self.http.error = 429
            await self.expect_rejection(client, "list_lab_results", "rate_limited")
            self.http.error = 0
            self.http.totals["/labResult/getList"] = 0
            await self.expect_rejection(client, "list_lab_results", "unexpected_response")
            before = len(self.http.calls)
            self.audit.chmod(0o640)
            await self.expect_rejection(client, "list_lab_results", "audit_unavailable")
            self.assertEqual(len(self.http.calls), before)
        self.assertNotIn(LEAK, self.audit.read_text())

    async def test_summary_lost_acknowledgement_does_not_repeat_submission(self):
        async with self.client(HOIM_SUMMARY_PATIENT_ID="42", HOIM_SUMMARY_ENCOUNTER_REF="A1") as client:
            self.http.drop_submission = True
            await self.expect_rejection(client, "propose_summary", "submission_unknown", **SUMMARY)
            self.http.drop_submission = False
            await self.expect_rejection(client, "propose_summary", "submission_already_attempted", **SUMMARY)
            self.assertEqual(len(self.http.posts), 1)

    async def test_encounter_bound_summary_without_cross_run_access(self):
        async with self.client(HOIM_SUMMARY_PATIENT_ID="42", HOIM_SUMMARY_ENCOUNTER_REF="A1") as client:
            tools = {tool.name: tool for tool in (await client.list_tools()).tools}
            self.assertFalse(tools["propose_summary"].annotations.read_only_hint)
            await self.expect_rejection(client, "propose_summary", "scope_mismatch", **{**SUMMARY, "patient_id": 43})
            await self.expect_rejection(
                client, "propose_summary", "invalid_parameters", **SUMMARY, input={"note": LEAK}
            )
            self.http.validation = "pilot"
            await self.expect_rejection(client, "propose_summary", "feature_unavailable", **SUMMARY)
            self.assertFalse(self.http.posts)
            self.http.validation = "validated"
            result = await client.call_tool("propose_summary", SUMMARY)
            self.assertEqual(result.structured_content["run_id"], "AIRUN")
            self.assertNotIn(LEAK, str(result))
            await self.expect_rejection(client, "propose_summary", "submission_already_attempted", **SUMMARY)
            self.assertEqual(
                self.http.posts,
                [("/api/ai/runs", {**SUMMARY, "feature_key": "patient_summary", "input": {}, "preview": False})],
            )
            await self.expect_rejection(client, "read_summary", "scope_mismatch", **SUMMARY, run_id="unknown")
            receipt = {**SUMMARY, "run_id": "AIRUN"}
            result = await client.call_tool("read_summary", receipt)
            self.assertEqual(result.structured_content["summary"], "合成草稿")
            self.assertTrue(result.structured_content["requires_human_review"])
            self.assertNotIn(LEAK, str(result))
            self.http.override["encounter_ref"] = "wrong"
            await self.expect_rejection(client, "read_summary", "scope_mismatch", **receipt)
            self.http.codes.remove("AI patient_summary")
            await self.expect_rejection(client, "read_summary", "access_denied", **receipt)
