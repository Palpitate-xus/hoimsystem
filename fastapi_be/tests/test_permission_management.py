"""Exercise persisted fine-grained policies through the actual authenticated API."""

import json

import pytest

from app.access_control import base_permissions
from app.access_models import AccessPolicy, AccessPolicyAudit
from app.models import MedicalRecord


@pytest.fixture(autouse=True)
def clean_policies(db_session):
    db_session.query(AccessPolicyAudit).delete()
    db_session.query(AccessPolicy).delete()
    db_session.commit()
    yield
    db_session.rollback()
    db_session.query(AccessPolicyAudit).delete()
    db_session.query(AccessPolicy).delete()
    db_session.commit()


async def write(client, headers, kind, key, permissions, version=0, **extra):
    return await client.put(f"/api/access/policies/{kind}/{key}", headers=headers, json={"expected_version": version, "allowed_permissions": permissions, **extra})


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/api/access/catalog", "/api/access/policies/role/doctor", "/api/access/audit"])
async def test_non_admin_cannot_read_configuration(async_client, seed_data, auth_headers, path):
    response = await async_client.get(path, headers=auth_headers(seed_data["doctor_user"].username))
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_catalog_has_exact_methods_templates_fields_ai_and_11_roles(async_client, seed_data, auth_headers):
    response = await async_client.get("/api/access/catalog", headers=auth_headers(seed_data["super_admin_user"].username))
    assert response.status_code == 200
    data = response.json()["data"]
    items = {p["code"]: p for p in data["permissions"]}
    assert len(data["roles"]) == 11
    assert "PUT /api/access/policies/{kind}/{key}" in items
    assert "FIELD patient_list.identity" in items
    assert sum(p["method"] == "AI" for p in data["permissions"]) == 80
    assert not next(r for r in data["roles"] if r["key"] == "super_admin")["manageable"]


@pytest.mark.asyncio
async def test_role_read_allowed_write_denied_without_losing_session(async_client, seed_data, auth_headers, db_session):
    admin = auth_headers(seed_data["super_admin_user"].username)
    doctor = auth_headers(seed_data["doctor_user"].username)
    count = db_session.query(MedicalRecord).count()
    saved = await write(async_client, admin, "role", "doctor", ["GET /api/medicalRecord/getList"])
    assert saved.status_code == 200, saved.text
    assert (await async_client.get("/api/medicalRecord/getList", headers=doctor)).status_code == 200
    denied = await async_client.post("/api/medicalRecord/create", headers=doctor, json={})
    assert denied.status_code == 403
    assert db_session.query(MedicalRecord).count() == count
    info = await async_client.post("/api/userInfo", json={"accesstoken": doctor["accesstoken"]})
    assert info.status_code == 200
    assert info.json()["data"]["authorization"]["permission_codes"] == ["GET /api/medicalRecord/getList"]
    assert (await async_client.get("/api/access/me", headers=doctor)).status_code == 200


@pytest.mark.asyncio
async def test_exam_navigation_requires_an_operation_used_by_the_page_and_keeps_api_guards(async_client, seed_data, auth_headers):
    admin = auth_headers(seed_data["super_admin_user"].username)
    doctor = auth_headers(seed_data["doctor_user"].username)
    uid = str(seed_data["doctor_user"].user_id)
    result_code = "GET /api/examResult/getList"
    package_code = "GET /api/examPackage/getList"

    saved = await write(async_client, admin, "user", uid, [result_code])
    assert saved.status_code == 200, saved.text
    snapshot = (await async_client.get("/api/access/me", headers=doctor)).json()["data"]
    assert snapshot["permission_codes"] == [result_code]
    assert "ExamManagement" in snapshot["denied_route_names"]
    assert (await async_client.get("/api/examResult/getList", params={"record_id": "permission-navigation-only"}, headers=doctor)).status_code == 200
    assert (await async_client.get("/api/examPackage/getList", headers=doctor)).status_code == 403

    saved = await write(async_client, admin, "user", uid, [package_code], version=1)
    assert saved.status_code == 200, saved.text
    snapshot = (await async_client.get("/api/access/me", headers=doctor)).json()["data"]
    assert snapshot["permission_codes"] == [package_code]
    assert "ExamManagement" not in snapshot["denied_route_names"]
    assert (await async_client.get("/api/examPackage/getList", headers=doctor)).status_code == 200
    assert (await async_client.get("/api/examResult/getList", params={"record_id": "permission-navigation-only"}, headers=doctor)).status_code == 403


