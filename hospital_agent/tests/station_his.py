"""Verify six live station workflows and their independent host decisions on disposable SQLite."""

import asyncio
import json
import sys
from asyncio.subprocess import PIPE
from datetime import datetime, timedelta
from pathlib import Path

import httpx

from check_his import AGENT, isolated_his, seed
from smoke_his import approve, operator_token
from station_client import ACTIONS, CONTEXT, CREATE, NOTE, TRANSITION


def fixtures():
    from app.database import SessionLocal
    from app.models import ImagingOrder, InpatientOrder, LabResult, MedicalRecord, OrderExecution, Patient, Prescription

    with SessionLocal() as db:
        # The nursing queue groups pending executions by their scheduled time.
        order = db.query(InpatientOrder).one()
        order.status = 2
        order.priority = 1
        order.executions = [OrderExecution(planned_time=datetime.now() + timedelta(minutes=30), status=0)]
        db.commit()
        patient_id = db.query(Patient).one().patient_id
        return patient_id, {
            "doctor": [
                ("outpatient", db.query(MedicalRecord).one().medical_record_id, "complete"),
                ("inpatient", "A1", "round"),
            ],
            "nurse": [("nursing", "A1", "handoff")],
            "lab_technician": [
                ("imaging", db.query(ImagingOrder).one().imaging_order_id, "images"),
                ("laboratory", db.query(LabResult).one().lab_result_id, "sample"),
            ],
            "pharmacist": [("pharmacy", db.query(Prescription).one().prescription_id, "stock")],
        }


async def approvals(client, socket, role, patient_id, station, record_id, kind):
    from app.database import SessionLocal
    from app.station_models import StationEvent, StationTask

    async def confirm(operation, body):
        ticket = (await client.stdout.readline()).strip()
        if not ticket:
            raise AssertionError(f"{station} stopped before {operation}")
        await approve(socket, ticket, operation, {"body": body})
        client.stdin.write(b"approved\n")
        await client.stdin.drain()

    ref = dict(station=station, patient_id=patient_id, record_id=record_id)
    await confirm(CONTEXT, ref)
    await confirm(CREATE, dict(ref, kind=kind, priority=1, minutes=15))
    await confirm(CONTEXT, ref)
    with SessionLocal() as db:
        row = db.query(StationTask).filter_by(**ref).one()
        assert row.kind == kind and row.version == 1 and row.active == 1
        task_id = row.id
    await confirm(TRANSITION, dict(ref, task_id=task_id, version=1, action="claim"))
    await confirm(CONTEXT, ref)
    await confirm(TRANSITION, dict(ref, task_id=task_id, version=2, action="finish", note=NOTE))
    await confirm(CONTEXT, ref)
    with SessionLocal() as db:
        row = db.get(StationTask, task_id)
        assert row.active is None and row.closed_at is not None and row.version == 3
        events = db.query(StationEvent).filter_by(task_id=task_id).order_by(StationEvent.version).all()
        assert [(e.action, e.version) for e in events] == [("create", 1), ("claim", 2), ("finish", 3)]
        assert {e.actor_name for e in events} == {"mcp_" + role}
    print(station, role, "created, claimed, finished and verified", flush=True)


async def exercise(base, root):
    from app.access_control import base_permissions

    tokens = seed()
    patient_id, groups = fixtures()
    async with httpx.AsyncClient(
        base_url=base + "/", headers={"accesstoken": operator_token()}, trust_env=False, timeout=60
    ) as admin:
        for role, scenarios in groups.items():
            policy = base_permissions(role) | {"MCP " + code for code in ACTIONS}
            saved = await admin.put(
                "access/policies/role/" + role, json={"expected_version": 0, "allowed_permissions": sorted(policy)}
            )
            saved.raise_for_status()
            socket = root / (role + ".sock")
            audit = root / (role + ".log")
            client = await asyncio.create_subprocess_exec(
                str(AGENT / ".venv/bin/python"),
                "tests/station_client.py",
                cwd=AGENT,
                stdin=PIPE,
                stdout=PIPE,
                env={
                    "HOIM_API_BASE": base,
                    "HOIM_ACCESS_TOKEN": tokens[role],
                    "HOIM_HIS_REVIEW_SOCKET": str(socket),
                    "HOIM_AUDIT_FILE": str(audit),
                    "HOIM_HIS_MODULES": "station",
                },
            )
            try:
                async with asyncio.timeout(240):
                    client.stdin.write(json.dumps(scenarios).encode() + b"\n")
                    await client.stdin.drain()
                    for scenario in scenarios:
                        await approvals(client, socket, role, patient_id, *scenario)
                    assert await client.wait() == 0
            finally:
                if client.returncode is None:
                    client.kill()
                    await client.wait()
            outcomes = [json.loads(line)["outcome"] for line in audit.read_text().splitlines()]
            assert outcomes.count("approved") == outcomes.count("review_unavailable") == 7 * len(scenarios)


if __name__ == "__main__":
    if not __debug__:
        sys.exit("Tests require enabled assertions")
    with isolated_his() as (address, temp):
        asyncio.run(exercise(address, Path(temp)))
