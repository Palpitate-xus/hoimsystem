import uuid

from sqlalchemy import CheckConstraint, Column, Date, DateTime, Float, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, inspect
from sqlalchemy.dialects import mysql
from sqlalchemy.orm import relationship, validates

from app import access_models as _access_models  # noqa: F401
from app import inpatient_infection_models as _infection_models  # noqa: F401
from app import inpatient_respiratory_models as _respiratory_models  # noqa: F401
from app import inpatient_vasoactive_models as _vasoactive_models  # noqa: F401
from app import station_models as _station_models  # noqa: F401

# Register AI tables in the same metadata for create_all and Alembic migrations.
from app.ai import bed_models as _bed_models  # noqa: F401
from app.ai import bed_series_models as _bed_series_models  # noqa: F401
from app.ai import charge_reconciliation_models as _charge_reconciliation_models  # noqa: F401
from app.ai import charge_reconciliation_run_models as _charge_reconciliation_run_models  # noqa: F401
from app.ai import clinical_training_models as _clinical_training_models  # noqa: F401
from app.ai import clinical_training_practice_models as _clinical_training_practice_models  # noqa: F401
from app.ai import clinical_training_run_models as _clinical_training_run_models  # noqa: F401
from app.ai import coding_evidence_models as _coding_evidence_models  # noqa: F401
from app.ai import deidentification_models as _deidentification_models  # noqa: F401
from app.ai import deidentification_run_models as _deidentification_run_models  # noqa: F401
from app.ai import document_change_models as _document_change_models  # noqa: F401
from app.ai import document_change_run_models as _document_change_run_models  # noqa: F401
from app.ai import document_evidence_models as _document_evidence_models  # noqa: F401
from app.ai import document_extraction_models as _document_extraction_models  # noqa: F401
from app.ai import drug_label_models as _drug_label_models  # noqa: F401
from app.ai import drug_label_run_models as _drug_label_run_models  # noqa: F401
from app.ai import infection_cluster_models as _infection_cluster_models  # noqa: F401
from app.ai import infection_cluster_profile_models as _infection_cluster_profile_models  # noqa: F401
from app.ai import infection_cluster_run_models as _infection_cluster_run_models  # noqa: F401
from app.ai import infection_cluster_scenario_models as _infection_cluster_scenario_models  # noqa: F401
from app.ai import inventory_native_source_models as _inventory_native_source_models  # noqa: F401
from app.ai import inventory_scenario_models as _inventory_scenario_models  # noqa: F401
from app.ai import models as _ai_models  # noqa: F401
from app.ai import operations_support_models as _operations_support_models  # noqa: F401
from app.ai import operations_support_run_models as _operations_support_run_models  # noqa: F401
from app.ai import rca_evidence_models as _rca_evidence_models  # noqa: F401
from app.ai import rca_evidence_run_models as _rca_evidence_run_models  # noqa: F401
from app.ai import research_cohort_artifact_models as _research_cohort_artifact_models  # noqa: F401
from app.ai import research_cohort_models as _research_cohort_models  # noqa: F401
from app.ai import research_variables_models as _research_variables_models  # noqa: F401
from app.ai import research_variables_run_models as _research_variables_run_models  # noqa: F401
from app.ai import roster_models as _roster_models  # noqa: F401
from app.ai import roster_plan_models as _roster_plan_models  # noqa: F401
from app.ai import satisfaction_artifact_models as _satisfaction_artifact_models  # noqa: F401
from app.ai import satisfaction_models as _satisfaction_models  # noqa: F401
from app.ai import sofa_models as _sofa_models  # noqa: F401
from app.ai import supply_series_models as _supply_series_models  # noqa: F401
from app.ai import supply_source_models as _supply_source_models  # noqa: F401
from app.ai import surgery_models as _surgery_models  # noqa: F401
from app.ai import surgery_scenario_models as _surgery_scenario_models  # noqa: F401
from app.clinical_observations import ObservationDecimal
from app.database import Base


class User(Base):
    __tablename__ = "hoimsystem_users"
    __table_args__ = (
        Index("uq_users_username", "username", unique=True),
        Index("uq_users_auth_subject", "auth_subject", unique=True),
        Index("idx_users_role", "user_role"),
    )

    user_id = Column(Integer, primary_key=True, autoincrement=True)
    auth_subject = Column(String(32), nullable=False, default=lambda: uuid.uuid4().hex)
    username = Column(String(20))
    password = Column(String(128))
    user_role = Column(String(20))
    # 早于该时间签发的 token 一律拒绝（logout/改密后吊销旧 token）
    token_invalid_before = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql", "mariadb"), nullable=True)

    notices = relationship("Notice", back_populates="writer")
    doctors = relationship("Doctor", back_populates="user")
    operation_logs = relationship("OperationLog", back_populates="user")
    prepaid_transactions = relationship("PrepaidTransaction", back_populates="operator", foreign_keys="PrepaidTransaction.operator_id")

    @validates("auth_subject")
    def _validate_auth_subject(self, _key, value):
        if type(value) is not str or len(value) != 32 or any(character not in "0123456789abcdef" for character in value):
            raise ValueError("账号认证标识必须为32位小写十六进制字符串")
        if inspect(self).persistent and self.auth_subject != value:
            raise ValueError("账号认证标识创建后不能修改")
        return value


class Patient(Base):
    __tablename__ = "hoimsystem_patient"
    __table_args__ = (
        Index("uq_patient_identity", "identity", unique=True),
        Index("idx_patient_phone", "phone"),
    )

    patient_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(24))
    sex = Column(Integer)
    identity = Column(String(20))
    birthday = Column(Date)
    phone = Column(String(11))
    address = Column(String(100))
    permission = Column(String(10))
    allergy_history = Column(String(200))
    prepaid_balance = Column(Numeric(12, 2), default=0)  # 预交金余额

    registrations = relationship("Registration", back_populates="patient")
    appointments = relationship("Appointment", back_populates="patient")
    prescriptions = relationship("Prescription", back_populates="patient")
    medical_records = relationship("MedicalRecord", back_populates="patient")
    vital_signs = relationship("VitalSign", back_populates="patient")
    queue_items = relationship("Queue", back_populates="patient")
    lab_orders = relationship("LabOrder", back_populates="patient")
    follow_ups = relationship("FollowUp", back_populates="patient")
    reviews = relationship("Review", back_populates="patient")
    prepaid_transactions = relationship("PrepaidTransaction", back_populates="patient", cascade="all, delete-orphan")
    family_members = relationship(
        "FamilyMember",
        foreign_keys="FamilyMember.owner_patient_id",
        back_populates="owner_patient",
        cascade="all, delete-orphan",
    )
    family_member_links = relationship(
        "FamilyMember",
        foreign_keys="FamilyMember.member_patient_id",
        back_populates="member_patient",
    )
    clinical_profile = relationship(
        "PatientClinicalProfile",
        back_populates="patient",
        uselist=False,
        cascade="all, delete-orphan",
    )


class PatientClinicalProfile(Base):
    """Structured clinical context used by medication decision support."""

    __tablename__ = "hoimsystem_patient_clinical_profile"

    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), primary_key=True)
    pregnant = Column(Integer)  # NULL=未知, 0=否, 1=是
    egfr = Column(Numeric(8, 2))
    hepatic_impairment = Column(Integer, nullable=False, default=0)  # 0无 1轻 2中 3重
    diagnoses_json = Column(Text, nullable=False, default="[]")
    labs_json = Column(Text, nullable=False, default="{}")
    updated_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    update_time = Column(DateTime, nullable=False)

    patient = relationship("Patient", back_populates="clinical_profile")
    updater = relationship("User")


class PatientCard(Base):
    __tablename__ = "hoimsystem_patient_card"

    card_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    card_no = Column(String(24), nullable=False, unique=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=有效 1=挂失 2=注销
    issue_time = Column(DateTime, nullable=False)
    lost_time = Column(DateTime, nullable=True)
    cancel_time = Column(DateTime, nullable=True)
    issuer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)

    patient = relationship("Patient")
    issuer = relationship("User")


class FamilyMember(Base):
    __tablename__ = "hoimsystem_family_member"

    family_member_id = Column(Integer, primary_key=True, autoincrement=True)
    owner_patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    member_patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    relation = Column(String(20), nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    owner_patient = relationship("Patient", foreign_keys=[owner_patient_id], back_populates="family_members")
    member_patient = relationship("Patient", foreign_keys=[member_patient_id], back_populates="family_member_links")


class LoginLockout(Base):
    """登录失败锁定（数据库持久化，多 worker 共享）。"""

    __tablename__ = "hoimsystem_login_lockouts"

    lock_key = Column(String(120), primary_key=True)
    fail_count = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime, nullable=True)
    update_time = Column(DateTime, nullable=False)


class PrepaidTransaction(Base):
    __tablename__ = "hoimsystem_prepaid_transaction"

    transaction_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    transaction_type = Column(String(20), nullable=False)  # recharge / deduct / refund
    amount = Column(Numeric(12, 2), nullable=False)
    balance_after = Column(Numeric(12, 2), nullable=False)
    note = Column(String(200), nullable=True)
    create_time = Column(DateTime, nullable=False)

    patient = relationship("Patient", back_populates="prepaid_transactions")
    operator = relationship("User", back_populates="prepaid_transactions", foreign_keys=[operator_id])


class Doctor(Base):
    __tablename__ = "hoimsystem_doctor"

    doctor_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(24))
    sex = Column(Integer)
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"))
    title = Column(String(10))
    education = Column(String(10))
    phone = Column(String(11))
    permission = Column(String(10))
    user_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))

    department = relationship("Department", back_populates="doctors")
    user = relationship("User", back_populates="doctors")
    schedules = relationship("DoctorSchedule", back_populates="doctor")
    registrations = relationship("Registration", back_populates="doctor")
    appointments = relationship("Appointment", back_populates="doctor")
    prescriptions = relationship("Prescription", back_populates="doctor")
    medical_records = relationship("MedicalRecord", back_populates="doctor")
    queue_items = relationship("Queue", back_populates="doctor")
    lab_orders = relationship("LabOrder", back_populates="doctor")
    follow_ups = relationship("FollowUp", back_populates="doctor")
    reviews = relationship("Review", back_populates="doctor")


class HospitalCampus(Base):
    __tablename__ = "hoimsystem_hospital_campus"

    campus_id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(30), nullable=False, unique=True)
    name = Column(String(50), nullable=False)
    address = Column(String(200), nullable=False, default="")
    phone = Column(String(20), nullable=False, default="")
    status = Column(Integer, nullable=False, default=1)  # 1=启用 0=停用
    sort_order = Column(Integer, nullable=False, default=0)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    departments = relationship("Department", back_populates="campus")
    navigation_nodes = relationship("NavigationNode", back_populates="campus")


class Department(Base):
    __tablename__ = "hoimsystem_department"

    department_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(24))
    phone = Column(String(11))
    location = Column(String(24))
    director = Column(Integer)
    campus_id = Column(Integer, ForeignKey("hoimsystem_hospital_campus.campus_id"), nullable=True)

    doctors = relationship("Doctor", back_populates="department")
    campus = relationship("HospitalCampus", back_populates="departments")
    navigation_nodes = relationship("NavigationNode", back_populates="department")


class NavigationNode(Base):
    __tablename__ = "hoimsystem_navigation_node"

    node_id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(40), nullable=False, unique=True)
    name = Column(String(80), nullable=False)
    node_type = Column(String(20), nullable=False, default="waypoint")  # entrance / waypoint / department
    floor = Column(String(20), nullable=False, default="")
    location = Column(String(200), nullable=False, default="")
    campus_id = Column(Integer, ForeignKey("hoimsystem_hospital_campus.campus_id"), nullable=True)
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"), nullable=True)
    status = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    campus = relationship("HospitalCampus", back_populates="navigation_nodes")
    department = relationship("Department", back_populates="navigation_nodes")
    outgoing_edges = relationship("NavigationEdge", foreign_keys="NavigationEdge.from_node_id", back_populates="from_node")
    incoming_edges = relationship("NavigationEdge", foreign_keys="NavigationEdge.to_node_id", back_populates="to_node")


class NavigationEdge(Base):
    __tablename__ = "hoimsystem_navigation_edge"

    edge_id = Column(Integer, primary_key=True, autoincrement=True)
    from_node_id = Column(Integer, ForeignKey("hoimsystem_navigation_node.node_id"), nullable=False)
    to_node_id = Column(Integer, ForeignKey("hoimsystem_navigation_node.node_id"), nullable=False)
    distance = Column(Float, nullable=False, default=1)
    instruction = Column(String(200), nullable=False, default="")
    bidirectional = Column(Integer, nullable=False, default=1)
    status = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    from_node = relationship("NavigationNode", foreign_keys=[from_node_id], back_populates="outgoing_edges")
    to_node = relationship("NavigationNode", foreign_keys=[to_node_id], back_populates="incoming_edges")


class GuideFaq(Base):
    __tablename__ = "hoimsystem_guide_faq"

    faq_id = Column(Integer, primary_key=True, autoincrement=True)
    question = Column(String(200), nullable=False)
    answer = Column(Text, nullable=False)
    category = Column(String(50), nullable=True)
    sort_order = Column(Integer, nullable=False, default=0)
    status = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)


class Timeslot(Base):
    __tablename__ = "hoimsystem_timeslot"

    timeslot_id = Column(Integer, primary_key=True, autoincrement=True)
    time = Column(String(20))


class Notice(Base):
    __tablename__ = "hoimsystem_notice"

    notice_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    title = Column(String(12))
    content = Column(Text)
    isemergency = Column(Integer)
    towho = Column(String(100))
    sendtime = Column(DateTime)
    expiredtime = Column(DateTime)
    readnum = Column(Integer)
    writer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))

    writer = relationship("User", back_populates="notices")


class DoctorSchedule(Base):
    __tablename__ = "hoimsystem_doctor_schedule"

    schedule_id = Column(Integer, primary_key=True, autoincrement=True)
    week = Column(String(5))
    time = Column(String(2))
    number = Column(Integer)
    specialist = Column(Integer)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))

    doctor = relationship("Doctor", back_populates="schedules")


