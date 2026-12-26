import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import (
    ADMIN_ROLES,
    ROLE_DIRECTOR,
    ROLE_DOCTOR,
    ROLE_PATIENT,
    get_current_user,
)
from app.models import (
    Appointment,
    Doctor,
    DoctorSchedule,
    FamilyMember,
    MedicalRecord,
    Patient,
    Registration,
    Review,
    User,
)
from app.pagination import paginate
from app.registration import allocate_registration_id, restore_schedule_slot
from app.schemas import (
    AppointmentCreateRequest,
    MedicalRecordDetailRequest,
    RegistrationCreateRequest,
    ReviewCreateRequest,
    UuidRequest,
)

router = APIRouter()


WEEKDAY_ALIASES = {
    "星期一": "周一",
    "星期二": "周二",
    "星期三": "周三",
    "星期四": "周四",
    "星期五": "周五",
    "星期六": "周六",
    "星期日": "周日",
    "星期天": "周日",
}


def normalize_weekday(value: str | None) -> str | None:
    if not value:
        return value
    return WEEKDAY_ALIASES.get(value, value)


def _patient_scope(current_user: User, db: Session):
    """Return the logged-in patient's own record and linked family records."""
    owner = db.query(Patient).filter(Patient.identity == current_user.username).first()
    if not owner:
        return None, []
    ids = [owner.patient_id] + [item.member_patient_id for item in db.query(FamilyMember).filter(FamilyMember.owner_patient_id == owner.patient_id).all()]
    return owner, ids


def _target_patient(current_user: User, requested_patient_id: int | None, db: Session):
    owner, ids = _patient_scope(current_user, db)
    if not owner:
        return None, owner
    target_id = requested_patient_id or owner.patient_id
    if target_id not in ids:
        return None, owner
    return db.query(Patient).filter(Patient.patient_id == target_id).first(), owner


@router.get("/appointmentManagement/getList")
def get_appointment_list(current_user: User = Depends(get_current_user), keyword: str | None = None, db: Session = Depends(get_db)):
    patient_obj, patient_ids = _patient_scope(current_user, db)
    if not patient_obj:
        return {"code": 200, "msg": "success", "data": []}
    appointment_list = db.query(Appointment).filter(Appointment.patient_id.in_(patient_ids)).all()
    data = []
    status_map = ["未就诊", "已就诊", "已取消"]
    for item in appointment_list:
        data.append(
            {
                "uuid": str(item.registration_uuid),
                "doctor": item.doctor.name if item.doctor else "",
                "specialist": item.specialist,
                "department": item.department.name if item.department else "",
                "time": str(item.time),
                "prefer_time": item.prefer_time,
                "appointment_time": (item.appointment_time.strftime("%Y-%m-%d %H:%M:%S") if item.appointment_time else None)[0:10] if item.appointment_time else "",
                "status": status_map[item.status] if item.status is not None and item.status < len(status_map) else "",
                "patient_id": item.patient_id,
                "patient_name": item.patient.name if item.patient else "",
            }
        )
    if keyword:
        kw = keyword.lower()
        data = [item for item in data if any(kw in str(val).lower() for val in item.values())]
    return {"code": 200, "msg": "success", "data": data}


