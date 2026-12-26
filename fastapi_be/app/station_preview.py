"""Deterministic sample identities for the disposable local demonstration."""

from datetime import datetime, timedelta
from decimal import Decimal

from app import models as m
from app.station_models import StationEvent, StationTask


def seed_shift(db, doctor, now: datetime):
    """Run inside the guarded local preview transaction. Never rewrite existing work."""
    if db.query(m.Ward).filter_by(name="模拟查房病区").first():
        return False
    staff = {u.username: u for u in db.query(m.User).filter(m.User.username.in_([doctor.user.username, "lab01", "nurse01", "pharmacist01"]))}
    tech = staff["lab01"].user_id
    nurse = staff["nurse01"].user_id
    ward = m.Ward(name="模拟查房病区", department_id=doctor.department_id, bed_count=4, location="演示楼三层", status=0)
    meds = [m.Pharmaceutical(name=f"演示制剂{label}", stock=120, price=5, status=0) for label in "甲乙"]
    db.add_all([ward, *meds])
    db.flush()
    for i, name in enumerate(("林示例", "陈示例", "周示例", "陶示例")):
        key = f"SHIFT-{i + 1:02d}"
        patient = m.Patient(name=name, identity="DEMO-" + key, sex=i % 2, permission="allow", prepaid_balance=0)
        bed = m.Bed(ward_id=ward.ward_id, bed_no=f"B{i + 1:02d}", room_no=f"30{i // 2 + 1}", price_per_day=80, status=1)
        db.add_all([patient, bed])
        db.flush()
        link = {"doctor_id": doctor.doctor_id, "patient_id": patient.patient_id}
        arrived = now - timedelta(hours=[5, 31, 9, 49][i])
        issue = ["复诊后留观", "检查结果复核", "术后随访", "入院评估"][i]
        db.add(
            m.MedicalRecord(
                **link, medical_record_id=key + "-old", consultation_time=arrived - timedelta(days=7), sign_time=arrived - timedelta(days=7), status=1, symptom="既往就诊（演示）", result="已安排复查"
            )
        )
        db.add(
            m.MedicalRecord(
                **link,
                medical_record_id=key,
                consultation_time=arrived - timedelta(hours=1),
                status=int(i == 3),
                sign_time=arrived if i == 3 else None,
                symptom=issue,
                result="" if not i else "模拟随诊记录",
            )
        )
        db.add(
            m.Admission(
                **link,
                admission_id=key,
                admission_no="ZY-" + key,
                ward_id=ward.ward_id,
                bed_id=bed.bed_id,
                department_id=doctor.department_id,
                status=1,
                admission_diagnosis=issue,
                admission_time=arrived,
                create_time=arrived,
            )
        )
        db.flush()
        db.add(m.ProgressNote(**link, admission_id=key, note_date=arrived.date(), record_time=arrived, create_time=arrived, content="已核对本次入院资料，交班时跟进报告回传。"))
        for j in range(2):
            db.add(
                m.NursingRecord(
                    admission_id=key,
                    patient_id=patient.patient_id,
                    nurse_id=nurse,
                    record_time=now - timedelta(hours=j + 1),
                    temperature=36.4 + 0.1 * j,
                    pulse=78 + i + j,
                    blood_pressure="118/76",
                    note="已完成床旁交接" if not j else "已核对腕带",
                )
            )
        order = m.InpatientOrder(**link, order_id=key, admission_id=key, category="nursing", order_type=1, status=0 if i == 1 else 2, priority=int(i == 0), start_time=arrived, create_time=arrived)
        order.items = [m.InpatientOrderItem(item_type="service", item_name="床旁观察记录")]
        if i != 1:
            order.executions = [m.OrderExecution(planned_time=now + timedelta(minutes=[-30, 0, 55, 180][i]), status=0)]
        db.add(order)
        for old in (True, False):
            record_id = key + ("-prior" if old else "")
            start = now - timedelta(days=7 if old else 0, minutes=35 + i)
            audit = old or i == 3
            test = m.LabOrder(**link, lab_order_id=record_id, check_type="模拟生化组合", status=2 if audit else 1, sample_status=1, create_time=start)
            report = m.LabResult(
                lab_result_id=record_id,
                technician_id=tech,
                result="历史结果（演示）" if old else "本次结果（演示）",
                report_time=start + timedelta(minutes=20),
                audit_status=int(audit),
                abnormal_flag=int(not old and i < 2),
                critical_status=int(not old and i == 0),
            )
            flag = "normal" if audit or i == 2 else "high" if i else "critical"
            report.observations = [
                m.LabObservation(
                    code="DEMO-A",
                    display="模拟指标 A",
                    value_num=Decimal({"critical": "16", "high": "12", "normal": "8"}[flag]),
                    unit="演示单位",
                    reference_text="5 – 10",
                    flag=flag,
                    collected_at=start,
                )
            ]
            test.lab_results = [report]
            scan = m.ImagingOrder(
                **link,
                imaging_order_id=record_id,
                accession_no="IMG-" + record_id,
                modality="CT",
                body_part="胸部",
                priority=int(not old and i == 0),
                status=4 if old else i,
                create_time=start,
                schedule_time=start + timedelta(minutes=40 if not i and not old else 5),
                clinical_diagnosis=issue,
            )
            if old or i == 3:
                scan.report = m.ImagingReport(
                    author_id=tech, findings="合成阅片记录", impression="既往报告（演示）" if old else "等待复核", status=2 if old else 1, report_time=start + timedelta(minutes=20)
                )
            db.add_all([test, scan])
        rx = m.Prescription(**link, prescription_id=key, status=min(i, 2), create_time=now - timedelta(minutes=15 + i))
        rx.pre_phas = [m.PrePha(pharmaceutical_id=drug.pharmaceutical_id, number=1, dosage=1, dose_unit="模拟单位", route="演示途径", frequency="演示频次", duration_days=1) for drug in meds]
        if i >= 2:
            rx.dispense_verification = m.DispenseVerification(pharmacist_id=staff["pharmacist01"].user_id, status=0, create_time=now - timedelta(minutes=5))
        db.add(rx)
        db.flush()
        if i == 0:
            for station, creator, kind, note in [
                ("outpatient", doctor.user.username, "complete", "复诊资料待补齐"),
                ("inpatient", doctor.user.username, "round", "查房时核对回传报告"),
                ("nursing", "nurse01", "handoff", "与接班护士核对床旁观察记录"),
                ("imaging", "lab01", "schedule", "确认患者到检时间"),
                ("laboratory", "lab01", "receipt", "跟踪危急值通知的接收回执"),
                ("pharmacy", "pharmacist01", "clarify", "联系开方医生核实处方备注"),
            ]:
                actor = staff[creator]
                task = StationTask(
                    station=station,
                    record_id=key,
                    patient_id=patient.patient_id,
                    kind=kind,
                    priority=1,
                    active=1,
                    version=1,
                    creator=actor.auth_subject,
                    note=note,
                    created_at=now - timedelta(minutes=10),
                    due_at=now + timedelta(minutes=45),
                )
                db.add(task)
                db.flush()
                db.add(StationEvent(task_id=task.id, version=1, action="create", actor=actor.auth_subject, actor_name=creator, note=note, happened_at=task.created_at))
    db.flush()
    return True