class ScheduleChangeRequest(Base):
    __tablename__ = "hoimsystem_schedule_change_request"

    request_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=False)
    schedule_id = Column(Integer, ForeignKey("hoimsystem_doctor_schedule.schedule_id"), nullable=True)
    request_type = Column(String(10), nullable=False)  # stop / add
    target_date = Column(Date, nullable=False)
    extra_slots = Column(Integer, nullable=False, default=0)
    reason = Column(String(200), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=pending 1=approved 2=rejected
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    approver_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    create_time = Column(DateTime, nullable=False)
    approve_time = Column(DateTime, nullable=True)

    doctor = relationship("Doctor")
    schedule = relationship("DoctorSchedule")
    applicant = relationship("User", foreign_keys=[applicant_id])
    approver = relationship("User", foreign_keys=[approver_id])


class Registration(Base):
    __tablename__ = "hoimsystem_registration"
    __table_args__ = (
        Index("idx_registration_patient_status_time", "patient_id", "status", "time"),
        Index("idx_registration_doctor_status_time", "doctor_id", "status", "time"),
        Index("idx_registration_department_time_status", "department_id", "time", "status"),
    )

    registration_uuid = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id = Column(Integer, autoincrement=True)
    schedule_id = Column(Integer, ForeignKey("hoimsystem_doctor_schedule.schedule_id"), nullable=True, index=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    specialist = Column(Integer)
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"))
    time = Column(DateTime)
    status = Column(Integer)

    patient = relationship("Patient", back_populates="registrations")
    doctor = relationship("Doctor", back_populates="registrations")
    department = relationship("Department")
    schedule = relationship("DoctorSchedule")


class RegistrationCounter(Base):
    __tablename__ = "hoimsystem_registration_counter"

    counter_date = Column(Date, primary_key=True)
    next_number = Column(Integer, nullable=False, default=1)


class Appointment(Base):
    __tablename__ = "hoimsystem_appointment"
    __table_args__ = (
        Index("idx_appointment_patient_status", "patient_id", "status"),
        Index("idx_appointment_doctor_date", "doctor_id", "time"),
        Index("idx_appointment_status_time", "status", "time"),
    )

    registration_uuid = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    schedule_id = Column(Integer, ForeignKey("hoimsystem_doctor_schedule.schedule_id"), nullable=True, index=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    specialist = Column(Integer)
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"))
    prefer_time = Column(String(5))
    appointment_time = Column(DateTime)
    time = Column(Date)
    status = Column(Integer)
    confirmed = Column(Integer, nullable=False, default=0)
    confirmed_time = Column(DateTime, nullable=True)
    confirmed_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)

    patient = relationship("Patient", back_populates="appointments")
    doctor = relationship("Doctor", back_populates="appointments")
    department = relationship("Department")
    schedule = relationship("DoctorSchedule")
    confirmer = relationship("User", foreign_keys=[confirmed_by])


class BreachRecord(Base):
    __tablename__ = "hoimsystem_breach_record"

    breach_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id = Column(String(36), ForeignKey("hoimsystem_registration.registration_uuid"))
    breach_time = Column(DateTime)
    breach_type = Column(String(20))


class Charge(Base):
    __tablename__ = "hoimsystem_charge"
    __table_args__ = (
        Index("idx_charge_status_time", "status", "charge_time"),
        Index("idx_charge_prescription", "prescription_id"),
        Index("idx_charge_registration", "registration_uuid"),
    )

    charge_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    charge_time = Column(DateTime)
    time = Column(DateTime)
    prescription_id = Column(String(36), ForeignKey("hoimsystem_prescription.prescription_id"))
    registration_uuid = Column(String(36))
    charge_type = Column(String(20))  # prescription=处方费 registration=挂号费
    amount = Column(Numeric(12, 2))
    status = Column(Integer)

    prescription = relationship("Prescription", back_populates="charges")
    invoices = relationship("Invoice", back_populates="charge")


class ChargeItem(Base):
    __tablename__ = "hoimsystem_charge_item"

    item_id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(30), nullable=False, unique=True)
    name = Column(String(100), nullable=False)
    category = Column(String(30), nullable=False)
    price = Column(Numeric(12, 2), nullable=False)
    status = Column(Integer, nullable=False, default=1)
    note = Column(String(200), nullable=True)
    creator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    creator = relationship("User")


class Prescription(Base):
    __tablename__ = "hoimsystem_prescription"
    __table_args__ = (
        Index("idx_prescription_patient_status", "patient_id", "status"),
        Index("idx_prescription_doctor_status_time", "doctor_id", "status", "create_time"),
    )

    prescription_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    status = Column(Integer, default=0)
    create_time = Column(DateTime)
    review_score = Column(Integer, nullable=True)
    review_comment = Column(String(500), nullable=True)
    review_time = Column(DateTime, nullable=True)

    patient = relationship("Patient", back_populates="prescriptions")
    doctor = relationship("Doctor", back_populates="prescriptions")
    charges = relationship("Charge", back_populates="prescription")
    pre_phas = relationship("PrePha", back_populates="prescription", primaryjoin="PrePha.prescription_id == Prescription.prescription_id", foreign_keys="PrePha.prescription_id")
    dispense_verification = relationship("DispenseVerification", back_populates="prescription", uselist=False, cascade="all, delete-orphan")


class DispenseVerification(Base):
    __tablename__ = "hoimsystem_dispense_verification"

    verification_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    prescription_id = Column(String(36), ForeignKey("hoimsystem_prescription.prescription_id"), nullable=False, unique=True)
    pharmacist_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    verifier_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    status = Column(Integer, nullable=False, default=0)  # 0=待核对 1=已核对 2=异常
    note = Column(String(200), nullable=True)
    create_time = Column(DateTime, nullable=False)
    verify_time = Column(DateTime, nullable=True)

    prescription = relationship("Prescription", back_populates="dispense_verification")
    pharmacist = relationship("User", foreign_keys=[pharmacist_id])
    verifier = relationship("User", foreign_keys=[verifier_id])


class PrescriptionTemplate(Base):
    __tablename__ = "hoimsystem_prescription_template"

    template_id = Column(Integer, primary_key=True, autoincrement=True)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=False)
    name = Column(String(50), nullable=False)
    items = Column(Text, nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    doctor = relationship("Doctor")


class DiagnosisTemplate(Base):
    __tablename__ = "hoimsystem_diagnosis_template"

    template_id = Column(Integer, primary_key=True, autoincrement=True)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=False)
    code = Column(String(20), nullable=False)
    name = Column(String(100), nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    doctor = relationship("Doctor")


class InfusionOrder(Base):
    __tablename__ = "hoimsystem_infusion_order"

    infusion_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    dose = Column(String(50), nullable=False)
    batch_no = Column(String(50), nullable=False)
    drip_rate = Column(Integer, nullable=True)
    status = Column(Integer, default=0, nullable=False)  # 0=医嘱 1=输液中 2=已结束 3=已取消
    note = Column(String(200), nullable=True)
    create_time = Column(DateTime, nullable=False)
    start_time = Column(DateTime, nullable=True)
    end_time = Column(DateTime, nullable=True)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    nurse = relationship("User", foreign_keys=[nurse_id])
    pharmaceutical = relationship("Pharmaceutical")
    observations = relationship("InfusionObservation", back_populates="infusion", cascade="all, delete-orphan")


class InfusionObservation(Base):
    __tablename__ = "hoimsystem_infusion_observation"

    observation_id = Column(Integer, primary_key=True, autoincrement=True)
    infusion_id = Column(String(36), ForeignKey("hoimsystem_infusion_order.infusion_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    drip_rate = Column(Integer, nullable=False)
    volume = Column(Integer, nullable=True)
    condition = Column(String(200), nullable=False)
    observe_time = Column(DateTime, nullable=False)

    infusion = relationship("InfusionOrder", back_populates="observations")
    nurse = relationship("User", foreign_keys=[nurse_id])


class InjectionOrder(Base):
    __tablename__ = "hoimsystem_injection_order"

    injection_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    route = Column(String(10), nullable=False)  # im / sc / id
    dose = Column(String(50), nullable=False)
    status = Column(Integer, default=0, nullable=False)  # 0=医嘱 1=已执行 2=已完成 3=已取消
    note = Column(String(200), nullable=True)
    create_time = Column(DateTime, nullable=False)
    execute_time = Column(DateTime, nullable=True)
    complete_time = Column(DateTime, nullable=True)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    nurse = relationship("User", foreign_keys=[nurse_id])
    pharmaceutical = relationship("Pharmaceutical")


class SkinTestOrder(Base):
    __tablename__ = "hoimsystem_skin_test_order"

    skin_test_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    dose = Column(String(50), nullable=False)
    site = Column(String(30), nullable=False)
    observe_minutes = Column(Integer, nullable=False)
    status = Column(Integer, default=0, nullable=False)  # 0=医嘱 1=待判定 2=阴性 3=阳性 4=无效 5=已取消
    result_note = Column(String(200), nullable=True)
    create_time = Column(DateTime, nullable=False)
    administer_time = Column(DateTime, nullable=True)
    observe_time = Column(DateTime, nullable=True)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    nurse = relationship("User", foreign_keys=[nurse_id])
    pharmaceutical = relationship("Pharmaceutical")


class PrePha(Base):
    __tablename__ = "hoimsystem_pre_pha"
    __table_args__ = (Index("idx_pre_pha_prescription", "prescription_id"),)

    pre_pha_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    prescription_id = Column(String(50))
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"))
    number = Column(Integer)
    dosage = Column(Numeric(18, 6), nullable=True)
    dose_unit = Column(String(24), nullable=True)
    frequency = Column(String(40), nullable=True)
    route = Column(String(24), nullable=True)
    duration_days = Column(Integer, nullable=True)

    pharmaceutical = relationship("Pharmaceutical")
    prescription = relationship("Prescription", back_populates="pre_phas", primaryjoin="PrePha.prescription_id == Prescription.prescription_id", foreign_keys="PrePha.prescription_id")


class MedicalRecord(Base):
    __tablename__ = "hoimsystem_medical_record"
    __table_args__ = (
        Index("idx_medical_record_patient_time", "patient_id", "consultation_time"),
        Index("idx_medical_record_doctor_time", "doctor_id", "consultation_time"),
        Index("idx_medical_record_registration", "registration_uuid"),
    )

    medical_record_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    consultation_time = Column(DateTime)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    symptom = Column(String(100))
    result = Column(String(100))
    registration_uuid = Column(String(36), ForeignKey("hoimsystem_registration.registration_uuid"))
    status = Column(Integer, nullable=False, default=0)  # 0=草稿 1=已签名
    sign_time = Column(DateTime, nullable=True)

    doctor = relationship("Doctor", back_populates="medical_records")
    patient = relationship("Patient", back_populates="medical_records")


class ClinicalDiagnosisReview(Base):
    """Append-only physician assertions separate from signing or rewriting a medical record."""

    __tablename__ = "hoimsystem_clinical_diagnosis_review"
    __table_args__ = (
        UniqueConstraint("source_kind", "source_id", "revision", name="uq_diagnosis_review_source_revision"),
        Index("idx_diagnosis_review_patient_encounter", "patient_id", "encounter_ref"),
    )

    review_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    source_kind = Column(String(24), nullable=False)
    source_id = Column(String(36), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    encounter_ref = Column(String(36), nullable=True)
    diagnosis_text = Column(String(300), nullable=False)
    source_hash = Column(String(64), nullable=False)
    certainty = Column(String(24), nullable=False)
    reason = Column(String(1000), nullable=False)
    revision = Column(Integer, nullable=False)
    reviewed_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    reviewed_at = Column(DateTime, nullable=False)


class Pharmaceutical(Base):
    __tablename__ = "hoimsystem_pharmaceutical"
    __table_args__ = (Index("uq_pharmaceutical_barcode", "barcode", unique=True),)

    pharmaceutical_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(24))
    stock = Column(Integer)
    price = Column(Numeric(12, 2))
    expireddate = Column(Date)
    purchasing_time = Column(DateTime)
    supplier = Column(String(24))
    remark = Column(String(100))
    status = Column(Integer, default=0)
    antibiotic_level = Column(Integer, default=0)  # 0=非抗菌药 1=非限制级 2=限制级 3=特殊使用级
    barcode = Column(String(64), nullable=True)

    batches = relationship("PharmaceuticalBatch", back_populates="pharmaceutical", cascade="all, delete-orphan")


class PharmaceuticalBatch(Base):
    __tablename__ = "hoimsystem_pharmaceutical_batch"
    __table_args__ = (UniqueConstraint("pharmaceutical_id", "batch_no", name="uq_pharmaceutical_batch_no"),)

    batch_id = Column(Integer, primary_key=True, autoincrement=True)
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    batch_no = Column(String(60), nullable=False)
    expiry_date = Column(Date, nullable=True)
    stock = Column(Integer, nullable=False, default=0)
    location = Column(String(100), nullable=False, default="")
    status = Column(Integer, nullable=False, default=0)  # 0=在用 1=冻结
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    pharmaceutical = relationship("Pharmaceutical", back_populates="batches")


class PharmaceuticalStockLedger(Base):
    __tablename__ = "hoimsystem_pharmaceutical_stock_ledger"

    ledger_id = Column(Integer, primary_key=True, autoincrement=True)
    batch_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical_batch.batch_id"), nullable=False)
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    transaction_type = Column(String(20), nullable=False)  # inbound / outbound / return / adjustment
    quantity = Column(Integer, nullable=False)
    before_stock = Column(Integer, nullable=False)
    after_stock = Column(Integer, nullable=False)
    reference_type = Column(String(30), nullable=True)
    reference_id = Column(String(60), nullable=True)
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    reason = Column(String(200), nullable=False, default="")
    create_time = Column(DateTime, nullable=False)

    batch = relationship("PharmaceuticalBatch")
    pharmaceutical = relationship("Pharmaceutical")
    operator = relationship("User")


class InventoryAdjustment(Base):
    __tablename__ = "hoimsystem_inventory_adjustment"

    adjustment_id = Column(Integer, primary_key=True, autoincrement=True)
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    adjustment_type = Column(String(10), nullable=False)  # loss / gain
    quantity = Column(Integer, nullable=False)
    reason = Column(String(200), nullable=False)
    status = Column(Integer, default=0, nullable=False)  # 0=pending, 1=approved, 2=rejected
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    approver_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    create_time = Column(DateTime, nullable=False)
    approve_time = Column(DateTime, nullable=True)

    pharmaceutical = relationship("Pharmaceutical")
    applicant = relationship("User", foreign_keys=[applicant_id])
    approver = relationship("User", foreign_keys=[approver_id])


class DrugDamage(Base):
    __tablename__ = "hoimsystem_drug_damage"

    damage_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    damage_type = Column(String(20), nullable=False)  # expired / broken / contaminated / other
    batch_no = Column(String(60), nullable=True)
    reason = Column(String(300), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=待审批 1=已通过 2=已驳回
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    approver_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    create_time = Column(DateTime, nullable=False)
    approve_time = Column(DateTime, nullable=True)

    pharmaceutical = relationship("Pharmaceutical")
    applicant = relationship("User", foreign_keys=[applicant_id])
    approver = relationship("User", foreign_keys=[approver_id])


class SpecialDrugRegister(Base):
    __tablename__ = "hoimsystem_special_drug_register"

    register_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=True)
    action = Column(String(10), nullable=False)  # in / out / return / destroy
    quantity = Column(Integer, nullable=False)
    reason = Column(String(200), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=pending 1=confirmed 2=rejected
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    checker_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    create_time = Column(DateTime, nullable=False)
    check_time = Column(DateTime, nullable=True)

    pharmaceutical = relationship("Pharmaceutical")
    patient = relationship("Patient")
    applicant = relationship("User", foreign_keys=[applicant_id])
    checker = relationship("User", foreign_keys=[checker_id])


# ===== 新增表 =====


class Queue(Base):
    __tablename__ = "hoimsystem_queue"

    queue_id = Column(Integer, primary_key=True, autoincrement=True)
    queue_number = Column(Integer)
    registration_uuid = Column(String(36), ForeignKey("hoimsystem_registration.registration_uuid"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    type = Column(Integer)
    status = Column(Integer, default=0)
    call_time = Column(DateTime)
    create_time = Column(DateTime)

    patient = relationship("Patient", back_populates="queue_items")
    doctor = relationship("Doctor", back_populates="queue_items")


class VitalSign(Base):
    __tablename__ = "hoimsystem_vital_sign"

    vital_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    temperature = Column(Float)
    blood_pressure_systolic = Column(Integer)
    blood_pressure_diastolic = Column(Integer)
    pulse = Column(Integer)
    weight = Column(Float)
    check_time = Column(DateTime)

    patient = relationship("Patient", back_populates="vital_signs")
    nurse = relationship("User")


class LabOrder(Base):
    __tablename__ = "hoimsystem_lab_order"
    __table_args__ = (
        Index("idx_lab_order_patient_status", "patient_id", "status"),
        Index("idx_lab_order_sample_status", "sample_status", "status"),
        Index("idx_lab_order_doctor_status_time", "doctor_id", "status", "create_time"),
        Index("idx_lab_order_status_time", "status", "create_time"),
    )

    lab_order_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    check_type = Column(String(20))
    check_items = Column(String(200))
    urgent = Column(Integer)
    status = Column(Integer, default=0)
    sample_status = Column(Integer, default=0)  # 0=待接收, 1=已接收, 2=已拒收
    create_time = Column(DateTime)
    external_order_id = Column(String(100), nullable=True, index=True)
    integration_status = Column(String(20), nullable=False, default="pending")  # pending / synced / failed
    last_sync_time = Column(DateTime, nullable=True)

    patient = relationship("Patient", back_populates="lab_orders")
    doctor = relationship("Doctor", back_populates="lab_orders")
    lab_results = relationship("LabResult", back_populates="lab_order")


class SampleTracking(Base):
    __tablename__ = "hoimsystem_sample_tracking"

    tracking_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    lab_order_id = Column(String(36), ForeignKey("hoimsystem_lab_order.lab_order_id"), nullable=False)
    stage = Column(String(40), nullable=False)
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    event_time = Column(DateTime, nullable=False)
    note = Column(String(300), nullable=True)

    lab_order = relationship("LabOrder")
    operator = relationship("User")


class LabPackage(Base):
    __tablename__ = "hoimsystem_lab_package"

    package_id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(30), nullable=False, unique=True)
    name = Column(String(100), nullable=False)
    category = Column(String(50), nullable=True)
    items = Column(String(1000), nullable=False, default="")
    price = Column(Numeric(12, 2), nullable=False, default=0)
    status = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)


class LabQcRecord(Base):
    __tablename__ = "hoimsystem_lab_qc_record"

    qc_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    qc_name = Column(String(100), nullable=False)
    level = Column(String(30), nullable=False)
    target_value = Column(Float, nullable=False)
    measured_value = Column(Float, nullable=False)
    unit = Column(String(20), nullable=True)
    pass_flag = Column(Integer, nullable=False, default=1)
    remark = Column(String(300), nullable=True)
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    qc_time = Column(DateTime, nullable=False)

    operator = relationship("User")


class LabResult(Base):
    __tablename__ = "hoimsystem_lab_result"
    __table_args__ = (
        Index("idx_lab_result_critical_time", "critical_status", "report_time"),
        Index("idx_lab_result_audit_time", "audit_status", "report_time"),
        Index("idx_lab_result_order", "lab_order_id"),
    )

    lab_result_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    lab_order_id = Column(String(36), ForeignKey("hoimsystem_lab_order.lab_order_id"))
    sample_id = Column(String(20))
    result = Column(Text)
    abnormal_flag = Column(Integer)
    technician_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    report_time = Column(DateTime)
    audit_status = Column(Integer, default=0)
    critical_status = Column(Integer, nullable=False, default=0)  # 0=非危急 1=待通知 2=已通知 3=已确认 4=已处理
    critical_notified_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    critical_notified_time = Column(DateTime, nullable=True)
    auditor_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)  # 审核技师（双人复核留痕）
    audit_time = Column(DateTime, nullable=True)
    critical_acknowledged_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    critical_acknowledged_time = Column(DateTime, nullable=True)
    critical_handled_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    critical_handled_time = Column(DateTime, nullable=True)
    critical_handling_note = Column(String(500), nullable=True)

    lab_order = relationship("LabOrder", back_populates="lab_results")
    technician = relationship("User", foreign_keys=[technician_id])
    observations = relationship("LabObservation", back_populates="lab_result", cascade="all, delete-orphan")


class LabObservation(Base):
    __tablename__ = "hoimsystem_lab_observation"
    __table_args__ = (
        UniqueConstraint("lab_result_id", "code_system", "code", "collected_at", "method", name="uq_lab_observation_source"),
        CheckConstraint("(value_num IS NULL AND value_text IS NOT NULL) OR (value_num IS NOT NULL AND value_text IS NULL)", name="ck_lab_observation_value"),
        CheckConstraint("value_num IS NULL OR (unit IS NOT NULL AND unit <> '')", name="ck_lab_observation_numeric_unit"),
        Index("idx_lab_observation_code_time", "code_system", "code", "collected_at"),
    )

    observation_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    lab_result_id = Column(String(36), ForeignKey("hoimsystem_lab_result.lab_result_id"), nullable=False, index=True)
    code = Column(String(80), nullable=False)
    code_system = Column(String(80), nullable=False, default="local")
    display = Column(String(120), nullable=False)
    value_num = Column(ObservationDecimal(), nullable=True)
    value_text = Column(String(500), nullable=True)
    unit = Column(String(40), nullable=True)
    reference_low = Column(ObservationDecimal(), nullable=True)
    reference_high = Column(ObservationDecimal(), nullable=True)
    reference_text = Column(String(200), nullable=True)
    collected_at = Column(DateTime, nullable=False)
    method = Column(String(100), nullable=False, default="")
    specimen_type = Column(String(80), nullable=False, default="")
    flag = Column(String(16), nullable=False, default="unknown")
    lab_result = relationship("LabResult", back_populates="observations")


class Invoice(Base):
    __tablename__ = "hoimsystem_invoice"

    invoice_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    charge_id = Column(String(36), ForeignKey("hoimsystem_charge.charge_id"))
    invoice_no = Column(String(24))
    amount = Column(Numeric(12, 2))
    tax = Column(Numeric(12, 2))
    invoice_time = Column(DateTime)
    status = Column(Integer, default=0)

    charge = relationship("Charge", back_populates="invoices")


class FollowUp(Base):
    __tablename__ = "hoimsystem_follow_up"

    follow_up_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    plan_date = Column(Date)
    content = Column(String(200))
    status = Column(Integer, default=0)
    result = Column(String(200))
    patient_feedback = Column(String(200))
    create_time = Column(DateTime)

    patient = relationship("Patient", back_populates="follow_ups")
    doctor = relationship("Doctor", back_populates="follow_ups")


class Review(Base):
    __tablename__ = "hoimsystem_review"

    review_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    visit_id = Column(String(36))
    score = Column(Integer)
    comment = Column(String(500))
    review_time = Column(DateTime)

    patient = relationship("Patient", back_populates="reviews")
    doctor = relationship("Doctor", back_populates="reviews")


class OperationLog(Base):
    __tablename__ = "hoimsystem_operation_log"
    __table_args__ = (
        Index("idx_operation_log_time", "create_time"),
        Index("idx_operation_log_user_time", "user_id", "create_time"),
        Index("idx_operation_log_path", "path"),
        Index("idx_operation_log_result_time", "result", "create_time"),
        Index("idx_operation_log_username", "username"),
        Index("idx_operation_log_action", "action"),
    )

    log_id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    username = Column(String(50))
    role = Column(String(20))
    action = Column(String(50))
    target = Column(String(100))
    detail = Column(String(500))
    result = Column(String(20))
    status_code = Column(Integer)
    response_time_ms = Column(Float, nullable=True)
    ip = Column(String(40))
    method = Column(String(10))
    path = Column(String(200))
    create_time = Column(DateTime)

    user = relationship("User", back_populates="operation_logs")


class Dict(Base):
    __tablename__ = "hoimsystem_dict"

    dict_id = Column(Integer, primary_key=True, autoincrement=True)
    dict_type = Column(String(20))
    dict_code = Column(String(20))
    dict_value = Column(String(50))
    sort_order = Column(Integer)
    status = Column(Integer, default=0)


class Config(Base):
    __tablename__ = "hoimsystem_config"

    config_id = Column(Integer, primary_key=True, autoincrement=True)
    config_key = Column(String(50))
    config_value = Column(String(200))
    description = Column(String(200))


class Attendance(Base):
    __tablename__ = "hoimsystem_attendance"

    attendance_id = Column(Integer, primary_key=True, autoincrement=True)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    date = Column(Date)
    check_in_time = Column(DateTime)
    check_out_time = Column(DateTime)
    status = Column(Integer, default=0)  # 0=正常, 1=迟到, 2=早退, 3=缺勤

    doctor = relationship("Doctor")


class EmergencyTriage(Base):
    __tablename__ = "hoimsystem_emergency_triage"

    triage_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    triage_level = Column(Integer, nullable=False)  # 1=立即 2=紧急 3=一般 4=非急
    chief_complaint = Column(String(500), nullable=False)
    vital_signs = Column(String(500), nullable=True)
    green_channel = Column(Integer, nullable=False, default=0)
    status = Column(Integer, nullable=False, default=0)  # 0=待分诊 1=处理中 2=已完成 3=已取消
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    patient = relationship("Patient")
    nurse = relationship("User", foreign_keys=[nurse_id])


class EmergencyRescueEvent(Base):
    __tablename__ = "hoimsystem_emergency_rescue_event"

    event_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    triage_id = Column(String(36), ForeignKey("hoimsystem_emergency_triage.triage_id"), nullable=False)
    event_type = Column(String(30), nullable=False)
    description = Column(String(500), nullable=False)
    medication = Column(String(300), nullable=True)
    event_time = Column(DateTime, nullable=False)
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)

    triage = relationship("EmergencyTriage")
    operator = relationship("User", foreign_keys=[operator_id])


class EmergencyObservation(Base):
    __tablename__ = "hoimsystem_emergency_observation"

    observation_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    triage_id = Column(String(36), ForeignKey("hoimsystem_emergency_triage.triage_id"), nullable=False)
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=True)
    condition = Column(String(500), nullable=False)
    medical_advice = Column(String(500), nullable=True)
    fee_amount = Column(Numeric(12, 2), nullable=False, default=0)
    fee_status = Column(Integer, nullable=False, default=0)  # 0=待计费 1=已计费
    status = Column(Integer, nullable=False, default=1)  # 1=留观中 2=已结束 3=已取消
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    update_time = Column(DateTime, nullable=False)

    triage = relationship("EmergencyTriage")
    operator = relationship("User", foreign_keys=[operator_id])


class EmergencyGreenChannel(Base):
    __tablename__ = "hoimsystem_emergency_green_channel"

    channel_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    triage_id = Column(String(36), ForeignKey("hoimsystem_emergency_triage.triage_id"), nullable=False)
    reason = Column(String(500), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=待审批 1=已批准 2=已关闭 3=已拒绝
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    approver_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    create_time = Column(DateTime, nullable=False)
    action_time = Column(DateTime, nullable=True)
    note = Column(String(500), nullable=True)

    triage = relationship("EmergencyTriage")
    applicant = relationship("User", foreign_keys=[applicant_id])
    approver = relationship("User", foreign_keys=[approver_id])


class EmergencyMedicalRecord(Base):
    __tablename__ = "hoimsystem_emergency_medical_record"

    record_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    triage_id = Column(String(36), ForeignKey("hoimsystem_emergency_triage.triage_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=True)
    chief_complaint = Column(String(500), nullable=False)
    present_illness = Column(String(1000), nullable=True)
    physical_exam = Column(String(1000), nullable=True)
    diagnosis = Column(String(500), nullable=True)
    treatment_plan = Column(String(1000), nullable=True)
    status = Column(Integer, nullable=False, default=0)  # 0=草稿 1=已签名
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)
    sign_time = Column(DateTime, nullable=True)

    triage = relationship("EmergencyTriage")
    patient = relationship("Patient")
    doctor = relationship("Doctor")


class PatrolRecord(Base):
    __tablename__ = "hoimsystem_patrol_record"

    patrol_id = Column(Integer, primary_key=True, autoincrement=True)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    content = Column(String(500))
    status = Column(Integer, default=0)  # 0=正常, 1=需关注, 2=急诊绿色通道
    create_time = Column(DateTime)

    nurse = relationship("User")
    patient = relationship("Patient")


class Message(Base):
    __tablename__ = "hoimsystem_message"

    message_id = Column(Integer, primary_key=True, autoincrement=True)
    recipient_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    title = Column(String(100))
    content = Column(String(500))
    msg_type = Column(String(20))  # sms, app, email
    is_read = Column(Integer, default=0)
    create_time = Column(DateTime)

    recipient = relationship("User")


class Payment(Base):
    __tablename__ = "hoimsystem_payment"

    payment_id = Column(Integer, primary_key=True, autoincrement=True)
    payment_no = Column(String(32), unique=True)
    charge_id = Column(String(36), ForeignKey("hoimsystem_charge.charge_id"))
    channel = Column(String(10))  # wechat, alipay, cash
    amount = Column(Numeric(12, 2))
    status = Column(Integer, default=0)  # 0=待支付, 1=支付成功, 2=支付失败, 3=已退款
    qr_code_data = Column(String(200))
    paid_time = Column(DateTime, nullable=True)
    refunded_time = Column(DateTime, nullable=True)
    create_time = Column(DateTime)
    external_payment_id = Column(String(100), nullable=True, index=True)
    integration_status = Column(String(20), nullable=False, default="local")  # local / pending / synced / failed
    failure_reason = Column(String(200), nullable=True)
    last_sync_time = Column(DateTime, nullable=True)

    charge = relationship("Charge")


class TriageRecord(Base):
    __tablename__ = "hoimsystem_triage_record"

    triage_record_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    symptom = Column(String(500))
    level = Column(Integer, default=3)  # 1=危急(红) 2=急症(橙) 3=普通(黄) 4=非急(绿)
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"), nullable=True)
    temperature = Column(Float, nullable=True)
    blood_pressure_systolic = Column(Integer, nullable=True)
    blood_pressure_diastolic = Column(Integer, nullable=True)
    pulse = Column(Integer, nullable=True)
    status = Column(Integer, default=0)  # 0=待就诊 1=已就诊 2=已转诊 3=已取消
    note = Column(String(200), nullable=True)
    create_time = Column(DateTime)

    patient = relationship("Patient")
    nurse = relationship("User")
    department = relationship("Department")


class Consumable(Base):
    __tablename__ = "hoimsystem_consumable"

    consumable_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(50))
    category = Column(String(20))  # 耗材分类：注射类、敷料类、检验类、手术类等
    stock = Column(Integer, default=0)
    unit = Column(String(10))  # 单位：个、包、支、套
    price = Column(Numeric(12, 2))
    supplier = Column(String(50))
    remark = Column(String(200))
    status = Column(Integer, default=0)  # 0=正常 1=停用
    create_time = Column(DateTime)


class PurchaseOrder(Base):
    __tablename__ = "hoimsystem_purchase_order"

    purchase_id = Column(Integer, primary_key=True, autoincrement=True)
    order_no = Column(String(32), unique=True)
    supplier = Column(String(50))
    total_amount = Column(Numeric(12, 2), default=0)
    status = Column(Integer, default=0)  # 0=待审批 1=已审批 2=已入库 3=已取消
    create_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    create_time = Column(DateTime)
    approve_time = Column(DateTime, nullable=True)
    storage_time = Column(DateTime, nullable=True)

    creator = relationship("User")
    items = relationship("PurchaseOrderItem", back_populates="order", cascade="all, delete-orphan")


class PurchaseOrderItem(Base):
    __tablename__ = "hoimsystem_purchase_order_item"

    item_id = Column(Integer, primary_key=True, autoincrement=True)
    purchase_id = Column(Integer, ForeignKey("hoimsystem_purchase_order.purchase_id"))
    item_type = Column(String(10))  # drug=药品 consumable=耗材
    item_id_ref = Column(Integer)  # 药品ID或耗材ID
    item_name = Column(String(50))
    quantity = Column(Integer)
    unit_price = Column(Numeric(12, 2))
    total_price = Column(Numeric(12, 2))
    batch_no = Column(String(60), nullable=True)
    expiry_date = Column(Date, nullable=True)
    location = Column(String(100), nullable=True)
    received_quantity = Column(Integer, nullable=True)  # 入库实收数量（缺货为 0）

    order = relationship("PurchaseOrder", back_populates="items")


class AdverseReaction(Base):
    __tablename__ = "hoimsystem_adverse_reaction"

    reaction_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"))
    symptom = Column(String(500))
    severity = Column(Integer, default=1)  # 1=轻度 2=中度 3=重度
    report_time = Column(DateTime)
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    status = Column(Integer, default=0)  # 0=待评估 1=确认标记 2=处理/排除；以status_resolution区分，NULL不推断历史含义
    note = Column(String(200))
    status_resolution = Column(String(24), nullable=True)  # confirmed / processed / excluded; NULL保留历史歧义
    resolution_note = Column(String(1000), nullable=True)
    status_reviewed_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    status_reviewed_at = Column(DateTime, nullable=True)

    patient = relationship("Patient")
    pharmaceutical = relationship("Pharmaceutical")


class PatientAllergy(Base):
    __tablename__ = "hoimsystem_patient_allergy"

    allergy_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    allergen = Column(String(100), nullable=False)
    reaction = Column(String(200), nullable=False)
    severity = Column(Integer, nullable=False, default=1)  # 1=轻度 2=中度 3=重度
    note = Column(String(200), nullable=True)
    status = Column(Integer, nullable=False, default=1)  # 1=有效 0=已停用
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    patient = relationship("Patient")
    reporter = relationship("User")


class ShiftHandover(Base):
    __tablename__ = "hoimsystem_shift_handover"

    handover_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    shift_type = Column(String(20), nullable=False)
    content = Column(String(2000), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=待接班 1=已确认
    handover_user_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    receiver_user_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    create_time = Column(DateTime, nullable=False)
    receive_time = Column(DateTime, nullable=True)

    handover_user = relationship("User", foreign_keys=[handover_user_id])
    receiver_user = relationship("User", foreign_keys=[receiver_user_id])


class AdverseEvent(Base):
    __tablename__ = "hoimsystem_adverse_event"

    event_id = Column(Integer, primary_key=True, autoincrement=True)
    event_type = Column(String(50))  # 用药错误/跌倒/压疮/其他
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=True)
    description = Column(String(500))
    severity = Column(Integer, default=1)  # 1=轻度 2=中度 3=重度
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    report_time = Column(DateTime)
    status = Column(Integer, default=0)  # 0=待处理 1=处理中 2=已闭环
    handle_result = Column(String(500))

    patient = relationship("Patient")
    reporter = relationship("User")


class Referral(Base):
    __tablename__ = "hoimsystem_referral"

    referral_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    from_department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"))
    to_department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"))
    referral_type = Column(String(10))  # up=上转 down=下转
    reason = Column(String(200))
    status = Column(Integer, default=0)  # 0=待接收 1=已接收 2=已退回
    create_time = Column(DateTime)
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    reviewer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    review_time = Column(DateTime, nullable=True)
    review_note = Column(String(200), nullable=True)

    patient = relationship("Patient")
    from_department = relationship("Department", foreign_keys=[from_department_id])
    to_department = relationship("Department", foreign_keys=[to_department_id])
    applicant = relationship("User", foreign_keys=[applicant_id])
    reviewer = relationship("User", foreign_keys=[reviewer_id])


class MdtCase(Base):
    __tablename__ = "hoimsystem_mdt_case"

    mdt_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    diagnosis = Column(String(200))
    department_ids = Column(String(100))  # 逗号分隔的科室ID
    status = Column(Integer, default=0)  # 0=待会诊 1=会诊中 2=已完成
    result = Column(String(500))
    create_time = Column(DateTime)
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    reviewer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    review_time = Column(DateTime, nullable=True)
    review_note = Column(String(200), nullable=True)

    patient = relationship("Patient")
    applicant = relationship("User", foreign_keys=[applicant_id])
    reviewer = relationship("User", foreign_keys=[reviewer_id])


class ClinicalPathway(Base):
    __tablename__ = "hoimsystem_clinical_pathway"

    pathway_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100))
    disease_code = Column(String(20))
    disease_name = Column(String(50))
    steps = Column(String(1000))  # JSON格式的步骤
    expected_days = Column(Integer)
    status = Column(Integer, default=0)  # 0=启用 1=停用
    source_revision = Column(Integer, nullable=False, default=1, server_default="1")
    create_time = Column(DateTime)


