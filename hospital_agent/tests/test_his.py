"""Exercise the actual tool handlers against a deterministic mock HTTP transport."""

import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

import httpx
from mcp import types

from hoim_agent.bindings import Bindings
from hoim_agent.catalog import NAMES, OPERATIONS, input_schema, needs_review
from hoim_agent.gateway import Settings
from hoim_agent.his import TOOLS, HisBridge

LIST = "GET /api/admission/getList"
CREATE = "POST /api/admission/create"
DETAIL = "GET /api/admission/detail"
CREATE_BODY = {"patient_id": 1, "doctor_id": 2, "department_id": 3, "ward_id": 4, "bed_id": 5}


class HisTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.requests = []
        self.response = httpx.Response(200, json={"code": 200, "data": {"admission_id": "case-01"}})
        self.client = httpx.AsyncClient(transport=httpx.MockTransport(self.handler))
        self.addAsyncCleanup(self.client.aclose)
        self.version = "1"
        self.configure({LIST, CREATE, DETAIL})

    def configure(self, operations, bindings=None, direct=False, review=True):
        self.grants = sorted(set(operations) | {"MCP " + c for c in operations})
        host = Settings("https://his.test/api", "host-token", self.root / "audit", frozenset(operations))
        self.server = HisBridge(
            host, self.client, bindings or Bindings(), direct=direct, socket=self.root / "operator" if review else None
        )

    def handler(self, request):
        self.assertEqual(request.url.host, "his.test")
        self.assertEqual(request.headers["accesstoken"], "host-token")
        if request.url.path == "/api/access/me":
            return httpx.Response(
                200,
                json={
                    "code": 200,
                    "data": {"permission_codes": self.grants, "version": self.version, "data_scope": "assigned"},
                },
            )
        self.requests.append(request)
        if isinstance(self.response, Exception):
            raise self.response
        return self.response

    async def call(self, name, error=None, **values):
        result = await self.server.call_tool(None, types.CallToolRequestParams(name=name, arguments=values))
        data = json.loads(result.content[0].text)
        self.assertEqual(result.is_error, bool(error), data)
        if error:
            self.assertEqual(data["error"], error)
        return data

    async def prepare(self, operation, **args):
        result = await self.call("his_call", operation=operation, arguments=args)
        self.assertEqual(result["status"], "pending_review")
        return result["review_id"]

    async def confirm(self, key, error=None):
        # Socket authentication and operator decisions are covered separately in test_review and smoke_his.
        self.server.reviews.get(key).approved = True
        return await self.call("his_commit", error, review_id=key)

    async def test_paginated_tool_names_and_schemas(self):
        self.configure(OPERATIONS, direct=True)
        names, cursor = [], None
        while True:
            result = await self.server.list_tools(None, SimpleNamespace(cursor=cursor))
            names.extend(item.name for item in result.tools)
            self.assertLessEqual(len(result.tools), 32)
            cursor = result.next_cursor
            if cursor is None:
                break
        self.assertCountEqual(names, [*TOOLS, *NAMES.values()])
        self.assertFalse(self.requests)

    async def test_readonly_mode_and_permission_intersection(self):
        self.configure({LIST, CREATE, DETAIL}, review=False)
        tools = await self.server.list_tools(None, None)
        self.assertNotIn("his_commit", {tool.name for tool in tools.tools})
        await self.call(NAMES[LIST], "access_denied")
        preview = await self.call("his_call", operation=CREATE, arguments={"body": CREATE_BODY})
        self.assertEqual(preview["status"], "preview_only")
        self.grants.remove(LIST)
        await self.call("his_call", "access_denied", operation=LIST)
        self.grants.remove("MCP " + DETAIL)
        await self.call("his_describe", "access_denied", operation=DETAIL)
        self.assertFalse(self.requests)

    async def test_no_implicit_writes_or_confused_steps(self):
        missing = await self.call(
            "his_call", "invalid_parameters", operation=CREATE, arguments={"body": {"patient_id": 1}}
        )
        self.assertIn("bed_id", missing["validation"]["missing"])
        self.assertEqual(missing["validation"]["field"], "body")
        for args in [{}, {"body": CREATE_BODY, "approved": True}]:
            await self.call("his_call", "invalid_parameters", operation=CREATE, arguments=args)
        await self.call("his_call", "workflow_mismatch", operation=CREATE, workflow="admission", step=1)
        await self.call("his_call", "workflow_mismatch", operation=CREATE, workflow="module:admission", step=3)
        self.assertFalse(self.requests)
        data = await self.call("his_call", operation=LIST, workflow="module:admission", step=1)
        self.assertEqual(data["guidance"]["after_check"][0]["step"], 2)

    async def test_one_approved_write_per_ticket_with_guidance(self):
        pending = await self.call(
            "his_call", operation=CREATE, workflow="admission", step=4, arguments={"body": CREATE_BODY}
        )
        key = pending["review_id"]
        self.assertFalse(self.requests)
        await self.call("his_commit", "approval_required", review_id=key)
        await self.call("his_commit", "invalid_parameters", review_id=key, approved=True)
        data = await self.confirm(key)
        self.assertEqual(data["guidance"]["after_check"][0]["operation"], DETAIL)
        self.assertEqual(json.loads(self.requests[0].content), CREATE_BODY)
        await self.call("his_commit", "review_unavailable", review_id=key)
        self.assertEqual(len(self.requests), 1)
        log = (self.root / "audit").read_text()
        self.assertNotIn("host-token", log)
        self.assertNotIn("patient_id", log)
        self.assertIn(NAMES[CREATE], log)

    async def test_concurrent_commit_and_role_changes(self):
        key = await self.prepare(CREATE, body=CREATE_BODY)
        self.version = "2"
        await self.confirm(key, "permissions_changed")
        self.assertFalse(self.requests)
        key = await self.prepare(CREATE, body=CREATE_BODY)
        self.server.reviews.get(key).approved = True
        args = types.CallToolRequestParams(name="his_commit", arguments={"review_id": key})
        results = await asyncio.gather(*(self.server.call_tool(None, args) for _ in range(6)))
        self.assertEqual(sum(not item.is_error for item in results), 1)
        self.assertEqual(len(self.requests), 1)

    async def test_timeout_never_replays_a_submission(self):
        key = await self.prepare(CREATE, body=CREATE_BODY)
        self.response = httpx.ReadTimeout("sensitive detail")
        await self.confirm(key, "submission_unknown")
        await self.call("his_commit", "review_unavailable", review_id=key)
        self.assertEqual(len(self.requests), 1)

    async def test_state_conflict_stops_guidance(self):
        self.response = httpx.Response(200, json={"code": 409, "msg": "private"})
        response = await self.call(
            "his_call", "state_conflict", operation=DETAIL, arguments={"query": {"admission_id": "case-01"}}
        )
        self.assertNotIn("guidance", response)
        self.assertNotIn("private", str(response))

    async def test_put_delete_and_direct_mode(self):
        update = "PUT /api/ai/admin/providers/{provider_id}"
        delete = "DELETE /api/ai/admin/grants/{grant_id}"
        self.configure({update, delete}, direct=True)
        provider = {"name": "test", "api_base": "https://example.test", "model": "mock"}
        await self.call(NAMES[update], "invalid_parameters", path={"provider_id": 9}, body=provider)
        provider["api_key_env"] = "AI_MODEL_API_KEY"
        await self.call(
            NAMES[update], "invalid_parameters", path={"provider_id": 9}, body={**provider, "api_key": "ignored"}
        )
        key = await self.prepare(update, path={"provider_id": 9}, body=provider)
        await self.confirm(key)
        self.assertEqual(self.requests[0].method, "PUT")
        self.assertEqual(json.loads(self.requests[0].content)["api_key_env"], "AI_MODEL_API_KEY")
        preview = await self.call(NAMES[delete], path={"grant_id": 17})
        await self.confirm(preview["review_id"])
        self.assertEqual(self.requests[1].method, "DELETE")
        self.assertEqual(self.requests[1].url.path, "/api/ai/admin/grants/17")

    async def test_upload_by_alias_and_attachment_change(self):
        code = "POST /api/upload/avatar"
        source = self.root / "source"
        source.write_bytes(b"sample contents")
        self.configure({code}, Bindings(uploads={"sample.png": str(source)}))
        await self.call("his_call", "invalid_parameters", operation=code, arguments={"body": {"file": str(source)}})
        key = await self.prepare(code, body={"file": "sample.png"})
        source.write_bytes(b"updated contents")
        await self.confirm(key, "attachment_changed")
        self.assertFalse(self.requests)
        await self.confirm(await self.prepare(code, body={"file": "sample.png"}))
        self.assertIn(b'filename="sample.png"', self.requests[0].content)
        self.assertIn(b"updated contents", self.requests[0].content)

    async def test_private_downloads_include_json_artifacts(self):
        for code, path, mime in [
            ("GET /api/invoice/pdf/{invoice_id}", {"invoice_id": "inv-1"}, "application/pdf"),
            (
                "POST /api/ai/deidentification/releases/{release_id}/download",
                {"release_id": "00000000-0000-0000-0000-000000000001"},
                "application/json",
            ),
        ]:
            with self.subTest(code=code):
                self.assertTrue(needs_review(code))
                self.configure({code}, Bindings(downloads=self.root))
                raw = b'{"private":"sample"}'
                self.response = httpx.Response(
                    200, content=raw, headers={"content-type": mime, "content-disposition": "attachment"}
                )
                result = await self.confirm(await self.prepare(code, path=path))
                file = self.root / result["result"]["artifact"]
                self.assertEqual(file.read_bytes(), raw)
                self.assertEqual(file.stat().st_mode & 0o777, 0o600)
                self.assertNotIn("sample", str(result))

    async def test_integration_and_account_inputs_stay_on_host(self):
        integration = "POST /api/integration/lis/result"
        login = "POST /api/login"
        self.configure(
            {login, integration},
            Bindings(
                accounts={login: {"username": "test", "password": "local-input"}}, keys={integration: "host-only"}
            ),
        )
        self.assertNotIn("password", str(input_schema(login)))
        self.response = httpx.Response(200, json={"code": 200, "data": {"accesstoken": "private-output"}})
        key = await self.prepare(login)
        self.assertNotIn(b"local-input", self.server.reviews.get(key).preview)
        data = await self.confirm(key)
        self.assertNotIn("private-output", str(data))
        self.assertNotIn("x-integration-key", self.requests[0].headers)
        await self.confirm(await self.prepare(integration, body={"lab_order_id": "case-01"}))
        self.assertEqual(self.requests[1].headers["x-integration-key"], "host-only")

    async def test_arrays_stream_and_root_routes(self):
        ecg = "GET /api/ai/ecg-assets/{asset_id}/window"
        stream = "GET /api/events/stream"
        self.configure({ecg, stream, "GET /metrics"})
        await self.call("his_call", "invalid_path", operation=ecg, arguments={"path": {"asset_id": "path/part"}})
        await self.call(
            "his_call", operation=ecg, arguments={"path": {"asset_id": "case"}, "query": {"lead": ["I", "II"]}}
        )
        self.assertEqual(self.requests[0].url.params.get_list("lead"), ["I", "II"])
        self.response = httpx.Response(
            200, headers={"content-type": "text/event-stream"}, content=b': connected\n\ndata: {"sample":true}\n\n'
        )
        event = await self.call("his_call", operation=stream, arguments={"last_event_id": "f" * 32})
        self.assertEqual(event["result"]["events"], [{"sample": True}])
        self.assertEqual(self.requests[-1].headers["Last-Event-ID"], "f" * 32)
        self.response = httpx.Response(200, text="metric 2")
        data = await self.call("his_call", operation="GET /metrics")
        self.assertEqual(data["result"], {"text": "metric 2"})
        self.assertEqual(self.requests[-1].url.path, "/metrics")
