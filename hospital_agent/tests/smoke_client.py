"""MCP side of smoke_his.py. The parent process operates the private socket and policy API."""

import asyncio
import json
import os
import re
import sys

SOURCE = "GET /api/admission/getList"
DIRECT = "his_get_admission_get_list"
PROBE = "POST /api/test"
CREATE_HANDOVER = "POST /api/shiftHandover/create"
LIST_HANDOVERS = "GET /api/shiftHandover/list"
HANDOVER_BODY = {"shift_type": "模拟白班", "content": "模拟病区交班单，等待接班护士核对。"}


async def call(client, tool, **arguments):
    result = await client.call_tool(tool, arguments)
    assert not result.is_error and result.structured_content, result.content
    return result.structured_content


async def denied(client, tool, reason, **arguments):
    result = await client.call_tool(tool, arguments)
    assert result.is_error and json.loads(result.content[0].text)["error"] == reason, result.content


async def reviewed_call(client, operation, arguments, *, expected_error=None, **context):
    review = await call(client, "his_call", operation=operation, arguments=arguments, **context)
    assert review["status"] == "pending_review" and "result" not in review
    ticket = review["review_id"]
    await denied(client, "his_commit", "approval_required", review_id=ticket)
    print(ticket, flush=True)
    if input() != "approved":
        raise AssertionError("operator did not approve")
    if expected_error:
        await denied(client, "his_commit", expected_error, review_id=ticket)
        receipt = None
    else:
        receipt = await call(client, "his_commit", review_id=ticket)
        assert receipt["status"] == "received" and receipt["operation"] == operation
    await denied(client, "his_commit", "review_unavailable", review_id=ticket)
    return receipt


async def handover(client):
    guide = await call(client, "his_guide", workflow="shift_handover")
    create = next(step for step in guide["steps"] if step.get("operation") == CREATE_HANDOVER)
    receipt = await reviewed_call(
        client, create["operation"], {"body": HANDOVER_BODY}, workflow=guide["workflow"], step=create["step"]
    )
    saved = receipt["result"]["data"]
    assert saved["handover_id"] and saved["status"] == 0 and saved["handover_user_name"] == "mcp_nurse"
    assert saved["shift_type"] == HANDOVER_BODY["shift_type"] and saved["content"] == HANDOVER_BODY["content"]
    follow_up = receipt["guidance"]["after_check"][0]
    assert follow_up["operation"] == LIST_HANDOVERS
    fetched = await call(
        client,
        "his_call",
        operation=follow_up["operation"],
        workflow=guide["workflow"],
        step=follow_up["step"],
        arguments={"query": {"status": 0}},
    )
    assert fetched["result"]["data"] == [saved]
    assert fetched["guidance"]["after_check"][0]["handoff"]


async def exercise():
    from mcp import Client, StdioServerParameters

    env = {key: value for key, value in os.environ.items() if key.startswith("HOIM_")}
    if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]+/api", env["HOIM_API_BASE"]):
        raise ValueError("expected an isolated loopback HIS")
    server = StdioServerParameters(command=sys.executable, args=["-m", "hoim_agent.his"], env=env)
    async with Client(server, read_timeout_seconds=30) as client:
        names = {tool.name for tool in (await client.list_tools()).tools}
        assert {DIRECT, "his_post_test", "his_find", "his_guide", "his_describe", "his_call", "his_commit"} <= names
        assert "his_get_admission_get_inpatient_list" not in names
        hits = await call(client, "his_find", text="入院")
        assert [item["operation"] for item in hits["operations"]] == [SOURCE]
        assert "admission" in {item["workflow"] for item in hits["workflows"]}
        guide = await call(client, "his_guide", workflow="admission")
        (step,) = [step for step in guide["steps"] if not step.get("handoff")]
        assert step["operation"] == SOURCE
        assert any(step.get("handoff") and "operation" not in step for step in guide["steps"])
        details = await call(client, "his_describe", operation=SOURCE)
        assert details["tool"] == DIRECT and not details["review"]
        generic = await call(client, "his_call", operation=SOURCE, arguments={})
        guided = await call(
            client, "his_call", operation=SOURCE, workflow=guide["workflow"], step=step["step"], arguments={}
        )
        guidance = guided["guidance"]
        assert guidance["current"]["operation"] == SOURCE
        assert guidance["after_check"] and all(item["handoff"] for item in guidance["after_check"])
        direct = await call(client, DIRECT)
        for result in (generic, guided, direct):
            assert result["status"] == "received" and result["guidance"]
            assert {row["admission_id"] for row in result["result"]["data"]} == {"A1", "other"}
        probe = await reviewed_call(client, PROBE, {})
        assert probe["result"]["data"] == "ok"
        await handover(client)
        print("revoke", flush=True)
        if input() != "revoked":
            raise AssertionError("operator did not revoke the role grant")
        await denied(client, "his_call", "access_denied", operation=SOURCE, arguments={})
        await denied(client, DIRECT, "access_denied")
        refreshed = {tool.name for tool in (await client.list_tools(cache_mode="bypass")).tools}
        assert DIRECT not in refreshed and "his_post_test" in refreshed


if __name__ == "__main__":
    asyncio.run(exercise())