# ===== 结构化电子病历模块 =====


class MedicalRecordTemplate(Base):
    __tablename__ = "hoimsystem_medical_record_template"

    template_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(50))
    category = Column(String(20))  # admission=入院记录 progress=病程记录 discharge=出院记录
    content = Column(Text)  # JSON格式模板内容
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"), nullable=True)
    is_default = Column(Integer, default=0)  # 0=否 1=是
    status = Column(Integer, default=0)  # 0=启用 1=停用
    create_time = Column(DateTime)

    department = relationship("Department")


class StructuredMedicalRecord(Base):
    __tablename__ = "hoimsystem_structured_medical_record"

    record_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    record_type = Column(Integer, default=0)  # 0=入院记录 1=首次病程 2=日常病程 3=出院记录

    # 主诉与病史
    chief_complaint = Column(String(300), nullable=True)  # 主诉
    present_illness = Column(Text, nullable=True)  # 现病史
    past_history = Column(String(500), nullable=True)  # 既往史
    personal_history = Column(String(300), nullable=True)  # 个人史
    family_history = Column(String(300), nullable=True)  # 家族史

    # 体格检查
    physical_exam = Column(Text, nullable=True)  # 体格检查（JSON）

    # 辅助检查
    auxiliary_exam = Column(Text, nullable=True)  # 辅助检查

    # 诊断与计划
    diagnosis = Column(String(300), nullable=True)  # 初步诊断
    treatment_plan = Column(Text, nullable=True)  # 诊疗计划

    # 病历状态
    status = Column(Integer, default=0)  # 0=草稿 1=已完成 2=已归档
    sign_time = Column(DateTime, nullable=True)  # 医生签名时间
    create_time = Column(DateTime)
    update_time = Column(DateTime, nullable=True)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    admission = relationship("Admission")


