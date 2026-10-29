"""Homepage totals are complete, calendar-bounded and scoped before aggregation."""

import datetime as dt
import json
from decimal import Decimal

import pytest
from sqlalchemy import event

from app import dashboard
from app.access_control import base_permissions, permission_catalog
from app.access_models import AccessPolicy
from app.database import Base
from app.models import Admission, Appointment, Bed, Charge, Department, FamilyMember, Notice, Patient, Payment, Prescription, Registration, User, Ward
from tests.conftest import engine

TODAY = dt.date(2026, 10, 29)
NOW = dt.datetime(2026, 10, 29, 12, 0)
OVERVIEW = "GET /api/dashboard/overview"


@pytest.fixture(autouse=True)
def isolated_dashboard_database(monkeypatch):
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    permission_catalog.cache_clear()
    monkeypatch.setattr(dashboard, "dashboard_now", lambda: NOW)
    yield


@pytest.fixture
def case(seed_data, db_session):
    seed_data["prescription"].status = 2
    seed_data["charge"].status = 1
    seed_data["notice"].expiredtime = NOW - dt.timedelta(days=1)
    other = Patient(identity="999999199001011234", name="PRIVATE-NOT-IN-SCOPE")
    db_session.add(other)
    db_session.commit()
    return {**seed_data, "other": other}


def add_visits(db, case, model, count=1, *, day=TODAY, status=0, patient=None, doctor=None, department=None):
    rows = []
    for _ in range(count):
        item = model(
            patient_id=(patient or case["patient"]).patient_id,
            doctor_id=(doctor or case["doctor"]).doctor_id,
            department_id=(department or case["department"]).department_id,
            time=day if model is Appointment else dt.datetime.combine(day, dt.time(9)),
            status=status,
        )
        if model is Appointment:
            item.appointment_time = NOW
            item.confirmed = 0
        db.add(item)
        rows.append(item)
    return rows


def add_prescription(db, case, *, patient=None, doctor=None, status=0, amount=None, payment_status=None, paid_time=None, refunded_time=None):
    prescription = Prescription(patient_id=(patient or case["patient"]).patient_id, doctor_id=(doctor or case["doctor"]).doctor_id, status=status, create_time=NOW)
    db.add(prescription)
    db.flush()
    if amount is not None:
        charge_status = 2 if payment_status == 3 else 1 if payment_status == 1 else 0
        charge = Charge(prescription_id=prescription.prescription_id, amount=Decimal(amount), status=charge_status, charge_time=NOW - dt.timedelta(days=90), time=paid_time)
        db.add(charge)
        db.flush()
        if payment_status is not None:
            db.add(Payment(charge_id=charge.charge_id, payment_no="DB-" + charge.charge_id[:24], amount=Decimal(amount), status=payment_status, paid_time=paid_time, refunded_time=refunded_time, create_time=NOW))
    return prescription


async def overview(client, auth, user, days=7):
    response = await client.get("/api/dashboard/overview", params={"days": days}, headers=auth(user.username))
    assert response.status_code == 200, response.text
    return response.json()["data"]


def metrics(data):
    return {item["key"]: item for item in data["metrics"]}


def restrict(db, user, codes, *, kind="user", data_scope="existing", disabled=False):
    db.add(AccessPolicy(kind=kind, subject_key=str(user.user_id) if kind == "user" else user.user_role, version=1, allowed_json=json.dumps(sorted(codes)) if codes is not None else None, data_scope=data_scope, disabled=disabled))
    db.commit()
    db.info.pop("access_policy_cache", None)


@pytest.mark.asyncio
async def test_full_totals_exceed_twenty_and_exclude_cancelled_and_other_dates(case, db_session, async_client, auth_headers):
    add_visits(db_session, case, Registration, 41)
    add_visits(db_session, case, Registration, 4, status=3)
    add_visits(db_session, case, Registration, 2, day=TODAY - dt.timedelta(days=1))
    add_visits(db_session, case, Registration, 6, day=TODAY + dt.timedelta(days=1))
    add_visits(db_session, case, Registration, 7, day=TODAY - dt.timedelta(days=40))
    add_visits(db_session, case, Appointment, 3)
    add_visits(db_session, case, Appointment, 8, status=2)
    add_visits(db_session, case, Appointment, 2, day=TODAY - dt.timedelta(days=1), status=1)
    for _ in range(24):
        add_prescription(db_session, case, status=0)
    for _ in range(22):
        add_prescription(db_session, case, status=1)
    db_session.commit()
    data = await overview(async_client, auth_headers, case["super_admin_user"])
    values = metrics(data)
    assert values["registrations"]["value"] == 41 and values["registrations"]["previous"] == 2
    assert values["appointments"]["value"] == 3 and values["appointments"]["previous"] == 2
    assert values["pending_prescriptions"]["value"] == 24
    assert values["pending_dispensing"]["value"] == 22
    assert data["trend"]["dates"] == [(TODAY - dt.timedelta(days=6-index)).isoformat() for index in range(7)]
    assert {s["key"]: s["data"][-1] for s in data["trend"]["series"]} == {"registrations": 41, "appointments": 3}
    assert data["departments"] == [{"id": case["department"].department_id, "name": case["department"].name, "registrations": 43, "appointments": 5, "total": 48}]
    assert not any("患者" in item["label"] for item in data["metrics"] if item["key"] in {"registrations", "appointments"})


