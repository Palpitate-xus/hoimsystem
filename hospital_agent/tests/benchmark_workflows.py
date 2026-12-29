"""Measure workflow tools on three warmed stdio sessions against a disposable loopback HIS."""

import asyncio
import json
import re
import sqlite3
import subprocess
import sys
from collections import Counter
from contextlib import AsyncExitStack
from importlib.metadata import version
from pathlib import Path

from smoke_client import DIRECT, SOURCE, call

SAMPLES = 30
SESSIONS = 3


async def find(client):
    result = await call(client, "his_find", text="入院")
    return SOURCE in {row["operation"] for row in result["operations"]}


async def guide(client):
    result = await call(client, "his_guide", workflow="admission")
    return result["workflow"] == "admission" and any(step.get("operation") == SOURCE for step in result["steps"])


async def read(client):
    result = await call(client, "his_call", operation=SOURCE, arguments={})
    rows = result["result"]["data"]
    return result["status"] == "received" and sorted(row["admission_id"] for row in rows) == ["A1", "other"]


async def benchmark(env):
    from benchmark_client import measure
    from mcp import Client, StdioServerParameters

    if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]+/api", env["HOIM_API_BASE"]):
        raise ValueError("expected a loopback test fixture")
    server = StdioServerParameters(command=sys.executable, args=["-m", "hoim_agent.his"], env=env)
    operations = {"his_find": find, "his_guide": guide, "his_call": read}
    async with AsyncExitStack() as stack:
        clients = []
        for _ in range(SESSIONS):
            client = await stack.enter_async_context(Client(server, read_timeout_seconds=30))
            for operation in operations.values():
                if not await operation(client):
                    raise RuntimeError("workflow warm-up failed")
            clients.append(client)
        cases = [await measure(name, op, clients[:1], SAMPLES) for name, op in operations.items()]
        cases.append(await measure("parallel_his_call", read, clients, SAMPLES))
    return {"cases": cases, "versions": {"mcp_python": sys.version.split()[0], "mcp": version("mcp")}}


def audit_ok(path):
    events = [json.loads(line) for line in path.read_text().splitlines()]
    counts = Counter((event["tool"], event["outcome"]) for event in events)
    # Each session warms every operation once. Each admission read adds one route-level event.
    expected = {
        "his_find": SAMPLES + SESSIONS,
        "his_guide": SAMPLES + SESSIONS,
        "his_call": SAMPLES * (1 + SESSIONS) + SESSIONS,
    }
    return counts[DIRECT, "reading"] == expected["his_call"] and all(
        counts[name, "started"] == counts[name, "ok"] == total for name, total in expected.items()
    )


def main():
    import httpx
    from check_his import AGENT, isolated_his, seed
    from smoke_his import operator_token

    with isolated_his() as (base, temp):
        nurse = seed()["nurse"]
        with httpx.Client(base_url=base + "/", headers={"accesstoken": operator_token()}, trust_env=False) as admin:
            path = "access/policies/role/nurse"
            role = admin.get(path).raise_for_status().json()["data"]
            grants = [code for code in role["available_permissions"] if code.startswith(("GET ", "MCP GET "))]
            admin.put(
                path, json={"expected_version": role["version"], "allowed_permissions": grants}
            ).raise_for_status()
        audit = Path(temp) / "workflows.jsonl"
        result = subprocess.run(
            [str(AGENT / ".venv/bin/python"), "tests/benchmark_workflows.py", "--client"],
            input=json.dumps({"HOIM_API_BASE": base, "HOIM_ACCESS_TOKEN": nurse, "HOIM_AUDIT_FILE": str(audit)}),
            env={},
            text=True,
            stdout=subprocess.PIPE,
            cwd=AGENT,
            timeout=180,
            check=True,
        )
        report = json.loads(result.stdout)
        report.update(
            samples=SAMPLES,
            sessions=SESSIONS,
            nurse_get_operations=sum(code.startswith("MCP ") for code in grants),
            audit_ok=audit_ok(audit),
        )
    report["versions"].update(
        backend_python=sys.version.split()[0], fastapi=version("fastapi"), sqlite=sqlite3.sqlite_version
    )
    print(json.dumps(report, indent=2))
    return int(not report["audit_ok"] or any(case["failures"] for case in report["cases"]))


if __name__ == "__main__":
    if sys.argv[1:] == ["--client"]:
        print(json.dumps(asyncio.run(benchmark(json.load(sys.stdin)))))
    else:
        sys.exit(main())