class ProgressNote(Base):
    __tablename__ = "hoimsystem_progress_note"

    note_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    note_date = Column(Date)  # 病程日期
    content = Column(Text)  # 病程内容
    record_time = Column(DateTime)
    create_time = Column(DateTime)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    admission = relationship("Admission")


class WardRound(Base):
    __tablename__ = "hoimsystem_ward_round"

    round_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))  # 查房医生
    round_type = Column(Integer, default=2)  # 0=主任医师 1=副主任医师 2=主治医师
    content = Column(Text)
    round_time = Column(DateTime)
    create_time = Column(DateTime)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    admission = relationship("Admission")


class MedicalRecordQuality(Base):
    __tablename__ = "hoimsystem_medical_record_quality"

    quality_id = Column(Integer, primary_key=True, autoincrement=True)
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"))
    record_id = Column(String(36), ForeignKey("hoimsystem_structured_medical_record.record_id"))
    check_item = Column(String(50))  # 检查项：时限/完整性/规范
    check_result = Column(Integer, default=0)  # 0=通过 1=警告 2=错误
    issue = Column(String(200), nullable=True)  # 问题描述
    score = Column(Integer, default=100)  # 得分
    checker_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    check_time = Column(DateTime)

    checker = relationship("User")


# ===== 手术麻醉管理模块 =====


class SurgeryApplication(Base):
    __tablename__ = "hoimsystem_surgery_application"

    application_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    surgery_name = Column(String(100))  # 手术名称
    surgery_code = Column(String(20), nullable=True)  # 手术编码
    surgery_level = Column(Integer, default=1)  # 1=一级 2=二级 3=三级 4=四级
    anesthesia_type = Column(String(20), default="局部麻醉")  # 全麻/椎管内/局部/神经阻滞
    scheduled_date = Column(Date, nullable=True)  # 计划手术日期
    preop_diagnosis = Column(String(200), nullable=True)  # 术前诊断
    surgery_indication = Column(String(500), nullable=True)  # 手术指征
    contraindication = Column(String(300), nullable=True)  # 禁忌症
    status = Column(Integer, default=0)  # 0=待审批 1=已批准 2=已排台 3=已完成 4=已取消
    approver_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    approve_time = Column(DateTime, nullable=True)
    create_time = Column(DateTime)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    approver = relationship("User")


class PerioperativeAntibiotic(Base):
    __tablename__ = "hoimsystem_perioperative_antibiotic"

    perioperative_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    application_id = Column(String(36), ForeignKey("hoimsystem_surgery_application.application_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    prescriber_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    dose = Column(String(100), nullable=False)
    timing_minutes = Column(Integer, nullable=False, default=30)  # 术前给药提前分钟数
    indication = Column(String(300), nullable=True)
    status = Column(Integer, nullable=False, default=0)  # 0=计划 1=已执行 2=取消
    administered_time = Column(DateTime, nullable=True)
    create_time = Column(DateTime, nullable=False)

    application = relationship("SurgeryApplication")
    patient = relationship("Patient")
    pharmaceutical = relationship("Pharmaceutical")
    prescriber = relationship("User")


class SurgerySchedule(Base):
    __tablename__ = "hoimsystem_surgery_schedule"

    schedule_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    application_id = Column(String(36), ForeignKey("hoimsystem_surgery_application.application_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    operating_room = Column(String(20))  # 手术室号
    surgery_date = Column(Date)
    start_time = Column(DateTime, nullable=True)
    end_time = Column(DateTime, nullable=True)
    surgeon_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))  # 主刀医生
    assistant_ids = Column(String(100), nullable=True)  # 助手医生ID，逗号分隔
    anesthesiologist_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=True)  # 麻醉医生
    scrub_nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)  # 器械护士
    circulating_nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)  # 巡回护士
    status = Column(Integer, default=0)  # 0=待手术 1=手术中 2=已完成 3=已取消
    create_time = Column(DateTime)

    application = relationship("SurgeryApplication")
    patient = relationship("Patient")
    surgeon = relationship("Doctor", foreign_keys=[surgeon_id])
    anesthesiologist = relationship("Doctor", foreign_keys=[anesthesiologist_id])


