"""Run every catalog mapping through the real request builder and a network-free HTTP transport."""

import asyncio
import json
import re
import tempfile
import unittest
from pathlib import Path

import httpx

from hoim_agent.bindings import Bindings
from hoim_agent.catalog import OPERATIONS, PRIVATE_BODIES, attachments, download, input_schema, validate
from hoim_agent.gateway import Gateway, Settings
from hoim_agent.review import Plan
from hoim_agent.transport import submit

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

        def handle(request):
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
            api = Gateway(settings, client, "fixture")
            for code, op in OPERATIONS.items():
                with self.subTest(operation=code):
                    method, template = code.split()
                    schema = input_schema(code)
                    args = example(schema, schema.get("$defs", {}))
                    for field in attachments(code):
                        args["body"][field] = "sample.dat"
                    validate(schema, args)
                    _, files = bindings.prepare(code, args, settings.token)
                    plan = Plan(code, json.dumps(args).encode(), (settings.allowed, "1", "assigned"), files)
                    result = await submit(api, bindings, plan)
                    self.assertEqual("artifact" in result, download(code))
        self.assertEqual(len(seen), len(OPERATIONS))
