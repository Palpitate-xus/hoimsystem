"""Exercise examination page DTOs against the actual ASGI application."""

import pytest


@pytest.mark.asyncio
async def test_exam_page_identifiers_and_report_journey(async_client, auth_headers, seed_data):
    headers = auth_headers(seed_data["doctor_user"].username)

    async def read(path, **params):
        response = await async_client.get("/api/" + path, headers=headers, params=params)
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["code"] == 200, body
        return body["data"]

    async def write(path, data):
        response = await async_client.post("/api/" + path, headers=headers, json=data)
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["code"] == 200, body
        return body

    await write("examItem/create", {"name": "合成体检项目", "category": "检验", "unit": "mmol/L", "reference_range": "1–2", "price": 10})
    item = next(row for row in await read("examItem/getList") if row["name"] == "合成体检项目")
    assert item["status"] == 0
    await write("examItem/update", {"item_id": item["item_id"], "name": "合成体检项目修订"})
    await write("examPackage/create", {"name": "合成体检套餐", "category": "general", "items": str(item["item_id"]), "price": 10})
    package = next(row for row in await read("examPackage/getList") if row["name"] == "合成体检套餐")
    assert package["items"] == str(item["item_id"])
    assert package["status"] == 0
    await write("examPackage/update", {"package_id": package["package_id"], "name": "合成体检套餐修订", "items": str(item["item_id"])})

    async def appointment(note):
        await write("examAppointment/create", {"patient_id": seed_data["patient"].patient_id, "package_id": package["package_id"], "exam_date": "2026-11-03", "note": note})
        return next(row for row in await read("examAppointment/getList") if row["note"] == note)

    canceled = await appointment("合成取消流程")
    await write("examAppointment/updateStatus", {"appointment_id": canceled["appointment_id"], "status": 4})
    canceled_again = next(row for row in await read("examAppointment/getList") if row["appointment_id"] == canceled["appointment_id"])
    assert canceled_again["status"] == 4

    reserved = await appointment("合成完整检查流程")
    assert reserved["status"] == 0
    await write("examAppointment/updateStatus", {"appointment_id": reserved["appointment_id"], "status": 1})
    created = await write("examRecord/create", {"appointment_id": reserved["appointment_id"]})
    record_id = created["data"]["record_id"]
    assert isinstance(record_id, str)
    in_progress = next(row for row in await read("examAppointment/getList") if row["appointment_id"] == reserved["appointment_id"])
    assert in_progress["status"] == 2
    await write("examResult/create", {"record_id": record_id, "item_id": item["item_id"], "result_value": "0.7", "abnormal_flag": 2, "note": "合成偏低结果"})
    await write("examRecord/update", {"record_id": record_id, "status": 2})
    premature = await async_client.post("/api/examRecord/complete", headers=headers, json={"record_id": record_id})
    assert premature.status_code == 400
    assert "总检结论未填写" in premature.json()["msg"]
    assert (await read("examReport/getDetail", record_id=record_id))["status"] == 2
    await write("examRecord/update", {"record_id": record_id, "overall_result": "复查", "overall_advice": "合成复查建议"})
    report = await read("examReport/getDetail", record_id=record_id)
    assert report["record_id"] == record_id
    assert report["appointment_id"] == reserved["appointment_id"]
    assert report["patient_name"] == seed_data["patient"].name
    assert report["package_name"] == "合成体检套餐修订"
    assert report["overall_result"] == "复查"
    assert report["overall_advice"] == "合成复查建议"
    assert report["results"][0]["item_id"] == item["item_id"]
    assert report["results"][0]["result_value"] == "0.7"
    assert report["results"][0]["abnormal_flag"] == 2

    await write("examRecord/complete", {"record_id": record_id})
    assert (await read("examReport/getDetail", record_id=record_id))["status"] == 3
    completed = next(row for row in await read("examAppointment/getList") if row["appointment_id"] == reserved["appointment_id"])
    assert completed["status"] == 3
    await write("examPackage/delete", {"package_id": package["package_id"]})
    assert not any(row["package_id"] == package["package_id"] for row in await read("examPackage/getList"))
    await write("examItem/delete", {"item_id": item["item_id"]})
    assert not any(row["item_id"] == item["item_id"] for row in await read("examItem/getList"))
