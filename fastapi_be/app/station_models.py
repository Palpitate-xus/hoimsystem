"""Follow-up work is separate from signatures, results and clinical orders."""

import uuid

from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint

from app.database import Base


class StationTask(Base):
    __tablename__ = "hoimsystem_station_task"
    __table_args__ = (
        UniqueConstraint("station", "record_id", "kind", "active", name="uq_station_open_kind"),
        CheckConstraint("version >= 1", name="ck_station_version"),
        CheckConstraint("priority IN (0,1)", name="ck_station_priority"),
        CheckConstraint("(active IS NULL AND closed_at IS NOT NULL) OR (active IS NOT NULL AND active = 1 AND closed_at IS NULL)", name="ck_station_open"),
        CheckConstraint("(owner IS NULL AND owner_name IS NULL) OR (owner IS NOT NULL AND owner_name IS NOT NULL)", name="ck_station_owner"),
        Index("ix_station_due", "station", "active", "due_at"),
        Index("ix_station_owner", "station", "owner", "active", "due_at"),
    )
    id = Column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex)
    station = Column(String(16), nullable=False)
    record_id = Column(String(36), nullable=False)
    patient_id = Column(Integer, ForeignKey("hoimsystem_patient.patient_id"), nullable=False)
    kind = Column(String(24), nullable=False)
    priority = Column(Integer, nullable=False)
    # One live slot per source and kind. NULL frees it without erasing history.
    active = Column(Integer, nullable=True)
    version = Column(Integer, nullable=False)
    creator = Column(String(32), nullable=False)
    owner = Column(String(32))
    owner_name = Column(String(100))
    note = Column(String(300), nullable=False)
    created_at = Column(DateTime, nullable=False)
    due_at = Column(DateTime, nullable=False)
    closed_at = Column(DateTime)


class StationEvent(Base):
    __tablename__ = "hoimsystem_station_event"
    __table_args__ = (
        UniqueConstraint("task_id", "version", name="uq_station_event_version"),
        CheckConstraint("action IN ('create','claim','release','finish','cancel')", name="ck_station_action"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True)
    task_id = Column(String(32), ForeignKey("hoimsystem_station_task.id"), nullable=False)
    version = Column(Integer, nullable=False)
    action = Column(String(12), nullable=False)
    actor = Column(String(32), nullable=False)
    actor_name = Column(String(100), nullable=False)
    note = Column(String(300), nullable=False)
    happened_at = Column(DateTime, nullable=False)