@pytest.mark.asyncio
@pytest.mark.parametrize("days", [7, 30])
async def test_trend_zero_fills_and_uses_inclusive_start_exclusive_end(case, db_session, async_client, auth_headers, days):
    first = TODAY - dt.timedelta(days=days-1)
    add_visits(db_session, case, Registration, day=first)
    add_visits(db_session, case, Registration, day=first-dt.timedelta(days=1))
    tomorrow = add_visits(db_session, case, Registration, day=TODAY+dt.timedelta(days=1))[0]
    tomorrow.time = dt.datetime.combine(TODAY+dt.timedelta(days=1), dt.time.min)
    db_session.commit()
    data = await overview(async_client, auth_headers, case["admin_user"], days)
    registration = next(s for s in data["trend"]["series"] if s["key"] == "registrations")
    assert data["days"] == days and len(registration["data"]) == days
    assert registration["data"] == [1] + [0] * (days-1)
    assert data["today"] == TODAY.isoformat()


@pytest.mark.asyncio
@pytest.mark.parametrize("days", [0, 1, 8, 31, 366, "bad"])
async def test_unsupported_windows_are_rejected(case, async_client, auth_headers, days):
    response = await async_client.get("/api/dashboard/overview", params={"days": days}, headers=auth_headers(case["admin_user"].username))
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_receipts_use_actual_payment_and_refund_days_and_decimal_amounts(case, db_session, async_client, auth_headers):
    add_prescription(db_session, case, amount="100.10", payment_status=1, paid_time=NOW)
    add_prescription(db_session, case, amount="30.20", payment_status=3, paid_time=NOW, refunded_time=NOW)
    add_prescription(db_session, case, amount="20.05", payment_status=3, paid_time=NOW-dt.timedelta(days=20), refunded_time=NOW)
    add_prescription(db_session, case, amount="9.75", payment_status=1, paid_time=NOW-dt.timedelta(days=1))
    add_prescription(db_session, case, amount="4.25", payment_status=3, paid_time=NOW-dt.timedelta(days=20), refunded_time=NOW-dt.timedelta(days=1))
    add_prescription(db_session, case, amount="500.00", payment_status=2, paid_time=NOW)
    add_prescription(db_session, case, amount="7.11")
    db_session.commit()
    data = await overview(async_client, auth_headers, case["cashier_user"])
    assert data["payments"] == {"paid": "130.30", "refunded": "50.25", "net": "80.05", "pending": "507.11"}
    assert metrics(data)["net_receipts"]["value"] == "80.05"
    assert metrics(data)["net_receipts"]["previous"] == "5.50"
    assert next(t for t in data["todos"] if t["key"] == "pending_payments")["value"] == 2


@pytest.mark.asyncio
async def test_patient_family_is_only_applied_to_appointment_and_registration(case, db_session, async_client, auth_headers):
    db_session.add(FamilyMember(owner_patient_id=case["patient"].patient_id, member_patient_id=case["patient2"].patient_id, relation="家属", create_time=NOW, update_time=NOW))
    for model in (Appointment, Registration):
        add_visits(db_session, case, model)
        add_visits(db_session, case, model, 2, patient=case["patient2"])
        add_visits(db_session, case, model, 9, patient=case["other"])
    add_prescription(db_session, case, amount="8.15", payment_status=1, paid_time=NOW)
    add_prescription(db_session, case, patient=case["patient2"], amount="200.00", payment_status=1, paid_time=NOW)
    add_prescription(db_session, case, patient=case["other"], amount="300.00", payment_status=1, paid_time=NOW)
    db_session.commit()
    data = await overview(async_client, auth_headers, case["patient_user"])
    assert data["scope"]["kind"] == "patient"
    assert metrics(data)["appointments"]["value"] == metrics(data)["registrations"]["value"] == 3
    assert metrics(data)["pending_prescriptions"]["value"] == 1
    assert data["payments"]["paid"] == "8.15"
    assert data["beds"] is None and "inpatients" not in metrics(data)
    assert "PRIVATE-NOT-IN-SCOPE" not in json.dumps(data, ensure_ascii=False)


