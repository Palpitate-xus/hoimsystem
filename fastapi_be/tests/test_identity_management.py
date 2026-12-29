"""Identity-center workflows across the staff directory, user policies and sessions."""

import json
from base64 import b64decode, b64encode

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import padding

from app.access_control import base_permissions
from app.access_models import AccessPolicy, AccessPolicyAudit
from app.models import User
from app.security import is_bcrypt_hash, verify_password
from tests.test_browser_session import sign_in

pytestmark = pytest.mark.asyncio
PASSWORD = "Trial-Passphrase-127"


@pytest.fixture(autouse=True)
def clear_identity_policies(db_session):
    db_session.query(AccessPolicyAudit).delete()
    db_session.query(AccessPolicy).delete()
    db_session.commit()


@pytest.fixture
def admin(seed_data, auth_headers):
    return auth_headers(seed_data["admin_user"].username)


async def create(client, headers, username, role="nurse", password=PASSWORD):
    return await client.post("/api/user/create", headers=headers, json={"username": username, "password": password, "user_role": role})


async def test_create_encrypted_staff_account_and_sign_in(async_client, admin, db_session):
    key = (await async_client.get("/api/publicKey")).json()["data"]["publicKey"]
    public = serialization.load_der_public_key(b64decode(key))
    encrypted = "RSA1:" + b64encode(public.encrypt(PASSWORD.encode(), padding.PKCS1v15())).decode()
    result = await create(async_client, admin, "ward.staff-92", password=encrypted)
    assert result.status_code == 200, result.text
    data = result.json()["data"]
    assert data == {"user_id": data["user_id"], "username": "ward.staff-92", "user_role": "nurse"}
    target = db_session.get(User, data["user_id"])
    assert is_bcrypt_hash(target.password) and verify_password(PASSWORD, target.password)
    login = await async_client.post("/api/login", json={"username": target.username, "password": PASSWORD})
    assert login.status_code == 200 and login.json()["data"]["accesstoken"]
    duplicate = await create(async_client, admin, target.username)
    assert duplicate.status_code == 409
    audit = db_session.query(AccessPolicyAudit).one()
    assert audit.subject == f"user:{target.user_id}"
    assert json.loads(audit.detail) == {"kind": "account", "action": "创建职工账号", "role_before": None, "role_after": "nurse"}
    assert all(secret not in audit.detail + result.text for secret in (PASSWORD, encrypted, target.password))


@pytest.mark.parametrize(
    "override",
    [
        {"username": "a!b"},
        {"username": "110101200001019999"},
        {"username": "110101000000001"},
        {"username": "too-long-for-storage-1"},
        {"password": "short"},
        {"password": "字" * 25},
        {"password": "UPPER-EHR.TEST-15"},
        {"password": "RSA1:invalid"},
        {"user_role": "invalid"},
        {"user_role": "patient"},
        {"user_role": "super_admin"},
        {"permissions": ["admin"]},
    ],
)
async def test_creation_rejects_invalid_staff_inputs_without_echoing_password(async_client, admin, db_session, override):
    payload = {"username": "ehr.test", "user_role": "doctor", "password": PASSWORD, **override}
    result = await async_client.post("/api/user/create", headers=admin, json=payload)
    assert result.status_code == 422, result.text
    assert payload["password"] not in result.text
    assert not db_session.query(AccessPolicyAudit).count()
    assert db_session.query(User).filter_by(username=payload["username"]).first() is None


async def test_only_super_admin_can_provision_admin(async_client, seed_data, admin, auth_headers):
    assert (await create(async_client, admin, "it.manager", "admin")).status_code == 403
    super_admin = auth_headers(seed_data["super_admin_user"].username)
    assert (await create(async_client, super_admin, "it.manager", "admin")).status_code == 200
    assert (await create(async_client, super_admin, "other.root", "super_admin")).status_code == 422