class AnesthesiaRecord(Base):
    __tablename__ = "hoimsystem_anesthesia_record"

    record_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    schedule_id = Column(String(36), ForeignKey("hoimsystem_surgery_schedule.schedule_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    anesthesiologist_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))

    # 入室情况
    enter_time = Column(DateTime, nullable=True)
    consciousness = Column(String(10), nullable=True)
    preop_bp = Column(String(20), nullable=True)  # 术前血压
    preop_hr = Column(Integer, nullable=True)  # 术前心率
    preop_spo2 = Column(Float, nullable=True)

    # 麻醉过程
    anesthesia_method = Column(String(50), nullable=True)
    induction_drugs = Column(String(200), nullable=True)  # 诱导用药
    maintenance_drugs = Column(String(200), nullable=True)  # 维持用药

    # 术中监测
    intraop_bp = Column(String(100), nullable=True)  # 术中血压变化
    intraop_hr = Column(String(100), nullable=True)
    blood_loss = Column(Float, default=0)  # 出血量(ml)
    urine_output = Column(Float, default=0)  # 尿量(ml)
    fluid_input = Column(Float, default=0)  # 输液量(ml)

    # 出室情况
    extubation_time = Column(DateTime, nullable=True)
    leave_time = Column(DateTime, nullable=True)
    postop_consciousness = Column(String(10), nullable=True)
    complications = Column(String(200), nullable=True)  # 并发症

    create_time = Column(DateTime)

    schedule = relationship("SurgerySchedule")
    patient = relationship("Patient")
    anesthesiologist = relationship("Doctor")


# ===== 住院管理模块 =====


class Ward(Base):
    __tablename__ = "hoimsystem_ward"

    ward_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(50))  # 病区名称：内科一病区、外科二病区
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"))
    bed_count = Column(Integer, default=0)
    nurse_station_phone = Column(String(11), nullable=True)
    location = Column(String(50), nullable=True)
    status = Column(Integer, default=0)  # 0=启用 1=停用

    department = relationship("Department")
    beds = relationship("Bed", back_populates="ward", cascade="all, delete-orphan")


class Bed(Base):
    __tablename__ = "hoimsystem_bed"

    bed_id = Column(Integer, primary_key=True, autoincrement=True)
    ward_id = Column(Integer, ForeignKey("hoimsystem_ward.ward_id"))
    bed_no = Column(String(10))  # 床位号：01、02
    room_no = Column(String(10))  # 房间号：101、102
    bed_type = Column(String(10), default="普通")  # 普通/监护/抢救/单人/双人
    price_per_day = Column(Numeric(12, 2), default=0)  # 每日床位费
    status = Column(Integer, default=0)  # 0=空闲 1=占用 2=禁用 3=预订

    ward = relationship("Ward", back_populates="beds")


class Admission(Base):
    __tablename__ = "hoimsystem_admission"
    __table_args__ = (
        Index("idx_admission_patient_status", "patient_id", "status"),
        Index("idx_admission_department_status", "department_id", "status"),
        Index("idx_admission_bed_status", "bed_id", "status"),
    )

    admission_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_no = Column(String(20), unique=True)  # 住院号：ZY20260511001
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"))
    ward_id = Column(Integer, ForeignKey("hoimsystem_ward.ward_id"))
    bed_id = Column(Integer, ForeignKey("hoimsystem_bed.bed_id"))
    admission_type = Column(Integer, default=0)  # 0=门诊入院 1=急诊入院 2=转诊入院 3=预约入院
    admission_time = Column(DateTime)
    admission_diagnosis = Column(String(200), nullable=True)  # 入院诊断
    chief_complaint = Column(String(200), nullable=True)  # 主诉
    present_illness = Column(String(500), nullable=True)  # 现病史
    past_history = Column(String(300), nullable=True)  # 既往史
    deposit_amount = Column(Numeric(12, 2), default=0)  # 入院押金
    discharge_time = Column(DateTime, nullable=True)
    discharge_diagnosis = Column(String(200), nullable=True)
    status = Column(Integer, default=0)  # 0=待入院 1=在院 2=已出院 3=已退院
    create_time = Column(DateTime)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    department = relationship("Department")
    ward = relationship("Ward")
    bed = relationship("Bed")
    orders = relationship("InpatientOrder", back_populates="admission", cascade="all, delete-orphan")
    nursing_records = relationship("NursingRecord", back_populates="admission", cascade="all, delete-orphan")
    temperature_records = relationship("TemperatureRecord", back_populates="admission", cascade="all, delete-orphan")
    charges = relationship("InpatientCharge", back_populates="admission", cascade="all, delete-orphan")
    discharge_summary = relationship("DischargeSummary", back_populates="admission", uselist=False)


class InpatientOrder(Base):
    __tablename__ = "hoimsystem_inpatient_order"
    __table_args__ = (
        Index("idx_inpatient_order_admission_status_time", "admission_id", "status", "create_time"),
        Index("idx_inpatient_order_patient_status", "patient_id", "status"),
    )

    order_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    order_type = Column(Integer, default=0)  # 0=长期医嘱 1=临时医嘱
    category = Column(String(10))  # drug=药品 treatment=治疗 exam=检查 diet=饮食 nursing=护理 other=其他
    start_time = Column(DateTime)
    stop_time = Column(DateTime, nullable=True)
    status = Column(Integer, default=0)  # 0=新开 1=已审核 2=执行中 3=已停止 4=已撤销
    priority = Column(Integer, default=0)  # 0=常规 1=紧急 2=抢救
    note = Column(String(200), nullable=True)
    create_time = Column(DateTime)

    admission = relationship("Admission", back_populates="orders")
    patient = relationship("Patient")
    doctor = relationship("Doctor")
    items = relationship("InpatientOrderItem", back_populates="order", cascade="all, delete-orphan")
    executions = relationship("OrderExecution", back_populates="order", cascade="all, delete-orphan")


class InpatientOrderItem(Base):
    __tablename__ = "hoimsystem_inpatient_order_item"

    item_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    order_id = Column(String(36), ForeignKey("hoimsystem_inpatient_order.order_id"))
    item_name = Column(String(50))  # 药品名或项目名称
    item_type = Column(String(10))  # drug=药品 consumable=耗材 service=服务项目
    item_id_ref = Column(Integer, nullable=True)  # 关联药品ID或耗材ID
    dose = Column(String(20), nullable=True)  # 剂量：如 "10mg"
    unit = Column(String(10), nullable=True)  # 单位
    frequency = Column(String(20), nullable=True)  # 频次：如 "qd"(每日一次)、"bid"(每日两次)
    route = Column(String(20), nullable=True)  # 给药途径：口服、静脉滴注、皮下注射
    days = Column(Integer, default=1)  # 用药天数
    quantity = Column(Integer, default=1)  # 数量
    unit_price = Column(Numeric(12, 2), default=0)  # 单价
    total_price = Column(Numeric(12, 2), default=0)  # 总价
    note = Column(String(100), nullable=True)

    order = relationship("InpatientOrder", back_populates="items")


class OrderExecution(Base):
    __tablename__ = "hoimsystem_order_execution"
    __table_args__ = (
        Index("idx_order_execution_status_planned", "status", "planned_time"),
        Index("idx_order_execution_order_status", "order_id", "status"),
    )

    execution_id = Column(Integer, primary_key=True, autoincrement=True)
    order_id = Column(String(36), ForeignKey("hoimsystem_inpatient_order.order_id"))
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    planned_time = Column(DateTime)  # 计划执行时间
    execution_time = Column(DateTime, nullable=True)  # 实际执行时间
    status = Column(Integer, default=0)  # 0=待执行 1=已执行 2=已跳过 3=已停止
    note = Column(String(200), nullable=True)

    order = relationship("InpatientOrder", back_populates="executions")
    nurse = relationship("User")
    medication_administration = relationship(
        "MedicationAdministration",
        back_populates="execution",
        uselist=False,
        cascade="all, delete-orphan",
    )


class MedicationAdministration(Base):
    """Electronic medication administration record created by two-barcode verification."""

    __tablename__ = "hoimsystem_medication_administration"
    __table_args__ = (
        UniqueConstraint("execution_id", name="uq_medication_administration_execution"),
        Index("idx_medication_administration_patient_time", "patient_id", "administration_time"),
    )

    administration_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    execution_id = Column(Integer, ForeignKey("hoimsystem_order_execution.execution_id"), nullable=False)
    order_id = Column(String(36), ForeignKey("hoimsystem_inpatient_order.order_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    patient_barcode = Column(String(64), nullable=False)
    medication_barcodes_json = Column(Text, nullable=False)
    status = Column(Integer, nullable=False, default=1)  # 1=核对通过 2=已给药 3=取消
    verified_at = Column(DateTime, nullable=False)
    administration_time = Column(DateTime)
    note = Column(String(300))

    execution = relationship("OrderExecution", back_populates="medication_administration")
    order = relationship("InpatientOrder")
    patient = relationship("Patient")
    nurse = relationship("User")


class NursingRecord(Base):
    __tablename__ = "hoimsystem_nursing_record"

    record_id = Column(Integer, primary_key=True, autoincrement=True)
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    record_time = Column(DateTime)
    consciousness = Column(String(10), nullable=True)  # 意识：清醒、嗜睡、昏迷
    temperature = Column(Float, nullable=True)
    pulse = Column(Integer, nullable=True)
    respiration = Column(Integer, nullable=True)
    blood_pressure = Column(String(20), nullable=True)
    spo2 = Column(Float, nullable=True)  # 血氧饱和度
    intake = Column(String(50), nullable=True)  # 入量
    output = Column(String(50), nullable=True)  # 出量
    skin_condition = Column(String(50), nullable=True)  # 皮肤情况
    drainage = Column(String(50), nullable=True)  # 引流情况
    note = Column(String(500), nullable=True)
    create_time = Column(DateTime)

    admission = relationship("Admission", back_populates="nursing_records")
    patient = relationship("Patient")
    nurse = relationship("User")


class NursingAssessment(Base):
    __tablename__ = "hoimsystem_nursing_assessment"

    assessment_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    adl_score = Column(Integer, nullable=True)
    pressure_ulcer_risk = Column(Integer, nullable=True)
    fall_risk = Column(Integer, nullable=True)
    consciousness = Column(Integer, nullable=True)
    nutrition_risk = Column(Integer, nullable=True)
    entry_version = Column(String(32), nullable=False, default="legacy_unverified", server_default="legacy_unverified")
    assessed_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=True)
    note = Column(String(1000), nullable=True)
    status = Column(Integer, nullable=False, default=0)  # 0=草稿 1=已完成
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    admission = relationship("Admission")
    patient = relationship("Patient")
    nurse = relationship("User")


class NursingPlan(Base):
    __tablename__ = "hoimsystem_nursing_plan"

    plan_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    nursing_diagnosis = Column(String(500), nullable=False)
    goal = Column(String(500), nullable=False)
    measures = Column(String(1000), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=进行中 1=已完成 2=已取消
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    admission = relationship("Admission")
    patient = relationship("Patient")
    nurse = relationship("User")


class CriticalCareRecord(Base):
    __tablename__ = "hoimsystem_critical_care_record"

    record_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    record_time = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    consciousness = Column(Integer, nullable=True)
    gcs_score = Column(Integer, nullable=True)
    oxygen_support = Column(String(200), nullable=True)
    blood_pressure = Column(String(30), nullable=True)
    pulse = Column(Integer, nullable=True)
    spo2 = Column(Float, nullable=True)
    urine_output = Column(String(100), nullable=True)
    note = Column(String(1000), nullable=True)
    entry_version = Column(String(32), nullable=False, default="legacy_unverified", server_default="legacy_unverified")
    time_basis = Column(String(24), nullable=False, default="unspecified", server_default="unspecified")

    admission = relationship("Admission")
    patient = relationship("Patient")
    nurse = relationship("User")


class SurgeryNursingRecord(Base):
    __tablename__ = "hoimsystem_surgery_nursing_record"

    record_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    schedule_id = Column(String(36), ForeignKey("hoimsystem_surgery_schedule.schedule_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    nurse_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    phase = Column(Integer, nullable=False)  # 0=术前 1=术中 2=术后
    checklist = Column(String(1000), nullable=False)
    instrument_count = Column(String(300), nullable=True)
    specimen = Column(String(500), nullable=True)
    wound_condition = Column(String(500), nullable=True)
    note = Column(String(1000), nullable=True)
    record_time = Column(DateTime, nullable=False)

    schedule = relationship("SurgerySchedule")
    patient = relationship("Patient")
    nurse = relationship("User")


class TemperatureRecord(Base):
    __tablename__ = "hoimsystem_temperature_record"

    temp_id = Column(Integer, primary_key=True, autoincrement=True)
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    record_date = Column(Date)
    time_point = Column(String(5), default="06:00")  # 时间点：02:00 06:00 10:00 14:00 18:00 22:00
    temperature = Column(Float, nullable=True)
    pulse = Column(Integer, nullable=True)
    respiration = Column(Integer, nullable=True)
    blood_pressure = Column(String(20), nullable=True)
    stool_count = Column(Integer, nullable=True)  # 大便次数
    weight = Column(Float, nullable=True)
    intake = Column(Float, nullable=True)  # 入量(ml)
    output = Column(Float, nullable=True)  # 出量(ml)
    note = Column(String(100), nullable=True)

    admission = relationship("Admission", back_populates="temperature_records")
    patient = relationship("Patient")


class InpatientCharge(Base):
    __tablename__ = "hoimsystem_inpatient_charge"
    __table_args__ = (
        Index("idx_inpatient_charge_admission_status_date", "admission_id", "status", "charge_date"),
        Index("idx_inpatient_charge_patient_status_date", "patient_id", "status", "charge_date"),
    )

    charge_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    item_name = Column(String(50))  # 项目名称
    item_type = Column(String(10))  # drug=药品 consumable=耗材 bed=床位 service=服务 exam=检查
    quantity = Column(Float, default=1)
    unit_price = Column(Numeric(12, 2), default=0)
    total_amount = Column(Numeric(12, 2), default=0)
    charge_date = Column(Date)  # 费用所属日期
    related_order_id = Column(String(36), nullable=True)  # 关联医嘱ID
    status = Column(Integer, default=0)  # 0=未结算 1=已结算 2=已退费
    create_time = Column(DateTime)
    settled_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    settled_time = Column(DateTime, nullable=True)
    refunded_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    refunded_time = Column(DateTime, nullable=True)
    refund_reason = Column(String(200), nullable=True)

    admission = relationship("Admission", back_populates="charges")
    patient = relationship("Patient")
    settler = relationship("User", foreign_keys=[settled_by])
    refunder = relationship("User", foreign_keys=[refunded_by])


class DischargeSummary(Base):
    __tablename__ = "hoimsystem_discharge_summary"

    summary_id = Column(Integer, primary_key=True, autoincrement=True)
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), unique=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    discharge_time = Column(DateTime)
    hospital_days = Column(Integer, default=0)  # 住院天数
    admission_diagnosis = Column(String(200), nullable=True)
    discharge_diagnosis = Column(String(200), nullable=True)
    treatment_summary = Column(String(1000), nullable=True)  # 诊疗经过
    discharge_status = Column(Integer, default=0)  # 0=治愈 1=好转 2=未愈 3=死亡 4=转院
    discharge_instruction = Column(String(500), nullable=True)  # 出院医嘱
    follow_up_plan = Column(String(200), nullable=True)  # 随访计划
    note = Column(String(300), nullable=True)
    create_time = Column(DateTime)

    admission = relationship("Admission", back_populates="discharge_summary")
    patient = relationship("Patient")


class MedicalRecordHome(Base):
    __tablename__ = "hoimsystem_medical_record_home"

    home_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=False, unique=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=True)
    admission_diagnosis = Column(String(500), nullable=False)
    discharge_diagnosis = Column(String(500), nullable=True)
    other_diagnosis = Column(String(1000), nullable=True)
    operation_summary = Column(String(1000), nullable=True)
    complication = Column(String(1000), nullable=True)
    discharge_status = Column(Integer, nullable=False, default=0)  # 0=治愈 1=好转 2=未愈 3=死亡 4=转院
    total_fee = Column(Numeric(12, 2), nullable=False, default=0)
    status = Column(Integer, nullable=False, default=0)  # 0=草稿 1=已提交 2=已归档
    creator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)
    submit_time = Column(DateTime, nullable=True)

    admission = relationship("Admission")
    patient = relationship("Patient")
    doctor = relationship("Doctor")
    creator = relationship("User")


class MedicalRecordArchive(Base):
    __tablename__ = "hoimsystem_medical_record_archive"

    archive_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    home_id = Column(String(36), ForeignKey("hoimsystem_medical_record_home.home_id"), nullable=False, unique=True)
    archive_no = Column(String(40), nullable=False, unique=True)
    location = Column(String(100), nullable=True)
    status = Column(Integer, nullable=False, default=0)  # 0待归档 1已归档 2借阅中 3封存
    borrower_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    borrow_reason = Column(String(300), nullable=True)
    borrow_time = Column(DateTime, nullable=True)
    return_time = Column(DateTime, nullable=True)
    borrow_status = Column(Integer, nullable=False, default=0)  # 借阅审批流：0无申请 1待审批 2已批准借出 3已驳回
    approver_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    approve_time = Column(DateTime, nullable=True)
    reject_reason = Column(String(300), nullable=True)
    archived_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    archive_time = Column(DateTime, nullable=True)
    seal_reason = Column(String(300), nullable=True)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    home = relationship("MedicalRecordHome")
    borrower = relationship("User", foreign_keys=[borrower_id])
    archivist = relationship("User", foreign_keys=[archived_by])
    approver = relationship("User", foreign_keys=[approver_id])


class MedicalRecordHomeQuality(Base):
    __tablename__ = "hoimsystem_medical_record_home_quality"

    quality_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    home_id = Column(String(36), ForeignKey("hoimsystem_medical_record_home.home_id"), nullable=False)
    check_item = Column(String(100), nullable=False)
    check_result = Column(Integer, nullable=False, default=0)
    issue = Column(String(500), nullable=True)
    score = Column(Integer, nullable=False, default=100)
    checker_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    check_time = Column(DateTime, nullable=False)

    home = relationship("MedicalRecordHome")
    checker = relationship("User")


class Icd10Diagnosis(Base):
    __tablename__ = "hoimsystem_icd10_diagnosis"

    diagnosis_id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(20), nullable=False, unique=True)
    name = Column(String(200), nullable=False)
    category = Column(String(100), nullable=True)
    status = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)


