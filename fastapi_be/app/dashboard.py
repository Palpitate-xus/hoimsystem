"""Live, bounded homepage aggregates with the source modules' access boundaries."""

import datetime as dt
from decimal import Decimal

from sqlalchemy import String, and_, case, cast, false, func, or_, select

from app.access_control import effective_permissions
from app.models import (
    Admission,
    Appointment,
    Bed,
    Charge,
    Department,
    Doctor,
    FamilyMember,
    LabOrder,
    LabResult,
    Notice,
    Patient,
    Payment,
    Prescription,
    Queue,
    Registration,
    TriageRecord,
    Ward,
)

ADMIN = {"admin", "super_admin"}
CLINICIANS = {"doctor", "director"}
PATIENT_LIST_ROLES = ADMIN | CLINICIANS | {"patient"}


def dashboard_now():
    # Existing appointment dates and legacy timestamps use the deployment's
    # local recorded calendar. Do not reinterpret those naive values as UTC.
    return dt.datetime.now()


def money(value):
    return format(Decimal(value or 0).quantize(Decimal("0.01")), ".2f")


class _Viewer:
    def __init__(self, db, user):
        self.role = user.user_role
        self.codes = effective_permissions(db, user)
        self.doctor_ids = ()
        self.patient_id = None
        if self.role in CLINICIANS:
            self.doctor_ids = tuple(row[0] for row in db.query(Doctor.doctor_id).filter(Doctor.user_id == user.user_id))
        if self.role == "patient":
            owner = db.query(Patient.patient_id).filter(Patient.identity == user.username).first()
            self.patient_id = owner[0] if owner else None

    def can(self, path):
        return "GET /api/" + path in self.codes

    def care_filters(self, model, *, family=False):
        if self.role in CLINICIANS:
            return (model.doctor_id.in_(self.doctor_ids),) if self.doctor_ids else (false(),)
        if self.role == "patient":
            if self.patient_id is None:
                return (false(),)
            own = model.patient_id == self.patient_id
            if family:
                members = select(FamilyMember.member_patient_id).where(FamilyMember.owner_patient_id == self.patient_id)
                return (or_(own, model.patient_id.in_(members)),)
            return (own,)
        return ()

    def scope(self):
        if self.role in ADMIN:
            return {"kind": "hospital", "label": "全院已授权业务"}
        if self.role in CLINICIANS:
            return {"kind": "clinician", "label": "本人接诊范围"}
        if self.role == "patient":
            return {"kind": "patient", "label": "本人资料及已绑定家属的预约、挂号"}
        labels = {"nurse": "护理岗位", "cashier": "收费岗位", "pharmacist": "药房岗位", "registrar": "挂号岗位", "guide": "导诊岗位", "lab_technician": "检验岗位"}
        return {"kind": "workstation", "label": labels.get(self.role, "本人") + "已授权业务"}


def _metric(key, label, value, unit, *, previous=None, period="current"):
    return {"key": key, "label": label, "value": value, "previous": previous, "unit": unit, "period": period}


def _todo(key, label, value, unit="项", tone="warning"):
    return {"key": key, "label": label, "value": int(value), "unit": unit, "tone": tone}


def _outpatient(db, viewer, today, days, metrics, todos):
    start = today - dt.timedelta(days=days - 1)
    end = today + dt.timedelta(days=1)
    dates = [(start + dt.timedelta(days=index)).isoformat() for index in range(days)]
    yesterday = (today - dt.timedelta(days=1)).isoformat()
    sources = []
    if viewer.role in PATIENT_LIST_ROLES and viewer.can("registrationManagement/getList"):
        sources.append((Registration, "registrations", "挂号", viewer.care_filters(Registration, family=True)))
    appointment_access = viewer.role in PATIENT_LIST_ROLES and viewer.can("appointmentManagement/getList") or viewer.role in {"cashier", "registrar"} and viewer.can("windowRegistration/appointments")
    if appointment_access:
        sources.append((Appointment, "appointments", "预约", viewer.care_filters(Appointment, family=True)))
    series = []
    department_counts = []
    for model, key, label, scope in sources:
        column = model.time
        lower = start if model is Appointment else dt.datetime.combine(start, dt.time.min)
        upper = end if model is Appointment else dt.datetime.combine(end, dt.time.min)
        filters = (*scope, model.status.in_((0, 1)), column >= lower, column < upper)
        day = func.substr(cast(column, String), 1, 10)
        rows = db.query(day, func.count()).select_from(model).filter(*filters).group_by(day).all()
        counts = {row[0]: row[1] for row in rows}
        metrics.append(_metric(key, "今日" + label, counts.get(today.isoformat(), 0), "单", previous=counts.get(yesterday, 0), period="today"))
        series.append({"key": key, "name": label, "data": [counts.get(date, 0) for date in dates]})
        department_counts.append((key, db.query(model.department_id.label("department_id"), func.count().label("value")).filter(*filters).group_by(model.department_id).subquery()))
        if model is Appointment:
            pending = (
                db.query(func.count())
                .select_from(Appointment)
                .filter(
                    *scope,
                    Appointment.time == today,
                    Appointment.status == 0,
                    Appointment.confirmed == 0,
                )
                .scalar()
            )
            todos.append(_todo("appointments", "今日待确认预约", pending, "单"))

    departments = []
    if department_counts:
        query = db.query(Department.department_id, Department.name)
        columns = {}
        for key, counts in department_counts:
            query = query.outerjoin(counts, counts.c.department_id == Department.department_id)
            columns[key] = func.coalesce(counts.c.value, 0)
        registrations = columns.get("registrations", 0)
        appointments = columns.get("appointments", 0)
        total = registrations + appointments
        query = query.add_columns(registrations, appointments, total.label("total"))
        for row in query.filter(total > 0).order_by(total.desc(), Department.department_id).limit(5):
            departments.append({"id": row[0], "name": row[1], "registrations": row[2], "appointments": row[3], "total": row[4]})
    return {"dates": dates, "series": series}, departments