async def test_staff_provisioning_and_revocation_have_separate_grants(async_client, db_session, seed_data, auth_headers, admin):
    nurse = seed_data["nurse_user"]
    nurse_headers = auth_headers(nurse.username)
    assert (await create(async_client, nurse_headers, "ward.head")).status_code == 403
    db_session.add(AccessPolicy(kind="user", subject_key=str(seed_data["admin_user"].user_id), allowed_json=json.dumps(["POST /api/user/create"])))
    db_session.commit()
    assert (await create(async_client, admin, "ward.head")).status_code == 200
    for headers in [admin, nurse_headers]:
        result = await async_client.post("/api/user/revokeSessions", headers=headers, json={"user_id": nurse.user_id})
        assert result.status_code == 403
    assert (await async_client.get("/api/access/me", headers=nurse_headers)).status_code == 200


async def test_directory_status_includes_self_and_filters_before_pagination(async_client, admin, db_session, seed_data):
    actor, nurse, guide = (seed_data[key] for key in ("admin_user", "nurse_user", "guide_user"))
    db_session.add_all([AccessPolicy(kind="user", subject_key=str(nurse.user_id), disabled=True), AccessPolicy(kind="role", subject_key="guide", disabled=True)])
    db_session.commit()

    async def query(**filters):
        result = await async_client.get("/api/user/getList", headers=admin, params={"include_status": True, **filters})
        assert result.status_code == 200, result.text
        return result.json()

    active = await query(enabled=True)
    assert [u["user_id"] for u in active["data"] if u["is_self"]] == [actor.user_id]
    assert all(u["enabled"] and not u["disabled"] and not u["role_disabled"] for u in active["data"])
    first = await query(enabled=False, page=1, page_size=1)
    second = await query(enabled=False, page=2, page_size=1)
    assert first["total"] == second["total"] == 2
    users = {row["user_id"]: row for row in first["data"] + second["data"]}
    assert users[nurse.user_id]["disabled"] and not users[nurse.user_id]["role_disabled"]
    assert not users[guide.user_id]["disabled"] and users[guide.user_id]["role_disabled"]
    assert all(not row["enabled"] and not row["is_self"] for row in users.values())
    assert (await query(enabled=False, role="guide", keyword=guide.username))["data"] == [users[guide.user_id]]


@pytest.mark.parametrize("role", ["admin", "super_admin"])
async def test_self_reset_and_self_revocation_are_blocked(async_client, db_session, seed_data, auth_headers, role):
    actor = seed_data[f"{role}_user"]
    headers = auth_headers(actor.username)
    for path, extra in [("resetPassword", {"new_password": PASSWORD}), ("revokeSessions", {})]:
        result = await async_client.post(f"/api/user/{path}", headers=headers, json={"user_id": actor.user_id, **extra})
        assert result.status_code == 400
    assert (await async_client.get("/api/access/me", headers=headers)).status_code == 200
    assert not db_session.query(AccessPolicyAudit).count()


async def test_force_signout_expires_all_previous_sessions_and_keeps_account_usable(async_client, seed_data, auth_headers, admin, db_session):
    nurse = seed_data["nurse_user"]
    native = auth_headers(nurse.username)
    web = await sign_in(async_client, {"username": nurse.username, "password": "123456"})
    for headers in (native, web):
        assert (await async_client.get("/api/access/me", headers=headers)).status_code == 200
    denied = await async_client.post("/api/user/revokeSessions", headers=admin, json={"user_id": seed_data["super_admin_user"].user_id})
    assert denied.status_code == 403
    result = await async_client.post("/api/user/revokeSessions", headers=admin, json={"user_id": nurse.user_id})
    assert result.status_code == 200, result.text
    for headers in (native, web):
        assert (await async_client.get("/api/access/me", headers=headers)).status_code == 401
        assert (await async_client.post("/api/userInfo", headers=headers, json=headers)).status_code == 401
    assert db_session.query(AccessPolicyAudit).one().action == "强制退出"
    login = await async_client.post("/api/login", json={"username": nurse.username, "password": "123456"})
    assert login.status_code == 200
    assert (await async_client.get("/api/access/me", headers={"accesstoken": login.json()["data"]["accesstoken"]})).status_code == 200


