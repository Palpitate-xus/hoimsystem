"""Restore singleton rows omitted by metadata-only bootstraps before 20261229."""

import sqlalchemy as sa

from alembic import op

revision = "20261229_ai_gate_seed"
down_revision = "20261226_station_tasks"
branch_labels = None
depends_on = None


def upgrade():
    for domain in ("charge", "coding", "inventory", "operations", "satisfaction", "surgery", "training"):
        gate = sa.table(f"hoimsystem_ai_{domain}_write_gate", sa.column("gate_id", sa.Integer), sa.column("revision", sa.Integer))
        missing = ~sa.exists(sa.select(gate.c.gate_id))
        row = sa.select(sa.literal(1), sa.literal(1)).where(missing)
        op.execute(gate.insert().from_select(["gate_id", "revision"], row))


def downgrade():
    # The previous schema requires the very same rows and may have had them before this upgrade.
    pass
