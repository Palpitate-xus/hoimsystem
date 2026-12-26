"""Synthetic, deterministic clinical worklists for the private station benchmark."""

from datetime import datetime, timedelta

PATIENTS = 384
HISTORY = 1536
ADMISSIONS = 96
ACTIVE = 80
IMAGES = 96
ACCOUNTS = {
    "doctor": "doctor",
    "peer": "doctor",
    "nurse": "nurse",
    "pharmacy": "pharmacist",
    "lab": "lab_technician",
    "patient": "patient",
    "cashier": "cashier",
}


def user_name(role):
    return "station-" + role


def patient_id(index):
    return (index - 1) % PATIENTS + 1


def patient_name(index):
    return f"模拟患者{patient_id(index):04}"


def doctor_id(index):
    return 1 if index % 2 else 2


def record(kind, index):
    return f"{kind}-{index:06}"


def populate(session, password):
    """Insert only into the runner's newly created, empty PostgreSQL schema."""
    from app import models as m
    from app.security import hash_password

    engine = session.get_bind()
    if engine.url.database != "hoimsystem_benchmark" or engine.url.get_backend_name() != "postgresql":
        raise ValueError("A dedicated PostgreSQL benchmark is required")
    m.Base.metadata.create_all(engine)

    def add(model, values):
        session.execute(model.__table__.insert(), list(values))

    now = datetime.now().replace(microsecond=0)

    def at(i):
        return now - timedelta(seconds=2 * HISTORY + 1 - i)

    history = range(1, HISTORY + 1)
    images = range(1, IMAGES + 1)
    admissions = range(1, ADMISSIONS + 1)
    nurse = list(ACCOUNTS).index("nurse") + 1
    lab = list(ACCOUNTS).index("lab") + 1
    hashed = hash_password(password)
    add(
        m.User,
        (
            dict(user_id=i, username=user_name(role), user_role=job, password=hashed)
            for i, (role, job) in enumerate(ACCOUNTS.items(), 1)
        ),
    )
    add(m.Department, [dict(department_id=1, name="模拟科室")])
    add(m.Ward, [dict(ward_id=i, name=f"测试病区{i}", department_id=1) for i in (1, 2)])
    add(m.Doctor, (dict(doctor_id=i, user_id=i, name=f"模拟医师{i}", department_id=1) for i in (1, 2)))
    add(
        m.Patient,
        (
            dict(patient_id=i, name=patient_name(i), identity=user_name("patient") if i == 1 else record("person", i))
            for i in range(1, PATIENTS + 1)
        ),
    )
    add(
        m.MedicalRecord,
        (
            dict(
                medical_record_id=record("visit", i),
                patient_id=patient_id(i),
                doctor_id=doctor_id(i),
                consultation_time=at(i),
                symptom=f"合成主诉{i}",
                result=f"合成诊断{i}",
                status=(i // 2) % 2,
            )
            for i in history
        ),
    )
    add(
        m.Pharmaceutical,
        (dict(pharmaceutical_id=i, name=f"模拟品种{i:02}", stock=1000, price=1) for i in range(1, 13)),
    )
    add(
        m.Prescription,
        (
            dict(
                prescription_id=record("rx", i),
                patient_id=patient_id(i),
                doctor_id=doctor_id(i),
                create_time=at(i),
                status=i % 4,
            )
            for i in history
        ),
    )
    add(
        m.PrePha,
        (
            dict(prescription_id=record("rx", i), pharmaceutical_id=drug, number=1)
            for i in history
            for drug in (1, 2 + i % 11)
        ),
    )
    add(
        m.LabOrder,
        (
            dict(
                lab_order_id=record("test", i),
                patient_id=patient_id(i),
                doctor_id=doctor_id(i),
                check_type=f"测试项目{i % 7}",
                status=1 + i % 2,
                create_time=at(i),
            )
            for i in history
        ),
    )
    add(
        m.LabResult,
        (
            dict(
                lab_result_id=record("lab", i),
                lab_order_id=record("test", i),
                result=f"合成结果{i}",
                technician_id=lab,
                report_time=at(i),
                audit_status=i % 2,
            )
            for i in history
        ),
    )
    add(
        m.ImagingOrder,
        (
            dict(
                imaging_order_id=record("image", i),
                patient_id=i,
                doctor_id=doctor_id(i),
                modality="CT",
                body_part="测试部位",
                accession_no=record("accession", i),
                status=4 if i % 2 else 2,
                create_time=at(i),
            )
            for i in images
        ),
    )
    add(
        m.ImagingReport,
        (
            dict(
                report_id=record("film", i),
                imaging_order_id=record("image", i),
                findings=f"合成所见{i}",
                impression=f"合成结论{i}",
                status=2,
                author_id=lab,
                reviewer_id=1,
                report_time=at(i),
            )
            for i in images
            if i % 2
        ),
    )
    add(m.Bed, (dict(bed_id=i, ward_id=1 if i <= 40 else 2, bed_no=f"B{i:03}", status=1) for i in admissions))
    add(
        m.Admission,
        (
            dict(
                admission_id=record("stay", i),
                admission_no=record("ward", i),
                patient_id=i,
                doctor_id=doctor_id(i),
                department_id=1,
                ward_id=1 if i <= 40 else 2,
                bed_id=i,
                admission_time=at(i),
                status=1 if i <= ACTIVE else 2,
            )
            for i in admissions
        ),
    )

    # Eight orders and 24 executions per stay span a second page of nursing tasks.
    orders = [(i, 8 * (i - 1) + j) for i in admissions for j in range(1, 9)]
    add(
        m.InpatientOrder,
        (
            dict(
                order_id=record("order", j),
                admission_id=record("stay", i),
                patient_id=i,
                doctor_id=doctor_id(i),
                category="drug",
                status=2,
                create_time=at(j),
            )
            for i, j in orders
        ),
    )
    add(
        m.InpatientOrderItem,
        (dict(order_id=record("order", j), item_name=f"模拟项目{j}", item_type="drug") for _, j in orders),
    )
    add(
        m.OrderExecution,
        (
            dict(
                execution_id=k,
                order_id=record("order", j),
                planned_time=at(k),
                status=int(k % 3 == 1),
                nurse_id=nurse if k % 3 == 1 else None,
            )
            for _, j in orders
            for k in range(3 * j - 2, 3 * j + 1)
        ),
    )
    add(
        m.NursingRecord,
        (
            dict(
                record_id=j,
                admission_id=record("stay", i),
                patient_id=i,
                record_time=at(j),
                nurse_id=nurse,
                note=f"记录{j}",
            )
            for i, j in orders
        ),
    )
    session.commit()