@pytest.mark.asyncio
async def test_user_restrictions_intersect_role_and_cannot_restore_a_denied_role_operation(async_client, seed_data, auth_headers):
    actor = auth_headers(seed_data["super_admin_user"].username)
    uid = seed_data["doctor_user"].user_id
    assert (await write(async_client, actor, "role", "doctor", ["GET /api/medicalRecord/getList"])).status_code == 200
    response = await write(async_client, actor, "user", str(uid), ["POST /api/medicalRecord/create"])
    assert response.status_code == 422
    response = await write(async_client, actor, "user", str(uid), [])
    assert response.status_code == 200
    headers = auth_headers(seed_data["doctor_user"].username)
    assert (await async_client.get("/api/medicalRecord/getList", headers=headers)).status_code == 403
    response = await write(async_client, actor, "user", str(uid), None, version=1)
    assert response.status_code == 200
    assert (await async_client.get("/api/medicalRecord/getList", headers=headers)).status_code == 200


@pytest.mark.asyncio
@pytest.mark.parametrize("kind,key", [("role", "admin"), ("role", "super_admin")])
async def test_ordinary_admin_cannot_change_administrator_policies(async_client, seed_data, auth_headers, kind, key):
    response = await write(async_client, auth_headers(seed_data["admin_user"].username), kind, key, [])
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_admin_can_configure_staff_but_not_admin_accounts(async_client, seed_data, auth_headers):
    actor = auth_headers(seed_data["admin_user"].username)
    assert (await write(async_client, actor, "role", "nurse", [])).status_code == 200
    for role in ("admin_user", "super_admin_user"):
        response = await write(async_client, actor, "user", str(seed_data[role].user_id), [], disabled=True)
        assert response.status_code == 403


@pytest.mark.asyncio
async def test_grant_outside_business_qualification_or_unknown_code_is_rejected(async_client, seed_data, auth_headers, db_session):
    actor = auth_headers(seed_data["super_admin_user"].username)
    for grant in ["POST /api/user/delete", "GET /api/not-real"]:
        response = await write(async_client, actor, "role", "patient", [grant])
        assert response.status_code == 422
    assert db_session.query(AccessPolicy).count() == 0
    assert db_session.query(AccessPolicyAudit).count() == 0


@pytest.mark.asyncio
async def test_optimistic_version_conflict_never_overwrites_or_adds_audit(async_client, seed_data, auth_headers, db_session):
    actor = auth_headers(seed_data["super_admin_user"].username)
    first = await write(async_client, actor, "role", "doctor", [])
    assert first.status_code == 200
    conflict = await write(async_client, actor, "role", "doctor", None)
    assert conflict.status_code == 409
    conflict = await write(async_client, actor, "role", "doctor", None, version=9)
    assert conflict.status_code == 409
    policy = db_session.get(AccessPolicy, ("role", "doctor"))
    db_session.refresh(policy)
    assert policy.version == 1 and json.loads(policy.allowed_json) == []
    assert db_session.query(AccessPolicyAudit).count() == 1
    assert (await write(async_client, actor, "role", "doctor", None, version=1)).status_code == 200


