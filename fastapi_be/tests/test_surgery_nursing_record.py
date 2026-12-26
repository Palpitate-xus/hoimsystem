import datetime

import pytest

from app.models import Admission, SurgeryApplication, SurgerySchedule


@pytest.mark.asyncio
class TestSurgeryNursingRecord:
    async def test_surgery_nursing_phases(self, async_client, seed_data, auth_headers, db_session):
        admission = Admission(admission_id="surgery-nursing-admission", admission_no="ZYSURG001", patient_id=seed_data["patient"].patient_id, status=1, admission_time=datetime.datetime.now(), create_time=datetime.datetime.now())
        application = SurgeryApplication(application_id="surgery-nursing-application", admission_id=admission.admission_id, patient_id=admission.patient_id, surgery_name="腹腔镜手术", status=2, create_time=datetime.datetime.now())
        schedule = SurgerySchedule(schedule_id="surgery-nursing-schedule", application_id=application.application_id, patient_id=admission.patient_id, surgery_date=datetime.date.today(), status=0, create_time=datetime.datetime.now())
        db_session.add_all([admission, application, schedule])
        db_session.commit()
        headers = auth_headers(seed_data["nurse_user"].username)
        path = "/api/surgeryNursingRecord/schedules"
        params = {"surgery_date": schedule.surgery_date.isoformat()}
        options = await async_client.get(path, headers=headers, params=params)
        assert options.json()["data"] == [{
            "schedule_id": schedule.schedule_id,
            "patient_id": admission.patient_id,
            "patient_name": seed_data["patient"].name,
            "surgery_name": application.surgery_name,
            "operating_room": None,
            "start_time": None,
        }]
        tomorrow = schedule.surgery_date + datetime.timedelta(days=1)
        other_day = await async_client.get(path, headers=headers, params={"surgery_date": tomorrow.isoformat()})
        assert other_day.json()["data"] == []
        full_schedule = await async_client.get("/api/surgerySchedule/getList", headers=headers)
        assert full_schedule.status_code == 403

        response = await async_client.post("/api/surgeryNursingRecord/create", headers=auth_headers(seed_data["nurse_user"].username), json={"schedule_id": schedule.schedule_id, "patient_id": admission.patient_id, "phase": 1, "checklist": "器械、纱布、标本核对完成", "instrument_count": "器械 20 件", "specimen": "阑尾标本"})
        assert response.json()["code"] == 200
        assert response.json()["data"]["phase_text"] == "术中"


        # A schedule may be reassigned or cancelled after the picker was opened.
        for assignee, status in [(seed_data["doctor_user"].user_id, 0), (None, 3)]:
            schedule.scrub_nurse_id = assignee
            schedule.status = status
            db_session.commit()
            hidden = await async_client.get(path, headers=headers, params=params)
            assert hidden.json()["data"] == []
            refused = await async_client.post(
                "/api/surgeryNursingRecord/create",
                headers=headers,
                json={"schedule_id": schedule.schedule_id, "patient_id": admission.patient_id,
                      "phase": 2, "checklist": "清点"},
            )
            assert refused.json()["code"] != 200
