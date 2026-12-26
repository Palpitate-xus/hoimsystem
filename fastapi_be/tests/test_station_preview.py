from datetime import datetime

from app.models import Admission, LabObservation, MedicalRecord, OrderExecution
from app.station_board import SITES, board
from app.station_models import StationEvent, StationTask
from app.station_preview import seed_shift


def test_preview_is_repeatable_and_each_role_can_open_its_task(db_session, seed_data):
    doctor = seed_data["doctor"]
    now = datetime.now()
    original = seed_data["medical_record"].medical_record_id
    assert seed_shift(db_session, doctor, now)
    db_session.commit()
    assert not seed_shift(db_session, doctor, now)
    assert db_session.get(MedicalRecord, original)
    assert db_session.query(Admission).count() == 4
    assert db_session.query(OrderExecution).count() == 3
    assert db_session.query(LabObservation).count() == 8
    assert db_session.query(StationTask).count() == db_session.query(StationEvent).count() == 6
    roles = {"outpatient": "doctor", "inpatient": "doctor", "nursing": "nurse", "laboratory": "lab_tech", "imaging": "lab_tech", "pharmacy": "pharmacist"}
    assert roles.keys() == SITES.keys()
    for site, role in roles.items():
        rows = board(db_session, seed_data[role + "_user"], site, "open", 1)["items"]
        assert len(rows) == 1 and rows[0]["record_id"] == "SHIFT-01"
        assert rows[0]["owner"] is None
        if site in ("inpatient", "nursing"):
            assert "B01 床" in rows[0]["hint"]
