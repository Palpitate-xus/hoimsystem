"""The agent sees workflow references and status fields, never entire upstream rows."""

from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field

from .gateway import IDENTIFIER, Gateway, Rejected


class Arguments(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Page(Arguments):
    page: int = Field(default=1, ge=1, le=1000)
    page_size: int = Field(default=10, ge=1, le=25)


class AdmissionPage(Page):
    patient_id: int = Field(gt=0)
    admission_id: str = Field(pattern=IDENTIFIER)


class ImagingPage(Page):
    status: int | None = Field(default=None, ge=0, le=5)


@dataclass(frozen=True)
class Worklist:
    title: str
    path: str
    columns: tuple[str, ...]
    inputs: type[Page] = Page
    server_paging: bool = True

    @property
    def required(self) -> set[str]:
        return {f"GET /api{self.path}"}

    async def read(self, api: Gateway, args: Page) -> dict:
        parameters = args.model_dump(exclude_none=True)
        if not self.server_paging:
            del parameters["page"], parameters["page_size"]
        response = await api.request(self.path, params=parameters)
        rows = response.get("data")
        if not isinstance(rows, list):
            raise Rejected("unexpected_response")
        if self.server_paging:
            # A physician without a linked doctor profile receives [] and no total.
            total = response.get("total", 0 if not rows else None)
            if type(total) is not int or total < len(rows) or len(rows) > args.page_size:
                raise Rejected("unexpected_response")
        else:
            total = len(rows)
            start = (args.page - 1) * args.page_size
            rows = rows[start : start + args.page_size]
        if api.settings.watch:
            # Keep identifiers and clinical fields inside the bridge during a count-only watch.
            return {"total": total}
        items = []
        for row in rows:
            if not isinstance(row, dict):
                raise Rejected("unexpected_response")
            if isinstance(args, AdmissionPage) and (
                row.get("patient_id") != args.patient_id or row.get("admission_id") != args.admission_id
            ):
                raise Rejected("scope_mismatch")
            item = {name: row.get(name) for name in self.columns}
            reference = item[self.columns[0]]
            if type(reference) not in (int, str) or not reference:
                raise Rejected("unexpected_response")
            for value in item.values():
                if value is not None and (type(value) not in (int, bool, str, float) or len(str(value)) > 256):
                    raise Rejected("unexpected_response")
            items.append(item)
        return {
            "source": self.path,
            "items": items,
            "page": args.page,
            "page_size": args.page_size,
            "total": total,
            "has_more": args.page * args.page_size < total,
        }


# First column is always the source reference. Keep the patient/encounter pair for downstream checks.
WORKLISTS = {
    "list_outpatient_records": Worklist(
        "列出当前医生的门诊病历及签名状态",
        "/medicalRecord/getList",
        ("uuid", "patient_id", "registration_uuid", "consultation_time", "status_text"),
    ),
    "list_admissions": Worklist(
        "列出当前岗位可见的在院记录，取得患者与住院标识",
        "/admission/getInpatientList",
        ("admission_id", "patient_id", "admission_time", "days"),
        server_paging=False,
    ),
    "list_inpatient_orders": Worklist(
        "使用在院记录的两个标识查看该次住院的医嘱状态",
        "/inpatientOrder/getList",
        (
            "order_id",
            "patient_id",
            "admission_id",
            "order_type_text",
            "category_text",
            "status_text",
            "priority_text",
            "create_time",
        ),
        AdmissionPage,
    ),
    "list_nursing_records": Worklist(
        "使用在院记录的两个标识查看该次护理记录时间与已记录体征",
        "/nursingRecord/getList",
        (
            "record_id",
            "patient_id",
            "admission_id",
            "record_time",
            "temperature",
            "pulse",
            "respiration",
            "blood_pressure",
            "spo2",
        ),
        AdmissionPage,
        server_paging=False,
    ),
    "list_imaging_orders": Worklist(
        "列出影像检查状态，可按状态码筛选，0 待检查，1 检查中，2 待报告，3 待审核，4 已审核，5 已取消",
        "/imaging/order/list",
        ("imaging_order_id", "patient_id", "modality", "status_text", "schedule_time", "create_time"),
        ImagingPage,
        server_paging=False,
    ),
    "list_lab_results": Worklist(
        "列出检验结果编号、审核和危急值流程状态",
        "/labResult/getList",
        ("id", "patient_id", "check_name", "check_time", "abnormal_flag", "audit_status", "critical_status"),
    ),
    "list_pharmacy_queue": Worklist(
        "列出处方审核与发药队列，0 待审核，1 已审核，2 已发药",
        "/pharmacy/dispenseList",
        ("uuid", "patient_id", "create_time", "status"),
    ),
}

# Per-admission counts have no stable denominator as the ward changes.
PRIMARY = tuple(name for name, entry in WORKLISTS.items() if entry.inputs is not AdmissionPage)