@router.get("/appointmentManagement/appointmentList")
def appointment_list(keyword: str | None = None, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    schedules = db.query(DoctorSchedule).all()
    weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
    date_map = {}
    begin = datetime.datetime.now()
    for i in range(7):
        date_map[weekdays[(begin + datetime.timedelta(days=i)).weekday()]] = str(begin + datetime.timedelta(days=i))[0:10]
    data = []
    for item in schedules:
        normalized_week = normalize_weekday(item.week)
        if normalized_week not in date_map:
            continue
        if date_map[normalized_week] == str(begin)[0:10]:
            continue
        data.append(
            {
                "id": item.schedule_id,
                "time": item.time,
                "specialist": item.specialist,
                "date": date_map[normalized_week],
                "doctor": item.doctor.name if item.doctor else "",
                "doctor_id": item.doctor.doctor_id if item.doctor else None,
                "department_id": item.doctor.department.department_id if item.doctor and item.doctor.department else None,
                "stock": item.number,
            }
        )
    if keyword:
        kw = keyword.lower()
        data = [item for item in data if any(kw in str(val).lower() for val in item.values())]
    return {"code": 200, "msg": "success", "data": data}


@router.post("/appointmentManagement/create")
def patient_appointment(req: AppointmentCreateRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    patient_obj, owner = _target_patient(current_user, req.patient_id, db)
    if not owner:
        return {"code": 500, "msg": "病人信息不存在"}
    if not patient_obj:
        return {"code": 403, "msg": "无权为该家庭成员预约"}
    # A patient row exists even before their first appointment. Lock it before
    # checking duplicates so concurrent requests cannot both observe an empty
    # appointment set, including requests for different schedule rows.
    patient_obj = db.query(Patient).filter(Patient.patient_id == patient_obj.patient_id).populate_existing().with_for_update().one_or_none()
    if patient_obj is None:
        return {"code": 500, "msg": "病人信息不存在"}
    # 检查是否处于暂停预约状态
    from app.models import BreachRecord

    since = datetime.datetime.now() - datetime.timedelta(days=30)
    breach_count = (
        db.query(BreachRecord)
        .join(Appointment, BreachRecord.registration_id == Appointment.registration_uuid)
        .filter(Appointment.patient_id == patient_obj.patient_id, BreachRecord.breach_time >= since)
        .count()
    )
    if breach_count >= 3:
        return {"code": 500, "msg": "您30天内违约3次，预约资格已暂停30天"}
    reg_obj = db.query(DoctorSchedule).filter(DoctorSchedule.schedule_id == req.id).first()
    if not reg_obj:
        return {"code": 500, "msg": "预约排班不存在"}
    if reg_obj.doctor_id != req.doctor_id or reg_obj.specialist != req.specialist:
        return {"code": 500, "msg": "预约医生或号类与排班不匹配"}
    if reg_obj.doctor and reg_obj.doctor.department_id != req.department_id:
        return {"code": 500, "msg": "预约科室与排班不匹配"}
    try:
        appt_date = datetime.datetime.strptime(req.date, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return {"code": 500, "msg": "预约日期格式错误"}
    if (
        db.query(Appointment)
        .filter(
            Appointment.patient_id == patient_obj.patient_id,
            Appointment.doctor_id == req.doctor_id,
            Appointment.specialist == req.specialist,
            Appointment.time == appt_date,
            Appointment.status == 0,
        )
        .populate_existing()
        .with_for_update()
        .first()
    ):
        return {"code": 500, "msg": "同一患者不能重复预约同一医生同一日期"}
    if reg_obj.number <= 0:
        return {"code": 500, "msg": "该时段号源已满"}
    try:
        updated = (
            db.query(DoctorSchedule)
            .filter(
                DoctorSchedule.schedule_id == req.id,
                DoctorSchedule.number > 0,
            )
            .update({DoctorSchedule.number: DoctorSchedule.number - 1}, synchronize_session=False)
        )
        if updated != 1:
            db.rollback()
            return {"code": 500, "msg": "该时段号源已满"}
        appointment = Appointment(
            schedule_id=reg_obj.schedule_id,
            patient_id=patient_obj.patient_id,
            doctor_id=req.doctor_id,
            specialist=req.specialist,
            department_id=req.department_id,
            prefer_time=req.time,
            appointment_time=datetime.datetime.now(),
            time=appt_date,
            status=0,
        )
        db.add(appointment)
        db.commit()
        return {"code": 200, "msg": "success"}
    except Exception:
        db.rollback()
        import traceback

        traceback.print_exc()
        return {"code": 500, "msg": "预约失败"}


@router.post("/appointmentManagement/cancel")
def patient_appointment_cancel(req: UuidRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    app = db.query(Appointment).filter(Appointment.registration_uuid == req.uuid).first()
    if not app:
        return {"code": 500, "msg": "预约记录不存在"}
    if app.status == 2:
        return {"code": 500, "msg": "预约已取消,无需重复操作"}
    if app.status != 0:
        return {"code": 500, "msg": "预约已报到或已就诊，不能取消"}
    owner, patient_ids = _patient_scope(current_user, db)
    if not owner or app.patient_id not in patient_ids:
        return {"code": 403, "msg": "无权取消他人预约"}
    updated = (
        db.query(Appointment)
        .filter(
            Appointment.registration_uuid == req.uuid,
            Appointment.patient_id == app.patient_id,
            Appointment.status == 0,
        )
        .update({Appointment.status: 2}, synchronize_session=False)
    )
    if updated != 1:
        db.rollback()
        return {"code": 500, "msg": "预约已报到或已就诊，不能取消"}
    # 同窗口退号：仅实际扣减过号源（有 schedule_id）的预约回补原排班
    if app.schedule_id:
        restore_schedule_slot(db, app.schedule_id)
    db.commit()
    return {"code": 200, "msg": "success"}


@router.get("/registrationManagement/getList")
def get_registration_list(current_user: User = Depends(get_current_user), keyword: str | None = None, db: Session = Depends(get_db)):
    patient_obj, patient_ids = _patient_scope(current_user, db)
    if not patient_obj:
        return {"code": 200, "msg": "success", "data": []}
    registration_list = (
        db.query(Registration).options(joinedload(Registration.doctor), joinedload(Registration.department), joinedload(Registration.patient)).filter(Registration.patient_id.in_(patient_ids)).all()
    )
    data = []
    status_map = ["未就诊", "已就诊", "", "已取消"]
    for item in registration_list:
        data.append(
            {
                "uuid": str(item.registration_uuid),
                "order": item.registration_id,
                "doctor": item.doctor.name if item.doctor else "",
                "specialist": item.specialist,
                "department": item.department.name if item.department else "",
                "time": str(item.time)[0:10] if item.time else "",
                "status": status_map[item.status] if item.status is not None and item.status < len(status_map) else "",
                "patient_id": item.patient_id,
                "patient_name": item.patient.name if item.patient else "",
            }
        )
    if keyword:
        kw = keyword.lower()
        data = [item for item in data if any(kw in str(val).lower() for val in item.values())]
    return {"code": 200, "msg": "success", "data": data}


@router.get("/registrationManagement/registrationList")
def registration_list(current_user: User = Depends(get_current_user), keyword: str | None = None, db: Session = Depends(get_db)):
    today_weeky = datetime.datetime.now().weekday()
    weekdays = ["周一", "周二", "周三", "周四", "周五"]
    if today_weeky > 4:
        return {"code": 200, "msg": "success", "data": "今天为休息日"}
    data = []
    target_week = weekdays[today_weeky]
    schedules = [item for item in db.query(DoctorSchedule).options(joinedload(DoctorSchedule.doctor).joinedload(Doctor.department)).all() if normalize_weekday(item.week) == target_week]
    patient_obj, patient_ids = _patient_scope(current_user, db)
    active_registrations = set()
    if patient_obj:
        active_registrations = set(db.query(Registration.doctor_id, Registration.specialist).filter(Registration.patient_id.in_(patient_ids), Registration.status == 0).all())
    for item in schedules:
        status = int((item.doctor_id, item.specialist) in active_registrations)
        data.append(
            {
                "id": item.schedule_id,
                "time": item.time,
                "specialist": item.specialist,
                "doctor": item.doctor.name if item.doctor else "",
                "doctor_id": item.doctor.doctor_id if item.doctor else None,
                "department_id": item.doctor.department.department_id if item.doctor and item.doctor.department else None,
                "stock": item.number,
                "status": status,
            }
        )
    if keyword:
        kw = keyword.lower()
        data = [item for item in data if any(kw in str(val).lower() for val in item.values())]
    return {"code": 200, "msg": "success", "data": data}


@router.post("/registrationManagement/create")
def patient_registration(req: RegistrationCreateRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    patient_obj, owner = _target_patient(current_user, req.patient_id, db)
    if not owner:
        return {"code": 500, "msg": "病人信息不存在"}
    if not patient_obj:
        return {"code": 403, "msg": "无权为该家庭成员挂号"}
    patient_obj = db.query(Patient).filter(Patient.patient_id == patient_obj.patient_id).populate_existing().with_for_update().one_or_none()
    if patient_obj is None:
        return {"code": 500, "msg": "病人信息不存在"}
    reg_obj = db.query(DoctorSchedule).filter(DoctorSchedule.schedule_id == req.id).first()
    if not reg_obj:
        return {"code": 500, "msg": "排班不存在"}
    if reg_obj.doctor_id != req.doctor_id:
        return {"code": 500, "msg": "挂号医生与排班不匹配"}
    if reg_obj.specialist != req.specialist:
        return {"code": 500, "msg": "挂号号类与排班不匹配"}
    if reg_obj.doctor and reg_obj.doctor.department_id != req.department_id:
        return {"code": 500, "msg": "挂号科室与排班不匹配"}
    if reg_obj.number is None or reg_obj.number <= 0:
        return {"code": 500, "msg": "该时段号源已满"}
    exists = (
        db.query(Registration)
        .filter(
            Registration.patient_id == patient_obj.patient_id,
            Registration.doctor_id == req.doctor_id,
            Registration.specialist == req.specialist,
            Registration.department_id == req.department_id,
            Registration.status == 0,
        )
        .populate_existing()
        .with_for_update()
        .first()
    )
    if exists:
        return {"code": 500, "msg": "您的挂号次数被限制"}
    try:
        registration_time = datetime.datetime.now()
        updated = (
            db.query(DoctorSchedule)
            .filter(
                DoctorSchedule.schedule_id == reg_obj.schedule_id,
                DoctorSchedule.number > 0,
            )
            .update({DoctorSchedule.number: DoctorSchedule.number - 1}, synchronize_session=False)
        )
        if updated != 1:
            db.rollback()
            return {"code": 500, "msg": "该时段号源已满"}
        registration = Registration(
            registration_id=allocate_registration_id(db, registration_time),
            schedule_id=reg_obj.schedule_id,
            patient_id=patient_obj.patient_id,
            doctor_id=req.doctor_id,
            specialist=req.specialist,
            department_id=req.department_id,
            time=registration_time,
            status=0,
        )
        db.add(registration)
        # 挂号费计费（收费标准管理员可配置；原缺陷：挂号收入从未计费，日结缺失）
        from decimal import Decimal

        from app.config_service import get_config_float

        fee_key = "registration_fee_specialist" if req.specialist == 1 else "registration_fee_common"
        fee = Decimal(str(get_config_float(db, fee_key, 10.0)))
        if fee > 0:
            from app.models import Charge as _Charge

            db.add(
                _Charge(
                    charge_time=registration_time,
                    time=datetime.datetime(1970, 1, 1),
                    registration_uuid=registration.registration_uuid,
                    charge_type="registration",
                    amount=fee,
                    status=0,
                )
            )
        db.commit()
        return {"code": 200, "msg": "success", "data": {"registration_uuid": registration.registration_uuid, "registration_id": registration.registration_id}}
    except Exception:
        db.rollback()
        import traceback

        traceback.print_exc()
        return {"code": 500, "msg": "挂号失败"}


@router.post("/registrationManagement/cancel")
def patient_registration_cancel(req: UuidRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    reg = db.query(Registration).filter(Registration.registration_uuid == req.uuid).first()
    if not reg:
        return {"code": 500, "msg": "挂号记录不存在"}
    if reg.status == 3:
        return {"code": 500, "msg": "挂号已取消,无需重复操作"}
    if reg.status != 0:
        return {"code": 500, "msg": "挂号已就诊，不能退号"}
    owner, patient_ids = _patient_scope(current_user, db)
    if not owner or reg.patient_id not in patient_ids:
        return {"code": 403, "msg": "无权取消他人挂号"}
    updated = (
        db.query(Registration)
        .filter(
            Registration.registration_uuid == req.uuid,
            Registration.patient_id == reg.patient_id,
            Registration.status == 0,
        )
        .update({Registration.status: 3}, synchronize_session=False)
    )
    if updated != 1:
        db.rollback()
        return {"code": 500, "msg": "挂号已就诊，不能退号"}
    schedule = db.query(DoctorSchedule).filter(DoctorSchedule.schedule_id == reg.schedule_id).first() if reg.schedule_id else None
    if not schedule:
        schedule = db.query(DoctorSchedule).filter(DoctorSchedule.doctor_id == reg.doctor_id, DoctorSchedule.specialist == reg.specialist).first()
    if schedule:
        schedule.number += 1
    db.commit()
    return {"code": 200, "msg": "success"}


@router.get("/medicalRecord/getList")
def get_medical_record_list(
    current_user: User = Depends(get_current_user),
    keyword: str | None = None,
    page: int | None = None,
    page_size: int | None = None,
    db: Session = Depends(get_db),
    station_status: int | None = None,
    station_record_id: Annotated[str | None, Query(strict=True, pattern=r"^[A-Za-z0-9_-]{1,36}$")] = None,
):
    query = db.query(MedicalRecord)
    patient_view = current_user.user_role == ROLE_PATIENT
    if patient_view:
        query = query.join(MedicalRecord.patient).filter(Patient.identity == current_user.username, MedicalRecord.status == 1).options(joinedload(MedicalRecord.doctor))
    elif current_user.user_role in {ROLE_DOCTOR, ROLE_DIRECTOR}:
        query = query.join(MedicalRecord.doctor).filter(Doctor.user_id == current_user.user_id).options(joinedload(MedicalRecord.patient))
    else:
        query = query.filter(False)

    if station_record_id is not None:
        query = query.filter(MedicalRecord.medical_record_id == station_record_id)
    if station_status is not None:
        query = query.filter(MedicalRecord.status == station_status)
    term = (keyword or "").strip()
    if term:
        matches = [
            MedicalRecord.medical_record_id.icontains(term, autoescape=True),
            MedicalRecord.symptom.icontains(term, autoescape=True),
            MedicalRecord.result.icontains(term, autoescape=True),
        ]
        if patient_view:
            matches.append(MedicalRecord.doctor.has(Doctor.name.icontains(term, autoescape=True)))
        else:
            matches.append(MedicalRecord.patient.has(Patient.name.icontains(term, autoescape=True)))
            matches.append(MedicalRecord.registration_uuid.icontains(term, autoescape=True))
        query = query.filter(or_(*matches))

    records, total = paginate(query.order_by(MedicalRecord.consultation_time.desc(), MedicalRecord.medical_record_id.desc()), page, page_size)
    data = []
    for item in records:
        row = {
            "uuid": str(item.medical_record_id),
            "consultation_time": item.consultation_time.strftime("%Y-%m-%d %H:%M:%S") if item.consultation_time else None,
            "symptom": item.symptom,
            "result": item.result,
            "status": item.status,
            "status_text": "已签名" if item.status else "草稿",
        }
        if patient_view:
            row["doctor_name"] = item.doctor.name if item.doctor else ""
        else:
            row["patient_id"] = item.patient_id
            row["registration_uuid"] = item.registration_uuid
            row["patient_name"] = item.patient.name if item.patient else ""
        data.append(row)
    result = {"code": 200, "msg": "success", "data": data}
    if page is not None or page_size is not None:
        result["total"] = total
    return result


@router.post("/medicalRecord/detail")
def get_medical_record_detail(req: MedicalRecordDetailRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    record = db.query(MedicalRecord).filter(MedicalRecord.medical_record_id == req.medical_record_id).first()
    if not record:
        return {"code": 500, "msg": "病历不存在"}
    if current_user.user_role in ADMIN_ROLES:
        can_view = True
    elif current_user.user_role == ROLE_PATIENT:
        can_view = (
            db.query(Patient)
            .filter(
                Patient.identity == current_user.username,
                Patient.patient_id == record.patient_id,
            )
            .first()
            is not None
        )
        if can_view and record.status != 1:
            return {"code": 403, "msg": "病历尚未签名"}
    elif current_user.user_role in {ROLE_DOCTOR, ROLE_DIRECTOR}:
        can_view = (
            db.query(Doctor)
            .filter(
                Doctor.user_id == current_user.user_id,
                Doctor.doctor_id == record.doctor_id,
            )
            .first()
            is not None
        )
    else:
        can_view = False
    if not can_view:
        return {"code": 403, "msg": "无权查看该病历"}
    data = {
        "uuid": str(record.medical_record_id),
        "consultation_time": (record.consultation_time.strftime("%Y-%m-%d %H:%M:%S") if record.consultation_time else None),
        "doctor_id": record.doctor_id,
        "doctor_name": record.doctor.name if record.doctor else "",
        "patient_id": record.patient_id,
        "patient_name": record.patient.name if record.patient else "",
        "symptom": record.symptom,
        "result": record.result,
        "status": record.status,
        "status_text": "已签名" if record.status else "草稿",
        "sign_time": record.sign_time,
    }
    return {"code": 200, "msg": "success", "data": data}


@router.get("/healthRecord/getProfile")
def get_health_profile(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    patient_obj = db.query(Patient).filter(Patient.identity == current_user.username).first()
    if not patient_obj:
        return {"code": 500, "msg": "病人信息不存在"}
    sex = "女" if patient_obj.sex == 0 else "男"
    data = {
        "patient_id": patient_obj.patient_id,
        "name": patient_obj.name,
        "sex": sex,
        "identity": patient_obj.identity,
        "birthday": (patient_obj.birthday.strftime("%Y-%m-%d") if patient_obj.birthday else None),
        "phone": patient_obj.phone,
        "address": patient_obj.address,
        "allergy_history": patient_obj.allergy_history or "",
    }
    return {"code": 200, "msg": "success", "data": data}


@router.get("/healthRecord/getVisits")
def get_visit_records(current_user: User = Depends(get_current_user), keyword: str | None = None, db: Session = Depends(get_db)):
    patient_obj = db.query(Patient).filter(Patient.identity == current_user.username).first()
    if not patient_obj:
        return {"code": 200, "msg": "success", "data": []}
    records = db.query(MedicalRecord).filter(MedicalRecord.patient_id == patient_obj.patient_id).order_by(MedicalRecord.consultation_time.desc()).all()
    data = []
    for item in records:
        data.append(
            {
                "medical_record_id": item.medical_record_id,
                "visit_time": (item.consultation_time.strftime("%Y-%m-%d %H:%M:%S") if item.consultation_time else None),
                "doctor_name": item.doctor.name if item.doctor else "",
                "department": item.doctor.department.name if item.doctor and item.doctor.department else "",
                "diagnosis": item.result,
                "prescription_id": "",
            }
        )
    if keyword:
        kw = keyword.lower()
        data = [item for item in data if any(kw in str(val).lower() for val in item.values())]
    return {"code": 200, "msg": "success", "data": data}


@router.post("/review/create")
def create_review(req: ReviewCreateRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from app.ai.satisfaction_write_guard import lock_satisfaction_write
    from app.dependencies import VALID_USER_ROLES

    current_user = lock_satisfaction_write(db, current_user, allowed_roles=VALID_USER_ROLES)
    patient_ids = [item[0] for item in db.query(Patient.patient_id).filter(Patient.identity == current_user.username).all()]
    if not patient_ids:
        return {"code": 500, "msg": "病人信息不存在"}
    visit = db.query(MedicalRecord).filter(MedicalRecord.medical_record_id == req.visit_id).first()
    if not visit:
        return {"code": 500, "msg": "就诊记录不存在"}
    if visit.patient_id not in patient_ids or visit.doctor_id != req.doctor_id:
        return {"code": 403, "msg": "只能评价本人本次就诊的医生"}
    if (
        db.query(Review)
        .filter(
            Review.patient_id == visit.patient_id,
            Review.visit_id == req.visit_id,
        )
        .first()
    ):
        return {"code": 500, "msg": "该就诊已评价"}
    review = Review(
        patient_id=visit.patient_id,
        doctor_id=req.doctor_id,
        visit_id=req.visit_id,
        score=req.score,
        comment=req.comment or "",
        review_time=datetime.datetime.now(),
    )
    db.add(review)
    db.commit()
    return {"code": 200, "msg": "success"}
