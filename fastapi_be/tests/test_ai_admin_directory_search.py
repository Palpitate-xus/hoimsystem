"""Search full authorized AI metadata before pagination, without loading private text."""

import datetime
import hashlib
import re

import pytest
from sqlalchemy import event

from app.ai.models import AIKnowledgeDocument, AIPatientGrant


@pytest.mark.asyncio
async def test_knowledge_search_reaches_older_metadata_and_preserves_legacy_list(async_client, auth_headers, db_session, seed_data):
    actor = seed_data["super_admin_user"]
    now = datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
    private_text = "private-body-only-search-marker"
    rows = [
        AIKnowledgeDocument(
            title=f"Search directory document {index}",
            version=f"v{index}",
            source_uri="hospital://search/directory",
            content=private_text,
            content_hash=hashlib.sha256(private_text.encode()).hexdigest(),
            created_by=actor.user_id,
            create_time=now - datetime.timedelta(minutes=index),
        )
        for index in range(125)
    ]
    target = rows[-1]
    target.title = "Search Alpha %_ note"
    target.source_uri = r"hospital://search/C:\records"
    db_session.add_all(rows)
    db_session.commit()
    headers = auth_headers(actor.username)

    async def read(**params):
        response = await async_client.get("/api/ai/admin/knowledge", headers=headers, params=params)
        assert response.status_code == 200, response.text
        body = response.json()
        assert isinstance(body["data"], list)
        assert all("content" not in row for row in body["data"])
        return body

    legacy = await read()
    assert len(legacy["data"]) == 100
    assert legacy["total"] == 125
    assert target.document_id not in {row["document_id"] for row in legacy["data"]}
    assert len((await read(limit=2))["data"]) == 2
    last_page = await read(page=7, page_size=20)
    assert last_page["total"] == 125
    assert len(last_page["data"]) == 5
    assert last_page["data"][-1]["document_id"] == target.document_id

    statements = []

    def record_statement(_connection, _cursor, statement, _parameters, _context, _many):
        statements.append(statement)

    event.listen(db_session.bind, "before_cursor_execute", record_statement)
    try:
        for keyword in ["ａｌｐｈａ ％＿", "ALPHA v124", "Alpha C:\\records", "%", "_", "C:\\records"]:
            result = await read(keyword=keyword, page=1, page_size=20)
            assert result["total"] == 1
            assert [row["document_id"] for row in result["data"]] == [target.document_id]
        assert (await read(keyword=private_text, page=1, page_size=20))["total"] == 0
        assert (await read(keyword="missing Alpha", page=1, page_size=20))["data"] == []
    finally:
        event.remove(db_session.bind, "before_cursor_execute", record_statement)
    assert not any(re.search(r"\bhoimsystem_ai_knowledge_document\.content\b", statement) for statement in statements)
    assert any("LIMIT" in statement.upper() and "OFFSET" in statement.upper() for statement in statements)


@pytest.mark.asyncio
async def test_grant_search_filters_before_pagination_and_keeps_identifiers_private(async_client, auth_headers, db_session, seed_data):
    actor = seed_data["super_admin_user"]
    patient_id = seed_data["patient"].patient_id
    user_id = seed_data["doctor_user"].user_id
    now = datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
    rows = [
        AIPatientGrant(
            user_id=user_id,
            patient_id=patient_id,
            category="records",
            reason=f"Search grant directory {index}",
            expires_at=now + datetime.timedelta(days=1),
            created_by=actor.user_id,
            create_time=now - datetime.timedelta(minutes=index),
        )
        for index in range(125)
    ]
    target = rows[-1]
    target.reason = r"Alpha %_ C:\records"
    db_session.add_all(rows)
    db_session.commit()
    headers = auth_headers(actor.username)

    async def read(**params):
        response = await async_client.get("/api/ai/admin/grants", headers=headers, params=params)
        assert response.status_code == 200, response.text
        body = response.json()
        assert isinstance(body["data"], list)
        for row in body["data"]:
            assert not {"patient_name", "username", "identity", "phone", "content"}.intersection(row)
        return body

    legacy = await read()
    assert len(legacy["data"]) == 100
    assert legacy["total"] == 125
    assert target.grant_id not in {row["grant_id"] for row in legacy["data"]}
    assert len((await read(limit=2))["data"]) == 2
    pages = [await read(page=page, page_size=20) for page in range(1, 8)]
    ids = [row["grant_id"] for result in pages for row in result["data"]]
    assert len(ids) == len(set(ids)) == 125
    assert ids[-1] == target.grant_id
    for keyword in ["ａｌｐｈａ ％＿", f"Alpha {user_id} {patient_id}", "%", "_", "C:\\records"]:
        result = await read(keyword=keyword, page=1, page_size=20)
        assert result["total"] == 1
        assert [row["grant_id"] for row in result["data"]] == [target.grant_id]
    assert (await read(keyword="missing Alpha", page=1, page_size=20))["data"] == []
    assert (await read(keyword=seed_data["patient"].name, page=1, page_size=20))["total"] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("endpoint", ["knowledge", "grants"])
async def test_ai_directory_search_keeps_super_admin_boundary_and_validates_limits(endpoint, async_client, auth_headers, seed_data):
    path = f"/api/ai/admin/{endpoint}"
    for key in ["admin_user", "doctor_user", "patient_user", "nurse_user"]:
        response = await async_client.get(path, headers=auth_headers(seed_data[key].username), params={"keyword": "Alpha", "page": 1, "page_size": 20})
        assert response.status_code == 403
    headers = auth_headers(seed_data["super_admin_user"].username)
    for params in [{"keyword": "x" * 129}, {"page": 0}, {"page": -1}, {"page_size": 0}, {"page_size": 101}, {"limit": 301}]:
        response = await async_client.get(path, headers=headers, params=params)
        assert response.status_code == 422
        assert "data" not in response.json()
