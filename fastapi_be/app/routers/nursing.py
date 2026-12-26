import datetime
import re

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import JSONResponse
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import NURSING_ROLES, ROLE_NURSE, require_roles
from app.models import (
    Admission,
    CriticalCareRecord,
    NursingAssessment,
    NursingPlan,
    NursingRecord,
    Patient,
    SurgeryApplication,
    SurgeryNursingRecord,
    SurgerySchedule,
    TemperatureRecord,
    User,
)
from app.schemas import (
    CriticalCareRecordCreateRequest,
    NursingAssessmentCreateRequest,
    NursingAssessmentUpdateRequest,
    NursingPlanCreateRequest,
    NursingPlanUpdateRequest,
    NursingRecordCreateRequest,
    SurgeryNursingRecordCreateRequest,
    TemperatureRecordCreateRequest,
)

router = APIRouter()

ASSESSMENT_FIELDS = ("adl_score", "pressure_ulcer_risk", "fall_risk", "consciousness", "nutrition_risk")


def _nursing_error(response: Response, code: int, message: str):
    """Preserve business-error HTTP semantics when bypassing the legacy renderer."""
    response.status_code = 400 if code == 500 else code
    return {"code": code, "msg": message}


def _record_time(value: str | None, *, allow_missing: bool = False):
    """Retain the stated clock basis; never replace a malformed time with now."""
    if value is None and allow_missing:
        return datetime.datetime.now(datetime.UTC).replace(tzinfo=None), "recorded_at_only"
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?", value):
        raise HTTPException(422, "记录时间须为有效日期时间，可附明确时区；无效时间不会改用当前时间")
    try:
        parsed = datetime.datetime.fromisoformat(value)
    except ValueError as exc:
        raise HTTPException(422, "记录时间格式无效，不会改用当前时间") from exc
    if parsed.tzinfo is not None:
        try:
            return parsed.astimezone(datetime.UTC).replace(tzinfo=None), "utc"
        except (OverflowError, ValueError) as exc:
            raise HTTPException(422, "记录时间超出可保存的UTC范围") from exc
    return parsed, "unspecified"


def _serialize_assessment(item: NursingAssessment):
    return {
        "assessment_id": item.assessment_id,
        "admission_id": item.admission_id,
        "patient_id": item.patient_id,
        "patient_name": item.patient.name if item.patient else "",
        "adl_score": item.adl_score,
        "pressure_ulcer_risk": item.pressure_ulcer_risk,
        "fall_risk": item.fall_risk,
        "consciousness": item.consciousness,
        "nutrition_risk": item.nutrition_risk,
        "entry_version": item.entry_version,
        "assessed_at": item.assessed_at.replace(tzinfo=datetime.UTC) if item.assessed_at is not None else None,
        "missing_fields": [name for name in ASSESSMENT_FIELDS if getattr(item, name) is None],
        "standard_scale_validated": False,
        "note": item.note or "",
        "status": item.status,
        "status_text": "已完成" if item.status else "草稿",
        "nurse_name": item.nurse.username if item.nurse else "",
        "create_time": item.create_time,
        "update_time": item.update_time,
    }


