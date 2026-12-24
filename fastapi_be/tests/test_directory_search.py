"""Mounted directory searches filter the full authorized query before pagination."""

import json

import pytest

from app.access_control import base_permissions
from app.access_models import AccessPolicy
from app.models import Department, Doctor, Notice, Patient, User

ENDPOINTS = {
    "users": "/api/user/getList",
    "doctors": "/api/doctorManagement/getList",
    "departments": "/api/departmentManagement/getList",
}


@pytest.fixture
def search_directory(db_session, seed_data):
    users, doctors, departments = [], [], []
    literal_rows = {}
    for index in range(24):
        user = User(
            user_id=510000 + index,
            username=f"srchdoc{index:02d}",
            password=seed_data["doctor_user"].password,
            user_role="doctor",
        )
        department = Department(
            name=f"Search科室{index:02d}",
            phone=f"0100000{index:04d}",
            location=f"Test楼{index:02d}",
        )
        db_session.add_all([user, department])
        db_session.flush()
        doctor = Doctor(
            name=f"Search医生{index:02d}",
            sex=1,
            department_id=department.department_id,
            title="主任医师" if index == 23 else "医师",
            education="博士",
            phone=f"1390000{index:04d}",
            permission="doctor",
            user_id=user.user_id,
        )
        db_session.add(doctor)
        db_session.flush()
        if index:
            department.director = doctor.doctor_id
        users.append(user)
        doctors.append(doctor)
        departments.append(department)

    for index in range(3):
        user = User(
            username=f"srchnurse{index}",
            password=seed_data["nurse_user"].password,
            user_role="nurse",
        )
        db_session.add(user)
        users.append(user)

    for character in ("%", "_", "\\"):
        user = User(
            username=f"lit{character}user",
            password=seed_data["doctor_user"].password,
            user_role="doctor",
        )
        department = Department(name=f"Literal{character}科室", location="特殊字符楼")
        db_session.add_all([user, department])
        db_session.flush()
        doctor = Doctor(
            name=f"Literal{character}医生",
            department_id=department.department_id,
            permission="doctor",
            user_id=user.user_id,
        )
        db_session.add(doctor)
        db_session.flush()
        users.append(user)
        doctors.append(doctor)
        departments.append(department)
        literal_rows[character] = {
            "users": user.user_id,
            "doctors": doctor.doctor_id,
            "departments": department.department_id,
        }

    db_session.commit()
    user_ids = [user.user_id for user in users]
    doctor_ids = [doctor.doctor_id for doctor in doctors]
    department_ids = [department.department_id for department in departments]
    yield {
        "seed": seed_data,
        "users": users,
        "doctors": doctors,
        "departments": departments,
        "literal": literal_rows,
    }
    db_session.rollback()
    db_session.query(Doctor).filter(Doctor.doctor_id.in_(doctor_ids)).delete(synchronize_session=False)
    db_session.query(Department).filter(Department.department_id.in_(department_ids)).delete(synchronize_session=False)
    db_session.query(User).filter(User.user_id.in_(user_ids)).delete(synchronize_session=False)
    db_session.commit()


def admin_headers(directory, auth_headers):
    return auth_headers(directory["seed"]["admin_user"].username)


async def directory_reply(client, kind, headers, **params):
    response = await client.get(ENDPOINTS[kind], headers=headers, params=params)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["code"] == 200
    return body


@pytest.mark.asyncio
async def test_user_search_filters_before_paging_and_finds_tail(async_client, search_directory, auth_headers):
    headers = admin_headers(search_directory, auth_headers)
    first = await directory_reply(async_client, "users", headers, keyword="srchdoc", page=1, page_size=20)
    assert first["total"] == 24
    assert [row["user_id"] for row in first["data"]] == [row.user_id for row in search_directory["users"][:20]]
    tail = await directory_reply(async_client, "users", headers, keyword="srchdoc23", page=1, page_size=20)
    assert tail["total"] == 1
    assert tail["data"] == [{"user_id": 510023, "username": "srchdoc23", "user_role": "doctor"}]
    second = await directory_reply(async_client, "users", headers, keyword="srchdoc", page=2, page_size=20)
    assert second["total"] == 24
    assert [row["user_id"] for row in second["data"]] == [510020, 510021, 510022, 510023]
    assert all(set(row) == {"user_id", "username", "user_role"} for row in first["data"])


