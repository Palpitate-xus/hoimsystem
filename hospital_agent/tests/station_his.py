"""Verify six live station workflows and their independent host decisions on disposable SQLite."""

import asyncio
import sys
from datetime import datetime, timedelta
from pathlib import Path

from check_his import isolated_his, seed
from reviewed_fixture import reviewed_client
from smoke_his import operator_token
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


async def approvals(confirm, role, patient_id, station, record_id, kind):
    from app.database import SessionLocal
    from app.station_models import StationEvent, StationTask

    ref = dict(station=station, patient_id=patient_id, record_id=record_id)
    await confirm(CONTEXT, body=ref)
    await confirm(CREATE, body=dict(ref, kind=kind, priority=1, minutes=15))
    await confirm(CONTEXT, body=ref)
    with SessionLocal() as db:
        row = db.query(StationTask).filter_by(**ref).one()
        assert row.kind == kind and row.version == 1 and row.active == 1
        task_id = row.id
    await confirm(TRANSITION, body=dict(ref, task_id=task_id, version=1, action="claim"))
    await confirm(CONTEXT, body=ref)
    await confirm(TRANSITION, body=dict(ref, task_id=task_id, version=2, action="finish", note=NOTE))
    await confirm(CONTEXT, body=ref)
    with SessionLocal() as db:
        row = db.get(StationTask, task_id)
        assert row.active is None and row.closed_at is not None and row.version == 3
        events = db.query(StationEvent).filter_by(task_id=task_id).order_by(StationEvent.version).all()
        assert [(e.action, e.version) for e in events] == [("create", 1), ("claim", 2), ("finish", 3)]
        assert {e.actor_name for e in events} == {"mcp_" + role}
    print(station, role, "created, claimed, finished and verified", flush=True)


async def exercise(base, root):
    tokens = seed()
    admin = operator_token()
    patient_id, groups = fixtures()
    for role, scenarios in groups.items():
        async with reviewed_client(
            base,
            root,
            tokens[role],
            admin,
            role,
            "station",
            ACTIONS,
            "station_client.py",
            scenarios,
            decisions=7 * len(scenarios),
        ) as (confirm, _):
            for scenario in scenarios:
                await approvals(confirm, role, patient_id, *scenario)


if __name__ == "__main__":
    if not __debug__:
        sys.exit("Tests require enabled assertions")
    with isolated_his() as (address, temp):
        asyncio.run(exercise(address, Path(temp)))
