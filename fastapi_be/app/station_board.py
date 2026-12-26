"""Role-specific work queues. Each row projects exactly one existing source record."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Literal

from fastapi import HTTPException
from sqlalchemy import and_, case, func, literal, or_

from app.access_control import effective_permissions, enforce_permission
from app.dependencies import ADMIN_ROLES, CLINICAL_ROLES, LAB_ROLES, NURSING_ROLES, PHARMACY_ROLES, ROLE_DIRECTOR, ROLE_DOCTOR
from app.models import Admission, Bed, Doctor, ImagingOrder, InpatientOrder, LabOrder, LabResult, MedicalRecord, OrderExecution, Patient, Prescription, Ward
from app.station_models import StationTask

Station = Literal["outpatient", "inpatient", "nursing", "imaging", "laboratory", "pharmacy"]


@dataclass(frozen=True)
class Site:
    roles: set[str]
    source: str
    kinds: dict[str, str]


SITES = {
    "outpatient": Site({ROLE_DOCTOR, ROLE_DIRECTOR}, "medicalRecord/getList", {"complete": "补全病历", "results": "追踪检查结果", "revisit": "安排复诊"}),
    "inpatient": Site(CLINICAL_ROLES, "admission/getInpatientList", {"round": "查房记录", "orders": "复核医嘱", "discharge": "出院准备"}),
    "nursing": Site(NURSING_ROLES, "admission/getInpatientList", {"observe": "复测记录", "execution": "核对执行单", "handoff": "交班跟进"}),
    "imaging": Site(CLINICAL_ROLES | LAB_ROLES, "imaging/order/list", {"schedule": "协调排期", "images": "核查影像回传", "report": "跟进报告复核"}),
    "laboratory": Site(LAB_ROLES, "labResult/getList", {"sample": "核对标本", "repeat": "跟进复检", "receipt": "追踪回执"}),
    "pharmacy": Site(PHARMACY_ROLES, "pharmacy/dispenseList", {"clarify": "联系开方医生", "stock": "核对备药", "verify": "跟进发药复核"}),
}


def _wards(db, user, station, now, assigned):
    source = db.query(Admission).select_from(Admission).filter(Admission.status == 1)
    if user.user_role not in NURSING_ROLES:
        source = source.filter(Admission.doctor_id.in_(assigned))
    location = func.coalesce(Ward.name, "未分病区") + " · " + case((Bed.bed_no.is_not(None), Bed.bed_no + " 床"), else_="未分床")
    fields = [Admission.admission_id, Admission.patient_id, Patient.name, Admission.admission_no, location]
    source = source.join(Patient, Patient.patient_id == Admission.patient_id).outerjoin(Admission.ward).outerjoin(Admission.bed)
    order = InpatientOrder
    permissions = effective_permissions(db, user)
    if station == "nursing" and "GET /api/inpatientOrder/getExecutionList" in permissions:
        due = (
            db.query(order.admission_id, order.patient_id, func.min(OrderExecution.planned_time).label("next_at"))
            .join(OrderExecution, OrderExecution.order_id == order.order_id)
            .filter(OrderExecution.status == 0, order.status.in_([1, 2]))
            .group_by(order.admission_id, order.patient_id)
            .subquery()
        )
        source = source.outerjoin(due, and_(due.c.admission_id == Admission.admission_id, due.c.patient_id == Admission.patient_id))
        stages = [("已过计划时间", due.c.next_at < now), ("一小时内", due.c.next_at <= now + timedelta(hours=1)), ("稍后执行", due.c.next_at.is_not(None))]
        return source, fields + [due.c.next_at], stages
    if station == "inpatient" and "GET /api/inpatientOrder/getList" in permissions:
        active = db.query(order.admission_id, order.patient_id, func.max(order.priority).label("priority"), func.min(order.status).label("status")).filter(order.status.in_([0, 1, 2]))
        if user.user_role not in ADMIN_ROLES:
            active = active.filter(order.doctor_id.in_(assigned))
        summary = active.group_by(order.admission_id, order.patient_id).subquery()
        source = source.outerjoin(summary, and_(summary.c.admission_id == Admission.admission_id, summary.c.patient_id == Admission.patient_id))
        stages = [
            ("紧急医嘱", summary.c.priority > 0),
            ("新开医嘱", summary.c.status == 0),
            ("入院未满24小时", Admission.admission_time >= now - timedelta(days=1)),
            ("其他在院", literal(True)),
        ]
    else:
        stages = [("入院未满24小时", Admission.admission_time >= now - timedelta(days=1)), ("其他在院", literal(True))]
    return source, fields + [Admission.admission_time], stages


def _projection(db, user, station, now):
    assigned = db.query(Doctor.doctor_id).filter(Doctor.user_id == user.user_id)
    if station in ("inpatient", "nursing"):
        return _wards(db, user, station, now, assigned)
    if station == "outpatient":
        m = MedicalRecord
        source = db.query(m).select_from(m).join(m.patient).filter(m.doctor_id.in_(assigned))
        missing = or_(func.trim(func.coalesce(m.symptom, "")) == "", func.trim(func.coalesce(m.result, "")) == "")
        return (
            source,
            [m.medical_record_id, m.patient_id, Patient.name, func.coalesce(m.registration_uuid, m.medical_record_id), m.symptom, m.consultation_time],
            [("主诉或诊断待补", and_(m.status == 0, missing)), ("待签名", m.status == 0), ("已签名", m.status == 1)],
        )
    if station == "imaging":
        m = ImagingOrder
        return (
            db.query(m).select_from(m).join(m.patient),
            [m.imaging_order_id, m.patient_id, Patient.name, m.accession_no, m.modality + " · " + m.body_part, m.create_time],
            [("急诊未完成", and_(m.priority > 0, m.status < 4)), ("待检或检查中", m.status.in_([0, 1])), ("待报告", m.status == 2), ("待审核", m.status == 3)],
        )
    if station == "laboratory":
        m = LabResult
        return (
            db.query(m).select_from(m).join(m.lab_order),
            [
                m.lab_result_id,
                LabOrder.patient_id,
                LabOrder.check_type,
                m.lab_result_id,
                case((m.critical_status == 1, "待通知"), (m.critical_status == 2, "已通知"), (m.critical_status == 3, "已确认"), (m.abnormal_flag == 1, "异常"), else_=""),
                m.report_time,
            ],
            [("危急值待闭环", m.critical_status.in_([1, 2, 3])), ("异常待审核", and_(m.abnormal_flag > 0, m.audit_status == 0)), ("其他待审核", m.audit_status == 0)],
        )
    m = Prescription
    return (
        db.query(m).select_from(m).join(m.patient).outerjoin(m.doctor).filter(m.status.in_([0, 1, 2])),
        [m.prescription_id, m.patient_id, Patient.name, m.prescription_id, Doctor.name, m.create_time],
        [("待审核", m.status == 0), ("已审核待发", m.status == 1), ("已发药", m.status == 2)],
    )


def records(db, user, station, now):
    site = SITES[station]
    if user.user_role not in site.roles:
        raise HTTPException(403, "无权进入该工作站")
    enforce_permission(db, user, "GET /api/" + site.source)
    source, fields, stages = _projection(db, user, station, now)
    rank = case(*[(condition, i) for i, (_, condition) in enumerate(stages)])
    columns = [field.label(key) for field, key in zip(fields, ("record_id", "patient_id", "title", "reference", "hint", "time"), strict=True)]
    projection = SimpleNamespace(**{col.name: col for col in columns}, stage=rank)
    return source.with_entities(*columns).filter(fields[1].is_not(None)), projection, [label for label, _ in stages]


def ensure_record(db, user, ref):
    query, c, _ = records(db, user, ref.station, datetime.now())
    match = query.with_entities(c.record_id).filter(c.record_id == ref.record_id, c.patient_id == ref.patient_id).first()
    if not match:
        raise HTTPException(404, "记录已变更或无权访问，请刷新工作单")


def stamp(value):
    return value.strftime("%Y-%m-%d %H:%M") if value else None


def board(db, user, station, lane, page):
    now = datetime.now()
    query, c, labels = records(db, user, station, now)
    counts = query.with_entities(*(func.count(case((c.stage == i, 1))) for i in range(len(labels)))).one()
    lanes = [{"id": str(i), "label": label, "count": counts[i]} for i, label in enumerate(labels)]
    if "POST /api/station/context" in effective_permissions(db, user):
        task = StationTask
        tasks = query.join(task, and_(task.record_id == c.record_id, task.patient_id == c.patient_id)).filter(task.station == station, task.active == 1)
        mine = task.owner == user.auth_subject
        late = task.due_at < now
        total, claimed, overdue = tasks.with_entities(func.count(task.id), func.count(case((mine, 1))), func.count(case((late, 1)))).one()
        lanes.extend([{"id": "open", "label": "跟进中", "count": total}, {"id": "mine", "label": "我认领的", "count": claimed}, {"id": "late", "label": "已超时", "count": overdue}])
    if lane == "auto":
        lane = next((item["id"] for item in lanes if item["count"]), "0")
    selected = next((item for item in lanes if item["id"] == lane), None)
    if not selected:
        raise HTTPException(422, "没有这个工作分组")
    page = min(page, max(1, (selected["count"] + 7) // 8))
    offset = (page - 1) * 8
    if lane in ("open", "mine", "late"):
        rows = (
            tasks.filter({"mine": mine, "late": late, "open": literal(True)}[lane])
            .with_entities(c.record_id, c.patient_id, c.title, c.reference, c.hint, task.due_at.label("time"), task.kind, task.owner_name, task.priority)
            .order_by(late.desc(), task.priority.desc(), task.due_at, task.id)
            .offset(offset)
            .limit(8)
            .all()
        )
    else:
        rows = query.filter(c.stage == int(lane)).order_by(c.time, c.record_id).offset(offset).limit(8).all()
    items = []
    for row in rows:
        item = {"record_id": row.record_id, "patient_id": row.patient_id, "title": row.title, "reference": row.reference, "hint": row.hint, "time": stamp(row.time)}
        if hasattr(row, "kind"):
            item.update(kind=SITES[station].kinds[row.kind], owner=row.owner_name, priority=row.priority, late=row.time < now)
        items.append(item)
    return {"lanes": lanes, "lane": lane, "page": page, "items": items, "as_of": stamp(now)}
