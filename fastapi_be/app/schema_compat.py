"""Small, idempotent schema compatibility updates for existing development databases."""

from sqlalchemy import Engine, inspect, select, text

# The incremental migrations insert these singletons when creating their tables.
SEEDED_AI_GATES = ("charge", "coding", "inventory", "operations", "satisfaction", "surgery", "training")

OPERATION_LOG_COLUMNS = {
    "username": "VARCHAR(50)",
    "role": "VARCHAR(20)",
    "detail": "VARCHAR(500)",
    "status_code": "INTEGER",
    "method": "VARCHAR(10)",
    "path": "VARCHAR(200)",
}


def create_schema(engine: Engine, *, adopting: bool = False) -> None:
    """Match incremental migration seeds on fresh tables and explicit legacy adoption."""
    from app.models import Base

    with engine.begin() as connection:
        existing = set(inspect(connection).get_table_names())
        Base.metadata.create_all(bind=connection)
        if adopting and "hoimsystem_users" in existing and connection.dialect.name in {"mysql", "mariadb"}:
            # Explicit adoption stamps the head directly, skipping incremental migrations.
            columns = {c["name"]: c["type"] for c in inspect(connection).get_columns("hoimsystem_users")}
            if getattr(columns.get("token_invalid_before"), "fsp", None) != 6:
                connection.execute(text("ALTER TABLE hoimsystem_users MODIFY token_invalid_before DATETIME(6) NULL"))
        for domain in SEEDED_AI_GATES:
            table = Base.metadata.tables[f"hoimsystem_ai_{domain}_write_gate"]
            if table.name in existing:
                if not adopting or connection.scalar(select(table.c.gate_id).limit(1)) is not None:
                    continue
            connection.execute(table.insert().values(gate_id=1, revision=1))


def ensure_operation_log_schema(engine: Engine) -> None:
    """Add audit columns introduced after the original SQLite schema.

    ``Base.metadata.create_all`` does not alter an existing table, so older
    development databases need this idempotent compatibility step at startup.
    Production schema changes remain represented by the Alembic migration.
    """

    inspector = inspect(engine)
    table_name = "hoimsystem_operation_log"
    if not inspector.has_table(table_name):
        return

    existing_columns = {column["name"] for column in inspector.get_columns(table_name)}
    missing_columns = {name: column_type for name, column_type in OPERATION_LOG_COLUMNS.items() if name not in existing_columns}
    if not missing_columns:
        return

    with engine.begin() as connection:
        for name, column_type in missing_columns.items():
            connection.execute(text(f'ALTER TABLE "{table_name}" ADD COLUMN "{name}" {column_type}'))
