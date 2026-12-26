"""Bounded, read-only MCP client. Suitable for a workstation handoff or a local scheduler."""

import argparse
import asyncio
import json
import os
import signal
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from mcp import Client, StdioServerParameters

from .worklists import PRIMARY, WORKLISTS

DETAILS = ("list_inpatient_orders", "list_nursing_records")


def status(tool: str, row: dict) -> str:
    if tool == "list_pharmacy_queue":
        return {0: "待审核", 1: "已审核", 2: "已发药"}.get(row["status"], "状态未知")
    if tool == "list_lab_results":
        return {0: "待审核", 1: "已审核"}.get(row["audit_status"], "状态未知")
    if tool == "list_admissions":
        return "在院"
    if tool == "list_nursing_records":
        return "已记录"
    return row.get("status_text") or "状态未知"


async def snapshot(client: Client, limit: int = 5, admissions: int = 2) -> dict:
    """Summarize only observed rows. Avoid returning patient IDs, clinical values and free text."""
    available = {tool.name for tool in (await client.list_tools()).tools}
    if not available.intersection(PRIMARY):
        raise RuntimeError("no_worklists")
    sections = []

    async def fetch(name: str, **filters) -> list:
        response = await client.call_tool(name, {"page_size": limit, **filters})
        if response.is_error:
            raise RuntimeError("query_failed")
        data = response.structured_content
        refs = [{"ref": row[WORKLISTS[name].columns[0]], "status": status(name, row)} for row in data["items"]]
        sections.append(
            {
                "tool": name,
                "request_id": data["request_id"],
                "for_admission": filters.get("admission_id"),
                "total_in_source": data["total"],
                "has_more": data["has_more"],
                "observed_status_counts": dict(Counter(row["status"] for row in refs)),
                "references": refs,
            }
        )
        return data["items"]

    for name in PRIMARY:
        if name not in available:
            continue
        rows = await fetch(name)
        if name == "list_admissions":
            for row in rows[:admissions]:
                for detail in DETAILS:
                    if detail in available:
                        await fetch(detail, admission_id=row["admission_id"], patient_id=row["patient_id"])
    return {
        "as_of": datetime.now(UTC).isoformat(),
        "per_list_limit": limit,
        "admissions_limit": admissions,
        "sections": sections,
    }


def connection(*, watch: bool = False) -> Client:
    env = {
        key: os.environ[key]
        for key in ("HOIM_API_BASE", "HOIM_ACCESS_TOKEN", "HOIM_AUDIT_FILE", "HOIM_TOOLS")
        if key in os.environ
    }
    if watch:
        env["HOIM_WATCH"] = "1"
    config = StdioServerParameters(
        command=sys.executable,
        args=["-m", "hoim_agent"],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
    )
    return Client(config, read_timeout_seconds=30)


async def collect(limit: int, admissions: int) -> dict:
    async with connection() as client:
        return await snapshot(client, limit, admissions)


async def counts(client: Client) -> dict[str, int]:
    async def discover() -> set[str]:
        available = {tool.name for tool in (await client.list_tools(cache_mode="bypass")).tools}
        if not available or not available.issubset(PRIMARY):
            raise RuntimeError("no_worklists")
        return available

    available = await discover()
    result = {}
    for name in sorted(available):
        response = await client.call_tool(name, {"page_size": 1})
        if response.is_error:
            raise RuntimeError("query_failed")
        total = response.structured_content["total"]
        if type(total) is not int or total < 0:
            raise RuntimeError("invalid_total")
        result[name] = total
    # Revalidate after the last read so interrupted cycles cannot publish partial changes.
    if available != await discover():
        raise RuntimeError("permissions_changed")
    return result


async def monitor(client: Client, seconds: int) -> None:
    previous = await counts(client)
    while True:
        await asyncio.sleep(seconds)
        current = await counts(client)
        if current.keys() != previous.keys():
            raise RuntimeError("permissions_changed")
        changes = {
            name: {"previous": previous[name], "current": total}
            for name, total in current.items()
            if total != previous[name]
        }
        if changes:
            print(json.dumps({"changes": changes}), flush=True)
        previous = current


async def watch(seconds: int) -> None:
    # A single child serves every cycle. Cancellation closes both stdio pipes and reaps the child.
    loop = asyncio.get_running_loop()
    task = asyncio.current_task()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, task.cancel)
    try:
        async with connection(watch=True) as client:
            await monitor(client, seconds)
    except asyncio.CancelledError:
        return
    finally:
        for sig in (signal.SIGTERM, signal.SIGINT):
            loop.remove_signal_handler(sig)


def main() -> int:
    parser = argparse.ArgumentParser(description="生成当前岗位的只读工作单概览")
    parser.add_argument("--limit", type=int, choices=range(1, 26), metavar="1..25")
    parser.add_argument("--admissions", type=int, choices=range(0, 6), metavar="0..5")
    parser.add_argument("--watch", type=int, metavar="SECONDS", help="每轮完成后等待 30 到 86400 秒，仅输出数量变化")
    options = parser.parse_args()
    if options.watch is not None:
        if not 30 <= options.watch <= 86400:
            parser.error("--watch 必须为 30 到 86400 之间的整数")
        if options.limit is not None or options.admissions is not None:
            parser.error("--limit 和 --admissions 只用于单次概览")
    try:
        if options.watch is not None:
            asyncio.run(watch(options.watch))
            return 0
        result = asyncio.run(collect(options.limit or 5, options.admissions if options.admissions is not None else 2))
    except Exception:
        reason = "值班已停止" if options.watch is not None else "工作单概览生成失败"
        print(f"{reason}，请检查宿主配置、访问令牌、工具授权和审计日志。", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