@pytest.mark.asyncio
async def test_live_request_reads_updated_policy_even_with_old_token(async_client, seed_data, auth_headers):
    actor = auth_headers(seed_data["super_admin_user"].username)
    target = auth_headers(seed_data["doctor_user"].username)
    assert (await async_client.get("/api/medicalRecord/getList", headers=target)).status_code == 200
    assert (await write(async_client, actor, "role", "doctor", [])).status_code == 200
    assert (await async_client.get("/api/medicalRecord/getList", headers=target)).status_code == 403
    assert (await write(async_client, actor, "role", "doctor", None, version=1)).status_code == 200
    assert (await async_client.get("/api/medicalRecord/getList", headers=target)).status_code == 200


@pytest.mark.asyncio
async def test_patient_field_permissions_mask_and_withhold_selected_fields(async_client, seed_data, auth_headers):
    actor = auth_headers(seed_data["super_admin_user"].username)
    permissions = sorted(base_permissions("doctor") - {"FIELD patient_list.identity", "FIELD patient_list.address", "FIELD patient_list.allergy"})
    assert (await write(async_client, actor, "role", "doctor", permissions)).status_code == 200
    response = await async_client.get("/api/patientManagement/getList", headers=auth_headers(seed_data["doctor_user"].username))
    assert response.status_code == 200
    for patient in response.json()["data"]:
        assert "*" in patient["identity"]
        assert patient["address"] == "" and patient["allergy_history"] == ""


@pytest.mark.asyncio
@pytest.mark.parametrize("key", ["01", "0", "-1", "999999999999999999999999"])
async def test_noncanonical_user_keys_cannot_write_unenforced_policies(async_client, seed_data, auth_headers, key):
    response = await write(async_client, auth_headers(seed_data["super_admin_user"].username), "user", key, [])
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_corrupt_persisted_policy_fails_closed(async_client, seed_data, auth_headers, db_session):
    db_session.add(AccessPolicy(kind="role", subject_key="doctor", version=1, allowed_json='{"allow":"everything"}', data_scope="existing", disabled=False))
    db_session.commit()
    response = await async_client.get("/api/medicalRecord/getList", headers=auth_headers(seed_data["doctor_user"].username))
    assert response.status_code == 503


@pytest.mark.asyncio
async def test_policy_audit_is_paginated_and_records_changed_subject(async_client, seed_data, auth_headers):
    actor = auth_headers(seed_data["super_admin_user"].username)
    assert (await write(async_client, actor, "role", "doctor", [])).status_code == 200
    response = await async_client.get("/api/access/audit?page=1&page_size=1", headers=actor)
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["total"] == 1 and data["list"][0]["subject"] == "role:doctor"
    detail = json.loads(data["list"][0]["detail"])
    assert detail["before"]["allowed_permissions"] is None and detail["after"]["allowed_permissions"] == []


@pytest.mark.asyncio
async def test_agent_tool_grants_are_independent_of_source_reads(async_client, seed_data, auth_headers):
    administrator = auth_headers(seed_data["super_admin_user"].username)
    doctor = auth_headers(seed_data["doctor_user"].username)
    code = "MCP list_admissions"
    source = "GET /api/admission/getInpatientList"

    async def snapshot():
        response = await async_client.get("/api/access/me", headers=doctor)
        assert response.status_code == 200
        return set(response.json()["data"]["permission_codes"])

    assert {code, source}.issubset(await snapshot())
    assert "MCP list_pharmacy_queue" not in await snapshot()
    assert not any(code.startswith("MCP ") for code in base_permissions("patient"))
    saved = await write(async_client, administrator, "role", "doctor", [source])
    assert saved.status_code == 200
    current = await snapshot()
    assert source in current and code not in current
    invalid = await write(async_client, administrator, "role", "doctor", ["MCP list_pharmacy_queue"], version=1)
    assert invalid.status_code == 422


