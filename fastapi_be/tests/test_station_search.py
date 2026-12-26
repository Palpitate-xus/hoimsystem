"""Clinical stations search the full authorized worklist before paging it."""

from datetime import datetime

import pytest

from app.models import LabOrder, LabResult, MedicalRecord, Pharmaceutical, PrePha, Prescription, Registration

pytestmark = pytest.mark.asyncio
RECENT = datetime(2040, 1, 1)
OLDER = datetime(2020, 1, 1)
VISITS = "/api/medicalRecord/getList"
PRESCRIPTIONS = "/api/pharmacy/dispenseList"
REPORTS = "/api/labResult/getList"


@pytest.fixture
def list_rows(async_client, auth_headers, seed_data):
    async def get(path, role, **params):
        response = await async_client.get(path, headers=auth_headers(seed_data[role + "_user"].username), params=params)
        assert response.status_code == 200
        payload = response.json()
        assert payload["code"] == 200
        return payload

    return get


async def check_worklist(list_rows, path, role, prefix, keywords, status):
    field = "id" if path == REPORTS else "uuid"
    target = prefix + "-target"

    async def read(**params):
        return await list_rows(path, role, **params)

    first = await read()
    assert "total" not in first
    assert [row[field] for row in first["data"]] == [f"{prefix}-{i:02}" for i in reversed(range(20))]
    second = await read(keyword=prefix + "-", page=2, page_size=20)
    assert second["total"] == 21
    assert [row[field] for row in second["data"]] == [target]

    for keyword in keywords:
        result = await read(keyword=keyword, page_size=1, station_status=status)
        assert result["total"] == 1, keyword
        assert [row[field] for row in result["data"]] == [target]

    result = await read(page=1, station_record_id=target)
    assert result["total"] == 1
    assert [row[field] for row in result["data"]] == [target]
    assert (await read(station_record_id=target, station_status=1 - status))["data"] == []
    assert (await read(station_record_id=target[:-1]))["data"] == []
    assert (await read(station_record_id=target.upper()))["data"] == []
    assert (await read(keyword="%", page=1))["total"] == 0
    return result["data"][0]


async def test_visits_search_before_paging_and_restrict_exact_lookup(db_session, seed_data, list_rows):
    doctor = seed_data["doctor"]
    patient = seed_data["patient"]
    other = seed_data["patient2"]
    db_session.add_all(MedicalRecord(medical_record_id=f"visit-{i:02}", doctor=doctor, patient=patient, status=1, consultation_time=RECENT) for i in range(20))
    registration = Registration(registration_uuid="reg-marker", doctor=doctor, patient=other)
    db_session.add(registration)
    db_session.flush()
    db_session.add_all(
        [
            MedicalRecord(
                medical_record_id="visit-target", doctor=doctor, patient=other, symptom="特殊主诉", result="诊断甲", registration_uuid=registration.registration_uuid, status=0, consultation_time=OLDER
            ),
            MedicalRecord(medical_record_id="visit-foreign", doctor=seed_data["director_doctor"], patient=other, symptom="特殊主诉", status=1, consultation_time=RECENT),
        ]
    )
    db_session.commit()
    await check_worklist(list_rows, VISITS, "doctor", "visit", [other.name, "特殊主诉", "诊断甲", " REG-MARKER ", "VISIT-TARGET"], 0)

    assert (await list_rows(VISITS, "doctor", station_record_id="visit-foreign"))["data"] == []
    assert (await list_rows(VISITS, "director", station_record_id="visit-target"))["data"] == []
    assert (await list_rows(VISITS, "patient", station_record_id="visit-foreign"))["data"] == []
    assert (await list_rows(VISITS, "patient2", station_record_id="visit-target", station_status=0))["data"] == []
    signed = await list_rows(VISITS, "patient2", keyword=seed_data["director_doctor"].name, station_status=1, page=1)
    assert signed["total"] == 1
    assert signed["data"][0]["uuid"] == "visit-foreign"
    assert not {"patient_id", "patient_name", "registration_uuid"}.intersection(signed["data"][0])


async def test_pharmacy_search_counts_matching_prescriptions_once(db_session, seed_data, list_rows):
    db_session.add_all(Prescription(prescription_id=f"rx-{i:02}", doctor=seed_data["doctor"], patient=seed_data["patient"], status=0, create_time=RECENT) for i in range(20))
    doctor, patient = seed_data["director_doctor"], seed_data["patient2"]
    target = Prescription(prescription_id="rx-target", doctor=doctor, patient=patient, status=1, create_time=OLDER)
    target.pre_phas = [PrePha(pharmaceutical=Pharmaceutical(name=name), number=1) for name in ("同名测试片", "同名测试胶囊")]
    db_session.add_all([target, Prescription(prescription_id="rx-cancelled", doctor=doctor, patient=patient, status=3, create_time=RECENT)])
    db_session.commit()

    row = await check_worklist(list_rows, PRESCRIPTIONS, "pharmacist", "rx", [patient.name, doctor.name, "同名测试", "RX-TARGET"], 1)
    assert len(row["phas"]) == 2
    assert (await list_rows(PRESCRIPTIONS, "pharmacist", station_record_id="rx-cancelled", station_status=3))["data"] == []


async def test_reports_search_id_or_clinical_fields_and_filter_audit_status(db_session, seed_data, list_rows):
    db_session.add_all(LabResult(lab_result_id=f"report-{i:02}", audit_status=1, report_time=RECENT) for i in range(20))
    order = LabOrder(patient=seed_data["patient"], doctor=seed_data["doctor"], check_type="测试项目", status=1)
    db_session.add(LabResult(lab_result_id="report-target", lab_order=order, audit_status=0, result="特殊结果", report_time=OLDER))
    db_session.commit()
    await check_worklist(list_rows, REPORTS, "lab_tech", "report", ["测试项目", "特殊结果", " REPORT-TARGET "], 0)


@pytest.mark.parametrize("path,role", [(VISITS, "doctor"), (PRESCRIPTIONS, "pharmacist"), (REPORTS, "lab_tech")])
async def test_invalid_station_filters_never_fall_back_to_first_page(async_client, auth_headers, seed_data, path, role):
    headers = auth_headers(seed_data[role + "_user"].username)
    for params in [{"station_record_id": ""}, {"station_record_id": "record "}, {"station_record_id": "a" * 37}, {"station_status": "pending"}]:
        response = await async_client.get(path, headers=headers, params=params)
        assert response.status_code == 422