@pytest.mark.asyncio
async def test_user_id_is_exact_role_filter_composes_and_nfkc_words_are_anded(async_client, search_directory, auth_headers):
    headers = admin_headers(search_directory, auth_headers)
    exact = await directory_reply(async_client, "users", headers, keyword="５１００２３", role="doctor", page=1, page_size=20)
    assert exact["total"] == 1
    assert exact["data"][0]["user_id"] == 510023
    partial = await directory_reply(async_client, "users", headers, keyword="5100", page=1, page_size=20)
    assert partial["total"] == 0
    words = await directory_reply(async_client, "users", headers, keyword="ＳＲＣＨＤＯＣ 23", page=1, page_size=20)
    assert [row["user_id"] for row in words["data"]] == [510023]
    denied_role = await directory_reply(async_client, "users", headers, keyword="srchdoc23", role="nurse", page=1, page_size=20)
    assert denied_role["total"] == 0
    nurses = await directory_reply(async_client, "users", headers, keyword="srch", role="nurse", page=2, page_size=2)
    assert nurses["total"] == 3
    assert [row["username"] for row in nurses["data"]] == ["srchnurse2"]


@pytest.mark.asyncio
async def test_doctor_search_joins_department_and_filters_before_count_and_page(async_client, search_directory, auth_headers):
    headers = admin_headers(search_directory, auth_headers)
    tail = await directory_reply(async_client, "doctors", headers, keyword="Search科室23", page=1, page_size=20)
    assert tail["total"] == 1
    row = tail["data"][0]
    assert row["id"] == search_directory["doctors"][23].doctor_id
    assert type(row["department"]) is int
    assert row["department"] == search_directory["departments"][23].department_id
    assert row["department_name"] == "Search科室23"
    words = await directory_reply(async_client, "doctors", headers, keyword="ｓｅａｒｃｈ科室23 主任医师", page=1, page_size=20)
    assert words["data"] == tail["data"]
    page = await directory_reply(async_client, "doctors", headers, keyword="Search医生", page=3, page_size=10)
    assert page["total"] == 24
    assert [item["id"] for item in page["data"]] == [item.doctor_id for item in search_directory["doctors"][20:24]]


@pytest.mark.asyncio
async def test_department_search_joins_director_and_keeps_typed_identity(async_client, search_directory, auth_headers):
    headers = admin_headers(search_directory, auth_headers)
    tail = await directory_reply(async_client, "departments", headers, keyword="Search医生23", page=1, page_size=20)
    assert tail["total"] == 1
    row = tail["data"][0]
    assert row["id"] == search_directory["departments"][23].department_id
    assert row["director"] == "Search医生23"
    assert type(row["director_id"]) is int
    assert row["director_id"] == search_directory["doctors"][23].doctor_id
    words = await directory_reply(async_client, "departments", headers, keyword="ｓｅａｒｃｈ医生23 test楼23", page=1, page_size=20)
    assert words["data"] == tail["data"]
    page = await directory_reply(async_client, "departments", headers, keyword="Search科室", page=3, page_size=10)
    assert page["total"] == 24
    assert [item["id"] for item in page["data"]] == [item.department_id for item in search_directory["departments"][20:24]]
    no_director = await directory_reply(async_client, "departments", headers, keyword="Search科室00", page=1, page_size=20)
    assert no_director["data"][0]["director_id"] is None
    assert no_director["data"][0]["director"] == ""


