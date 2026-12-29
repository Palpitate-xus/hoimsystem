"""Run with the backend Python after syncing hospital_agent/.venv. Uses only synthetic SQLite rows."""

import asyncio
import json
import subprocess
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

AGENT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AGENT.parent / "tests"))

from isolated_his import isolated_his  # noqa: E402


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
                patient_id=patient.patient_id,
                status=1,
                admission_time=now - timedelta(days=1),
                admission_id="other",
                admission_no="No2",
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


def verify_summary(base: str, temp: str, token: str):
    import httpx
    from app.ai.models import AIAuditEvent, AIFeatureConfig, AIProvider, AIRun
    from app.ai.runtime import claim_next_run, execute_claimed
    from app.database import SessionLocal
    from app.models import Admission, User

    with SessionLocal() as db:
        actor = User(username="fixture", password="unusable", user_role="super_admin")
        db.add(actor)
        db.flush()
        provider = AIProvider(
            name="fixture",
            api_base="http://localhost:11434/v1",
            kind="chat",
            max_attempts=2,
            model="isolated-test-model",
            enabled=1,
            allows_patient_data=1,
            created_by=actor.user_id,
        )
        db.add(provider)
        db.flush()
        db.add(
            AIFeatureConfig(
                feature_key="patient_summary",
                provider_id=provider.provider_id,
                enabled=1,
                allowed_roles_json=json.dumps(["doctor"]),
                validation_status="validated",
                validation_note="isolated test only",
                revision=1,
                updated_by=actor.user_id,
            )
        )
        patient_id = db.get(Admission, "A1").patient_id
        db.commit()

    requests = []

    def respond(request):
        requests.append(request.content)
        if len(requests) == 1:
            return httpx.Response(503, headers={"Retry-After": "0"})
        report = {"summary": "合成资料摘要", "sections": [], "warnings": [], "missing_data": []}
        choice = {"finish_reason": "stop", "message": {"content": json.dumps(report)}}
        return httpx.Response(200, json={"choices": [choice], "usage": {"prompt_tokens": 5, "completion_tokens": 7}})

    with subprocess.Popen(
        [str(AGENT / ".venv/bin/python"), "tests/summary_client.py"],
        cwd=AGENT,
        env={
            "HOIM_API_BASE": base,
            "HOIM_AUDIT_FILE": temp + "/summary.jsonl",
            "HOIM_ACCESS_TOKEN": token,
            "HOIM_TOOLS": "propose_summary,read_summary",
            "HOIM_SUMMARY_PATIENT_ID": str(patient_id),
            "HOIM_SUMMARY_ENCOUNTER_REF": "A1",
        },
    ) as client:
        deadline = time.monotonic() + 60
        try:
            while client.poll() is None and time.monotonic() < deadline:
                with SessionLocal() as db:
                    claim = claim_next_run(db)
                if claim:
                    asyncio.run(execute_claimed(*claim, transport=httpx.MockTransport(respond)))
                    break
                time.sleep(0.3)
            assert client.wait(timeout=30) == 0
        finally:
            if client.poll() is None:
                client.kill()
    assert len(requests) == 2 and requests[0] == requests[1]
    with SessionLocal() as db:
        run = db.query(AIRun).one()
        assert run.status == "succeeded" and run.feature_key == "patient_summary"
        event = db.query(AIAuditEvent).filter_by(action="run.text_model.usage", target=run.run_id).one()
        details = json.loads(event.detail_json)
        assert details["max_attempts"] == details["attempts"] == 2
        assert details["terminal_status"] == "succeeded" and details["http_status"] == 200
    print("summary passed: 503 then 200, one task and one usage event", flush=True)


def verify(base: str, temp: str):
    from app.access_control import base_permissions
    from app.access_models import AccessPolicy
    from app.database import SessionLocal

    staff = seed()
    verify_summary(base, temp, staff["doctor"])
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


if __name__ == "__main__":
    with isolated_his() as (base, temp):
        verify(base, temp)