@pytest.mark.asyncio
@pytest.mark.parametrize("assigned", [False, True])
async def test_doctor_scope_is_own_rows_and_assigned_policy_applies_to_nested_aggregates(case, db_session, async_client, auth_headers, assigned):
    for model in (Appointment, Registration):
        add_visits(db_session, case, model, 2)
        private = Department(name="PRIVATE-OTHER-DEPARTMENT")
        db_session.add(private)
        db_session.flush()
        add_visits(db_session, case, model, 5, patient=case["other"], doctor=case["director_doctor"], department=private)
    add_prescription(db_session, case, status=0)
    add_prescription(db_session, case, status=0, doctor=case["director_doctor"], patient=case["other"])
    if assigned:
        restrict(db_session, case["doctor_user"], None, data_scope="assigned")
    db_session.commit()
    data = await overview(async_client, auth_headers, case["doctor_user"])
    assert data["scope"]["kind"] == "clinician"
    assert metrics(data)["appointments"]["value"] == metrics(data)["registrations"]["value"] == 2
    assert metrics(data)["pending_prescriptions"]["value"] == 1
    assert data["payments"] is None and data["beds"] is None
    assert sum(d["total"] for d in data["departments"]) == 4
    assert "PRIVATE-OTHER-DEPARTMENT" not in json.dumps(data)


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["doctor", "director", "patient"])
async def test_unbound_accounts_never_fall_back_to_hospital_totals(case, db_session, async_client, auth_headers, role):
    add_visits(db_session, case, Appointment, 9)
    add_visits(db_session, case, Registration, 9)
    user = User(username="unbound-" + role, password="not-used", user_role=role)
    db_session.add(user)
    db_session.commit()
    data = await overview(async_client, auth_headers, user)
    assert metrics(data)["appointments"]["value"] == metrics(data)["registrations"]["value"] == 0
    assert all(sum(s["data"]) == 0 for s in data["trend"]["series"])
    assert data["departments"] == [] and data["beds"] is None
    assert data["payments"] is None or data["payments"] == {"paid": "0.00", "refunded": "0.00", "net": "0.00", "pending": "0.00"}


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["role", "user"])
async def test_source_permissions_are_checked_inside_overview_not_only_on_lists(case, db_session, async_client, auth_headers, kind):
    add_visits(db_session, case, Registration, 3)
    restrict(db_session, case["admin_user"], {OVERVIEW}, kind=kind)
    data = await overview(async_client, auth_headers, case["admin_user"])
    assert data["metrics"] == data["todos"] == data["departments"] == []
    assert data["trend"]["series"] == []
    assert data["payments"] is data["beds"] is data["notices"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["role", "user"])
async def test_dashboard_endpoint_itself_can_be_revoked(case, db_session, async_client, auth_headers, kind):
    restrict(db_session, case["doctor_user"], base_permissions("doctor") - {OVERVIEW}, kind=kind)
    response = await async_client.get("/api/dashboard/overview", headers=auth_headers(case["doctor_user"].username))
    assert response.status_code == 403


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["role", "user"])
async def test_disabled_accounts_cannot_read_any_dashboard(case, db_session, async_client, auth_headers, kind):
    restrict(db_session, case["doctor_user"], None, kind=kind, disabled=True)
    response = await async_client.get("/api/dashboard/overview", headers=auth_headers(case["doctor_user"].username))
    assert response.status_code == 403


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["nurse_user", "cashier_user", "pharmacist_user", "guide_user", "lab_tech_user", "registrar_user"])
async def test_other_workstations_only_receive_their_original_module_qualification(case, db_session, async_client, auth_headers, name):
    add_visits(db_session, case, Appointment, 3)
    add_visits(db_session, case, Registration, 5)
    add_prescription(db_session, case, status=0)
    db_session.commit()
    data = await overview(async_client, auth_headers, case[name])
    keys = metrics(data)
    assert data["scope"]["kind"] == "workstation"
    assert "registrations" not in keys
    assert ("appointments" in keys) == (name in {"cashier_user", "registrar_user"})
    assert ("pending_prescriptions" in keys) == (name == "pharmacist_user")
    assert (data["payments"] is not None) == (name == "cashier_user")
    assert (data["beds"] is not None) == (name == "nurse_user")


