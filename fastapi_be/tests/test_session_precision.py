"""Check fresh account schemas and existing deployments use the same timestamp precision."""

from io import StringIO
from pathlib import Path

import pytest
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy.schema import CreateTable

from app.models import User


@pytest.mark.parametrize("dialect", ["mysql", "mariadb", "postgresql", "sqlite"])
def test_session_revocation_preserves_microseconds(dialect):
    output = StringIO()
    context = MigrationContext.configure(dialect_name=dialect, opts={"as_sql": True, "output_buffer": output})
    bootstrap = str(CreateTable(User.__table__).compile(dialect=context.dialect))
    scripts = ScriptDirectory.from_config(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")))
    migration = scripts.get_revision("20261229_session_precision").module
    with Operations.context(context):
        migration.upgrade()
        upgrade = output.getvalue()
        output.seek(0)
        output.truncate()
        migration.downgrade()
        downgrade = output.getvalue()

    if dialect in {"mysql", "mariadb"}:
        assert "token_invalid_before DATETIME(6)" in bootstrap
        assert "ALTER TABLE hoimsystem_users" in upgrade and "token_invalid_before DATETIME(6) NULL" in upgrade
        assert "ALTER TABLE hoimsystem_users" in downgrade and "token_invalid_before DATETIME NULL" in downgrade
    else:
        assert upgrade == downgrade == ""