class Icd10Operation(Base):
    __tablename__ = "hoimsystem_icd10_operation"

    operation_id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(20), nullable=False, unique=True)
    name = Column(String(200), nullable=False)
    category = Column(String(100), nullable=True)
    status = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)


# ===== 体检系统模块 =====


class ExamPackage(Base):
    __tablename__ = "hoimsystem_exam_package"

    package_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(50))
    category = Column(String(20))  # general=常规入职=入职 premarital=婚检 elderly=老年
    price = Column(Numeric(12, 2), default=0)
    items = Column(String(500))  # 包含项目ID，逗号分隔
    description = Column(String(200), nullable=True)
    status = Column(Integer, default=0)  # 0=启用 1=停用
    create_time = Column(DateTime)


class ExamItem(Base):
    __tablename__ = "hoimsystem_exam_item"

    item_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(50))  # 项目名称
    category = Column(String(20))  # blood=血常规 urine=尿常规 ecg=心电图 ultrasound=超声 xray=放射
    unit = Column(String(10), nullable=True)  # 单位
    reference_range = Column(String(50), nullable=True)  # 参考范围
    price = Column(Numeric(12, 2), default=0)
    status = Column(Integer, default=0)
    create_time = Column(DateTime)


class ExamAppointment(Base):
    __tablename__ = "hoimsystem_exam_appointment"

    appointment_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    package_id = Column(Integer, ForeignKey("hoimsystem_exam_package.package_id"))
    exam_date = Column(Date)
    status = Column(Integer, default=0)  # 0=待体检 1=已报到 2=进行中 3=已完成 4=已取消
    note = Column(String(200), nullable=True)
    create_time = Column(DateTime)

    patient = relationship("Patient")
    package = relationship("ExamPackage")


class ExamRecord(Base):
    __tablename__ = "hoimsystem_exam_record"

    record_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    appointment_id = Column(String(36), ForeignKey("hoimsystem_exam_appointment.appointment_id"))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"))
    package_id = Column(Integer, ForeignKey("hoimsystem_exam_package.package_id"))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=True)
    overall_result = Column(String(20), nullable=True)  # 正常/异常/复查
    overall_advice = Column(String(500), nullable=True)  # 总检建议
    exam_time = Column(DateTime, nullable=True)
    report_time = Column(DateTime, nullable=True)
    status = Column(Integer, default=0)  # 0=待录入 1=录入中 2=待总检 3=已完成
    create_time = Column(DateTime)

    patient = relationship("Patient")
    package = relationship("ExamPackage")
    doctor = relationship("Doctor")


class ExamResult(Base):
    __tablename__ = "hoimsystem_exam_result"

    result_id = Column(Integer, primary_key=True, autoincrement=True)
    record_id = Column(String(36), ForeignKey("hoimsystem_exam_record.record_id"))
    item_id = Column(Integer, ForeignKey("hoimsystem_exam_item.item_id"))
    item_name = Column(String(50))
    result_value = Column(String(100), nullable=True)  # 检查结果值
    unit = Column(String(10), nullable=True)
    reference_range = Column(String(50), nullable=True)
    abnormal_flag = Column(Integer, default=0)  # 0=正常 1=偏高 2=偏低 3=异常
    note = Column(String(200), nullable=True)
    create_time = Column(DateTime)

    record = relationship("ExamRecord")
    item = relationship("ExamItem")


class ImagingOrder(Base):
    __tablename__ = "hoimsystem_imaging_order"
    __table_args__ = (
        Index("idx_imaging_order_patient_status_time", "patient_id", "status", "create_time"),
        Index("idx_imaging_order_status_time", "status", "create_time"),
    )

    imaging_order_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=False)
    modality = Column(String(30), nullable=False)
    body_part = Column(String(100), nullable=False)
    clinical_diagnosis = Column(String(300), nullable=True)
    priority = Column(Integer, nullable=False, default=0)  # 0=常规 1=急诊
    status = Column(Integer, nullable=False, default=0)  # 0=申请 1=检查中 2=待报告 3=已报告 4=已审核 5=取消
    accession_no = Column(String(40), nullable=True, unique=True)
    viewer_url = Column(String(500), nullable=True)
    create_time = Column(DateTime, nullable=False)
    schedule_time = Column(DateTime, nullable=True)
    external_order_id = Column(String(100), nullable=True, index=True)
    integration_status = Column(String(20), nullable=False, default="pending")  # pending / synced / failed
    last_sync_time = Column(DateTime, nullable=True)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    report = relationship("ImagingReport", back_populates="order", uselist=False)


class ImagingTemplate(Base):
    __tablename__ = "hoimsystem_imaging_template"

    template_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), nullable=False)
    modality = Column(String(30), nullable=False)
    content = Column(Text, nullable=False)
    creator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    status = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    creator = relationship("User")


class ImagingReport(Base):
    __tablename__ = "hoimsystem_imaging_report"

    report_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    imaging_order_id = Column(String(36), ForeignKey("hoimsystem_imaging_order.imaging_order_id"), nullable=False, unique=True)
    template_id = Column(Integer, ForeignKey("hoimsystem_imaging_template.template_id"), nullable=True)
    findings = Column(Text, nullable=False, default="")
    impression = Column(Text, nullable=False, default="")
    author_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    reviewer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    status = Column(Integer, nullable=False, default=0)  # 0=草稿 1=待审核 2=已审核 3=退回
    report_time = Column(DateTime, nullable=True)
    review_time = Column(DateTime, nullable=True)
    review_note = Column(String(300), nullable=True)

    order = relationship("ImagingOrder", back_populates="report")
    template = relationship("ImagingTemplate")
    author = relationship("User", foreign_keys=[author_id])
    reviewer = relationship("User", foreign_keys=[reviewer_id])


class ImagingFilm(Base):
    __tablename__ = "hoimsystem_imaging_film"

    film_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    imaging_order_id = Column(String(36), ForeignKey("hoimsystem_imaging_order.imaging_order_id"), nullable=False)
    delivery_type = Column(String(10), nullable=False, default="print")  # print / cloud
    copies = Column(Integer, nullable=False, default=1)
    status = Column(Integer, nullable=False, default=0)  # 0=申请 1=已完成 2=取消
    cloud_url = Column(String(500), nullable=True)
    requester_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    create_time = Column(DateTime, nullable=False)
    complete_time = Column(DateTime, nullable=True)

    order = relationship("ImagingOrder")
    requester = relationship("User")


class AntibioticApproval(Base):
    __tablename__ = "hoimsystem_antibiotic_approval"

    approval_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    pharmaceutical_id = Column(Integer, ForeignKey("hoimsystem_pharmaceutical.pharmaceutical_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=True)
    prescription_id = Column(String(36), ForeignKey("hoimsystem_prescription.prescription_id"), nullable=True)
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    reason = Column(String(300), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=待审批 1=通过 2=退回
    reviewer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    review_note = Column(String(300), nullable=True)
    create_time = Column(DateTime, nullable=False)
    review_time = Column(DateTime, nullable=True)

    pharmaceutical = relationship("Pharmaceutical")
    patient = relationship("Patient")
    prescription = relationship("Prescription")
    applicant = relationship("User", foreign_keys=[applicant_id])
    reviewer = relationship("User", foreign_keys=[reviewer_id])


class InfectionCase(Base):
    __tablename__ = "hoimsystem_infection_case"

    case_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"), nullable=True)
    infection_type = Column(String(100), nullable=False)
    pathogen = Column(String(100), nullable=True)
    onset_date = Column(Date, nullable=False)
    severity = Column(Integer, nullable=False, default=1)
    status = Column(Integer, nullable=False, default=0)  # 0=报告 1=调查中 2=已闭环
    description = Column(String(500), nullable=True)
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    patient = relationship("Patient")
    department = relationship("Department")
    reporter = relationship("User")


class DisinfectionMonitor(Base):
    __tablename__ = "hoimsystem_disinfection_monitor"

    monitor_id = Column(Integer, primary_key=True, autoincrement=True)
    area = Column(String(100), nullable=False)
    item = Column(String(100), nullable=False)
    result = Column(String(100), nullable=False)
    standard = Column(String(100), nullable=True)
    pass_flag = Column(Integer, nullable=False, default=1)
    remark = Column(String(300), nullable=True)
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    monitor_time = Column(DateTime, nullable=False)

    operator = relationship("User")


class OccupationalExposure(Base):
    __tablename__ = "hoimsystem_occupational_exposure"

    exposure_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    exposure_type = Column(String(100), nullable=False)
    source_patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=True)
    body_site = Column(String(100), nullable=False)
    description = Column(String(500), nullable=False)
    action_taken = Column(String(500), nullable=True)
    status = Column(Integer, nullable=False, default=0)  # 0=待处理 1=处理中 2=已结案
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    exposure_time = Column(DateTime, nullable=False)
    create_time = Column(DateTime, nullable=False)

    source_patient = relationship("Patient")
    reporter = relationship("User")


class Equipment(Base):
    __tablename__ = "hoimsystem_equipment"

    equipment_id = Column(Integer, primary_key=True, autoincrement=True)
    asset_no = Column(String(40), nullable=False, unique=True)
    name = Column(String(100), nullable=False)
    category = Column(String(50), nullable=True)
    model = Column(String(100), nullable=True)
    manufacturer = Column(String(100), nullable=True)
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"), nullable=True)
    location = Column(String(100), nullable=True)
    purchase_date = Column(Date, nullable=True)
    expiry_date = Column(Date, nullable=True)
    status = Column(Integer, nullable=False, default=0)  # 0=在用 1=维修 2=报废
    responsible_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    last_inventory_time = Column(DateTime, nullable=True)
    inventory_status = Column(Integer, nullable=False, default=0)  # 0=未盘点 1=已盘点 2=异常
    inventory_note = Column(String(300), nullable=True)
    create_time = Column(DateTime, nullable=False)

    department = relationship("Department")
    responsible = relationship("User")
    maintenance_records = relationship("EquipmentMaintenance", back_populates="equipment")
    inspection_records = relationship("EquipmentInspection", back_populates="equipment")


class EquipmentMaintenance(Base):
    __tablename__ = "hoimsystem_equipment_maintenance"

    maintenance_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    equipment_id = Column(Integer, ForeignKey("hoimsystem_equipment.equipment_id"), nullable=False)
    maintenance_type = Column(String(50), nullable=False)
    description = Column(String(500), nullable=False)
    cost = Column(Numeric(12, 2), nullable=False, default=0)
    status = Column(Integer, nullable=False, default=0)  # 0=报修 1=处理中 2=完成
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    report_time = Column(DateTime, nullable=False)
    complete_time = Column(DateTime, nullable=True)

    equipment = relationship("Equipment", back_populates="maintenance_records")
    operator = relationship("User")


class EquipmentInspection(Base):
    __tablename__ = "hoimsystem_equipment_inspection"

    inspection_id = Column(Integer, primary_key=True, autoincrement=True)
    equipment_id = Column(Integer, ForeignKey("hoimsystem_equipment.equipment_id"), nullable=False)
    result = Column(String(300), nullable=False)
    pass_flag = Column(Integer, nullable=False, default=1)
    inspector_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    inspection_time = Column(DateTime, nullable=False)
    next_date = Column(Date, nullable=True)

    equipment = relationship("Equipment", back_populates="inspection_records")
    inspector = relationship("User")


class ConsumableTrace(Base):
    __tablename__ = "hoimsystem_consumable_trace"

    trace_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    consumable_id = Column(Integer, ForeignKey("hoimsystem_consumable.consumable_id"), nullable=False)
    batch_no = Column(String(50), nullable=False)
    serial_no = Column(String(80), nullable=True)
    action = Column(String(30), nullable=False)  # in / out / use / return / destroy
    quantity = Column(Integer, nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=True)
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    action_time = Column(DateTime, nullable=False)
    remark = Column(String(300), nullable=True)

    consumable = relationship("Consumable")
    patient = relationship("Patient")
    operator = relationship("User")


class BloodRequest(Base):
    __tablename__ = "hoimsystem_blood_request"

    request_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=True)
    blood_type = Column(String(20), nullable=False)
    component = Column(String(50), nullable=False)
    volume = Column(Integer, nullable=False)
    reason = Column(String(300), nullable=False)
    blood_type_verified = Column(Integer, nullable=False, default=0)
    status = Column(Integer, nullable=False, default=0)  # 0=待审批 1=已批准 2=退回 3=已发血
    applicant_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    reviewer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    create_time = Column(DateTime, nullable=False)
    review_time = Column(DateTime, nullable=True)

    patient = relationship("Patient")
    doctor = relationship("Doctor")
    applicant = relationship("User", foreign_keys=[applicant_id])
    reviewer = relationship("User", foreign_keys=[reviewer_id])


class BloodCrossMatch(Base):
    __tablename__ = "hoimsystem_blood_cross_match"

    cross_match_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    request_id = Column(String(36), ForeignKey("hoimsystem_blood_request.request_id"), nullable=False)
    donor_blood_type = Column(String(20), nullable=False)
    result = Column(String(100), nullable=False)
    pass_flag = Column(Integer, nullable=False, default=0)
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    match_time = Column(DateTime, nullable=False)

    request = relationship("BloodRequest")
    operator = relationship("User")


class BloodIssue(Base):
    __tablename__ = "hoimsystem_blood_issue"

    issue_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    request_id = Column(String(36), ForeignKey("hoimsystem_blood_request.request_id"), nullable=False)
    unit_no = Column(String(50), nullable=False)
    component = Column(String(50), nullable=False)
    volume = Column(Integer, nullable=False)
    issuer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    issue_time = Column(DateTime, nullable=False)

    request = relationship("BloodRequest")
    issuer = relationship("User")


class TransfusionReaction(Base):
    __tablename__ = "hoimsystem_transfusion_reaction"

    reaction_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    request_id = Column(String(36), ForeignKey("hoimsystem_blood_request.request_id"), nullable=False)
    symptoms = Column(String(500), nullable=False)
    severity = Column(Integer, nullable=False, default=1)
    action_taken = Column(String(500), nullable=False)
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    report_time = Column(DateTime, nullable=False)
    status = Column(Integer, nullable=False, default=0)

    request = relationship("BloodRequest")
    reporter = relationship("User")


class InsuranceCatalog(Base):
    __tablename__ = "hoimsystem_insurance_catalog"

    catalog_id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(40), nullable=False, unique=True)
    name = Column(String(100), nullable=False)
    category = Column(String(50), nullable=True)
    reimbursement_ratio = Column(Numeric(5, 4), nullable=False, default=0)
    status = Column(Integer, nullable=False, default=1)
    update_time = Column(DateTime, nullable=False)