@pytest.mark.asyncio
async def test_beds_are_physical_states_in_active_wards_and_inpatients_are_distinct(case, db_session, async_client, auth_headers):
    ward = Ward(name="在用病区", department_id=case["department"].department_id, status=0)
    closed = Ward(name="停用病区", department_id=case["department"].department_id, status=1)
    db_session.add_all([ward, closed])
    db_session.flush()
    db_session.add_all(Bed(ward_id=ward.ward_id, bed_no=str(i), status=status) for i, status in enumerate((0, 0, 1, 2, 3)))
    db_session.add(Bed(ward_id=closed.ward_id, bed_no="closed", status=1))
    db_session.add_all(Admission(patient_id=patient.patient_id, status=status) for patient, status in ((case["patient"], 1), (case["patient"], 1), (case["patient2"], 2)))
    db_session.commit()
    data = await overview(async_client, auth_headers, case["nurse_user"])
    assert data["beds"] == {"total": 5, "occupied": 1, "available": 2, "unavailable": 2, "occupancy_rate": 20.0}
    assert metrics(data)["inpatients"]["value"] == 1


@pytest.mark.asyncio
async def test_notices_are_bounded_sorted_current_and_role_scoped(case, db_session, async_client, auth_headers):
    for i in range(23):
        db_session.add(Notice(title=f"公告{i}", content="公开公告", towho="all", sendtime=NOW-dt.timedelta(minutes=i+1), expiredtime=NOW+dt.timedelta(days=1), isemergency=0))
    db_session.add_all([
        Notice(title="紧急公告", content="优先显示", towho="all", sendtime=NOW-dt.timedelta(days=1), isemergency=1),
        Notice(title="医生专属", content="DOCTOR-ONLY", towho="医生", sendtime=NOW, isemergency=0),
        Notice(title="过期", content="EXPIRED-PRIVATE", towho="all", sendtime=NOW-dt.timedelta(days=1), expiredtime=NOW, isemergency=1),
        Notice(title="未来", content="FUTURE-PRIVATE", towho="all", sendtime=NOW+dt.timedelta(seconds=1), isemergency=1),
    ])
    db_session.commit()
    data = await overview(async_client, auth_headers, case["patient_user"])
    assert data["notices"]["total"] == 24 and len(data["notices"]["items"]) == 5
    assert data["notices"]["items"][0]["title"] == "紧急公告"
    assert all(marker not in json.dumps(data) for marker in ("DOCTOR-ONLY", "EXPIRED-PRIVATE", "FUTURE-PRIVATE"))


@pytest.mark.asyncio
async def test_department_top_five_is_ranked_by_combined_exact_counts(case, db_session, async_client, auth_headers):
    for index in range(7):
        department = Department(name=f"业务科室{index}")
        db_session.add(department)
        db_session.flush()
        add_visits(db_session, case, Registration, index+1, department=department)
        add_visits(db_session, case, Appointment, 7-index, department=department)
    db_session.commit()
    data = await overview(async_client, auth_headers, case["admin_user"])
    assert len(data["departments"]) == 5
    assert all(d["total"] == 8 for d in data["departments"])
    assert [d["id"] for d in data["departments"]] == sorted(d["id"] for d in data["departments"])


@pytest.mark.asyncio
async def test_zero_data_is_real_zero_and_query_count_is_constant_under_growing_rows(case, db_session, async_client, auth_headers, request):
    headers = auth_headers(case["super_admin_user"].username)
    counts = []
    for extra in (0, 65):
        add_visits(db_session, case, Registration, extra)
        for _ in range(extra):
            db_session.add(Notice(title="有界查询", content="不会按公告关联作者加载", towho="all", sendtime=NOW, isemergency=0, writer_id=case["admin_user"].user_id))
        db_session.commit()
        statements = []

        def record(_connection, _cursor, statement, _parameters, _context, _many):
            if statement.lstrip().upper().startswith("SELECT"):
                statements.append(statement)

        event.listen(engine, "before_cursor_execute", record)
        try:
            response = await async_client.get("/api/dashboard/overview", headers=headers)
        finally:
            event.remove(engine, "before_cursor_execute", record)
        assert response.status_code == 200, response.text
        assert response.headers["Cache-Control"] == "private, no-store"
        data = response.json()["data"]
        counts.append(len(statements))
        assert len(statements) <= 20
        if not extra:
            assert metrics(data)["registrations"]["value"] == 0
            assert data["beds"]["total"] == 0 and data["beds"]["occupancy_rate"] == 0
            assert data["payments"] == {"paid": "0.00", "refunded": "0.00", "net": "0.00", "pending": "0.00"}
        else:
            assert metrics(data)["registrations"]["value"] == extra
            assert data["notices"]["total"] == extra and len(data["notices"]["items"]) == 5
    assert counts[0] == counts[1]
    request.node.user_properties.append(("select_query_counts_zero_and_65_rows", json.dumps(counts)))


@pytest.mark.asyncio
async def test_authentication_is_required(async_client):
    assert (await async_client.get("/api/dashboard/overview")).status_code == 401
