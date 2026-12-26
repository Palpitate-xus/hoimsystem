"""Read-only six-station HTTP load exercise against a fresh private PostgreSQL cluster."""

import argparse
import asyncio
import json
import math
import os
import sys
import time
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, datetime
from itertools import count
from pathlib import Path

import httpx

from station_cases import access_checks, check, workload
from station_runtime import OUTPUT, runtime

# Closed-loop clients, no retries or think time. Stop dispatching at each deadline.
PHASES = [
    ("baseline", 1, 10),
    ("moderate", 4, 12),
    ("busy", 8, 12),
    ("peak", 12, 12),
    ("soak", 8, 60),
    ("recovery", 1, 10),
]


@dataclass(frozen=True)
class Sample:
    case: str
    ms: float
    error: str | None
    finished: float


def summary(samples, seconds):
    times = sorted(s.ms for s in samples)
    failures = Counter(f"{s.case}:{s.error}" for s in samples if s.error)
    failed = failures.total()
    size = len(samples)

    def percentile(q):
        return round(times[math.ceil(size * q / 100) - 1], 2) if size else None

    return dict(
        requests=size,
        failed=failed,
        errors=dict(failures),
        error_pct=round(100 * failed / size, 4) if size else None,
        success_qps=round((size - failed) / seconds, 2),
        p50=percentile(50),
        p95=percentile(95),
        p99=percentile(99),
    )


async def execute(client, tokens, case):
    headers = {"accesstoken": tokens[case.user]} if case.user else {}
    start = time.perf_counter()
    try:
        response = await client.get(case.path, params=case.params, headers=headers)
        finished = time.perf_counter()
        error = check(case, response)
    except httpx.TransportError as exc:
        finished = time.perf_counter()
        error = type(exc).__name__
    return Sample(case.name, (finished - start) * 1000, error, finished)


def snapshot(pid, cursor):
    stat = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
    cursor.execute("""SELECT count(*), count(*) FILTER (WHERE state='active')
                      FROM pg_stat_activity WHERE datname='hoimsystem_benchmark' AND backend_type='client backend'""")
    connections, active = cursor.fetchone()
    return {
        "api_cpu_s": (int(stat[11]) + int(stat[12])) / os.sysconf("SC_CLK_TCK"),
        "api_rss_mib": round(int(stat[21]) * os.sysconf("SC_PAGE_SIZE") / 2**20, 1),
        "api_threads": int(stat[17]),
        "pg_connections": connections,
        "pg_active": active,
    }


async def phase(client, tokens, pid, cursor, cases, concurrency, duration):
    samples = []
    occupancy = [snapshot(pid, cursor)]
    stopped = asyncio.Event()
    sequence = count()
    start = time.perf_counter()

    async def monitor():
        while not stopped.is_set():
            try:
                await asyncio.wait_for(stopped.wait(), timeout=0.5)
            except TimeoutError:
                occupancy.append(await asyncio.to_thread(snapshot, pid, cursor))

    async def worker():
        while time.perf_counter() < start + duration:
            case = cases[next(sequence) % len(cases)]
            samples.append(await execute(client, tokens, case))

    async with asyncio.TaskGroup() as group:
        group.create_task(monitor())
        try:
            await asyncio.gather(*(worker() for _ in range(concurrency)))
        finally:
            stopped.set()

    seconds = time.perf_counter() - start
    occupancy.append(snapshot(pid, cursor))
    peaks = {k: max(o[k] for o in occupancy) for k in occupancy[0] if k != "api_cpu_s"}
    cpu = (occupancy[-1]["api_cpu_s"] - occupancy[0]["api_cpu_s"]) / seconds
    result = dict(
        clients=concurrency,
        seconds=round(seconds, 3),
        **summary(samples, seconds),
        peak=peaks,
        cpu_one_core_pct=round(cpu * 100, 1),
        rss_end_mib=occupancy[-1]["api_rss_mib"],
    )
    result["cases"] = {case.name: summary([s for s in samples if s.case == case.name], seconds) for case in cases}
    if duration >= 60:
        result["windows"] = []
        for offset in range(0, duration, 15):
            end = offset + 15 if offset + 15 < duration else seconds
            window = [s for s in samples if offset <= s.finished - start < end]
            result["windows"].append(summary(window, end - offset))
    return result


async def measure(origin, tokens, cursor, pid, quick):
    cases = workload()
    cursor.execute("SHOW server_version")
    report = dict(
        utc=datetime.now(UTC).isoformat(),
        postgres=cursor.fetchone()[0],
        python=sys.version.split()[0],
        quick=quick,
        tcp_nodelay=True,
        cpus=len(os.sched_getaffinity(0)),
        phases={},
    )

    async with httpx.AsyncClient(base_url=origin, timeout=15, trust_env=False) as client:

        async def preflight():
            checks = {}
            for case in cases + access_checks():
                sample = await execute(client, tokens, case)
                checks[case.name] = sample.error or "pass"
            return checks

        report["before"] = await preflight()
        if any(value != "pass" for value in report["before"].values()):
            report["passed"] = False
            return report
        for name, users, duration in PHASES:
            if name == "recovery":
                await asyncio.sleep(2)
            row = await phase(client, tokens, pid, cursor, cases, users, 1 if quick else duration)
            report["phases"][name] = row
            print(name, {k: v for k, v in row.items() if k not in ("cases", "windows")}, flush=True)
        report["after"] = await preflight()
        report["passed"] = (
            report["before"] == report["after"]
            and all(row["requests"] and not row["failed"] for row in report["phases"].values())
            and (quick or all(case["requests"] for case in report["phases"]["soak"]["cases"].values()))
        )
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", required=True, type=Path, help="directory containing initdb and pg_ctl")
    parser.add_argument("--quick", action="store_true", help="one second per level for a functional check")
    args = parser.parse_args()
    with runtime(args.pg_bin) as resources:
        report = asyncio.run(measure(*resources, quick=args.quick))
    destination = OUTPUT / f"station-{'quick' if args.quick else 'load'}-{time.time_ns()}.json"
    destination.write_text(json.dumps(report, indent=2) + "\n")
    print(f"Report: {destination}")
    if not report["passed"]:
        raise SystemExit("Station validation failed")


if __name__ == "__main__":
    main()