class InsuranceSettlement(Base):
    __tablename__ = "hoimsystem_insurance_settlement"
    __table_args__ = (
        Index("idx_insurance_settlement_patient_time", "patient_id", "settlement_time"),
        Index("idx_insurance_settlement_status_time", "status", "settlement_time"),
    )

    settlement_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    insurance_no = Column(String(50), nullable=False)
    total_amount = Column(Numeric(12, 2), nullable=False)
    covered_amount = Column(Numeric(12, 2), nullable=False)
    self_amount = Column(Numeric(12, 2), nullable=False)
    status = Column(Integer, nullable=False, default=0)  # 0=处理中 1=成功 2=失败
    operator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    settlement_time = Column(DateTime, nullable=False)
    external_settlement_id = Column(String(100), nullable=True, index=True)
    integration_status = Column(String(20), nullable=False, default="pending")  # local / pending / synced / failed
    last_sync_time = Column(DateTime, nullable=True)

    patient = relationship("Patient")
    operator = relationship("User")


class ChronicDiseaseRegistration(Base):
    __tablename__ = "hoimsystem_chronic_disease_registration"

    registration_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    disease_name = Column(String(100), nullable=False)
    card_no = Column(String(50), nullable=True)
    limit_amount = Column(Numeric(12, 2), nullable=True)
    status = Column(Integer, nullable=False, default=1)
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"), nullable=True)
    create_time = Column(DateTime, nullable=False)

    patient = relationship("Patient")
    doctor = relationship("Doctor")


class DrgGrouping(Base):
    __tablename__ = "hoimsystem_drg_grouping"
    __table_args__ = (
        Index("uq_drg_grouping_home", "home_id", unique=True),
        Index("idx_drg_grouping_code_time", "group_code", "create_time"),
    )

    grouping_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    home_id = Column(String(36), ForeignKey("hoimsystem_medical_record_home.home_id"))
    rule_id = Column(Integer, ForeignKey("hoimsystem_drg_rule.rule_id"))
    group_code = Column(String(30), nullable=False)
    payment_method = Column(String(10), nullable=False, default="DRG")
    diagnosis = Column(String(300), nullable=False)
    diagnosis_codes = Column(String(500))
    procedure_codes = Column(String(500))
    grouping_method = Column(String(20), nullable=False, default="manual")
    expected_amount = Column(Numeric(12, 2), nullable=False, default=0)
    actual_amount = Column(Numeric(12, 2), nullable=False, default=0)
    profit = Column(Numeric(12, 2), nullable=False, default=0)
    create_time = Column(DateTime, nullable=False)

    patient = relationship("Patient")
    home = relationship("MedicalRecordHome")
    rule = relationship("DrgRule")


class DrgRule(Base):
    """Versioned deterministic DRG/DIP grouping rule."""

    __tablename__ = "hoimsystem_drg_rule"
    __table_args__ = (
        Index("idx_drg_rule_match", "status", "diagnosis_prefix", "priority"),
        UniqueConstraint(
            "payment_method",
            "group_code",
            "diagnosis_prefix",
            "procedure_prefix",
            "version",
            name="uq_drg_rule_version",
        ),
    )

    rule_id = Column(Integer, primary_key=True, autoincrement=True)
    payment_method = Column(String(10), nullable=False, default="DRG")
    group_code = Column(String(30), nullable=False)
    group_name = Column(String(200), nullable=False)
    diagnosis_prefix = Column(String(20), nullable=False)
    # Empty string represents a rule without a procedure requirement. Keeping
    # this non-null makes the composite uniqueness constraint effective on
    # PostgreSQL, where multiple NULL values are otherwise considered distinct.
    procedure_prefix = Column(String(20), nullable=False, default="")
    expected_amount = Column(Numeric(12, 2), nullable=False)
    priority = Column(Integer, nullable=False, default=0)
    version = Column(String(30), nullable=False)
    effective_from = Column(Date)
    effective_to = Column(Date)
    status = Column(Integer, nullable=False, default=1)
    creator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime, nullable=False)

    creator = relationship("User")


class DigitalSignatureRecord(Base):
    __tablename__ = "hoimsystem_digital_signature_record"

    signature_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    signer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    doc_type = Column(String(30), nullable=False, default="generic")
    reference_id = Column(String(60), nullable=True)
    content_hash = Column(String(64), nullable=False)
    sign_hash = Column(String(64), nullable=False)
    sign_time = Column(DateTime, nullable=False)

    signer = relationship("User", foreign_keys=[signer_id])


class ResearchExportAudit(Base):
    __tablename__ = "hoimsystem_research_export_audit"

    audit_id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    table_name = Column(String(50), nullable=False)
    row_count = Column(Integer, nullable=False)
    anonymize = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)


# ---------------------------------------------------------------------------
# HIS 功能补齐（2026-08 第二期）：审方规则 / 医保目录对照 / MDRO / RCA /
# 传染病直报 / HQMS 指标 / CSSD / PIVAS / PACU-ICU 评分 / 临床路径执行
# ---------------------------------------------------------------------------


class PrescriptionReviewRule(Base):
    """审方规则（药师维护，开方/审方时自动执行）。"""

    __tablename__ = "hoimsystem_rx_review_rule"

    rule_id = Column(Integer, primary_key=True, autoincrement=True)
    rule_type = Column(String(30), nullable=False)  # interaction 配伍/contraindication 禁忌/dose 剂量/duplicate 重复/allergy_key 过敏关键词
    drug_a = Column(String(100))  # 药品A名称/关键词（dose 规则可为空）
    drug_b = Column(String(100))  # 药品B名称/关键词
    min_dose = Column(Numeric(12, 2))  # 剂量下限（每次）
    max_dose = Column(Numeric(12, 2))  # 剂量上限（每次）
    max_daily_dose = Column(Numeric(12, 2))  # 每日上限
    dose_unit = Column(String(24), nullable=True)  # 与每次剂量相同的原始单位；旧规则保持未知
    condition_json = Column(Text)  # context 规则的结构化患者条件
    source = Column(String(100))
    version = Column(String(30))
    effective_from = Column(Date)
    effective_to = Column(Date)
    severity = Column(Integer, nullable=False, default=1)  # 1 提示 2 警告 3 禁止
    message = Column(String(300), nullable=False)
    status = Column(Integer, nullable=False, default=1)  # 1 启用 0 停用
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime)
    updated_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"))


class InsuranceCatalogMapping(Base):
    """本院收费项目 ↔ 医保目录对照（管理员/医保办维护，可 Excel 导入）。"""

    __tablename__ = "hoimsystem_insurance_catalog_mapping"

    mapping_id = Column(Integer, primary_key=True, autoincrement=True)
    local_item_type = Column(String(20), nullable=False)  # drug 药品 / consumable 耗材 / lab 检验 / exam 检查 / bed 床位 / surgery 手术 / anesthesia 麻醉 / registration 挂号
    local_item_id = Column(Integer)  # 本院项目 id（可空=按名称对照）
    local_item_name = Column(String(200), nullable=False)
    insurance_code = Column(String(50), nullable=False)  # 医保目录编码
    insurance_name = Column(String(200), nullable=False)
    insurance_category = Column(String(30))  # 甲类/乙类/丙类/自费
    self_pay_ratio = Column(Numeric(5, 2), default=0)  # 自付比例 0-1
    unit_price_limit = Column(Numeric(12, 2))  # 医保支付限价（超限自付）
    status = Column(Integer, nullable=False, default=1)
    create_time = Column(DateTime, nullable=False)


class MdroIsolation(Base):
    """MDRO 多重耐药菌隔离登记（院感科维护；阳性结果触发隔离提醒）。"""

    __tablename__ = "hoimsystem_mdro_isolation"

    mdro_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    pathogen = Column(String(100), nullable=False)  # 耐药菌种（如 MRSA/CRKP/CRE）
    specimen = Column(String(50))  # 标本类型
    isolation_type = Column(String(30), nullable=False, default="接触隔离")  # 接触隔离/飞沫隔离/空气隔离
    start_date = Column(Date, nullable=False)
    end_date = Column(Date)  # 解除日期
    bed_label = Column(Integer, default=1)  # 床头隔离标识 1 有 0 无
    status = Column(Integer, nullable=False, default=1)  # 1 隔离中 0 已解除
    remark = Column(String(300))
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    create_time = Column(DateTime, nullable=False)

    patient = relationship("Patient")


class AdverseEventRca(Base):
    """不良事件 RCA 根因分析（质量管理部门）。"""

    __tablename__ = "hoimsystem_adverse_event_rca"

    rca_id = Column(Integer, primary_key=True, autoincrement=True)
    event_id = Column(Integer, ForeignKey("hoimsystem_adverse_event.event_id"), nullable=False)
    event_summary = Column(String(500), nullable=False)  # 事件概述
    timeline = Column(Text)  # 时间线还原
    root_cause = Column(Text, nullable=False)  # 根因分析（人/机/料/法/环）
    corrective_actions = Column(Text, nullable=False)  # 改进措施
    pdca_cycle = Column(String(10), default="P")  # P/D/C/A 阶段
    responsible_dept = Column(String(100))  # 责任科室
    due_date = Column(Date)  # 整改期限
    completed_date = Column(Date)  # 完成日期
    effect_evaluation = Column(Text)  # 效果评价
    analyst_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime)


class NotifiableDiseaseReport(Base):
    """传染病报告卡（院内登记 + 上报状态跟踪，对接网络直报由外部网关完成）。"""

    __tablename__ = "hoimsystem_notifiable_disease_report"

    report_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    disease_name = Column(String(100), nullable=False)  # 病种（法定传染病分类）
    disease_class = Column(String(10))  # 甲/乙/丙类
    onset_date = Column(Date)  # 发病日期
    diagnosis_date = Column(Date, nullable=False)  # 确诊日期
    death_date = Column(Date)
    case_classification = Column(String(30))  # 疑似/临床诊断/实验室确诊/病原携带者
    report_status = Column(Integer, nullable=False, default=0)  # 0 待上报 1 已上报网直 2 已审核 3 订正
    report_card_no = Column(String(30))  # 网直报卡编号（回填）
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    report_time = Column(DateTime, nullable=False)
    audit_time = Column(DateTime)
    auditor_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    remark = Column(String(300))
    create_time = Column(DateTime, nullable=False)

    patient = relationship("Patient")


class HqmsIndicator(Base):
    """HQMS 医疗质量指标（手工录入/Excel 导入，上报状态跟踪）。"""

    __tablename__ = "hoimsystem_hqms_indicator"

    indicator_id = Column(Integer, primary_key=True, autoincrement=True)
    period = Column(String(10), nullable=False)  # 统计期 yyyy-MM（月报）或 yyyy（年报）
    indicator_code = Column(String(50), nullable=False)  # 指标编码
    indicator_name = Column(String(200), nullable=False)
    indicator_value = Column(Numeric(14, 4))  # 指标值
    numerator = Column(Numeric(14, 4))  # 分子
    denominator = Column(Numeric(14, 4))  # 分母
    unit = Column(String(20))  # %、‰、天、例
    department = Column(String(100))  # 全院或科室名
    report_status = Column(Integer, nullable=False, default=0)  # 0 待上报 1 已上报
    reporter_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    remark = Column(String(300))
    create_time = Column(DateTime, nullable=False)


class CssdInstrument(Base):
    """CSSD 器械包登记（消毒供应中心）。"""

    __tablename__ = "hoimsystem_cssd_instrument"

    instrument_id = Column(Integer, primary_key=True, autoincrement=True)
    package_name = Column(String(100), nullable=False)  # 器械包名
    package_code = Column(String(50), unique=True)  # 包内卡编号
    contents = Column(String(500))  # 包内器械清单
    sterilize_method = Column(String(30), default="压力蒸汽")  # 灭菌方式
    status = Column(Integer, nullable=False, default=0)
    # 0 待回收 1 清洗中 2 检查打包 3 灭菌中 4 无菌可用 5 发放使用中 6 报损
    expire_date = Column(Date)  # 无菌效期
    sterilize_date = Column(Date)
    bd_test = Column(Integer)  # BD 试验 1 通过 0 失败
    biological_monitor = Column(Integer)  # 生物监测 1 通过 0 失败
    current_location = Column(String(100))  # 当前位置（CSSD/手术室/科室）
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime)


