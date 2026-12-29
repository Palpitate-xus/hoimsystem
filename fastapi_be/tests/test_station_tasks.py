import json
from datetime import datetime, timedelta

import pytest

from app.access_control import base_permissions
from app.access_models import AccessPolicy
from app.models import Admission, Charge, ImagingOrder, InpatientOrder, LabOrder, LabResult, MedicalRecord, OrderExecution, PrePha, Prescription
from app.station_models import StationEvent, StationTask

pytestmark = pytest.mark.asyncio


@pytest.fixture(autouse=True)
def reset_sources(db_session):
    # The project fixture otherwise shares workflow rows within the module.
    for model in (AccessPolicy, StationEvent, StationTask, OrderExecution, InpatientOrder, Admission, LabResult, LabOrder, ImagingOrder, MedicalRecord, Charge, PrePha, Prescription):
        db_session.query(model).delete()
    db_session.commit()


@pytest.fixture
def call(async_client, auth_headers, seed_data):
    async def request(role, path, payload, status=200):
        headers = auth_headers(seed_data[role + "_user"].username)
        url = "/api/station/" + path
        if path == "board":
            response = await async_client.get(url, headers=headers, params=payload)
        else:
            response = await async_client.post(url, headers=headers, json=payload)
        assert response.status_code == status, (payload, response.text[:300])
        if status == 200:
            assert "no-store" in response.headers["cache-control"]
            return response.json()["data"]

    return request


@pytest.fixture
def records(db_session, seed_data):
    now = datetime.now()
    patient = seed_data["patient"].patient_id
    doctor = seed_data["doctor"].doctor_id
    link = dict(patient_id=patient, doctor_id=doctor)
    db_session.add_all(
        [
            Admission(**link, admission_id="stay", status=1, admission_no="IP-2", admission_time=now),
            ImagingOrder(**link, imaging_order_id="scan", modality="MR", body_part="演示", create_time=now, status=2, priority=1),
            LabOrder(**link, lab_order_id="order", check_type="演示", status=1),
        ]
    )
    db_session.flush()
    db_session.add_all(
        [
            LabResult(lab_result_id="test", lab_order_id="order", audit_status=0, critical_status=2, abnormal_flag=1),
            InpatientOrder(**link, admission_id="stay", order_id="rx", category="drug", status=2, priority=1),
        ]
    )
    db_session.flush()
    db_session.add(OrderExecution(order_id="rx", status=0, planned_time=now - timedelta(hours=1)))
    db_session.commit()
    return {"station": "nursing", "record_id": "stay", "patient_id": patient}


@pytest.mark.parametrize(
    "station,role,kind,group",
    [
        ("outpatient", "doctor", "complete", None),
        ("inpatient", "doctor", "round", "紧急医嘱"),
        ("nursing", "nurse", "handoff", "已过计划时间"),
        ("imaging", "lab_tech", "images", "急诊未完成"),
        ("laboratory", "lab_tech", "sample", "危急值待闭环"),
        ("pharmacy", "pharmacist", "stock", None),
    ],
)
async def test_all_boards_link_to_authorized_sources(call, records, station, role, kind, group):
    board = await call(role, "board", dict(station=station))
    assert sum(lane["count"] for lane in board["lanes"]) == 1
    if group:
        assert board["lanes"][0]["label"] == group and board["lane"] == "0"
    item = board["items"][0]
    ref = dict(station=station, record_id=item["record_id"], patient_id=item["patient_id"])
    data = await call(role, "context", ref)
    assert kind in data["kinds"] and not data["tasks"]
    await call(role, "task/create", dict(ref, kind=kind, priority=1, minutes=15))
    await call(role, "task/create", dict(ref, kind=kind, priority=1, minutes=15), 409)
    assert (await call(role, "board", dict(station=station, lane="open")))["items"][0]["priority"] == 1
    await call("patient", "board", dict(station=station), 403)
    await call("cashier", "context", ref, 403)


async def test_claim_handoff_and_finish_leave_original_execution_untouched(call, records, db_session):
    task = await call("nurse", "task/create", dict(records, kind="observe", priority=1, minutes=60, note="跟进记录"))
    change = dict(records, task_id=task["id"], version=1, action="claim")
    await call("admin", "task/transition", change)
    await call("nurse", "task/transition", change, 409)
    assert not (await call("nurse", "board", dict(station="nursing", lane="mine")))["items"]
    assert (await call("admin", "board", dict(station="nursing", lane="mine")))["items"]
    await call("nurse", "task/transition", dict(change, action="finish", version=2, note="其他人"), 403)
    await call("admin", "task/transition", dict(change, action="release", version=2, note="交班"), 200)
    await call("nurse", "task/transition", dict(change, version=3))
    await call("nurse", "task/transition", dict(change, action="finish", version=4, note="  "), 422)
    await call("nurse", "task/transition", dict(change, action="finish", version=4, note="已跟进"))
    context = await call("admin", "context", records)
    assert not context["tasks"]
    assert [e["action"] for e in context["events"]] == ["finish", "claim", "release", "claim", "create"]
    assert db_session.query(OrderExecution).one().status == 0
    await call("nurse", "task/create", dict(records, kind="observe", priority=0, minutes=60))


