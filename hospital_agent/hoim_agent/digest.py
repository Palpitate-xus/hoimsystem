"""Bounded, read-only MCP client. Suitable for a workstation handoff or a local scheduler."""

import argparse
import asyncio
import json
import os
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from mcp import Client, StdioServerParameters

from .worklists import WORKLISTS

PRIMARY = (
    "list_outpatient_records",
    "list_admissions",
    "list_imaging_orders",
    "list_lab_results",
    "list_pharmacy_queue",
)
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


async def collect(limit: int, admissions: int) -> dict:
    env = {
        key: os.environ[key]
        for key in ("HOIM_API_BASE", "HOIM_ACCESS_TOKEN", "HOIM_AUDIT_FILE", "HOIM_TOOLS")
        if key in os.environ
    }
    config = StdioServerParameters(
        command=sys.executable,
        args=["-m", "hoim_agent"],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
    )
    async with Client(config, read_timeout_seconds=30) as client:
        return await snapshot(client, limit, admissions)


def main() -> int:
    parser = argparse.ArgumentParser(description="生成当前岗位的只读工作单概览")
    parser.add_argument("--limit", type=int, choices=range(1, 26), default=5, metavar="1..25")
    parser.add_argument("--admissions", type=int, choices=range(0, 6), default=2, metavar="0..5")
    options = parser.parse_args()
    try:
        result = asyncio.run(collect(options.limit, options.admissions))
    except Exception:
        print("工作单概览生成失败，请检查宿主配置、访问令牌、工具授权和审计日志。", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
