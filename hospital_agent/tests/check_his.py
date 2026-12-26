"""Run with the backend Python after syncing hospital_agent/.venv. Uses only synthetic SQLite rows."""

import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path

import uvicorn

AGENT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AGENT.parent / "fastapi_be"))


def seed():
    from app.database import SessionLocal
    from app.models import (
        Admission,
        Doctor,
        ImagingOrder,
        InpatientOrder,
        LabOrder,
        LabResult,
        MedicalRecord,
        NursingRecord,
        Patient,
        Prescription,
        User,
    )
    from app.routers.user import create_access_token

    with SessionLocal() as db:
        staff = {}
        for role in ("doctor", "nurse", "lab_technician", "pharmacist", "patient"):
            user = User(username="mcp_" + role, password="unusable", user_role=role)
            db.add(user)
            db.flush()
            staff[role] = create_access_token(user.username, user=user)
        doctor = Doctor(name="Synthetic doctor", user_id=db.query(User).filter_by(user_role="doctor").one().user_id)
        patient = Patient(name="Synthetic patient", identity="private", permission="allow")
        db.add_all([doctor, patient])
        db.flush()
        now = datetime.now()
        case = {"patient_id": patient.patient_id, "doctor_id": doctor.doctor_id}
        db.add(MedicalRecord(**case, consultation_time=now, status=0))
        db.add(Admission(**case, status=1, admission_time=now, admission_id="A1", admission_no="No1"))
        db.add(
            Admission(
                patient_id=patient.patient_id, status=1, admission_time=now, admission_id="other", admission_no="No2"
            )
        )
        db.flush()
        db.add(InpatientOrder(**case, admission_id="A1", status=0, create_time=now))
        db.add(NursingRecord(patient_id=patient.patient_id, admission_id="A1", record_time=now, pulse=72))
        db.add(ImagingOrder(**case, modality="CT", body_part="test", create_time=now))
        db.add(Prescription(**case, status=0, create_time=now))
        lab = LabOrder(**case, check_type="test", create_time=now)
        db.add(lab)
        db.flush()
        db.add(LabResult(lab_order_id=lab.lab_order_id, report_time=now, audit_status=0))
        db.commit()
        return staff


def verify(base: str, temp: str):
    from app.access_control import base_permissions
    from app.access_models import AccessPolicy
    from app.database import SessionLocal

    staff = seed()
    expected = {
        "doctor": {"list_admissions", "list_inpatient_orders", "list_imaging_orders", "list_outpatient_records"},
        "nurse": {"list_admissions", "list_inpatient_orders", "list_nursing_records"},
        "lab_technician": {"list_imaging_orders", "list_lab_results"},
        "pharmacist": {"list_pharmacy_queue"},
    }
    for role in (*expected, "patient", "revoked"):
        if role == "revoked":
            with SessionLocal() as db:
                allowed = sorted(base_permissions("pharmacist") - {"MCP list_pharmacy_queue"})
                db.add(AccessPolicy(kind="role", subject_key="pharmacist", allowed_json=json.dumps(allowed)))
                db.commit()
        audit = Path(temp) / (role + ".jsonl")
        result = subprocess.run(
            [str(AGENT / ".venv/bin/python"), "-m", "hoim_agent.digest", "--admissions", "1"],
            cwd=AGENT,
            env={
                "HOIM_API_BASE": base,
                "HOIM_ACCESS_TOKEN": staff["pharmacist" if role == "revoked" else role],
                "HOIM_AUDIT_FILE": str(audit),
            },
            timeout=60,
            capture_output=True,
            text=True,
        )
        events = [json.loads(line) for line in audit.read_text().splitlines()]
        assert all(entry["outcome"] in {"started", "ok"} for entry in events), events
        assert "private" not in result.stdout + result.stderr + audit.read_text()
        if role in expected:
            assert result.returncode == 0, (role, events)
            sections = {entry["tool"]: entry for entry in json.loads(result.stdout)["sections"]}
            assert set(sections) == expected[role], (role, set(sections))
            if role == "doctor":
                assert sections["list_admissions"]["total_in_source"] == 1
            assert all(sections[name]["references"] for name in expected[role])
        else:
            assert result.returncode == 1 and not result.stdout
            assert {entry["tool"] for entry in events} == {"tools/list"}
        print(f"{role} passed", flush=True)


def main():
    with socket.socket() as sock, tempfile.TemporaryDirectory() as temp:
        os.chdir(temp)
        sock.bind(("127.0.0.1", 0))
        base = f"http://127.0.0.1:{sock.getsockname()[1]}"
        os.environ.update(
            DATABASE_URL=f"sqlite:///{temp}/check.db",
            ENVIRONMENT="development",
            ALLOWED_ORIGINS=base,
            SECRET_KEY=secrets.token_urlsafe(38),
            SCHEDULER_ENABLED="false",
            AUTO_CREATE_SCHEMA="false",
            REDIS_URL="",
            LIS_OUTBOUND_URL="",
            PACS_OUTBOUND_URL="",
            PAYMENT_OUTBOUND_URL="",
            MEDICAL_INSURANCE_OUTBOUND_URL="",
        )
        from app.main import app
        from app.database import Base, engine

        if str(engine.url) != os.environ["DATABASE_URL"]:
            raise RuntimeError("expected an isolated SQLite database")
        Base.metadata.create_all(engine)
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning", timeout_graceful_shutdown=2))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                if not thread.is_alive():
                    raise RuntimeError("server failed")
                time.sleep(0.1)
            if not server.started:
                raise RuntimeError("server startup timeout")
            verify(base + "/api", temp)
        finally:
            server.should_exit = True
            thread.join(7)
            engine.dispose()


if __name__ == "__main__":
    main()