async def test_source_and_task_ownership(call, records, db_session, seed_data):
    await call("doctor", "context", records, 403)
    await call("nurse", "context", dict(records, patient_id=seed_data["patient2"].patient_id), 404)
    await call("nurse", "task/create", dict(records, kind="images", priority=1, minutes=30), 422)
    assert not (await call("director", "board", dict(station="inpatient")))["items"]
    assert not (await call("director", "board", dict(station="outpatient")))["items"]
    task = await call("nurse", "task/create", dict(records, kind="observe", priority=1, minutes=60))
    db_session.query(StationTask).update({"due_at": datetime.now() - timedelta(minutes=1)})
    db_session.commit()
    assert len((await call("nurse", "board", dict(station="nursing", lane="late")))["items"]) == 1
    change = dict(records, task_id=task["id"], action="cancel", version=1, note="取消")
    await call("admin", "task/transition", change, 403)
    await call("admin", "task/transition", dict(change, station="inpatient"), 409)
    await call("nurse", "task/transition", change)
    db_session.query(Admission).update({"status": 2})
    db_session.commit()
    await call("nurse", "context", records, 404)


async def test_assigned_doctor_cannot_read_unassigned_scans_or_notes(call, records, db_session, seed_data):
    db_session.add(AccessPolicy(kind="role", subject_key="doctor", data_scope="assigned"))
    db_session.add(
        ImagingOrder(
            patient_id=seed_data["patient2"].patient_id, doctor_id=seed_data["director_doctor"].doctor_id, imaging_order_id="foreign", modality="CT", body_part="演示", create_time=datetime.now()
        )
    )
    db_session.commit()
    for station in ("outpatient", "inpatient", "imaging"):
        visible = await call("doctor", "board", dict(station=station))
        assert len(visible["items"]) == 1
        row = visible["items"][0]
        ref = dict(station=station, record_id=row["record_id"], patient_id=row["patient_id"])
        data = await call("doctor", "context", ref)
        task = await call("doctor", "task/create", dict(ref, kind=next(iter(data["kinds"])), priority=0, minutes=60))
        await call("doctor", "task/transition", dict(ref, task_id=task["id"], version=1, action="claim"))
        assert len((await call("doctor", "board", dict(station=station, lane="mine")))["items"]) == 1
    await call("doctor", "context", dict(station="imaging", record_id="foreign", patient_id=seed_data["patient2"].patient_id), 404)


async def test_board_cannot_bypass_denied_source_or_secondary_read(call, records, db_session):
    allowed = base_permissions("nurse") - {"GET /api/inpatientOrder/getExecutionList", "POST /api/station/context"}
    policy = AccessPolicy(kind="role", subject_key="nurse", allowed_json=json.dumps(sorted(allowed)))
    db_session.add(policy)
    db_session.commit()
    board = await call("nurse", "board", dict(station="nursing"))
    assert [lane["label"] for lane in board["lanes"]] == ["入院未满24小时", "其他在院"]
    await call("nurse", "task/create", dict(records, kind="observe", priority=0, minutes=60), 403)
    policy.allowed_json = json.dumps(["GET /api/station/board", "POST /api/station/context"])
    db_session.commit()
    await call("nurse", "board", dict(station="nursing"), 403)
    await call("nurse", "context", records, 403)


async def test_recent_history_is_scoped_to_the_same_admission(call, records, db_session):
    from app.models import NursingRecord

    db_session.add_all([NursingRecord(admission_id=key, patient_id=records["patient_id"], note=key, record_time=datetime.now()) for key in ("stay", "prior")])
    db_session.commit()
    history = (await call("nurse", "context", records))["history"]
    assert [row["value"] for row in history["rows"]] == ["stay"]


async def test_board_paginates_before_opening_a_record(call, records, db_session, seed_data):
    db_session.add_all(
        [
            ImagingOrder(
                patient_id=records["patient_id"], doctor_id=seed_data["doctor"].doctor_id, imaging_order_id=f"row-{i}", modality="CT", body_part="演示", status=0, create_time=datetime(2026, 12, 1)
            )
            for i in range(10)
        ]
    )
    db_session.commit()
    pages = [await call("lab_tech", "board", dict(station="imaging", page=page, lane="1")) for page in (1, 2)]
    assert [len(page["items"]) for page in pages] == [8, 2]
    assert len({row["record_id"] for page in pages for row in page["items"]}) == 10
    await call("lab_tech", "board", dict(station="imaging", lane="invalid"), 422)


async def test_legacy_policy_without_station_entry_blocks_reads_and_mutations(call, records, db_session):
    task = await call("nurse", "task/create", dict(records, kind="observe", priority=1, minutes=60))
    legacy = sorted(code for code in base_permissions("nurse") if not code.startswith("APP "))
    db_session.add(AccessPolicy(kind="role", subject_key="nurse", allowed_json=json.dumps(legacy)))
    db_session.commit()
    await call("nurse", "board", dict(station="nursing"), 403)
    await call("nurse", "context", records, 403)
    await call("nurse", "task/create", dict(records, kind="handoff", priority=0, minutes=30), 403)
    await call("nurse", "task/transition", dict(records, task_id=task["id"], version=1, action="claim"), 403)
    assert db_session.query(StationTask).one().version == 1
    assert db_session.query(StationEvent).one().action == "create"
