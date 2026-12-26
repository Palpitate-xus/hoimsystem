"""One-time fixtures for test_all_endpoints.py on a fresh, local PostgreSQL DB."""

import datetime as dt
import os

from sqlalchemy.engine import make_url

from test_all_endpoints import ADM_ID, D_ID, DEPT_ID, IDENTITY, MR_ID, PR_ID, P_ID


def seed():
    url = make_url(os.environ["DATABASE_URL"])
    if (url.get_backend_name() != "postgresql" or url.host not in {"localhost", "127.0.0.1", "::1"}
            or url.database != "hoim_api_cases"):
        raise SystemExit("Expected a new local hoim_api_cases database")

    from app.database import SessionLocal, engine
    from app.models import Admission, DoctorSchedule, MedicalRecord, Patient, Prescription
    from seed_default_accounts import seed_default_accounts
    from sqlalchemy import inspect

    if engine.url != url or inspect(engine).get_table_names():
        raise SystemExit("Expected the configured database to be empty")

    seed_default_accounts()
    with SessionLocal.begin() as db:
        patient = Patient(name="测试患者", identity=IDENTITY, permission="allow", prepaid_balance=0)
        db.add(patient)
        db.flush()
        if patient.patient_id != P_ID:
            raise ValueError("Unexpected patient order in seed_default_accounts")
        now = dt.datetime.now()
        link = {"doctor_id": D_ID, "patient_id": P_ID}
        db.add_all([
            DoctorSchedule(doctor_id=D_ID, specialist=0, week="星期一", time="01", number=10),
            Admission(**link, admission_id=ADM_ID, admission_no="TEST-0001", department_id=DEPT_ID,
                      admission_time=now, status=1, create_time=now),
            MedicalRecord(**link, medical_record_id=MR_ID, symptom="合成病历", consultation_time=now),
            Prescription(**link, prescription_id=PR_ID, status=0, create_time=now),
        ])


if __name__ == "__main__":
    seed()
