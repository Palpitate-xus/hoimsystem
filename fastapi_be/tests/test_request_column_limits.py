"""Reject malformed writes before constructing SQL on all supported databases."""

import pytest


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["approve", "storage", "cancel"])
@pytest.mark.parametrize("invalid", ["non-existent", True, -1, 2**31, 1.5])
async def test_purchase_requires_positive_integer_key(action, invalid, async_client, seed_data, auth_headers):
    result = await async_client.post(
        f"/api/purchase/{action}",
        headers=auth_headers(seed_data["admin_user"].username),
        json={"purchase_id": invalid},
    )
    assert result.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize("field,limit", [("dict_type", 20), ("dict_code", 20), ("dict_value", 50)])
async def test_dictionary_rejects_overlong_fields(field, limit, async_client, seed_data, auth_headers):
    body = {"dict_type": "test", "dict_code": "a", "dict_value": "b", "sort_order": 1}
    headers = auth_headers(seed_data["admin_user"].username)
    body[field] = "例" * (limit + 1)
    response = await async_client.post("/api/dict/create", headers=headers, json=body)
    assert response.status_code == 422
    body[field] = "例" * limit
    response = await async_client.post("/api/dict/create", headers=headers, json=body)
    assert response.json()["code"] == 200


@pytest.mark.asyncio
async def test_doctor_username_column_limit(async_client, seed_data, auth_headers):
    body = dict(username="z" * 21, password="test-password", name="测试医生", sex="1",
                title="医师", phone="13800000000", department=seed_data["department"].department_id,
                permission="allow", education="本科")
    result = await async_client.post(
        "/api/doctorManagement/register",
        headers=auth_headers(seed_data["admin_user"].username),
        json=body,
    )
    assert result.status_code == 422
