"""Run with the backend Python. Start one isolated HIS, then a bounded local MCP workload."""

import argparse
import json
import sqlite3
import subprocess
import sys
from importlib.metadata import version

from check_his import AGENT, isolated_his, seed


def options() -> dict:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples", type=int, default=100, help="iterations per warm session and scenario (1–100)")
    parser.add_argument("--sessions", type=int, default=3, help="parallel stdio sessions (2–4)")
    parser.add_argument("--cold-starts", type=int, default=5, help="fresh process launches (1–10)")
    args = parser.parse_args()
    if not (1 <= args.samples <= 100 and 2 <= args.sessions <= 4 and 1 <= args.cold_starts <= 10):
        parser.error("require 1–100 samples, 2–4 sessions, and 1–10 cold starts")
    return vars(args)


def main() -> int:
    config = options()
    with isolated_his() as (base, temp):
        client = subprocess.run(
            [str(AGENT / ".venv/bin/python"), "tests/benchmark_client.py"],
            input=json.dumps(config),
            text=True,
            stdout=subprocess.PIPE,
            cwd=AGENT,
            env={
                "HOIM_API_BASE": base,
                "HOIM_ACCESS_TOKEN": seed()["doctor"],
                "HOIM_AUDIT_FILE": temp + "/benchmark.jsonl",
            },
            timeout=600,
            check=True,
        )
        report = json.loads(client.stdout)
    report["versions"].update(
        backend_python=sys.version.split()[0], fastapi=version("fastapi"), sqlite=sqlite3.sqlite_version
    )
    print(json.dumps(report, indent=2))
    return int(not report["audit_ok"] or any(case["failures"] for case in report["cases"]))


if __name__ == "__main__":
    sys.exit(main())