def _prescriptions(db, viewer, metrics, todos):
    pharmacy = viewer.role in ADMIN | {"pharmacist"} and viewer.can("pharmacy/dispenseList")
    own = viewer.role in PATIENT_LIST_ROLES and viewer.can("prescriptionManagement/getList")
    if not pharmacy and not own:
        return
    filters = () if pharmacy else viewer.care_filters(Prescription)
    pending, dispensing = (
        db.query(
            func.coalesce(func.sum(case((Prescription.status == 0, 1), else_=0)), 0),
            func.coalesce(func.sum(case((Prescription.status == 1, 1), else_=0)), 0),
        )
        .filter(*filters, Prescription.status.in_((0, 1)))
        .one()
    )
    metrics.extend(
        (
            _metric("pending_prescriptions", "待审核处方", pending, "张"),
            _metric("pending_dispensing", "已审核待发药", dispensing, "张"),
        )
    )
    todos.extend((_todo("prescription_review", "待审核处方", pending, "张"), _todo("dispensing", "已审核待发药", dispensing, "张")))


def _payments(db, viewer, today, metrics, todos):
    if not viewer.can("chargeManagement/getList"):
        return None
    if viewer.role in ADMIN | {"cashier"}:
        if not viewer.can("payment/getList"):
            return None
        patient_filters = ()
    elif viewer.role == "patient" and viewer.can("payment/query/{payment_no}"):
        patient_filters = viewer.care_filters(Prescription)
    else:
        return None
    start = dt.datetime.combine(today, dt.time.min)
    previous = start - dt.timedelta(days=1)
    end = start + dt.timedelta(days=1)
    paid_now = and_(Payment.status.in_((1, 3)), Payment.paid_time >= start, Payment.paid_time < end)
    paid_before = and_(Payment.status.in_((1, 3)), Payment.paid_time >= previous, Payment.paid_time < start)
    refunded_now = and_(Payment.status == 3, Payment.refunded_time >= start, Payment.refunded_time < end)
    refunded_before = and_(Payment.status == 3, Payment.refunded_time >= previous, Payment.refunded_time < start)
    amounts = db.query(*(func.coalesce(func.sum(case((condition, Payment.amount), else_=0)), 0) for condition in (paid_now, refunded_now, paid_before, refunded_before)))
    amounts = amounts.join(Charge, Payment.charge_id == Charge.charge_id)
    pending = db.query(func.coalesce(func.sum(Charge.amount), 0), func.count(Charge.charge_id)).filter(Charge.status == 0)
    if viewer.role == "patient":
        amounts = amounts.join(Prescription, Charge.prescription_id == Prescription.prescription_id).filter(*patient_filters)
        pending = pending.join(Prescription, Charge.prescription_id == Prescription.prescription_id).filter(*patient_filters)
    paid, refunded, prior_paid, prior_refunded = amounts.filter(or_(paid_now, refunded_now, paid_before, refunded_before)).one()
    pending_amount, pending_count = pending.one()
    net = paid - refunded
    metrics.append(_metric("net_receipts", "今日实收净额", money(net), "元", previous=money(prior_paid - prior_refunded), period="today"))
    todos.append(_todo("pending_payments", "待缴费记录", pending_count, "笔"))
    return {"paid": money(paid), "refunded": money(refunded), "net": money(net), "pending": money(pending_amount)}


