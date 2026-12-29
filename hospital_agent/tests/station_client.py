"""Follow the six steps of station_handoff with synthetic tasks on each site."""

import asyncio
import json
import os
import re
import sys

from smoke_client import call, denied

FLOW = "station_handoff"
BOARD = "GET /api/station/board"
CONTEXT = "POST /api/station/context"
CREATE = "POST /api/station/task/create"
TRANSITION = "POST /api/station/task/transition"
ACTIONS = [BOARD, CONTEXT, CREATE, CONTEXT, TRANSITION, CONTEXT]
NOTE = "模拟跟进完成"


async def visit(client, station, record_id, kind):
    guide = await call(client, "his_guide", workflow=FLOW)
    assert [step["operation"] for step in guide["steps"]] == ACTIONS

    async def step(number, **arguments):
        operation = guide["steps"][number - 1]["operation"]
        result = await call(client, "his_call", workflow=FLOW, step=number, operation=operation, arguments=arguments)
        if number != 1:
            assert result["status"] == "pending_review"
            ticket = result["review_id"]
            print(ticket, flush=True)
            if input() != "approved":
                raise AssertionError("expected synthetic host confirmation")
            result = await call(client, "his_commit", review_id=ticket)
            await denied(client, "his_commit", "review_unavailable", review_id=ticket)
        assert result["status"] == "received"
        assert result["guidance"]["current"]["step"] == number
        following = result["guidance"]["after_check"]
        assert (not following and number == 6) or following[0]["step"] == number + 1
        return result["result"]["data"]

    board = await step(1, query={"station": station})
    matches = [r for r in board["items"] if r["record_id"] == record_id]
    assert len(matches) == 1, (station, board["lane"], len(matches))
    row = matches[0]
    ref = {"station": station, "record_id": row["record_id"], "patient_id": row["patient_id"]}
    original = await step(2, body=ref)
    assert kind in original["kinds"] and not original["tasks"]
    receipt = await step(3, body={**ref, "kind": kind, "priority": 1, "minutes": 15})
    created = await step(4, body=ref)
    (task,) = created["tasks"]
    assert task["id"] == receipt["id"] and task["version"] == receipt["version"] == 1
    for action, version in (("claim", 1), ("finish", 2)):
        assert action in task["actions"]
        change = dict(ref, action=action, task_id=task["id"], version=task["version"])
        if action == "finish":
            change["note"] = NOTE
        update = await step(5, body=change)
        assert update == {"id": receipt["id"], "version": version + 1}
        state = await step(6, body=ref)
        if action == "claim":
            (task,) = state["tasks"]
            assert task["version"] == 2 and task["owner"]
    assert not state["tasks"]
    assert [row["action"] for row in state["events"]] == ["finish", "claim", "create"]


async def main():
    from mcp import Client, StdioServerParameters

    env = {key: value for key, value in os.environ.items() if key.startswith("HOIM_")}
    if not re.fullmatch(r"http://127\.0\.0\.1:\d+/api", env["HOIM_API_BASE"]):
        raise ValueError("expected isolated loopback HIS")
    server = StdioServerParameters(command=sys.executable, args=["-m", "hoim_agent.his"], env=env)
    async with Client(server, read_timeout_seconds=60) as client:
        for params in json.loads(input()):
            await visit(client, *params)


if __name__ == "__main__":
    asyncio.run(main())
