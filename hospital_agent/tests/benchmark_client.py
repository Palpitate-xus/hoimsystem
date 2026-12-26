"""MCP side of benchmark_his.py. Only a newly seeded loopback HIS is a valid target."""

import asyncio
import json
import math
import os
import sys
from collections import Counter
from contextlib import AsyncExitStack
from importlib.metadata import version
from pathlib import Path
from time import perf_counter

from mcp import Client, StdioServerParameters

DOCTOR_TOOLS = {"list_admissions", "list_inpatient_orders", "list_imaging_orders", "list_outpatient_records"}


def connection() -> Client:
    env = {key: os.environ[key] for key in ("HOIM_API_BASE", "HOIM_ACCESS_TOKEN", "HOIM_AUDIT_FILE")}
    if not env["HOIM_API_BASE"].startswith("http://127.0.0.1:"):
        raise ValueError("expected the local test fixture")
    server = StdioServerParameters(command=sys.executable, args=["-m", "hoim_agent"], env=env)
    return Client(server, read_timeout_seconds=30)


async def discover(client: Client) -> bool:
    tools = (await client.list_tools(cache_mode="bypass")).tools
    return {tool.name for tool in tools} == DOCTOR_TOOLS and all(tool.annotations.read_only_hint for tool in tools)


async def admission(client: Client) -> dict | None:
    result = await client.call_tool("list_admissions", {"page_size": 1})
    data = result.structured_content
    if result.is_error or not data or data["total"] != 1 or len(data["items"]) != 1:
        return None
    row = data["items"][0]
    if row["admission_id"] != "A1" or not row["patient_id"] or "patient_name" in row:
        return None
    return {"admission_id": row["admission_id"], "patient_id": row["patient_id"]}


async def orders(client: Client) -> bool:
    case = await admission(client)
    if case is None:
        return False
    result = await client.call_tool("list_inpatient_orders", case)
    data = result.structured_content
    if result.is_error or not data or data["total"] != 1 or len(data["items"]) != 1:
        return False
    return all(data["items"][0][field] == value for field, value in case.items())


async def denied(client: Client) -> bool:
    result = await client.call_tool("list_pharmacy_queue", {})
    if not result.is_error or result.structured_content is not None or len(result.content) != 1:
        return False
    error = json.loads(result.content[0].text)
    return set(error) == {"error", "request_id"} and error["error"] == "access_denied"


def metrics(name, elapsed, durations, failures):
    timings = sorted(durations)
    n = len(timings)
    passed = n - failures
    return {
        "scenario": name,
        "attempts": n,
        "failures": failures,
        "passed_pct": round(100 * passed / n, 2),
        "elapsed_s": round(elapsed, 4),
        "passed_per_s": round(passed / elapsed, 3),
        "first_ms": round(durations[0] * 1000, 3),
        "max_ms": round(timings[-1] * 1000, 3),
        **{f"p{p}_ms": round(1000 * timings[math.ceil(n * p / 100) - 1], 3) for p in (50, 95, 99)},
    }


async def measure(name, operation, clients, count):
    durations = []
    failures = 0

    async def run(client):
        nonlocal failures
        for _ in range(count):
            start = perf_counter()
            try:
                if client is None:
                    # Stop cold latency at the first authorized listing, before process teardown.
                    async with connection() as fresh:
                        passed = await operation(fresh)
                        latency = perf_counter() - start
                else:
                    passed = await operation(client)
                    latency = perf_counter() - start
            except Exception:
                passed = False
                latency = perf_counter() - start
            durations.append(latency)
            if not passed:
                failures += 1

    start = perf_counter()
    await asyncio.gather(*(run(client) for client in clients))
    return metrics(name, perf_counter() - start, durations, failures)


def check_audit(cold_starts, sessions, samples):
    pending = {}
    finished = set()
    outcomes = Counter()
    for line in Path(os.environ["HOIM_AUDIT_FILE"]).read_text().splitlines():
        event = json.loads(line)
        if set(event) != {"at", "tool", "outcome", "request_id"}:
            return False
        trace, tool, outcome = event["request_id"], event["tool"], event["outcome"]
        if outcome == "started":
            if trace in pending or trace in finished:
                return False
            pending[trace] = tool
        elif pending.pop(trace, None) == tool:
            finished.add(trace)
            outcomes[tool, outcome] += 1
        else:
            return False
    return not pending and outcomes == {
        ("tools/list", "ok"): cold_starts + sessions + samples,
        ("list_admissions", "ok"): sessions + (sessions + 2) * samples,
        ("list_inpatient_orders", "ok"): samples,
        ("list_pharmacy_queue", "access_denied"): samples,
    }


async def benchmark(cold_starts, sessions, samples):
    cases = [await measure("cold_discovery", discover, [None], cold_starts)]
    async with AsyncExitStack() as stack:
        clients = []
        for _ in range(sessions):
            client = await stack.enter_async_context(connection())
            if not await discover(client) or not await admission(client):
                raise RuntimeError("warm-up failed on the synthetic doctor fixture")
            clients.append(client)
        for name, operation in [
            ("discovery", discover),
            ("admissions", admission),
            ("ward_orders", orders),
            ("denied", denied),
        ]:
            cases.append(await measure(name, operation, clients[:1], samples))
        cases.append(await measure("parallel_admissions", admission, clients, samples))
    return {
        "versions": {"mcp_python": sys.version.split()[0], "mcp": version("mcp")},
        "audit_ok": check_audit(cold_starts, sessions, samples),
        "cases": cases,
    }


if __name__ == "__main__":
    config = json.load(sys.stdin)
    print(json.dumps({"config": config, **asyncio.run(benchmark(**config))}))