@router.get("/nursingAssessment/list", response_class=JSONResponse)
def list_nursing_assessments(admission_id: str | None = None, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    query = db.query(NursingAssessment).order_by(NursingAssessment.create_time.desc())
    if admission_id:
        query = query.filter(NursingAssessment.admission_id == admission_id)
    return {"code": 200, "msg": "success", "data": [_serialize_assessment(item) for item in query.all()]}


@router.post("/nursingAssessment/create", response_class=JSONResponse)
def create_nursing_assessment(req: NursingAssessmentCreateRequest, response: Response, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    admission = db.query(Admission).filter(Admission.admission_id == req.admission_id, Admission.patient_id == req.patient_id).first()
    if not admission:
        return _nursing_error(response, 500, "在院记录不存在或患者不匹配")
    if admission.status != 1:
        return _nursing_error(response, 500, "患者已出院，不能书写在院护理文书（补录需走病案补录流程）")
    active = db.query(NursingAssessment).filter(NursingAssessment.admission_id == req.admission_id, NursingAssessment.status == 0).first()
    if active:
        return _nursing_error(response, 500, "该住院患者已有未完成的护理评估")
    now = datetime.datetime.now()
    item = NursingAssessment(
        admission_id=req.admission_id,
        patient_id=req.patient_id,
        nurse_id=current_user.user_id,
        **{name: getattr(req, name) if name in req.model_fields_set else None for name in ASSESSMENT_FIELDS},
        assessed_at=req.assessed_at,
        entry_version="nullable_v1",
        note=req.note.strip(),
        status=0,
        create_time=now,
        update_time=now,
    )
    db.add(item)
    db.commit()
    return {"code": 200, "msg": "success", "data": _serialize_assessment(item)}


@router.put("/nursingAssessment/update", response_class=JSONResponse)
def update_nursing_assessment(req: NursingAssessmentUpdateRequest, response: Response, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    item = db.query(NursingAssessment).filter(NursingAssessment.assessment_id == req.assessment_id).first()
    if not item:
        return _nursing_error(response, 500, "护理评估不存在")
    if item.status:
        return _nursing_error(response, 403, "已完成护理评估不可修改")
    if current_user.user_role not in {"admin", "super_admin"} and item.nurse_id != current_user.user_id:
        return _nursing_error(response, 403, "无权修改他人的护理评估")
    for field in (*ASSESSMENT_FIELDS, "assessed_at", "note"):
        if field in req.model_fields_set:
            value = getattr(req, field)
            setattr(item, field, value.strip() if field == "note" else value)
    item.update_time = datetime.datetime.now()
    db.commit()
    return {"code": 200, "msg": "success", "data": _serialize_assessment(item)}


@router.post("/nursingAssessment/complete", response_class=JSONResponse)
def complete_nursing_assessment(req: NursingAssessmentUpdateRequest, response: Response, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    item = db.query(NursingAssessment).filter(NursingAssessment.assessment_id == req.assessment_id).first()
    if not item:
        return _nursing_error(response, 500, "护理评估不存在")
    if current_user.user_role not in {"admin", "super_admin"} and item.nurse_id != current_user.user_id:
        return _nursing_error(response, 403, "无权完成他人的护理评估")
    if item.status:
        return _nursing_error(response, 500, "护理评估已完成")
    if all(getattr(item, name) is None for name in ASSESSMENT_FIELDS):
        raise HTTPException(422, "至少明确记录一项实际评估值才能完成；缺项保留未知，完成不代表标准量表验证")
    item.status = 1
    item.update_time = datetime.datetime.now()
    db.commit()
    return {"code": 200, "msg": "success", "data": _serialize_assessment(item)}


def _serialize_plan(item: NursingPlan):
    return {
        "plan_id": item.plan_id,
        "admission_id": item.admission_id,
        "patient_id": item.patient_id,
        "patient_name": item.patient.name if item.patient else "",
        "nursing_diagnosis": item.nursing_diagnosis,
        "goal": item.goal,
        "measures": item.measures,
        "status": item.status,
        "status_text": {0: "进行中", 1: "已完成", 2: "已取消"}.get(item.status, "未知"),
        "nurse_name": item.nurse.username if item.nurse else "",
        "create_time": item.create_time,
        "update_time": item.update_time,
    }


@router.get("/nursingPlan/list")
def list_nursing_plans(admission_id: str | None = None, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    query = db.query(NursingPlan).order_by(NursingPlan.status.asc(), NursingPlan.create_time.desc())
    if admission_id:
        query = query.filter(NursingPlan.admission_id == admission_id)
    return {"code": 200, "msg": "success", "data": [_serialize_plan(item) for item in query.all()]}


@router.post("/nursingPlan/create")
def create_nursing_plan(req: NursingPlanCreateRequest, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    admission = db.query(Admission).filter(Admission.admission_id == req.admission_id, Admission.patient_id == req.patient_id).first()
    if not admission:
        return {"code": 500, "msg": "在院记录不存在或患者不匹配"}
    if admission.status != 1:
        return {"code": 500, "msg": "患者已出院，不能书写在院护理文书（补录需走病案补录流程）"}
    now = datetime.datetime.now()
    item = NursingPlan(
        admission_id=req.admission_id,
        patient_id=req.patient_id,
        nurse_id=current_user.user_id,
        nursing_diagnosis=req.nursing_diagnosis.strip(),
        goal=req.goal.strip(),
        measures=req.measures.strip(),
        status=0,
        create_time=now,
        update_time=now,
    )
    db.add(item)
    db.commit()
    return {"code": 200, "msg": "success", "data": _serialize_plan(item)}


@router.put("/nursingPlan/update")
def update_nursing_plan(req: NursingPlanUpdateRequest, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    item = db.query(NursingPlan).filter(NursingPlan.plan_id == req.plan_id).first()
    if not item:
        return {"code": 500, "msg": "护理计划不存在"}
    if current_user.user_role not in {"admin", "super_admin"} and item.nurse_id != current_user.user_id:
        return {"code": 403, "msg": "无权修改他人的护理计划"}
    if req.status is not None and item.status != 0:
        return {"code": 500, "msg": "已结束护理计划不能再次变更状态"}
    for field in ("nursing_diagnosis", "goal", "measures"):
        value = getattr(req, field)
        if value is not None:
            setattr(item, field, value.strip())
    if req.status is not None:
        item.status = req.status
    item.update_time = datetime.datetime.now()
    db.commit()
    return {"code": 200, "msg": "success", "data": _serialize_plan(item)}


def _serialize_critical(item: CriticalCareRecord):
    return {
        "record_id": item.record_id,
        "admission_id": item.admission_id,
        "patient_id": item.patient_id,
        "patient_name": item.patient.name if item.patient else "",
        "record_time": item.record_time.replace(tzinfo=datetime.UTC) if item.time_basis == "utc" else item.record_time,
        "time_basis": item.time_basis,
        "entry_version": item.entry_version,
        "consciousness": item.consciousness,
        "gcs_score": item.gcs_score,
        "oxygen_support": item.oxygen_support or "",
        "blood_pressure": item.blood_pressure or "",
        "pulse": item.pulse,
        "spo2": item.spo2,
        "urine_output": item.urine_output or "",
        "note": item.note or "",
        "nurse_name": item.nurse.username if item.nurse else "",
    }


@router.get("/criticalCareRecord/list", response_class=JSONResponse)
def list_critical_records(admission_id: str | None = None, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    query = db.query(CriticalCareRecord).order_by(CriticalCareRecord.record_time.desc())
    if admission_id:
        query = query.filter(CriticalCareRecord.admission_id == admission_id)
    return {"code": 200, "msg": "success", "data": [_serialize_critical(item) for item in query.all()]}


@router.post("/criticalCareRecord/create", response_class=JSONResponse)
def create_critical_record(req: CriticalCareRecordCreateRequest, response: Response, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    admission = db.query(Admission).filter(Admission.admission_id == req.admission_id, Admission.patient_id == req.patient_id).first()
    if not admission:
        return _nursing_error(response, 500, "在院记录不存在或患者不匹配")
    if admission.status != 1:
        return _nursing_error(response, 500, "患者已出院，不能书写在院护理文书（补录需走病案补录流程）")
    record_time, time_basis = _record_time(req.record_time, allow_missing=True)
    item = CriticalCareRecord(
        admission_id=req.admission_id,
        patient_id=req.patient_id,
        nurse_id=current_user.user_id,
        record_time=record_time,
        entry_version="nullable_v1",
        time_basis=time_basis,
        consciousness=req.consciousness,
        gcs_score=req.gcs_score,
        oxygen_support=req.oxygen_support.strip(),
        blood_pressure=req.blood_pressure.strip(),
        pulse=req.pulse,
        spo2=req.spo2,
        urine_output=req.urine_output.strip(),
        note=req.note.strip(),
    )
    db.add(item)
    db.commit()
    return {"code": 200, "msg": "success", "data": _serialize_critical(item)}


def _serialize_surgery_nursing(item: SurgeryNursingRecord):
    return {
        "record_id": item.record_id,
        "schedule_id": item.schedule_id,
        "patient_id": item.patient_id,
        "patient_name": item.patient.name if item.patient else "",
        "surgery_name": item.schedule.application.surgery_name if item.schedule and item.schedule.application else "",
        "phase": item.phase,
        "phase_text": ["术前", "术中", "术后"][item.phase],
        "checklist": item.checklist,
        "instrument_count": item.instrument_count or "",
        "specimen": item.specimen or "",
        "wound_condition": item.wound_condition or "",
        "note": item.note or "",
        "record_time": item.record_time,
        "nurse_name": item.nurse.username if item.nurse else "",
    }


@router.get("/surgeryNursingRecord/list")
def list_surgery_nursing_records(schedule_id: str | None = None, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    query = db.query(SurgeryNursingRecord).order_by(SurgeryNursingRecord.record_time.desc())
    if schedule_id:
        query = query.filter(SurgeryNursingRecord.schedule_id == schedule_id)
    return {"code": 200, "msg": "success", "data": [_serialize_surgery_nursing(item) for item in query.all()]}


def _nursing_schedule_scope(user: User):
    schedule = SurgerySchedule
    filters = [schedule.status != 3]
    if user.user_role == ROLE_NURSE:
        filters.append(
            or_(
                schedule.scrub_nurse_id == user.user_id,
                schedule.circulating_nurse_id == user.user_id,
                and_(schedule.scrub_nurse_id.is_(None), schedule.circulating_nurse_id.is_(None)),
            )
        )
    return filters


@router.get("/surgeryNursingRecord/schedules")
def nursing_schedule_options(
    surgery_date: datetime.date,
    current_user: User = Depends(require_roles(*NURSING_ROLES)),
    db: Session = Depends(get_db),
):
    schedule = SurgerySchedule
    options = (
        db.query(
            schedule.schedule_id,
            schedule.patient_id,
            Patient.name.label("patient_name"),
            SurgeryApplication.surgery_name,
            schedule.operating_room,
            schedule.start_time,
        )
        .join(Patient, Patient.patient_id == schedule.patient_id)
        .join(SurgeryApplication, SurgeryApplication.application_id == schedule.application_id)
        .filter(
            schedule.surgery_date == surgery_date,
            SurgeryApplication.patient_id == schedule.patient_id,
            *_nursing_schedule_scope(current_user),
        )
        .order_by(schedule.start_time, schedule.operating_room, schedule.schedule_id)
        .all()
    )
    return {"code": 200, "msg": "success", "data": [dict(row._mapping) for row in options]}


@router.post("/surgeryNursingRecord/create")
def create_surgery_nursing_record(req: SurgeryNursingRecordCreateRequest, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    schedule = (
        db.query(SurgerySchedule)
        .filter(
            SurgerySchedule.schedule_id == req.schedule_id,
            SurgerySchedule.patient_id == req.patient_id,
            *_nursing_schedule_scope(current_user),
        )
        .with_for_update()
        .first()
    )
    if not schedule:
        return {"code": 500, "msg": "手术排台不可用或患者不匹配"}
    try:
        record_time = datetime.datetime.strptime(req.record_time, "%Y-%m-%d %H:%M:%S") if req.record_time else datetime.datetime.now()
    except ValueError:
        return {"code": 500, "msg": "时间格式必须为 YYYY-MM-DD HH:MM:SS"}
    item = SurgeryNursingRecord(
        schedule_id=req.schedule_id,
        patient_id=req.patient_id,
        nurse_id=current_user.user_id,
        phase=req.phase,
        checklist=req.checklist.strip(),
        instrument_count=req.instrument_count.strip(),
        specimen=req.specimen.strip(),
        wound_condition=req.wound_condition.strip(),
        note=req.note.strip(),
        record_time=record_time,
    )
    db.add(item)
    db.commit()
    return {"code": 200, "msg": "success", "data": _serialize_surgery_nursing(item)}


@router.get("/nursingRecord/getList")
def get_nursing_record_list(
    admission_id: str | None = None,
    patient_id: int | None = None,
    current_user: User = Depends(require_roles(*NURSING_ROLES)),
    db: Session = Depends(get_db),
):
    query = db.query(NursingRecord).options(joinedload(NursingRecord.patient), joinedload(NursingRecord.nurse)).order_by(NursingRecord.record_time.desc(), NursingRecord.record_id.desc())
    if admission_id:
        query = query.filter(NursingRecord.admission_id == admission_id)
    if patient_id:
        query = query.filter(NursingRecord.patient_id == patient_id)
    records = query.all()
    data = []
    for item in records:
        data.append(
            {
                "record_id": item.record_id,
                "admission_id": item.admission_id,
                "patient_id": item.patient_id,
                "patient_name": item.patient.name if item.patient else "",
                "nurse_id": item.nurse_id,
                "nurse_name": item.nurse.username if item.nurse else "",
                "record_time": (item.record_time.strftime("%Y-%m-%d %H:%M:%S") if item.record_time else None) if item.record_time else "",
                "consciousness": item.consciousness or "",
                "temperature": item.temperature,
                "pulse": item.pulse,
                "respiration": item.respiration,
                "blood_pressure": item.blood_pressure or "",
                "spo2": item.spo2,
                "intake": item.intake or "",
                "output": item.output or "",
                "skin_condition": item.skin_condition or "",
                "drainage": item.drainage or "",
                "note": item.note or "",
            }
        )
    return {"code": 200, "msg": "success", "data": data}


@router.post("/nursingRecord/create")
def create_nursing_record(
    req: NursingRecordCreateRequest,
    current_user: User = Depends(require_roles(*NURSING_ROLES)),
    db: Session = Depends(get_db),
):
    admission = (
        db.query(Admission)
        .filter(
            Admission.admission_id == req.admission_id,
            Admission.patient_id == req.patient_id,
        )
        .first()
    )
    if not admission:
        return {"code": 500, "msg": "入院记录不存在或患者不匹配"}
    if admission.status != 1:
        return {"code": 500, "msg": "患者已出院，不能书写在院护理文书（补录需走病案补录流程）"}
    record_time, _ = _record_time(req.record_time)

    record = NursingRecord(
        admission_id=req.admission_id,
        patient_id=req.patient_id,
        nurse_id=current_user.user_id,
        record_time=record_time,
        consciousness=req.consciousness,
        temperature=req.temperature,
        pulse=req.pulse,
        respiration=req.respiration,
        blood_pressure=req.blood_pressure,
        spo2=req.spo2,
        intake=req.intake,
        output=req.output,
        skin_condition=req.skin_condition,
        drainage=req.drainage,
        note=req.note,
        create_time=datetime.datetime.now(),
    )
    db.add(record)
    db.commit()
    return {"code": 200, "msg": "success"}


@router.post("/nursingRecord/delete")
def delete_nursing_record(req: dict, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    return {"code": 409, "msg": "护理文书不可删除，请通过更正记录补录"}


@router.get("/temperatureRecord/getList")
def get_temperature_record_list(
    admission_id: str | None = None,
    record_date: str | None = None,
    current_user: User = Depends(require_roles(*NURSING_ROLES)),
    db: Session = Depends(get_db),
):
    query = db.query(TemperatureRecord).order_by(TemperatureRecord.record_date.desc(), TemperatureRecord.time_point)
    if admission_id:
        query = query.filter(TemperatureRecord.admission_id == admission_id)
    if record_date:
        try:
            from datetime import date as dt_date

            d = dt_date.fromisoformat(record_date)
            query = query.filter(TemperatureRecord.record_date == d)
        except ValueError:
            pass
    records = query.all()
    data = []
    for item in records:
        data.append(
            {
                "temp_id": item.temp_id,
                "admission_id": item.admission_id,
                "patient_id": item.patient_id,
                "patient_name": item.patient.name if item.patient else "",
                "record_date": str(item.record_date) if item.record_date else "",
                "time_point": item.time_point,
                "temperature": item.temperature,
                "pulse": item.pulse,
                "respiration": item.respiration,
                "blood_pressure": item.blood_pressure or "",
                "stool_count": item.stool_count,
                "weight": item.weight,
                "intake": item.intake,
                "output": item.output,
                "note": item.note or "",
            }
        )
    return {"code": 200, "msg": "success", "data": data}


@router.post("/temperatureRecord/create")
def create_temperature_record(
    req: TemperatureRecordCreateRequest,
    current_user: User = Depends(require_roles(*NURSING_ROLES)),
    db: Session = Depends(get_db),
):
    admission = (
        db.query(Admission)
        .filter(
            Admission.admission_id == req.admission_id,
            Admission.patient_id == req.patient_id,
        )
        .first()
    )
    if not admission:
        return {"code": 500, "msg": "入院记录不存在或患者不匹配"}
    if admission.status != 1:
        return {"code": 500, "msg": "患者已出院，不能书写在院护理文书（补录需走病案补录流程）"}
    try:
        from datetime import date as dt_date

        record_date = dt_date.fromisoformat(req.record_date)
    except ValueError:
        return {"code": 500, "msg": "日期格式不正确"}

    # 检查是否已存在同一时间点的记录
    existing = (
        db.query(TemperatureRecord)
        .filter(
            TemperatureRecord.admission_id == req.admission_id,
            TemperatureRecord.record_date == record_date,
            TemperatureRecord.time_point == req.time_point,
        )
        .first()
    )
    if existing:
        # 更新现有记录
        existing.temperature = req.temperature
        existing.pulse = req.pulse
        existing.respiration = req.respiration
        existing.blood_pressure = req.blood_pressure
        existing.stool_count = req.stool_count
        existing.weight = req.weight
        existing.intake = req.intake
        existing.output = req.output
        existing.note = req.note
        db.add(existing)
    else:
        record = TemperatureRecord(
            admission_id=req.admission_id,
            patient_id=req.patient_id,
            record_date=record_date,
            time_point=req.time_point,
            temperature=req.temperature,
            pulse=req.pulse,
            respiration=req.respiration,
            blood_pressure=req.blood_pressure,
            stool_count=req.stool_count,
            weight=req.weight,
            intake=req.intake,
            output=req.output,
            note=req.note,
        )
        db.add(record)
    db.commit()
    return {"code": 200, "msg": "success"}


@router.post("/temperatureRecord/delete")
def delete_temperature_record(req: dict, current_user: User = Depends(require_roles(*NURSING_ROLES)), db: Session = Depends(get_db)):
    return {"code": 409, "msg": "体温单记录不可删除，请通过更正记录补录"}
