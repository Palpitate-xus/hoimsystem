"""Authorization of shared worklists and the optional local MCP bridge."""

from datetime import datetime

import pytest

from app.models import Admission, InpatientOrder


@pytest.mark.asyncio
async def test_inpatient_list_requires_current_assignment(async_client, db_session, seed_data, auth_headers):
    def admit(doctor, status=1):
        return Admission(
            patient_id=seed_data["patient"].patient_id,
            doctor_id=seed_data[doctor].doctor_id,
            department_id=seed_data["department"].department_id,
            status=status,
            admission_time=datetime.now(),
            create_time=datetime.now(),
        )

    mine, other = admit("doctor"), admit("director_doctor")
    db_session.add_all([mine, other, admit("doctor", status=2)])
    db_session.commit()
    path = "/api/admission/getInpatientList"

    async def list_for(role, **params):
        result = await async_client.get(path, headers=auth_headers(seed_data[role + "_user"].username), params=params)
        assert result.status_code == 200
        rows = result.json()["data"]
        assert all("patient_identity" not in row for row in rows)
        return {row["admission_id"] for row in rows}

    assert await list_for("doctor") == {mine.admission_id}
    assert await list_for("director") == {other.admission_id}
    assert await list_for("doctor", doctor_id=other.doctor_id) == set()
    assert await list_for("nurse") == {mine.admission_id, other.admission_id}
    denied = await async_client.get(path, headers=auth_headers(seed_data["cashier_user"].username))
    assert denied.status_code == 403


@pytest.mark.asyncio
async def test_current_orders_filter_precedes_pagination(async_client, db_session, seed_data, auth_headers):
    now = datetime.now()
    patient_id = seed_data["patient"].patient_id
    doctor_id = seed_data["doctor"].doctor_id
    admission = Admission(
        patient_id=patient_id,
        doctor_id=doctor_id,
        department_id=seed_data["department"].department_id,
        status=1,
        admission_time=now,
        create_time=now,
    )
    db_session.add(admission)
    db_session.flush()
    for i, state in enumerate([4, 3, 2, 1, 0]):
        db_session.add(
            InpatientOrder(
                order_id=f"station-order-{i}",
                admission_id=admission.admission_id,
                patient_id=patient_id,
                doctor_id=doctor_id,
                category="nursing",
                status=state,
                start_time=now,
                create_time=now,
            )
        )
    db_session.commit()
    params = {"admission_id": admission.admission_id, "page_size": 2, "active_only": True}
    headers = auth_headers(seed_data["doctor_user"].username)
    for page, expected in [(1, [2, 1]), (2, [0])]:
        response = await async_client.get("/api/inpatientOrder/getList", headers=headers, params={**params, "page": page})
        assert response.status_code == 200
        assert response.json()["total"] == 3
        assert [row["status"] for row in response.json()["data"]] == expected