@pytest.mark.asyncio
async def test_sql_pattern_characters_are_literal_across_all_directories(async_client, search_directory, auth_headers):
    headers = admin_headers(search_directory, auth_headers)
    for character, identities in search_directory["literal"].items():
        for kind, expected_id in identities.items():
            reply = await directory_reply(async_client, kind, headers, keyword=character, page=1, page_size=100)
            key = "user_id" if kind == "users" else "id"
            assert reply["total"] == 1, (kind, character, reply)
            assert [row[key] for row in reply["data"]] == [expected_id]


@pytest.mark.asyncio
async def test_blank_search_matches_unfiltered_pages_and_empty_pages_keep_total(async_client, search_directory, auth_headers):
    headers = admin_headers(search_directory, auth_headers)
    for kind in ENDPOINTS:
        omitted = await directory_reply(async_client, kind, headers, page=2, page_size=5)
        blank = await directory_reply(async_client, kind, headers, keyword="　 \t ", page=2, page_size=5)
        assert blank == omitted
        assert omitted["total"] > 20
        beyond = await directory_reply(async_client, kind, headers, keyword="", page=100, page_size=20)
        assert beyond["total"] == omitted["total"]
        assert beyond["data"] == []


@pytest.mark.asyncio
async def test_search_length_accepts_128_and_rejects_129_on_every_endpoint(async_client, search_directory, auth_headers):
    headers = admin_headers(search_directory, auth_headers)
    for kind, endpoint in ENDPOINTS.items():
        accepted = await directory_reply(async_client, kind, headers, keyword="x" * 128, page=1, page_size=20)
        assert accepted["total"] == 0
        assert accepted["data"] == []
        rejected = await async_client.get(endpoint, headers=headers, params={"keyword": "x" * 129})
        assert rejected.status_code == 422


@pytest.mark.asyncio
async def test_unauthenticated_and_nonadmin_user_search_do_not_leak_matches(async_client, search_directory, auth_headers):
    for endpoint in ENDPOINTS.values():
        response = await async_client.get(endpoint, params={"keyword": "Search"})
        assert response.status_code == 401
        assert "Search医生" not in response.text
        assert "srchdoc" not in response.text
    response = await async_client.get(
        ENDPOINTS["users"],
        headers=auth_headers(search_directory["seed"]["patient_user"].username),
        params={"keyword": "srchdoc23"},
    )
    assert response.status_code == 403
    assert "srchdoc23" not in response.text


@pytest.mark.asyncio
async def test_current_permission_revocation_blocks_all_three_searches(async_client, search_directory, auth_headers, db_session):
    actor = search_directory["seed"]["admin_user"]
    headers = admin_headers(search_directory, auth_headers)
    policy = AccessPolicy(kind="user", subject_key=str(actor.user_id), allowed_json="[]", version=1)
    db_session.add(policy)
    db_session.commit()
    try:
        for endpoint in ENDPOINTS.values():
            response = await async_client.get(endpoint, headers=headers, params={"keyword": "Search"})
            assert response.status_code == 403
            assert "Search医生" not in response.text
            assert "srchdoc" not in response.text
    finally:
        db_session.query(AccessPolicy).filter(AccessPolicy.kind == "user", AccessPolicy.subject_key == str(actor.user_id)).delete(synchronize_session=False)
        db_session.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["patient", "notice"])
async def test_directory_later_page_and_literal_search(async_client, db_session, seed_data, auth_headers, kind):
    headers = auth_headers(seed_data["admin_user"].username)
    patients = kind == "patient"
    endpoint = "/api/patientManagement/getList" if patients else "/api/notice/getList"
    field = "name" if patients else "title"
    names = [f"目录{i:02d}" for i in range(23)] + ["目录_尾项"]
    rows = [Patient(name=name, sex=0, identity=f"test-id-{i:03d}") if patients else Notice(title=name, towho="all") for i, name in enumerate(names)]
    db_session.add_all(rows)
    db_session.commit()
    try:
        page = await async_client.get(endpoint, headers=headers, params={"keyword": "目录", "page": 3, "page_size": 10})
        assert page.json()["total"] == len(names)
        assert len(page.json()["data"]) == 4
        literal = await async_client.get(endpoint, headers=headers, params={"keyword": "目录 _"})
        assert [item[field] for item in literal.json()["data"]] == ["目录_尾项"]
    finally:
        for row in rows:
            db_session.delete(row)
        db_session.commit()


