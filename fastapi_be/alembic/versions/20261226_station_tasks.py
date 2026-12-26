"""Add record-bound station tasks and an append-only action history."""

import sqlalchemy as sa

from alembic import op

revision = "20261226_station_tasks"
down_revision = "20261029_session_binding"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "hoimsystem_station_task",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("station", sa.String(16), nullable=False),
        sa.Column("record_id", sa.String(36), nullable=False),
        sa.Column("patient_id", sa.Integer, sa.ForeignKey("hoimsystem_patient.patient_id"), nullable=False),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("priority", sa.Integer, nullable=False),
        sa.Column("active", sa.Integer, nullable=True),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("creator", sa.String(32), nullable=False),
        sa.Column("owner", sa.String(32)),
        sa.Column("owner_name", sa.String(100)),
        sa.Column("note", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("due_at", sa.DateTime, nullable=False),
        sa.Column("closed_at", sa.DateTime),
        sa.UniqueConstraint("station", "record_id", "kind", "active", name="uq_station_open_kind"),
        sa.CheckConstraint("version >= 1", name="ck_station_version"),
        sa.CheckConstraint("priority IN (0,1)", name="ck_station_priority"),
        sa.CheckConstraint("(active IS NULL AND closed_at IS NOT NULL) OR (active IS NOT NULL AND active = 1 AND closed_at IS NULL)", name="ck_station_open"),
        sa.CheckConstraint("(owner IS NULL AND owner_name IS NULL) OR (owner IS NOT NULL AND owner_name IS NOT NULL)", name="ck_station_owner"),
    )
    op.create_index("ix_station_due", "hoimsystem_station_task", ["station", "active", "due_at"])
    op.create_index("ix_station_owner", "hoimsystem_station_task", ["station", "owner", "active", "due_at"])
    op.create_table(
        "hoimsystem_station_event",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("task_id", sa.String(32), sa.ForeignKey("hoimsystem_station_task.id"), nullable=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("action", sa.String(12), nullable=False),
        sa.Column("actor", sa.String(32), nullable=False),
        sa.Column("actor_name", sa.String(100), nullable=False),
        sa.Column("note", sa.String(300), nullable=False),
        sa.Column("happened_at", sa.DateTime, nullable=False),
        sa.UniqueConstraint("task_id", "version", name="uq_station_event_version"),
        sa.CheckConstraint("action IN ('create','claim','release','finish','cancel')", name="ck_station_action"),
    )


def downgrade():
    op.drop_table("hoimsystem_station_event")
    op.drop_table("hoimsystem_station_task")
