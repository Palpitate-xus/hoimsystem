"""Client side of the isolated summary integration test. Runs in the MCP environment."""

import asyncio
import os
import sys

from mcp import Client, StdioServerParameters


async def exercise():
    target = {
        "patient_id": int(os.environ["HOIM_SUMMARY_PATIENT_ID"]),
        "encounter_ref": os.environ["HOIM_SUMMARY_ENCOUNTER_REF"],
    }
    server = StdioServerParameters(
        command=sys.executable,
        args=["-m", "hoim_agent"],
        env={key: value for key, value in os.environ.items() if key.startswith("HOIM_")},
    )
    async with Client(server, read_timeout_seconds=30) as client:
        assert {tool.name for tool in (await client.list_tools()).tools} == {"propose_summary", "read_summary"}
        result = await client.call_tool("propose_summary", target)
        assert not result.is_error, result
        receipt = result.structured_content
        assert receipt["status"] in {"queued", "running", "succeeded"} and receipt["requires_human_review"], receipt
        for _ in range(25):
            await asyncio.sleep(0.5)
            response = await client.call_tool("read_summary", {**target, "run_id": receipt["run_id"]})
            assert not response.is_error, response
            data = response.structured_content
            if data["status"] in {"queued", "running"}:
                continue
            assert data["status"] == "succeeded" and data["summary"] == "合成资料摘要", data
            assert data["requires_human_review"] and "context_metadata" not in data
            return
        raise RuntimeError("isolated worker timed out")


if __name__ == "__main__":
    asyncio.run(exercise())
