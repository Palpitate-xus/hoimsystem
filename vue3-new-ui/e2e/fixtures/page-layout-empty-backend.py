"""Serve browser reads against the actual app and a disposable empty database.

The JSON-lines protocol only accepts identity setup, GET and userInfo bootstrap.
No production credentials, database, HTTP listener, scheduler or model is used.
"""

import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path

wire = sys.stdout
sys.stdout = sys.stderr
os.environ.update(
    DATABASE_URL="sqlite:///:memory:",
    ENVIRONMENT="development",
    SECRET_KEY="isolated-page-layout-test-identity-only-2026",
    REDIS_URL="",
    SCHEDULER_ENABLED="false",
    LIS_OUTBOUND_URL="",
    PACS_OUTBOUND_URL="",
    MEDICAL_INSURANCE_OUTBOUND_URL="",
    PAYMENT_OUTBOUND_URL="",
)
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "fastapi_be"))

import httpx  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app import database  # noqa: E402
from app.access_control import base_permissions  # noqa: E402
from app.access_models import AccessPolicy  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Department, Doctor, Patient, User  # noqa: E402
from app.routers import backup  # noqa: E402
from app.routers.user import create_access_token  # noqa: E402
from app.station_sites import SITES  # noqa: E402

engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
Sessions = sessionmaker(bind=engine)
database.SessionLocal = Sessions


def override_db():
    with Sessions() as session:
        yield session


app.dependency_overrides[get_db] = override_db
temporary = tempfile.TemporaryDirectory(prefix="hoim-layout-empty-")
backup.BACKUP_DIR = temporary.name
token = None


def reset(role, denied_routes=None):
    global token
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with Sessions() as db:
        # Profiles identify the signed-in person; no visits, orders, payments,
        # drugs, admissions, clinical measurements or worklist rows are seeded.
        username = "110101199001010011" if role == "patient" else "layout_" + role
        user = User(username=username, password="unused-test-identity", user_role=role)
        db.add(user)
        db.flush()
        if denied_routes:
            requirements = json.loads((Path(__file__).resolve().parents[3] / "fastapi_be/app/access_route_map.json").read_text())
            # A station can be revoked independently of other pages sharing its worklist.
            requirements.update({site.route: ["APP " + key] for key, site in SITES.items()})
            unknown = set(denied_routes) - requirements.keys()
            if unknown:
                raise ValueError(f"Unknown route permission requirements: {sorted(unknown)}")
            removed = {code for name in denied_routes for code in requirements[name]}
            db.add(AccessPolicy(kind="user", subject_key=str(user.user_id), allowed_json=json.dumps(sorted(base_permissions(role) - removed))))
        if role == "patient":
            db.add(Patient(name="空库测试身份", identity=username, permission="allow", prepaid_balance=0))
        elif role in {"doctor", "director"}:
            department = Department(name="身份所属科室")
            db.add(department)
            db.flush()
            db.add(Doctor(name="空库测试医生", user_id=user.user_id, department_id=department.department_id, permission=role))
        db.commit()
        token = create_access_token(username, user=user)
    return {"database": "sqlite:///:memory:", "role": role, "clinical_rows_seeded": 0}


async def respond(message, client):
    if message.get("action") == "reset":
        return {"status": 200, "json": reset(message["role"], message.get("denied_routes"))}
    method, path = message["method"], message["path"]
    if method == "POST" and path == "/api/userInfo":
        response = await client.post(path, json={"accesstoken": token})
    elif method == "POST" and path in {"/api/dailySettlement/report", "/api/dailySettlement/byPayDate", "/api/log/getList", "/api/dict/getList"}:
        response = await client.post(path, json=message.get("body", {}), headers={"accesstoken": token})
    elif method == "GET" and path.startswith("/api/") and token:
        response = await client.get(path, params=message.get("query", []), headers={"accesstoken": token})
    else:
        raise ValueError(f"Unsupported browser operation: {method} {path}")
    try:
        body = response.json()
    except ValueError:
        body = {"detail": response.text}
    return {"status": response.status_code, "json": body}


async def main():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://empty-layout.invalid", timeout=30) as client:
        for line in sys.stdin:
            message = json.loads(line)
            try:
                result = await respond(message, client)
            except Exception as error:
                import traceback

                traceback.print_exc()
                result = {"status": 500, "json": {"detail": str(error)}, "exception": type(error).__name__}
            wire.write(json.dumps({"id": message["id"], **result}, ensure_ascii=False) + "\n")
            wire.flush()
    Base.metadata.drop_all(engine)
    engine.dispose()
    temporary.cleanup()


asyncio.run(main())