class PivasBatch(Base):
    """PIVAS 静脉用药调配中心：批次/排药与配送交接。"""

    __tablename__ = "hoimsystem_pivas_batch"

    batch_id = Column(Integer, primary_key=True, autoincrement=True)
    batch_no = Column(String(30), nullable=False)  # 批次号（如 0801-A）
    plan_date = Column(Date, nullable=False)  # 调配日期
    ward_id = Column(Integer, ForeignKey("hoimsystem_ward.ward_id"))
    status = Column(Integer, nullable=False, default=0)
    # 0 待排药 1 已排药贴签 2 配置中 3 成品核对 4 已配送 5 病区签收
    label_count = Column(Integer, default=0)  # 贴签数
    cytotoxic = Column(Integer, default=0)  # 含细胞毒药品 1 是
    tpn = Column(Integer, default=0)  # 含肠外营养 1 是
    dispenser_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))  # 调配人
    checker_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))  # 核对人
    courier_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))  # 配送人
    receive_time = Column(DateTime)  # 病区签收时间
    remark = Column(String(300))
    create_time = Column(DateTime, nullable=False)


class IcuScoreRecord(Base):
    """ICU/PACU 专科评分（APACHE II / SOFA / GCS / Aldrete / Steward）。"""

    __tablename__ = "hoimsystem_icu_score"

    score_id = Column(Integer, primary_key=True, autoincrement=True)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    admission_id = Column(String(36))  # 关联住院（可空：PACU 门诊手术场景）
    score_type = Column(String(20), nullable=False)  # apache2 / sofa / gcs / aldrete / steward
    scene = Column(String(10), default="icu")  # icu / pacu
    total_score = Column(Integer, nullable=False)
    detail_json = Column(Text)  # 分项得分 JSON（年龄/APS 各项等）
    interpretation = Column(String(200))  # 评分结论（如 死亡风险/转出标准达标）
    assessor_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    assess_time = Column(DateTime, nullable=False)
    create_time = Column(DateTime, nullable=False)
    calculation_version = Column(String(40), nullable=False, default="legacy_unverified", server_default="legacy_unverified")
    assessed_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=True)

    patient = relationship("Patient")


class PathwayEnrollment(Base):
    """临床路径入组/变异/出径执行记录。"""

    __tablename__ = "hoimsystem_pathway_enrollment"

    enrollment_id = Column(Integer, primary_key=True, autoincrement=True)
    pathway_id = Column(Integer, ForeignKey("hoimsystem_clinical_pathway.pathway_id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    admission_id = Column(String(36))
    doctor_id = Column(Integer, ForeignKey("hoimsystem_doctor.doctor_id"))
    status = Column(Integer, nullable=False, default=1)  # 1 在径 2 变异 3 完成出径 4 退出
    enroll_date = Column(Date, nullable=False)
    exit_date = Column(Date)
    variation_reason = Column(String(300))  # 变异原因
    variation_type = Column(String(20))  # 病情变异/医方变异/患方变异/系统变异
    exit_reason = Column(String(300))  # 出径/退出原因
    completed_items = Column(Integer, default=0)  # 已完成节点数
    total_items = Column(Integer, default=0)  # 应完成节点数
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime)

    patient = relationship("Patient")
    pathway = relationship("ClinicalPathway")


class HandHygieneObservation(Base):
    """手卫生依从性观察记录（院感科）。"""

    __tablename__ = "hoimsystem_hand_hygiene_observation"

    observation_id = Column(Integer, primary_key=True, autoincrement=True)
    observe_date = Column(Date, nullable=False)
    department = Column(String(100), nullable=False)
    moment = Column(String(50))  # 五个时刻（接触患者前/无菌操作前…）
    opportunities = Column(Integer, nullable=False, default=0)  # 应执行次数
    actions = Column(Integer, nullable=False, default=0)  # 实际执行次数
    observer_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    remark = Column(String(300))
    create_time = Column(DateTime, nullable=False)


class DepartmentPerformance(Base):
    """科室月度绩效核算（工作量×系数，用户手工录入核算项）。"""

    __tablename__ = "hoimsystem_department_performance"

    performance_id = Column(Integer, primary_key=True, autoincrement=True)
    period = Column(String(10), nullable=False, index=True)  # 统计期 2026-08
    department_id = Column(Integer, ForeignKey("hoimsystem_department.department_id"), nullable=False)
    workload_items = Column(Text)  # 工作量明细 JSON [{项目,数量,单价(系数),小计}]
    total_workload = Column(Numeric(14, 2), default=0)  # 工作量总分
    cost_items = Column(Text)  # 成本分摊明细 JSON [{科目,金额,分摊规则}]
    total_cost = Column(Numeric(14, 2), default=0)  # 总成本
    coefficient = Column(Numeric(6, 3), default=1.000)  # 科室绩效系数
    performance_amount = Column(Numeric(14, 2), default=0)  # 绩效总额=(工作量-成本)×系数
    status = Column(Integer, nullable=False, default=0)  # 0草稿 1已提交 2已审核发放
    creator_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    auditor_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"))
    create_time = Column(DateTime, nullable=False)
    update_time = Column(DateTime)
    remark = Column(String(300))

    department = relationship("Department")
    creator = relationship("User", foreign_keys=[creator_id])
    auditor = relationship("User", foreign_keys=[auditor_id])


class HomeIcdBinding(Base):
    """病案首页 ICD 编码绑定（编码工作台：文本诊断→ICD 码，主诊断标记）。"""

    __tablename__ = "hoimsystem_home_icd_binding"

    binding_id = Column(Integer, primary_key=True, autoincrement=True)
    home_id = Column(String(36), ForeignKey("hoimsystem_medical_record_home.home_id"), nullable=False, index=True)
    kind = Column(String(10), nullable=False)  # diagnosis=诊断编码 operation=手术编码
    icd_code = Column(String(20), nullable=False)
    icd_name = Column(String(200), nullable=False)
    is_primary = Column(Integer, nullable=False, default=0)  # 1=主要诊断/主要手术
    coder_id = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    code_time = Column(DateTime, nullable=False)
    remark = Column(String(300), nullable=True)

    home = relationship("MedicalRecordHome")
    coder = relationship("User")


class SchedulerJobState(Base):
    """跨进程可见的定时任务执行状态。"""

    __tablename__ = "hoimsystem_scheduler_job_state"
    __table_args__ = (Index("idx_scheduler_job_status_finished", "status", "last_finished_at"),)

    job_name = Column(String(64), primary_key=True)
    status = Column(String(16), nullable=False, default="idle")
    owner = Column(String(128))
    last_started_at = Column(DateTime)
    last_finished_at = Column(DateTime)
    last_result_json = Column(Text)
    last_error = Column(String(1000))


class IntegrationOutbox(Base):
    """Transactional outbound event with retry and dead-letter state."""

    __tablename__ = "hoimsystem_integration_outbox"
    __table_args__ = (
        Index("idx_integration_outbox_due", "status", "next_attempt_at"),
        Index("idx_integration_outbox_aggregate", "aggregate_type", "aggregate_id"),
    )

    event_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    destination = Column(String(30), nullable=False)
    event_type = Column(String(80), nullable=False)
    aggregate_type = Column(String(50), nullable=False)
    aggregate_id = Column(String(100), nullable=False)
    payload_json = Column(Text, nullable=False)
    status = Column(String(16), nullable=False, default="pending")  # pending / retry / delivered / dead
    attempts = Column(Integer, nullable=False, default=0)
    next_attempt_at = Column(DateTime, nullable=False)
    last_attempt_at = Column(DateTime)
    delivered_at = Column(DateTime)
    last_http_status = Column(Integer)
    last_error = Column(String(1000))
    created_at = Column(DateTime, nullable=False)


class DailyOperationalMetric(Base):
    """Pre-aggregated hospital-wide facts for dashboards and trend reports."""

    __tablename__ = "hoimsystem_daily_operational_metric"

    metric_date = Column(Date, primary_key=True)
    outpatient_visits = Column(Integer, nullable=False, default=0)
    emergency_visits = Column(Integer, nullable=False, default=0)
    admissions = Column(Integer, nullable=False, default=0)
    discharges = Column(Integer, nullable=False, default=0)
    active_inpatients = Column(Integer, nullable=False, default=0)
    prescriptions = Column(Integer, nullable=False, default=0)
    lab_orders = Column(Integer, nullable=False, default=0)
    imaging_orders = Column(Integer, nullable=False, default=0)
    critical_labs = Column(Integer, nullable=False, default=0)
    successful_payments = Column(Integer, nullable=False, default=0)
    revenue = Column(Numeric(14, 2), nullable=False, default=0)
    refunds = Column(Numeric(14, 2), nullable=False, default=0)
    average_queue_wait_minutes = Column(Numeric(10, 2))
    updated_at = Column(DateTime, nullable=False)


class InpatientObservation(Base):
    """An immutable, explicitly timed set of measurements for its original admission."""

    __tablename__ = "hoimsystem_inpatient_observation"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'revoked')", name="ck_inpatient_observation_status"),
        CheckConstraint(
            "(status = 'active' AND revision = 1 AND revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason = '') OR "
            "(status = 'revoked' AND revision = 2 AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason <> '')",
            name="ck_inpatient_observation_revocation",
        ),
        Index("idx_inpatient_observation_admission_time", "admission_id", "observed_at", "observation_id"),
        Index("idx_inpatient_observation_patient_status", "patient_id", "status"),
    )

    observation_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=False)
    observed_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    recorded_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    created_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    schema_version = Column(String(40), nullable=False, default="inpatient_observation_v1", server_default="inpatient_observation_v1")
    payload_json = Column(Text, nullable=False)
    content_hash = Column(String(64), nullable=False)
    status = Column(String(16), nullable=False, default="active", server_default="active")
    revision = Column(Integer, nullable=False, default=1, server_default="1")
    revoked_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=True)
    revoked_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    revoke_reason = Column(String(1000), nullable=False, default="", server_default="")


class InpatientUrineInterval(Base):
    """Original urine volume for a stated interval; unknowns and overlap remain explicit."""

    __tablename__ = "hoimsystem_inpatient_urine_interval"
    __table_args__ = (
        CheckConstraint("start_at < end_at", name="ck_inpatient_urine_interval_time"),
        CheckConstraint("status IN ('active', 'revoked')", name="ck_inpatient_urine_interval_status"),
        CheckConstraint(
            "(status = 'active' AND revision = 1 AND revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason = '') OR "
            "(status = 'revoked' AND revision = 2 AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason <> '')",
            name="ck_inpatient_urine_interval_revocation",
        ),
        Index("idx_inpatient_urine_interval_admission_time", "admission_id", "start_at", "end_at", "interval_id"),
        Index("idx_inpatient_urine_interval_patient_status", "patient_id", "status"),
    )

    interval_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=False)
    start_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    end_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    recorded_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    created_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    schema_version = Column(String(40), nullable=False, default="urine_interval_v1", server_default="urine_interval_v1")
    payload_json = Column(Text, nullable=False)
    content_hash = Column(String(64), nullable=False)
    status = Column(String(16), nullable=False, default="active", server_default="active")
    revision = Column(Integer, nullable=False, default=1, server_default="1")
    revoked_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=True)
    revoked_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    revoke_reason = Column(String(1000), nullable=False, default="", server_default="")


class InpatientLabSource(Base):
    """A reviewed original lab value explicitly registered for one original admission."""

    __tablename__ = "hoimsystem_inpatient_lab_source"
    __table_args__ = (
        UniqueConstraint("active_observation_id", name="uq_inpatient_lab_active_observation"),
        CheckConstraint("collected_at_utc <= registered_at AND available_at = registered_at", name="ck_inpatient_lab_time"),
        CheckConstraint(
            "(status = 'active' AND revision = 1 AND active_observation_id = observation_id AND active_observation_id IS NOT NULL AND revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason = '') OR "
            "(status = 'revoked' AND revision = 2 AND active_observation_id IS NULL AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason <> '')",
            name="ck_inpatient_lab_governance",
        ),
        Index("idx_inpatient_lab_scope_time", "patient_id", "admission_id", "collected_at_utc", "lab_source_id"),
        Index("idx_inpatient_lab_registered", "registered_at", "available_at"),
    )

    lab_source_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=False)
    observation_id = Column(String(36), ForeignKey("hoimsystem_lab_observation.observation_id"), nullable=False)
    active_observation_id = Column(String(36), nullable=True)
    mapping_id = Column(String(36), ForeignKey("hoimsystem_ai_lab_mapping.mapping_id"), nullable=False)
    collected_at_utc = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    registered_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    available_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    created_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    schema_version = Column(String(40), nullable=False, default="inpatient_lab_source_v1", server_default="inpatient_lab_source_v1")
    raw_original_hash = Column(String(64), nullable=False)
    mapping_content_hash = Column(String(64), nullable=False)
    snapshot_json = Column(Text().with_variant(mysql.MEDIUMTEXT(), "mysql"), nullable=False)
    content_hash = Column(String(64), nullable=False)
    status = Column(String(16), nullable=False, default="active", server_default="active")
    revision = Column(Integer, nullable=False, default=1, server_default="1")
    revoked_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=True)
    revoked_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    revoke_reason = Column(String(1000), nullable=False, default="", server_default="")


class InpatientGcsObservation(Base):
    """Original GCS E/V/M or NT, with an optional explicitly linked bedside point."""

    __tablename__ = "hoimsystem_inpatient_gcs_observation"
    __table_args__ = (
        CheckConstraint("observed_at <= recorded_at", name="ck_inpatient_gcs_time"),
        CheckConstraint(
            "(status = 'active' AND revision = 1 AND revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason = '') OR "
            "(status = 'revoked' AND revision = 2 AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason <> '')",
            name="ck_inpatient_gcs_governance",
        ),
        Index("idx_inpatient_gcs_scope", "patient_id", "admission_id", "observed_at"),
        Index("idx_inpatient_gcs_anchor", "anchor_point_id", "recorded_at", "gcs_observation_id"),
    )

    gcs_observation_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    admission_id = Column(String(36), ForeignKey("hoimsystem_admission.admission_id"), nullable=False)
    observed_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    recorded_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=False)
    created_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=False)
    schema_version = Column(String(40), nullable=False)
    anchor_point_id = Column(String(36), ForeignKey("hoimsystem_inpatient_observation.observation_id"), nullable=True)
    payload_json = Column(Text, nullable=False)
    anchor_snapshot_json = Column(Text, nullable=True)
    content_hash = Column(String(64), nullable=False)
    status = Column(String(16), nullable=False, default="active")
    revision = Column(Integer, nullable=False, default=1)
    revoked_at = Column(DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql"), nullable=True)
    revoked_by = Column(Integer, ForeignKey("hoimsystem_users.user_id"), nullable=True)
    revoke_reason = Column(String(1000), nullable=False, default="")
