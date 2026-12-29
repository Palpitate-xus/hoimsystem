"""Real stdio discovery, guidance, read checks and write previews. The test never enables commits."""

import asyncio
import json
import re
import sys
from pathlib import Path

from mcp import Client, StdioServerParameters

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hoim_agent.catalog import (  # noqa: E402
    CASE_QUERIES,
    CODES,
    NAMES,
    OPERATIONS,
    PRIVATE_BODIES,
    attachments,
    input_schema,
    module,
    needs_review,
)
from hoim_agent.workflows import WORKFLOWS  # noqa: E402
from smoke_client import call  # noqa: E402
from test_operation_roundtrip import example  # noqa: E402


def server_for(base, root, token, role):
    if not re.fullmatch(r"http://127\.0\.0\.1:\d+/api", base):
        raise ValueError("expected a loopback fixture")
    sample = root / "sample.dat"
    sample.write_bytes(b"fixture")
    keys = {c: "fixture" for c, op in OPERATIONS.items() if "x-integration-key" in op["headers"]["properties"]}
    env = {
        "HOIM_HIS_EXPOSE": "direct",
        "HOIM_API_BASE": base,
        "HOIM_ACCESS_TOKEN": token,
        "HOIM_AUDIT_FILE": str(root / (role + ".jsonl")),
        "HOIM_HIS_PRIVATE_BODIES": json.dumps({c: {"username": "fixture"} for c in PRIVATE_BODIES}),
        "HOIM_HIS_INTEGRATION_KEYS": json.dumps(keys),
        "HOIM_HIS_ATTACHMENTS": json.dumps({sample.name: str(sample)}),
        "HOIM_HIS_DOWNLOADS": str(root),
    }
    return StdioServerParameters(command=sys.executable, args=["-m", "hoim_agent.his"], env=env)


async def listing(client, expected):
    names, cursors = set(), set()
    cursor = None
    while True:
        assert cursor not in cursors
        cursors.add(cursor)
        page = await client.list_tools(cursor=cursor, cache_mode="bypass")
        for tool in page.tools:
            assert tool.name not in names
            names.add(tool.name)
            if tool.name in CODES:
                code = CODES[tool.name]
                assert tool.input_schema == input_schema(code), code
                assert tool.annotations.read_only_hint != needs_review(code), code
        cursor = page.next_cursor
        if cursor is None:
            break
    assert names == {"his_find", "his_describe", "his_guide", "his_call"} | {NAMES[c] for c in expected}
    found, offset = [], 0
    while offset is not None:
        page = await call(client, "his_find", limit=50, offset=offset)
        assert page["total"] == len(expected)
        found.extend(o["operation"] for o in page["operations"])
        offset = page["next_offset"]
    assert found == sorted(expected)
    return len(cursors)


async def guidance(client, eligible):
    guides = []
    for key, flow in WORKFLOWS.items():
        if not any(item["code"] in eligible for item in flow["steps"]):
            continue
        view = await call(client, "his_guide", workflow=key)
        for expected, step in zip(flow["steps"], view["steps"], strict=True):
            if expected["code"] in eligible:
                assert step["operation"] == expected["code"] and step["check"] == expected["check"], (key, step["step"])
            else:
                assert step["handoff"] and "operation" not in step
        guides.append(key)
    return guides


async def check(client, code):
    details = await call(client, "his_describe", operation=code)
    assert details["tool"] == NAMES[code] and details["input_schema"] == input_schema(code)
    assert details["review_enabled"] is False
    schema = details["input_schema"]
    if needs_review(code):
        args = example(schema, schema.get("$defs", {}))
        for field in attachments(code):
            args["body"][field] = "sample.dat"
        preview = await call(client, NAMES[code], **args)
        assert preview["status"] == "preview_only" and "review_id" not in preview
        return "preview"
    if schema["required"] and code not in CASE_QUERIES:
        return "described"
    args = {"query": {"audit_only": True}} if code in CASE_QUERIES else {}
    reply = await client.call_tool(NAMES[code], args)
    if reply.is_error:
        return json.loads(reply.content[0].text)["error"]
    assert reply.structured_content["status"] == "received"
    return "read"


async def exercise(base, temp, accounts, expected):
    root = Path(temp)
    checked, modules, guides, roles = {}, set(), set(), {}
    for role, grants in expected.items():
        eligible = set(grants)
        server = server_for(base, root, accounts[role], role)
        async with Client(server, read_timeout_seconds=60) as client:
            pages = await listing(client, eligible)
            workflows = await guidance(client, eligible)
            guides.update(workflows)
            for name in sorted({module(c) for c in eligible} - modules):
                flow = await call(client, "his_guide", workflow="module:" + name)
                actions = {item["operation"] for item in flow["steps"][1]["choose_one"]}
                assert actions == {c for c in eligible if module(c) == name}
                modules.add(name)
            roles[role] = {"operations": len(grants), "pages": pages, "guides": len(workflows)}
            for code in sorted(eligible - checked.keys()):
                if code.startswith("GET /api/healthRecord/") and role != "patient":
                    continue
                outcome = await check(client, code)
                checked[code] = {"role": role, "outcome": outcome}
                if outcome not in {"read", "preview", "described"}:
                    print(code, outcome, file=sys.stderr, flush=True)
                if len(checked) % 100 == 0:
                    print("Operations checked", len(checked), file=sys.stderr, flush=True)
        print(role, roles[role], file=sys.stderr, flush=True)
    assert checked.keys() == OPERATIONS.keys()
    assert modules == {module(c) for c in OPERATIONS}
    assert guides == WORKFLOWS.keys()
    print(json.dumps({"roles": roles, "operations": checked, "guides": sorted(guides), "modules": sorted(modules)}))
    return int(any(item["outcome"] not in {"read", "preview", "described"} for item in checked.values()))


if __name__ == "__main__":
    sys.exit(asyncio.run(exercise(**json.load(sys.stdin))))
