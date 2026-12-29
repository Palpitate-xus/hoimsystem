"""Host side of reviewed MCP tests. Only the disposable loopback app receives grants."""

import asyncio
import json
from asyncio.subprocess import PIPE
from contextlib import asynccontextmanager

import httpx

from check_his import AGENT
from smoke_his import approve


@asynccontextmanager
async def reviewed_client(base, root, token, admin_token, role, module, operations, script, scenarios, decisions):
    from app.access_control import base_permissions
    from app.database import engine

    if str(engine.url) != f"sqlite:///{root}/check.db" or not base.startswith("http://127.0.0.1:"):
        raise RuntimeError("expected an isolated loopback HIS")
    policy = base_permissions(role) | {"MCP " + code for code in operations}
    async with httpx.AsyncClient(
        base_url=base + "/", headers={"accesstoken": admin_token}, trust_env=False, timeout=60
    ) as admin:
        saved = await admin.put(
            "access/policies/role/" + role, json={"expected_version": 0, "allowed_permissions": sorted(policy)}
        )
        saved.raise_for_status()
        assert policy == set(saved.json()["data"]["effective_permissions"])

    socket = root / (role + ".sock")
    audit = root / (role + ".log")
    downloads = root / (role + "-files")
    downloads.mkdir(mode=0o700)
    client = await asyncio.create_subprocess_exec(
        str(AGENT / ".venv/bin/python"),
        "tests/" + script,
        cwd=AGENT,
        stdin=PIPE,
        stdout=PIPE,
        env={
            "HOIM_API_BASE": base,
            "HOIM_ACCESS_TOKEN": token,
            "HOIM_HIS_REVIEW_SOCKET": str(socket),
            "HOIM_AUDIT_FILE": str(audit),
            "HOIM_HIS_MODULES": module,
            "HOIM_HIS_DOWNLOADS": str(downloads),
        },
    )

    async def confirm(operation, *, resolve=None, **arguments):
        ticket = (await client.stdout.readline()).strip()
        if not ticket:
            raise AssertionError(f"{role} stopped before {operation}")
        if resolve:
            arguments = resolve()
        await approve(socket, ticket, operation, arguments)
        client.stdin.write(b"approved\n")
        await client.stdin.drain()

    try:
        async with asyncio.timeout(240):
            client.stdin.write(json.dumps(scenarios).encode() + b"\n")
            await client.stdin.drain()
            yield confirm, downloads
            assert await client.wait() == 0
    finally:
        if client.returncode is None:
            client.kill()
            await client.wait()
    outcomes = [json.loads(line)["outcome"] for line in audit.read_text().splitlines()]
    assert outcomes.count("approved") == outcomes.count("review_unavailable") == decisions
    assert outcomes.count("approval_required") == decisions
    assert not socket.exists()
