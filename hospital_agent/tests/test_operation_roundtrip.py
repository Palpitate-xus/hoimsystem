"""Run every catalog mapping through the real request builder and a network-free HTTP transport."""

import asyncio
import json
import re
import tempfile
import unittest
from pathlib import Path

import httpx
from mcp import types

from hoim_agent.bindings import Bindings
from hoim_agent.catalog import OPERATIONS, PRIVATE_BODIES, attachments, download, input_schema, module, needs_review
from hoim_agent.gateway import Settings
from hoim_agent.his import HisBridge

# Representative schema values only. Business records are created separately in smoke_his.py.
SAMPLES = (
    "x",
    "X",
    "1",
    "case-01",
    "2026-12-01",
    "2026-12-01T10:00:00.000000Z",
    "00000000-0000-0000-0000-000000000001",
    "a" * 32,
    "a" * 64,
    "infection_reports:" + "a" * 64 + ":" + "a" * 12,
)


def example(schema, defs):
    if "$ref" in schema:
        return example(defs[schema["$ref"].split("/")[-1]], defs)
    if "const" in schema:
        return schema["const"]
    if "enum" in schema:
        return schema["enum"][0]
    for key in ("oneOf", "anyOf"):
        if key in schema:
            return example(schema[key][0], defs)
    kind = schema.get("type")
    if kind == "object":
        return {key: example(schema["properties"][key], defs) for key in schema.get("required", [])}
    if kind == "array":
        return [example(schema["items"], defs) for _ in range(schema.get("minItems", 0))]
    if kind == "boolean":
        return True
    if kind in ("integer", "number"):
        return int(schema.get("minimum", schema.get("exclusiveMinimum", 0) + 1))
    if kind == "string":
        length = schema.get("minLength", 0)
        return next(
            v
            for v in (*SAMPLES, "x" * length)
            if length <= len(v) <= schema.get("maxLength", 8192) and re.search(schema.get("pattern", ""), v)
        )
    return None


class RoundTripTest(unittest.TestCase):
    def test_all_operations(self):
        with tempfile.TemporaryDirectory() as directory:
            asyncio.run(self.exercise(Path(directory)))

    async def exercise(self, root):
        upload = root / "sample"
        upload.write_bytes(b"fixture")
        bindings = Bindings(
            accounts={code: {"username": "fixture"} for code in PRIVATE_BODIES},
            keys={
                code: "fixture" for code, op in OPERATIONS.items() if "x-integration-key" in op["headers"]["properties"]
            },
            uploads={"sample.dat": str(upload)},
            downloads=root,
        )
        settings = Settings("https://his.test/api", "test", root / "audit", frozenset(OPERATIONS))
        seen = []

        async def invoke(name, **params):
            nonlocal check_access
            check_access = True
            result = await bridge.call_tool(None, types.CallToolRequestParams(name=name, arguments=params))
            self.assertFalse(result.is_error, result.content)
            self.assertFalse(check_access, "missing permission refresh")
            return result.structured_content

        def handle(request):
            nonlocal check_access
            # Access is checked before each tool, including the access/me operation itself.
            if check_access:
                self.assertEqual((request.method, request.url.path), ("GET", "/api/access/me"))
                check_access = False
                access = {"permission_codes": [code, "MCP " + code], "version": "1", "data_scope": "assigned"}
                return httpx.Response(200, json={"code": 200, "data": access})
            self.assertEqual(request.url.params, httpx.QueryParams(args.get("query", {})))
            self.assertEqual(request.method, method)
            self.assertEqual(request.url.host, "his.test")
            self.assertEqual(request.url.path, template.format(**args.get("path", {})))
            if attachments(code):
                self.assertIn("multipart/form-data", request.headers["content-type"])
            elif "body" in args:
                self.assertEqual(json.loads(request.content), args["body"])
            seen.append(code)
            media = op["response_type"].replace("/*", "/example")
            if download(code):
                return httpx.Response(
                    200, content=b"fixture", headers={"Content-Type": media, "Content-Disposition": "attachment"}
                )
            if media == "application/json":
                return httpx.Response(200, json={"code": 200})
            return httpx.Response(200, content=b": connected\n\n", headers={"Content-Type": media})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            bridge = HisBridge(settings, client, bindings, socket=root / "operator.sock")
            check_access = False
            for code, op in OPERATIONS.items():
                with self.subTest(operation=code):
                    method, template = code.split()
                    schema = input_schema(code)
                    args = example(schema, schema.get("$defs", {}))
                    for field in attachments(code):
                        args["body"][field] = "sample.dat"
                    flow = "module:" + module(code)
                    before = len(seen)
                    reply = await invoke("his_call", operation=code, workflow=flow, step=2, arguments=args)
                    if needs_review(code):
                        self.assertEqual(reply["status"], "pending_review")
                        self.assertEqual(len(seen), before)
                        key = reply["review_id"]
                        pending = bridge.reviews.get(key)
                        preview = json.loads(pending.preview)
                        self.assertEqual((preview["operation"], preview["arguments"]), (code, args))
                        # Stand-in operator, only for the network-free transport. Real sockets are tested separately.
                        pending.approved = True
                        reply = await invoke("his_commit", review_id=key)
                        self.assertNotIn(key, bridge.reviews.pending)
                    self.assertEqual(len(seen), before + 1)
                    self.assertEqual(reply["status"], "received")
                    self.assertEqual(reply["operation"], code)
                    self.assertEqual(reply["guidance"]["workflow"], flow)
                    self.assertEqual(reply["guidance"]["current"]["step"], 2)
                    self.assertEqual(reply["guidance"]["after_check"][0]["step"], 3)
                    self.assertEqual("artifact" in reply["result"], download(code))
        self.assertEqual(seen, list(OPERATIONS))