@pytest.mark.asyncio
async def test_mcp_operations_require_role_opt_in_and_the_source_permission(async_client, seed_data, auth_headers):
    actor = auth_headers(seed_data["super_admin_user"].username)
    doctor = auth_headers(seed_data["doctor_user"].username)
    uid = str(seed_data["doctor_user"].user_id)
    source = "GET /api/admission/getInpatientList"
    bridge = "MCP " + source
    public = "MCP GET /api/version"
    admin_only = "MCP GET /api/access/audit"

    async def snapshot(headers):
        response = await async_client.get("/api/access/me", headers=headers)
        assert response.status_code == 200
        return set(response.json()["data"]["permission_codes"])

    role = (await async_client.get("/api/access/policies/role/doctor", headers=actor)).json()["data"]
    assert {bridge, public} <= set(role["available_permissions"])
    assert admin_only not in role["available_permissions"]
    assert {bridge, public}.isdisjoint(role["effective_permissions"])
    assert {bridge, public}.isdisjoint(await snapshot(doctor))
    assert {bridge, public, admin_only} <= await snapshot(actor)
    assert (await write(async_client, actor, "user", uid, [source, bridge])).status_code == 422
    assert (await write(async_client, actor, "role", "doctor", [bridge])).status_code == 422
    assert (await write(async_client, actor, "role", "doctor", [admin_only])).status_code == 422

    saved = await write(async_client, actor, "role", "doctor", [source, bridge, public])
    assert saved.status_code == 200, saved.text
    assert await snapshot(doctor) == {source, bridge, public}
    assert (await write(async_client, actor, "user", uid, [bridge])).status_code == 422
    assert (await write(async_client, actor, "user", uid, [source, bridge])).status_code == 200
    assert await snapshot(doctor) == {source, bridge}
    assert (await write(async_client, actor, "role", "doctor", [source, public], version=1)).status_code == 200
    assert await snapshot(doctor) == {source}
    assert (await async_client.get("/api/admission/getInpatientList", headers=doctor)).status_code == 200


@pytest.mark.asyncio
async def test_stale_mcp_grant_does_not_restore_source_access(async_client, db_session, seed_data, auth_headers):
    doctor = auth_headers(seed_data["doctor_user"].username)
    orphan = "MCP GET /api/admission/getInpatientList"
    db_session.add(AccessPolicy(kind="role", subject_key="doctor", allowed_json=json.dumps([orphan])))
    db_session.commit()
    response = await async_client.get("/api/access/me", headers=doctor)
    assert response.json()["data"]["permission_codes"] == []
    assert (await async_client.get("/api/admission/getInpatientList", headers=doctor)).status_code == 403


@pytest.mark.asyncio
async def test_role_and_user_can_restrict_ward_apps_independently_on_the_same_session(async_client, seed_data, auth_headers):
    actor = auth_headers(seed_data["super_admin_user"].username)
    admin = auth_headers(seed_data["admin_user"].username)
    uid = str(seed_data["admin_user"].user_id)
    common = ["GET /api/admission/getInpatientList", "GET /api/station/board"]

    async def verify(allowed):
        snapshot = (await async_client.get("/api/access/me", headers=admin)).json()["data"]
        profile = await async_client.post("/api/userInfo", json={"accesstoken": admin["accesstoken"]})
        assert profile.json()["data"]["authorization"] == snapshot
        for slug, route in (("nursing", "NursingStationApp"), ("inpatient", "InpatientStation")):
            assert ("APP " + slug in snapshot["permission_codes"]) == (slug in allowed)
            assert (route in snapshot["denied_route_names"]) == (slug not in allowed)
            board = await async_client.get("/api/station/board", headers=admin, params={"station": slug})
            assert board.status_code == (200 if slug in allowed else 403)
        assert (await async_client.get("/api/admission/getInpatientList", headers=admin)).status_code == 200

    await verify({"inpatient", "nursing"})
    assert (await write(async_client, actor, "role", "admin", [*common, "APP inpatient"])).status_code == 200
    await verify({"inpatient"})
    assert (await write(async_client, actor, "user", uid, [*common, "APP nursing"])).status_code == 422
    assert (await write(async_client, actor, "role", "admin", None, version=1)).status_code == 200
    assert (await write(async_client, actor, "user", uid, [*common, "APP nursing"])).status_code == 200
    await verify({"nursing"})
    assert (await write(async_client, actor, "user", uid, common, version=1)).status_code == 200
    await verify(set())
    assert (await write(async_client, actor, "user", uid, None, version=2)).status_code == 200
    await verify({"inpatient", "nursing"})


