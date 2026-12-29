"""Preserve subsecond session revocation timestamps on MySQL and MariaDB."""

from sqlalchemy.dialects.mysql import DATETIME

from alembic import op

revision = "20261229_session_precision"
down_revision = "20261229_ai_gate_seed"
branch_labels = None
depends_on = None


def _change_precision(previous, desired):
    if op.get_context().dialect.name in {"mysql", "mariadb"}:
        op.alter_column("hoimsystem_users", "token_invalid_before", existing_type=previous, type_=desired, existing_nullable=True)


def upgrade():
    _change_precision(DATETIME(), DATETIME(fsp=6))


def downgrade():
    _change_precision(DATETIME(fsp=6), DATETIME())
