"""Recent source documents permitted for the selected encounter or comparison."""

from app.access_control import effective_permissions
from app.models import DispenseVerification, Doctor, ImagingOrder, ImagingReport, LabOrder, LabResult, MedicalRecord, NursingRecord, Prescription, ProgressNote
from app.station_board import stamp


def _entries(label, rows):
    return {"label": label, "rows": [{"time": stamp(time), "value": value} for time, value in rows if value]}


def _nursing(row):
    parts = [("体温", row.temperature, "℃"), ("脉搏", row.pulse, "次/分"), ("血压", row.blood_pressure, ""), ("SpO₂", row.spo2, "%")]
    readings = [f"{label} {value}{unit}" for label, value, unit in parts if value is not None and value != ""]
    return " · ".join(readings + [row.note] if row.note else readings)


def recent_history(db, user, ref):
    permissions = effective_permissions(db, user)
    patient, key = ref.patient_id, ref.record_id
    if ref.station == "outpatient":
        m = MedicalRecord
        prior = (
            db.query(m)
            .join(m.doctor)
            .filter(m.patient_id == patient, Doctor.user_id == user.user_id, m.medical_record_id != key, m.status == 1)
            .order_by(m.consultation_time.desc(), m.medical_record_id)
            .limit(3)
        )
        return _entries("本人接诊的其他已签病历", ((r.consultation_time, " · ".join(filter(None, (r.symptom, r.result)))) for r in prior))
    if ref.station == "inpatient" and "GET /api/progressNote/getList" in permissions:
        rows = db.query(ProgressNote).filter_by(admission_id=key, patient_id=patient).order_by(ProgressNote.record_time.desc(), ProgressNote.note_id).limit(3)
        return _entries("本次住院 · 最近病程", ((r.record_time, r.content) for r in rows))
    if ref.station == "nursing" and "GET /api/nursingRecord/getList" in permissions:
        rows = db.query(NursingRecord).filter_by(admission_id=key, patient_id=patient).order_by(NursingRecord.record_time.desc(), NursingRecord.record_id.desc()).limit(3)
        return _entries("本次住院 · 护理观察", ((r.record_time, _nursing(r)) for r in rows))
    if ref.station == "pharmacy" and "GET /api/pharmacy/verificationList" in permissions:
        row = db.query(DispenseVerification).join(DispenseVerification.prescription).filter(Prescription.patient_id == patient, Prescription.prescription_id == key).first()
        if row:
            status = {0: "待护士核对", 1: "已核对", 2: "核对异常"}.get(row.status, "状态未知")
            return _entries("发药核对", [(row.verify_time or row.create_time, " · ".join(filter(None, (status, row.note))))])
    if ref.station == "laboratory":
        rows = db.query(LabResult).join(LabResult.lab_order).filter(LabOrder.patient_id == patient)
        current = rows.filter(LabResult.lab_result_id == key).first()
        if current and current.report_time and current.lab_order.check_type:
            prior = (
                rows.filter(LabOrder.check_type == current.lab_order.check_type, LabResult.audit_status == 1, LabResult.report_time < current.report_time)
                .order_by(LabResult.report_time.desc(), LabResult.lab_result_id)
                .limit(3)
            )
            return _entries("同项目 · 既往已审核报告", ((r.report_time, r.result) for r in prior))
    if ref.station == "imaging":
        current = db.query(ImagingOrder).filter_by(imaging_order_id=key, patient_id=patient).first()
        if current and current.create_time and current.modality and current.body_part:
            prior = (
                db.query(ImagingOrder.create_time, ImagingReport.impression)
                .join(ImagingOrder.report)
                .filter(
                    ImagingOrder.patient_id == patient,
                    ImagingOrder.modality == current.modality,
                    ImagingOrder.body_part == current.body_part,
                    ImagingOrder.create_time < current.create_time,
                    ImagingOrder.status == 4,
                    ImagingReport.status == 2,
                )
                .order_by(ImagingOrder.create_time.desc(), ImagingOrder.imaging_order_id)
                .limit(3)
            )
            return _entries("同部位同类型 · 既往报告意见", prior)
    return None