@pytest.mark.asyncio
async def test_station_grants_require_both_qualification_and_worklist(async_client, seed_data, auth_headers, db_session):
    actor = auth_headers(seed_data["super_admin_user"].username)
    nurse = auth_headers(seed_data["nurse_user"].username)
    uid = str(seed_data["nurse_user"].user_id)
    # A patient can read their own records but cannot use the physician workstation.
    assert (await write(async_client, actor, "role", "patient", ["GET /api/medicalRecord/getList", "APP outpatient"])).status_code == 422
    for kind, key in [("role", "nurse"), ("user", uid)]:
        orphan = await write(async_client, actor, kind, key, ["APP nursing"])
        assert orphan.status_code == 422
        assert "工作站" in orphan.text
    assert db_session.query(AccessPolicy).count() == db_session.query(AccessPolicyAudit).count() == 0

    db_session.add(AccessPolicy(kind="user", subject_key=uid, allowed_json=json.dumps(["GET /api/station/board", "APP nursing"])))
    db_session.commit()
    snapshot = (await async_client.get("/api/access/me", headers=nurse)).json()["data"]
    assert snapshot["permission_codes"] == ["GET /api/station/board"]
    assert "NursingStationApp" in snapshot["denied_route_names"]
    assert (await async_client.get("/api/station/board", params={"station": "nursing"}, headers=nurse)).status_code == 403


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "station,route,account",
    [
        ("outpatient", "OutpatientStation", "doctor_user"),
        ("inpatient", "InpatientStation", "doctor_user"),
        ("nursing", "NursingStationApp", "nurse_user"),
        ("imaging", "ImagingStation", "lab_tech_user"),
        ("laboratory", "LaboratoryStation", "lab_tech_user"),
        ("pharmacy", "PharmacyStation", "pharmacist_user"),
    ],
)
async def test_station_revocation_updates_policy_and_user_snapshot_together(async_client, seed_data, auth_headers, station, route, account):
    from app.station_sites import SITES

    actor = auth_headers(seed_data["super_admin_user"].username)
    user = seed_data[account]
    uid = str(user.user_id)
    headers = auth_headers(user.username)
    common = [SITES[station].source, "GET /api/station/board"]
    app = "APP " + station
    revisions = set()

    async def check(granted):
        policy = (await async_client.get(f"/api/access/policies/user/{uid}", headers=actor)).json()["data"]
        snapshot = (await async_client.get("/api/access/me", headers=headers)).json()["data"]
        assert snapshot["permission_codes"] == policy["effective_permissions"]
        assert snapshot["version"] not in revisions
        revisions.add(snapshot["version"])
        assert set(common) <= set(snapshot["permission_codes"])
        assert (app in snapshot["permission_codes"]) == granted
        assert (route in snapshot["denied_route_names"]) != granted
        board = await async_client.get("/api/station/board", params={"station": station}, headers=headers)
        assert board.status_code == (200 if granted else 403)

    assert (await write(async_client, actor, "user", uid, [*common, app])).status_code == 200
    await check(True)
    # An explicit personal grant must stop working when its role loses the app.
    assert (await write(async_client, actor, "role", user.user_role, common)).status_code == 200
    await check(False)
    assert (await write(async_client, actor, "user", uid, common, version=1)).status_code == 200
    assert (await write(async_client, actor, "role", user.user_role, None, version=1)).status_code == 200
    await check(False)
