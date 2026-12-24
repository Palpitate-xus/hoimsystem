"""Audience filtering shared by the announcement directory and dashboard."""

from sqlalchemy import func, or_, true

from app.dependencies import ADMIN_ROLES
from app.models import Notice

ROLE_LABELS = {
    "director": "科室主任",
    "doctor": "医生",
    "patient": "病人",
    "nurse": "护士",
    "pharmacist": "药剂师",
    "cashier": "收费",
    "registrar": "挂号",
    "lab_technician": "医技",
    "guide": "导诊",
}


def notice_audience(role: str):
    if role in ADMIN_ROLES:
        return true()
    # Match complete labels in legacy single values, CSV, Python lists and JSON arrays.
    audience = Notice.towho
    for separator in ("[", "]", "'", '"', " "):
        audience = func.replace(audience, separator, "")
    tokens = "," + audience + ","
    public = tokens.contains(",all,")
    if role not in ROLE_LABELS:
        return public
    return or_(public, tokens.contains(f",{ROLE_LABELS[role]},"))