def _inpatient(db, viewer, metrics):
    if viewer.role not in ADMIN | {"nurse"}:
        return None
    if viewer.can("admission/getList"):
        count = db.query(func.count(func.distinct(Admission.patient_id))).filter(Admission.status == 1).scalar()
        metrics.append(_metric("inpatients", "当前在院患者", count, "人"))
    if not viewer.can("bed/getList"):
        return None
    total, occupied, available = (
        db.query(
            func.count(Bed.bed_id),
            func.coalesce(func.sum(case((Bed.status == 1, 1), else_=0)), 0),
            func.coalesce(func.sum(case((Bed.status == 0, 1), else_=0)), 0),
        )
        .join(Ward, Bed.ward_id == Ward.ward_id)
        .filter(Ward.status == 0)
        .one()
    )
    rate = round(occupied * 100 / total, 1) if total else 0.0
    metrics.append(_metric("bed_occupancy", "床位占用比例", rate, "%"))
    return {"total": total, "occupied": occupied, "available": available, "unavailable": total - occupied - available, "occupancy_rate": rate}


def _worklists(db, viewer, today, metrics, todos):
    if viewer.role in ADMIN | {"lab_technician"}:
        if viewer.can("labResult/getCritical"):
            critical = db.query(func.count(LabResult.lab_result_id)).filter(LabResult.critical_status.in_((1, 2, 3))).scalar()
            metrics.append(_metric("critical_values", "未闭环检验危急值", critical, "项"))
            todos.append(_todo("critical_values", "未闭环检验危急值", critical, "项", "danger"))
        if viewer.can("labResult/getPending"):
            pending = db.query(func.count(LabOrder.lab_order_id)).filter(LabOrder.status == 0).scalar()
            metrics.append(_metric("pending_laboratory", "待处理检验申请", pending, "单"))
            todos.append(_todo("laboratory", "待处理检验申请", pending, "单"))
    if viewer.role in ADMIN | {"guide"} and viewer.can("triageDesk/getList"):
        pending = db.query(func.count(TriageRecord.triage_record_id)).filter(TriageRecord.status == 0).scalar()
        metrics.append(_metric("pending_triage", "待就诊分诊记录", pending, "条"))
        todos.append(_todo("triage", "待就诊分诊记录", pending, "条"))
    if viewer.role in ADMIN | CLINICIANS | {"nurse", "patient"} and viewer.can("queue/getList"):
        start = dt.datetime.combine(today, dt.time.min)
        pending = (
            db.query(func.count(Queue.queue_id))
            .filter(
                *viewer.care_filters(Queue),
                Queue.status.in_((0, 1)),
                Queue.create_time >= start,
                Queue.create_time < start + dt.timedelta(days=1),
            )
            .scalar()
        )
        todos.append(_todo("queue", "今日候诊队列", pending, "条"))


def _notices(db, viewer, now):
    if not viewer.can("notice/getList"):
        return None
    filters = [or_(Notice.sendtime.is_(None), Notice.sendtime <= now), or_(Notice.expiredtime.is_(None), Notice.expiredtime > now)]
    if viewer.role not in ADMIN:
        # Preserve the existing announcement directory's role audience rules.
        labels = {"director": "科室主任", "doctor": "医生", "patient": "病人", "nurse": "护士", "pharmacist": "药剂师", "cashier": "收费"}
        audience = Notice.towho.like("%all%")
        if viewer.role in labels:
            audience = or_(audience, Notice.towho.like("%" + labels[viewer.role] + "%"))
        filters.append(audience)
    total = db.query(func.count(Notice.notice_id)).filter(*filters).scalar()
    rows = (
        db.query(Notice.notice_id, Notice.title, Notice.content, Notice.sendtime, Notice.isemergency)
        .filter(*filters)
        .order_by(Notice.isemergency.desc(), Notice.sendtime.desc(), Notice.notice_id)
        .limit(5)
    )
    return {"total": total, "items": [{"id": row[0], "title": row[1], "content": row[2], "sendtime": row[3], "isemergency": row[4]} for row in rows]}


def build_dashboard(db, user, days=7):
    now = dashboard_now()
    today = now.date()
    viewer = _Viewer(db, user)
    metrics, todos = [], []
    trend, departments = _outpatient(db, viewer, today, days, metrics, todos)
    _prescriptions(db, viewer, metrics, todos)
    payments = _payments(db, viewer, today, metrics, todos)
    beds = _inpatient(db, viewer, metrics)
    _worklists(db, viewer, today, metrics, todos)
    return {
        "generated_at": now.isoformat(timespec="seconds"),
        "today": today.isoformat(),
        "days": days,
        "scope": viewer.scope(),
        "metrics": metrics,
        "trend": trend,
        "departments": departments,
        "payments": payments,
        "beds": beds,
        "todos": todos,
        "notices": _notices(db, viewer, now),
    }