async def test_reenabling_does_not_restore_previous_sessions(async_client, admin, seed_data, auth_headers):
    nurse = seed_data["nurse_user"]
    old = auth_headers(nurse.username)
    for version, disabled in enumerate([True, False]):
        response = await async_client.put(f"/api/access/policies/user/{nurse.user_id}", headers=admin, json={"expected_version": version, "disabled": disabled})
        assert response.status_code == 200, response.text
        assert (await async_client.get("/api/access/me", headers=old)).status_code == 401
        login = await async_client.post("/api/login", json={"username": nurse.username, "password": "123456"})
        assert login.status_code == (403 if disabled else 200)


async def test_job_change_keeps_only_explicit_grants_active_in_both_roles(async_client, admin, seed_data, auth_headers, db_session):
    target = seed_data["doctor_user"]
    key = str(target.user_id)
    old = auth_headers(target.username)
    shared = "GET /api/medicalRecord/getList"
    hidden = "GET /api/examPackage/getList"
    assert {shared, hidden} <= base_permissions("director") & base_permissions("doctor")
    db_session.add_all(
        [
            AccessPolicy(kind="user", subject_key=key, allowed_json=json.dumps([shared, hidden]), data_scope="assigned"),
            AccessPolicy(kind="role", subject_key="doctor", allowed_json=json.dumps([shared])),
        ]
    )
    db_session.commit()
    changed = await async_client.post("/api/user/updateRole", headers=admin, json={"user_id": target.user_id, "user_role": "director"})
    assert changed.status_code == 200, changed.text
    assert (await async_client.get("/api/access/me", headers=old)).status_code == 401
    current = db_session.get(AccessPolicy, ("user", key))
    assert current.version == 2 and current.data_scope == "assigned"
    assert json.loads(current.allowed_json) == [shared]
    assert json.loads(db_session.query(AccessPolicyAudit).one().detail) == {"kind": "account", "action": "调整岗位", "role_before": "doctor", "role_after": "director"}
    stale = await async_client.put(f"/api/access/policies/user/{key}", headers=admin, json={"expected_version": 1, "allowed_permissions": None})
    assert stale.status_code == 409


async def test_account_deletion_preserves_doctor_records_and_removes_unlinked_policy(async_client, admin, seed_data, db_session):
    tied = await async_client.post("/api/user/delete", headers=admin, json={"user_id": seed_data["doctor_user"].user_id})
    assert tied.status_code == 409
    created = await create(async_client, admin, "unused.staff")
    user_id = created.json()["data"]["user_id"]
    db_session.add(AccessPolicy(kind="user", subject_key=str(user_id), disabled=True))
    db_session.commit()
    deleted = await async_client.post("/api/user/delete", headers=admin, json={"user_id": user_id})
    assert deleted.status_code == 200, deleted.text
    db_session.expire_all()
    assert db_session.get(User, user_id) is None
    assert db_session.get(AccessPolicy, ("user", str(user_id))) is None
    assert [row.action for row in db_session.query(AccessPolicyAudit).order_by(AccessPolicyAudit.id)] == ["创建职工账号", "删除账号"]


@pytest.mark.parametrize(
    ("new_role", "policy"),
    [("nurse", {"data_scope": "assigned"}), ("super_admin", {"allowed_json": "[]"}), ("super_admin", {"disabled": True})],
)
async def test_job_change_rejects_personal_policies_unusable_in_target_role(async_client, seed_data, auth_headers, db_session, new_role, policy):
    doctor = seed_data["doctor_user"]
    db_session.add(AccessPolicy(kind="user", subject_key=str(doctor.user_id), **policy))
    db_session.commit()
    response = await async_client.post("/api/user/updateRole", headers=auth_headers(seed_data["super_admin_user"].username), json={"user_id": doctor.user_id, "user_role": new_role})
    assert response.status_code == 409, response.text
    db_session.refresh(doctor)
    assert doctor.user_role == "doctor"
    assert not db_session.query(AccessPolicyAudit).count()


async def test_unchanged_role_does_not_force_signout(async_client, admin, seed_data, auth_headers, db_session):
    nurse = seed_data["nurse_user"]
    current = auth_headers(nurse.username)
    result = await async_client.post("/api/user/updateRole", headers=admin, json={"user_id": nurse.user_id, "user_role": nurse.user_role})
    assert result.status_code == 200
    assert (await async_client.get("/api/access/me", headers=current)).status_code == 200
    assert not db_session.query(AccessPolicyAudit).count()
