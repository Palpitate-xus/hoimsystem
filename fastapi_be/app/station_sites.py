"""Station entry grants, their source worklists and supported follow-up actions."""

from dataclasses import dataclass
from typing import Literal

from app.dependencies import CLINICAL_ROLES, LAB_ROLES, NURSING_ROLES, PHARMACY_ROLES, ROLE_DIRECTOR, ROLE_DOCTOR

Station = Literal["outpatient", "inpatient", "nursing", "imaging", "laboratory", "pharmacy"]


@dataclass(frozen=True)
class Site:
    title: str
    route: str
    roles: set[str]
    source: str
    kinds: dict[str, str]


SITES: dict[Station, Site] = {
    "outpatient": Site(
        "门诊医师工作站",
        "OutpatientStation",
        {ROLE_DOCTOR, ROLE_DIRECTOR},
        "GET /api/medicalRecord/getList",
        {"complete": "补全病历", "results": "追踪检查结果", "revisit": "安排复诊"},
    ),
    "inpatient": Site(
        "住院医师工作站",
        "InpatientStation",
        CLINICAL_ROLES,
        "GET /api/admission/getInpatientList",
        {"round": "查房记录", "orders": "复核医嘱", "discharge": "出院准备"},
    ),
    "nursing": Site(
        "病区护士工作站",
        "NursingStationApp",
        NURSING_ROLES,
        "GET /api/admission/getInpatientList",
        {"observe": "复测记录", "execution": "核对执行单", "handoff": "交班跟进"},
    ),
    "imaging": Site(
        "影像工作站",
        "ImagingStation",
        CLINICAL_ROLES | LAB_ROLES,
        "GET /api/imaging/order/list",
        {"schedule": "协调排期", "images": "核查影像回传", "report": "跟进报告复核"},
    ),
    "laboratory": Site(
        "检验工作站",
        "LaboratoryStation",
        LAB_ROLES,
        "GET /api/labResult/getList",
        {"sample": "核对标本", "repeat": "跟进复检", "receipt": "追踪回执"},
    ),
    "pharmacy": Site(
        "药师工作站",
        "PharmacyStation",
        PHARMACY_ROLES,
        "GET /api/pharmacy/dispenseList",
        {"clarify": "联系开方医生", "stock": "核对备药", "verify": "跟进发药复核"},
    ),
}
