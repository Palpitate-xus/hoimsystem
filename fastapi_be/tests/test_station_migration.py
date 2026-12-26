from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from alembic import command
from app.db_migrate import migrate
from app.station_models import StationEvent, StationTask


def test_upgrade_restores_station_indexes_and_preserves_existing_data(tmp_path):
    url = "sqlite:///" + str(tmp_path / "work.sqlite")
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.set_main_option("sqlalchemy.url", url)
    assert migrate(url) == "bootstrapped"
    engine = create_engine(url)
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO hoimsystem_patient(patient_id,name,identity) VALUES(91001,'演示','station-migration')"))
    command.downgrade(config, "20261029_session_binding")
    assert not inspect(engine).has_table(StationTask.__tablename__)
    assert migrate(url) == "upgraded"
    for model in (StationTask, StationEvent):
        table = model.__table__
        inspector = inspect(engine)
        assert {c["name"] for c in inspector.get_columns(table.name)} == set(table.columns.keys())
        assert {i["name"] for i in inspector.get_indexes(table.name)} == {i.name for i in table.indexes}
        assert {c["name"] for c in inspector.get_unique_constraints(table.name)} == {c.name for c in table.constraints if c.name and c.name.startswith("uq_")}
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT name FROM hoimsystem_patient WHERE patient_id=91001")) == "演示"
    engine.dispose()
