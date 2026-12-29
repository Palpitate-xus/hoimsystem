"""Cashier workflow with a synthetic charge, no payment provider, and an isolated host."""

import asyncio
import sys
from pathlib import Path

from charge_client import AMOUNT, DOWNLOAD, FLOWS, ISSUE, PAY, REASON, REFUND
from check_his import isolated_his, seed
from reviewed_fixture import reviewed_client
from smoke_his import operator_token


def fixture():
    from app.database import SessionLocal
    from app.models import Charge, Prescription, User
    from app.routers.user import create_access_token

    seed()
    with SessionLocal() as db:
        cashier = User(username="mcp_cashier", password="unusable", user_role="cashier")
        rx = db.query(Prescription).one()
        charge = Charge(prescription=rx, charge_type="prescription", amount=AMOUNT, status=0)
        db.add_all([charge, cashier])
        db.commit()
        ref = {"patient_id": rx.patient_id, "prescription_id": rx.prescription_id}
        return create_access_token(cashier.username, user=cashier), ref, charge.charge_id


async def exercise(base, root):
    from app.database import SessionLocal
    from app.models import Charge, Invoice, Payment

    token, inputs, charge_id = fixture()
    operations = {*FLOWS["charge"], *FLOWS["refund"], DOWNLOAD}
    async with reviewed_client(
        base, root, token, operator_token(), "cashier", "charge", operations, "charge_client.py", inputs, decisions=5
    ) as (confirm, downloads):
        await confirm(PAY, body={"id": charge_id})
        await confirm(ISSUE, body={"charge_id": charge_id})
        # Wait for the host request before checking the newly issued database ID.
        with SessionLocal() as db:
            payment = db.query(Payment).one()
            assert payment.status == 1 and payment.amount == AMOUNT and payment.charge_id == charge_id
        await confirm(DOWNLOAD, resolve=lambda: {"path": {"invoice_id": invoice_id_for(charge_id)}})
        await confirm(REFUND, body={"charge_id": charge_id, "reason": REASON})
        await confirm(DOWNLOAD, resolve=lambda: {"path": {"invoice_id": invoice_id_for(charge_id)}})
    with SessionLocal() as db:
        assert db.get(Charge, charge_id).status == 2
        payment = db.query(Payment).one()
        assert payment.status == 3 and payment.refunded_time is not None
        invoice = db.query(Invoice).one()
        assert invoice.status == 2 and invoice.charge_id == charge_id and invoice.amount == AMOUNT
        (file,) = downloads.iterdir()
        assert file.stat().st_mode & 0o777 == 0o600
        data = file.read_bytes()
        assert data.startswith(b"%PDF-") and invoice.invoice_no.encode() in data and b"23.50" in data
    print("Cashier passed: paid, invoiced, PDF verified, refunded and void download rejected")


def invoice_id_for(charge_id):
    from app.database import SessionLocal
    from app.models import Invoice

    with SessionLocal() as db:
        return db.query(Invoice).filter_by(charge_id=charge_id).one().invoice_id


if __name__ == "__main__":
    if not __debug__:
        sys.exit("Tests require enabled assertions")
    with isolated_his() as (address, temp):
        asyncio.run(exercise(address, Path(temp)))
