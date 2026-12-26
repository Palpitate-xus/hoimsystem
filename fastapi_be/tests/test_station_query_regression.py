"""Station lists must serialize assigned staff and batch related rows."""

from datetime import datetime

import pytest
from sqlalchemy import event

from app.models import Admission, ImagingFilm, ImagingOrder, ImagingReport, InpatientOrder, NursingRecord, OrderExecution
from app.routers.imaging import get_imaging_film_list, get_imaging_order_list, get_imaging_report_list


@pytest.mark.asyncio
async def test_assigned_nurse_and_pending_worklist(async_client, db_session, seed_data, auth_headers):
    now = datetime.now()
    nurse = seed_data["nurse_user"]
    patient = seed_data["patient"]
    doctor = seed_data["doctor"]
    admission = Admission(patient_id=patient.patient_id, doctor_id=doctor.doctor_id, status=1, admission_time=now, create_time=now)
    db_session.add(admission)
    db_session.flush()
    order = InpatientOrder(admission_id=admission.admission_id, patient_id=patient.patient_id, doctor_id=doctor.doctor_id, category="nursing", start_time=now, create_time=now)
    db_session.add(order)
    db_session.flush()
    db_session.add_all(
        [
            NursingRecord(admission_id=admission.admission_id, patient_id=patient.patient_id, nurse_id=nurse.user_id, record_time=now, create_time=now),
            OrderExecution(order_id=order.order_id, nurse_id=nurse.user_id, planned_time=now, status=0),
            OrderExecution(order_id=order.order_id, planned_time=now, status=0),
        ]
    )
    db_session.commit()
    headers = auth_headers(nurse.username)
    for url, names in [
        ("/api/nursingRecord/getList", [nurse.username]),
        ("/api/inpatientOrder/getExecutionList", ["", nurse.username]),
    ]:
        response = await async_client.get(url, params={"admission_id": admission.admission_id}, headers=headers)
        assert response.status_code == 200
        rows = response.json()["data"]
        assert sorted(row["nurse_name"] for row in rows) == names
        assert all(row["patient_id"] == patient.patient_id and row["patient_name"] == patient.name for row in rows)


@pytest.mark.parametrize("get_rows", [get_imaging_order_list, get_imaging_report_list, get_imaging_film_list])
def test_imaging_worklist_uses_one_select(get_rows, db_session, seed_data):
    now = datetime.now()
    operator = seed_data["lab_tech_user"]
    for index in range(12):
        patient = seed_data["patient" if index % 2 else "patient2"]
        order = ImagingOrder(patient_id=patient.patient_id, doctor_id=seed_data["doctor"].doctor_id, modality="CT", body_part="胸部", create_time=now, accession_no=f"fixture-{index}")
        db_session.add(order)
        db_session.flush()
        db_session.add_all(
            [
                ImagingReport(imaging_order_id=order.imaging_order_id, author_id=operator.user_id, report_time=now, impression=f"报告{index}"),
                ImagingFilm(imaging_order_id=order.imaging_order_id, requester_id=operator.user_id, create_time=now, delivery_type="print", copies=1),
            ]
        )
    db_session.flush()
    db_session.expire_all()
    db_session.refresh(operator)
    queries = []

    def capture(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            queries.append(statement)

    connection = db_session.connection()
    event.listen(connection, "before_cursor_execute", capture)
    try:
        rows = get_rows(current_user=operator, db=db_session)["data"]
    finally:
        event.remove(connection, "before_cursor_execute", capture)
    assert len(rows) == 12
    assert len(queries) == 1
    assert {row["patient_id"] for row in rows} == {seed_data["patient"].patient_id, seed_data["patient2"].patient_id}
    if get_rows != get_imaging_film_list:
        assert all(row["report"]["impression"] == "报告" + row["accession_no"].split("-")[1] for row in rows)
        assert all(row["doctor_name"] == seed_data["doctor"].name for row in rows)