@pytest.mark.asyncio
async def test_patient_edit_preserves_omitted_fields_and_checks_permissions_before_writing(async_client, db_session, seed_data, auth_headers):
    actor = seed_data["admin_user"]
    headers = auth_headers(actor.username)
    allowed = [code for code in base_permissions("admin") if not code.startswith("FIELD patient_list.")]
    policy = AccessPolicy(kind="user", subject_key=str(actor.user_id), allowed_json=json.dumps(allowed), version=1)
    patient = Patient(name="初始姓名", sex=1, phone="13900001234", address="原地址", allergy_history="原记录")
    db_session.add_all([patient, policy])
    db_session.commit()
    url = "/api/patientManagement/update"
    data = {"patient_id": patient.patient_id, "name": "更新姓名", "sex": 0}
    try:
        for field, value in [("phone", "13999999999"), ("address", ""), ("allergy_history", "")]:
            response = await async_client.post(url, headers=headers, json={**data, field: value})
            assert response.status_code == 403
        db_session.refresh(patient)
        assert patient.name == "初始姓名"
        response = await async_client.post(url, headers=headers, json=data)
        assert response.json()["code"] == 200
        db_session.refresh(patient)
        assert (patient.name, patient.sex) == ("更新姓名", 0)
        assert (patient.phone, patient.address, patient.allergy_history) == ("13900001234", "原地址", "原记录")
    finally:
        db_session.delete(patient)
        db_session.delete(policy)
        db_session.commit()


@pytest.mark.asyncio
async def test_notice_edits_preserve_or_clear_expiry_and_validate_recipients(async_client, seed_data, auth_headers, db_session):
    headers = auth_headers(seed_data["admin_user"].username)
    row = seed_data["notice"]
    original = row.expiredtime
    payload = {"notice_id": row.notice_id, "title": "测试通知", "content": "内容", "isemergency": 0, "towho": ["护士", "医生"]}
    response = await async_client.post("/api/notice/update", headers=headers, json=payload)
    assert response.json()["code"] == 200
    db_session.refresh(row)
    assert json.loads(row.towho) == payload["towho"]
    assert row.expiredtime == original
    for invalid in ({"expiredtime": "2026-02-30"}, {"towho": ["small"]}, {"towho": []}, {"towho": "医生"}):
        response = await async_client.post("/api/notice/update", headers=headers, json={**payload, **invalid})
        assert response.status_code == 422
    db_session.refresh(row)
    assert row.expiredtime == original
    response = await async_client.post("/api/notice/update", headers=headers, json={**payload, "expiredtime": ""})
    assert response.json()["code"] == 200
    db_session.refresh(row)
    assert row.expiredtime is None


def test_notice_audience_matches_whole_labels_across_storage_formats(db_session):
    from app.notice_audience import notice_audience

    values = ["all", "small", "医生", "挂号,医技", "['医生', '护士']", '["病人", "导诊"]', "外科医生"]
    rows = [Notice(title="受众测试", towho=value) for value in values]
    db_session.add_all(rows)
    db_session.flush()

    def visible(role):
        return {n.towho for n in db_session.query(Notice).filter(Notice.title == "受众测试", notice_audience(role))}

    assert visible("doctor") == {values[i] for i in (0, 2, 4)}
    assert visible("patient") == {values[i] for i in (0, 5)}
    assert visible("registrar") == visible("lab_technician") == {values[i] for i in (0, 3)}
    assert visible("unknown") == {"all"}
    assert visible("admin") == set(values)
    for row in rows:
        db_session.delete(row)
    db_session.flush()
