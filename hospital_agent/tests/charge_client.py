"""Walk two linked cashier workflows through a real stdio connection."""

import asyncio
import json
import os
import re
import sys
from decimal import Decimal

from smoke_client import call, reviewed_call

LIST = "GET /api/chargeManagement/getList"
PAY = "POST /api/chargeManagement/charge"
INVOICES = "GET /api/invoice/getList"
ISSUE = "POST /api/invoice/create"
PAYMENTS = "GET /api/payment/getList"
REFUND = "POST /api/chargeManagement/refund"
DOWNLOAD = "GET /api/invoice/pdf/{invoice_id}"
FLOWS = {"charge": [LIST, PAY, LIST, INVOICES, ISSUE], "refund": [LIST, PAYMENTS, REFUND, LIST]}
AMOUNT = Decimal("23.50")
REASON = "模拟取消收费"


async def verify(client, patient_id, prescription_id):
    for key, sequence in FLOWS.items():
        guide = await call(client, "his_guide", workflow=key)
        assert [s["operation"] for s in guide["steps"]] == sequence

    async def step(workflow, number, **body):
        operation = FLOWS[workflow][number - 1]
        if body:
            reply = await reviewed_call(client, operation, {"body": body}, workflow=workflow, step=number)
        else:
            reply = await call(client, "his_call", operation=operation, workflow=workflow, step=number)
        guidance = reply["guidance"]
        assert guidance["workflow"] == workflow and guidance["current"]["step"] == number
        following = guidance["after_check"]
        if number < len(FLOWS[workflow]):
            assert following[0]["step"] == number + 1
        else:
            assert not following
        assert reply["result"]["code"] == 200
        return reply["result"].get("data")

    def check(row):
        assert Decimal(str(row["amount"])) == AMOUNT
        assert row["patient_id"] == patient_id and row["pre_id"] == prescription_id

    (original,) = await step("charge", 1)
    check(original)
    assert original["status"] == 0
    charge_id = original["id"]
    await step("charge", 2, id=charge_id)
    (paid,) = await step("charge", 3)
    check(paid)
    assert paid["id"] == charge_id and paid["status"] == 1
    assert not await step("charge", 4)
    issued = await step("charge", 5, charge_id=charge_id)
    (invoice,) = await step("charge", 4)
    assert invoice["invoice_no"] == issued["invoice_no"] and invoice["charge_id"] == charge_id
    assert Decimal(str(invoice["amount"])) == AMOUNT
    args = {"path": {"invoice_id": invoice["id"]}}
    saved = await reviewed_call(client, DOWNLOAD, args, workflow="module:charge", step=2)
    artifact = saved["result"]
    assert set(artifact) == {"artifact", "sha256", "media_type", "bytes"}
    assert artifact["media_type"] == "application/pdf" and artifact["bytes"] > 0

    assert await step("refund", 1) == [paid]
    (payment,) = await step("refund", 2)
    assert payment["charge_id"] == charge_id and payment["status"] == 1
    assert payment["channel"] == "cash" and Decimal(str(payment["amount"])) == AMOUNT
    await step("refund", 3, charge_id=charge_id, reason=REASON)
    (refunded,) = await step("refund", 4)
    check(refunded)
    assert refunded["id"] == charge_id and refunded["status"] == 2
    await reviewed_call(client, DOWNLOAD, args, expected_error="business_rejected", workflow="module:charge", step=2)


async def main():
    from mcp import Client, StdioServerParameters

    env = {key: value for key, value in os.environ.items() if key.startswith("HOIM_")}
    if not re.fullmatch(r"http://127\.0\.0\.1:\d+/api", env["HOIM_API_BASE"]):
        raise ValueError("expected isolated loopback HIS")
    server = StdioServerParameters(command=sys.executable, args=["-m", "hoim_agent.his"], env=env)
    async with Client(server, read_timeout_seconds=60) as client:
        await verify(client, **json.loads(input()))


if __name__ == "__main__":
    asyncio.run(main())
