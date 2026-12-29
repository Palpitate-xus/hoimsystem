"""Run with the backend Python. Use a temporary HIS, nurse, policy and local review socket."""

import asyncio
import json
from asyncio.subprocess import PIPE
from pathlib import Path

import httpx

from check_his import AGENT, isolated_his, seed
from smoke_client import CREATE_HANDOVER, HANDOVER_BODY, LIST_HANDOVERS, PROBE, SOURCE


def operator_token():
    from app.database import SessionLocal
    from app.models import User
    from app.routers.user import create_access_token

    with SessionLocal() as db:
        operator = User(username="mcp_operator", password="unusable", user_role="admin")
        db.add(operator)
        db.commit()
        return create_access_token(operator.username, user=operator)


async def set_grants(admin, version):
    # Preserve HTTP access when revoking only the MCP operation on the second save.
    grants = [SOURCE, "GET /api/admission/getInpatientList", "MCP " + PROBE]
    for operation in (CREATE_HANDOVER, LIST_HANDOVERS):
        grants.extend([operation, "MCP " + operation])
    if version == 0:
        grants.append("MCP " + SOURCE)
    response = await admin.put(
        "access/policies/role/nurse",
        json={"expected_version": version, "allowed_permissions": grants},
    )
    response.raise_for_status()
    assert set(response.json()["data"]["effective_permissions"]) == set(grants)


def check_handover_count(expected):
    """Inspect committed rows in a fresh backend session, independently of MCP replies."""
    from app.database import SessionLocal
    from app.models import ShiftHandover

    with SessionLocal() as db:
        rows = db.query(ShiftHandover).all()
        assert len(rows) == expected
        if expected:
            (row,) = rows
            assert row.content == HANDOVER_BODY["content"] and row.shift_type == HANDOVER_BODY["shift_type"]
            assert row.status == 0 and row.handover_user.username == "mcp_nurse" and row.receiver_user_id is None


async def approve(socket_path, ticket, operation, arguments):
    """Approve only the expected synthetic operation and payload on this fixture's socket."""
    assert socket_path.stat().st_mode & 0o777 == 0o600
    reader, writer = await asyncio.open_unix_connection(socket_path)
    try:
        writer.write(ticket + b"\n")
        await writer.drain()
        preview = json.loads(await reader.readline())
        if (
            preview["review_id"] != ticket.decode()
            or preview["operation"] != operation
            or preview["arguments"] != arguments
        ):
            raise AssertionError("unexpected review")
        if operation == CREATE_HANDOVER:
            check_handover_count(0)
        writer.write(b"approve\n")
        await writer.drain()
        if await reader.readline() != b"approved\n":
            raise AssertionError("operator approval was not accepted")
    finally:
        writer.close()
        await writer.wait_closed()


async def exercise(base, temp):
    from app.database import engine

    if str(engine.url) != f"sqlite:///{temp}/check.db" or not base.startswith("http://127.0.0.1:"):
        raise RuntimeError("expected a temporary loopback HIS")
    nurse = seed()["nurse"]
    socket_path = Path(temp) / "operator.sock"
    audit = Path(temp) / "his.jsonl"
    async with httpx.AsyncClient(
        base_url=base + "/", headers={"accesstoken": operator_token()}, trust_env=False
    ) as admin:
        await set_grants(admin, 0)
        # The MCP client and server run in the agent environment without administrator credentials.
        client = await asyncio.create_subprocess_exec(
            str(AGENT / ".venv/bin/python"),
            "tests/smoke_client.py",
            env={
                "HOIM_API_BASE": base,
                "HOIM_ACCESS_TOKEN": nurse,
                "HOIM_AUDIT_FILE": str(audit),
                "HOIM_HIS_EXPOSE": "direct",
                "HOIM_HIS_REVIEW_SOCKET": str(socket_path),
            },
            cwd=AGENT,
            stdin=PIPE,
            stdout=PIPE,
        )
        try:
            async with asyncio.timeout(90):
                tickets = []
                for operation, arguments in ((PROBE, {}), (CREATE_HANDOVER, {"body": HANDOVER_BODY})):
                    ticket = (await client.stdout.readline()).strip()
                    if not ticket or ticket in tickets:
                        raise AssertionError("expected a new MCP review")
                    tickets.append(ticket)
                    await approve(socket_path, ticket, operation, arguments)
                    client.stdin.write(b"approved\n")
                    await client.stdin.drain()
                if await client.stdout.readline() != b"revoke\n":
                    raise AssertionError("MCP client stopped before role change")
                check_handover_count(1)
                await set_grants(admin, 1)
                client.stdin.write(b"revoked\n")
                await client.stdin.drain()
                if await client.wait():
                    raise AssertionError("MCP client failed after role change")
        finally:
            if client.returncode is None:
                client.kill()
                await client.wait()
    events = [json.loads(line) for line in audit.read_text().splitlines()]
    outcomes = [event["outcome"] for event in events]
    for outcome in ("approval_required", "approved", "review_unavailable"):
        assert outcomes.count(outcome) == len(tickets)
    assert all(outcomes.count("approved_" + ticket.decode()) == 1 for ticket in tickets)
    assert "access_denied" in outcomes
    assert not socket_path.exists()
    print("HIS MCP passed: discovery, direct read, reviewed handover, readback, replay denial and live revocation")


if __name__ == "__main__":
    with isolated_his() as (base, temp):
        asyncio.run(exercise(base, temp))
