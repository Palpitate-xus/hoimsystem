"""Independent expected IDs, assignment scope and payload checks for station HTTP reads."""

from dataclasses import dataclass

import station_dataset as data


@dataclass(frozen=True)
class Case:
    name: str
    user: str
    path: str
    params: dict
    expected: list | dict | None
    total: int | None = None
    status: int = 200


VISIT = "/api/medicalRecord/getList"
STAY = "/api/admission/getInpatientList"
ORDER = "/api/inpatientOrder/getList"
EXECUTE = "/api/inpatientOrder/getExecutionList"
NOTES = "/api/nursingRecord/getList"
LAB = "/api/labResult/getList"
PHARMACY = "/api/pharmacy/dispenseList"
IMAGE = "/api/imaging/order/list"
REPORT = "/api/imaging/report/list"


def _matches(value, expected):
    """Project required fields while still checking list order, length and scalar types."""
    if type(value) is not type(expected):
        return False
    if isinstance(expected, list):
        return len(value) == len(expected) and all(_matches(v, e) for v, e in zip(value, expected))
    if isinstance(expected, dict):
        return all(k in value and _matches(value[k], e) for k, e in expected.items())
    return value == expected


def check(case, response):
    if response.status_code != case.status:
        return f"http_{response.status_code}"
    try:
        body = response.json()
    except ValueError:
        return "non_json"
    if not isinstance(body, dict):
        return "envelope"
    if case.status != 200:
        return "disclosed_data" if body.get("data") is not None else None
    if body.get("code") != 200:
        return "business"
    if case.total is not None and body.get("total") != case.total:
        return "total"
    if not _matches(body.get("data"), case.expected):
        return "payload"
    if case.path == STAY and any("patient_identity" in row for row in body["data"]):
        return "unexpected_identity"
    if case.path == PHARMACY:
        for row in body["data"]:
            index = int(row["uuid"].split("-")[1])
            drugs = row.get("phas")
            if not isinstance(drugs, list) or len(drugs) != 2 or not all(isinstance(drug, dict) for drug in drugs):
                return "dispense_lines"
            for i in (1, 2 + index % 11):
                expected = dict(name=f"模拟品种{i:02}", pharmaceutical_id=i, number=1)
                if not any(_matches(drug, expected) for drug in drugs):
                    return "dispense_lines"
    return None


def _visit(i):
    return dict(
        uuid=data.record("visit", i),
        patient_id=data.patient_id(i),
        patient_name=data.patient_name(i),
        status=(i // 2) % 2,
        symptom=f"合成主诉{i}",
        result=f"合成诊断{i}",
    )


def _stay(i):
    return dict(
        admission_id=data.record("stay", i),
        patient_id=i,
        doctor_id=data.doctor_id(i),
        patient_name=data.patient_name(i),
        bed_no=f"B{i:03}",
    )


def _lab(i):
    return dict(id=data.record("lab", i), patient_id=data.patient_id(i), result=f"合成结果{i}", audit_status=i % 2)


def _rx(i):
    return dict(
        uuid=data.record("rx", i),
        patient_id=data.patient_id(i),
        status=i % 4,
        patient_name=data.patient_name(i),
        doctor_name=f"模拟医师{data.doctor_id(i)}",
    )


def _image(i):
    report = dict(report_id=data.record("film", i), status=2, impression=f"合成结论{i}") if i % 2 else None
    return dict(
        imaging_order_id=data.record("image", i),
        patient_id=i,
        patient_name=data.patient_name(i),
        doctor_id=data.doctor_id(i),
        status=4 if report else 2,
        report=report,
    )


def workload():
    page = {"page": 2, "page_size": 20}
    stay = {"admission_id": "stay-000001"}
    nurse = data.user_name("nurse")
    common = dict(**stay, patient_id=1)
    drugs = [i for i in range(data.HISTORY, 0, -1) if i % 11 == 10 and i % 4 == 1]

    return [
        Case("O1", "doctor", VISIT, page, [_visit(i) for i in range(1495, 1455, -2)], 768),
        Case(
            "O2",
            "doctor",
            VISIT,
            {"keyword": "模拟患者0001", "station_status": 0, "page": 1},
            [_visit(i) for i in (1153, 769, 385, 1)],
            4,
        ),
        Case("O3", "doctor", VISIT, {"station_record_id": "visit-000001"}, [_visit(1)]),
        Case("W1", "doctor", STAY, {}, [_stay(i) for i in range(79, 0, -2)]),
        Case("W2", "peer", STAY, {"ward_id": 1}, [_stay(i) for i in range(40, 0, -2)]),
        Case(
            "W3",
            "doctor",
            ORDER,
            {**stay, "page": 1},
            [
                dict(**common, order_id=data.record("order", i), status=2, items=[{"item_name": f"模拟项目{i}"}])
                for i in range(8, 0, -1)
            ],
            8,
        ),
        Case("N1", "nurse", STAY, {}, [_stay(i) for i in range(80, 0, -1)]),
        Case(
            "N2",
            "nurse",
            EXECUTE,
            {**stay, **page},
            [
                dict(
                    **common,
                    execution_id=i,
                    status=int(i == 22),
                    order_id=data.record("order", (i + 2) // 3),
                    nurse_name=nurse if i == 22 else "",
                    requires_barcode=True,
                )
                for i in range(21, 25)
            ],
            24,
        ),
        Case(
            "N3",
            "nurse",
            NOTES,
            stay,
            [dict(**common, record_id=i, nurse_name=nurse, note=f"记录{i}") for i in range(8, 0, -1)],
        ),
        Case("L1", "lab", LAB, {**page, "station_status": 1}, [_lab(i) for i in range(1495, 1455, -2)], 768),
        Case("L2", "lab", LAB, {"keyword": "LAB-000003", "page": 1}, [_lab(3)], 1),
        Case("L3", "lab", LAB, {"station_record_id": "lab-000004"}, [_lab(4)]),
        Case("P1", "pharmacy", PHARMACY, {**page, "station_status": 0}, [_rx(i) for i in range(1456, 1376, -4)], 384),
        Case(
            "P2",
            "pharmacy",
            PHARMACY,
            {"keyword": "模拟品种12", "station_status": 1, "page": 1},
            [_rx(i) for i in drugs[:20]],
            len(drugs),
        ),
        Case("P3", "pharmacy", PHARMACY, {"station_record_id": "rx-000001"}, [_rx(1)]),
        Case("I1", "lab", IMAGE, {}, [_image(i) for i in range(96, 0, -1)]),
        Case("I2", "lab", REPORT, {}, [_image(i) for i in range(95, 0, -2)]),
        Case("I3", "patient", IMAGE, {}, [_image(1)]),
    ]


def access_checks():
    return [
        Case("A1", "", VISIT, {}, None, status=401),
        Case("A2", "cashier", STAY, {}, None, status=403),
        Case("A3", "doctor", PHARMACY, {}, None, status=403),
        Case("A4", "nurse", LAB, {}, None, status=403),
        Case("A5", "doctor", VISIT, {"station_record_id": "visit-000002"}, []),
        Case("A6", "doctor", STAY, {"doctor_id": 2}, []),
        Case("A7", "doctor", EXECUTE, {"admission_id": "stay-000002"}, []),
        Case("A8", "doctor", ORDER, {"admission_id": "stay-000002"}, []),
        Case("A9", "patient", "/api/imaging/viewer/image-000002", {}, None, status=403),
        Case("A10", "pharmacy", PHARMACY, {"station_record_id": "rx-000003"}, []),
        Case("A11", "patient", VISIT, {"station_record_id": "visit-000001"}, []),
    ]
