"""Check the clinical handoffs against the backend route inventory."""

import json
import unittest
from pathlib import Path

from hoim_agent.workflows import WORKFLOWS


def codes(workflow: str) -> list[str]:
    return [step["code"] for step in WORKFLOWS[workflow]["steps"]]


class WorkflowTests(unittest.TestCase):
    def test_each_step_has_a_backend_route_and_explicit_checks(self):
        matrix = Path(__file__).resolve().parents[2] / "fastapi_be/rbac_matrix.json"
        routes = {f"{row['method']} {row['path']}" for row in json.loads(matrix.read_text(encoding="utf-8"))}
        for key, guide in WORKFLOWS.items():
            with self.subTest(key=key):
                self.assertRegex(key, r"^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$")
                self.assertTrue(guide["title"].strip())
                self.assertTrue(guide["goal"].strip())
                self.assertGreaterEqual(len(guide["steps"]), 2)
                self.assertNotIn("when", guide["steps"][0])
            for index, step in enumerate(guide["steps"], start=1):
                with self.subTest(key=key, step=index):
                    self.assertIn(step["code"], routes)
                    required = {"code", "action", "requires", "check"}
                    self.assertIn(set(step), [required, required | {"when"}])
                    self.assertTrue(all(isinstance(value, str) and value.strip() for value in step.values()))

    def test_guides_start_with_inspection_and_exclude_simulated_or_external_callbacks(self):
        for key in WORKFLOWS:
            with self.subTest(key=key):
                first, *rest = codes(key)
                self.assertTrue(first.startswith("GET ") or first == "POST /api/dailySettlement/report")
                self.assertNotIn("POST /api/payment/mockNotify", rest)
                self.assertNotIn("POST /api/integration/payment/notify", rest)

    def test_review_and_execution_order(self):
        sequences = {
            "outpatient": ["medicalRecord/detail", "medicalRecord/sign"],
            "prescription": ["rxReviewRule/check", "prescriptionManagement/create"],
            "dispensing": ["pharmacy/audit", "pharmacy/dispense", "pharmacy/verify"],
            "lab": ["lab/sampleReceive", "labResult/create", "labResult/audit"],
            "critical": ["labResult/critical/notify", "labResult/critical/acknowledge", "labResult/critical/handle"],
            "imaging_report": ["imaging/report/save", "imaging/report/submit", "imaging/report/review"],
            "inpatient_order": ["inpatientOrder/create", "inpatientOrder/audit", "inpatientOrder/execute"],
            "emar": ["emar/verify", "emar/administer"],
            "shift_handover": ["shiftHandover/create", "shiftHandover/receive"],
            "surgery": [
                "surgeryApplication/approve",
                "surgerySchedule/create",
                "surgerySchedule/start",
                "surgerySchedule/complete",
            ],
            "procurement": ["purchase/create", "purchase/approve", "purchase/storage"],
            "clinical_ai": ["ai/context", "ai/runs", "ai/runs/{run_id}/feedback"],
            "ai_prompt": ["ai/admin/prompts/{key}", "ai/admin/prompts/{key}/activate"],
        }
        for key, actions in sequences.items():
            with self.subTest(key=key):
                expected = [f"POST /api/{action}" for action in actions]
                self.assertEqual([code for code in codes(key) if code in expected], expected)

    def test_alternatives_require_a_branch_decision(self):
        branches = {
            "registration": ["windowRegistration/appointmentConfirm", "windowRegistration/create"],
            "critical": ["labResult/critical/notify", "labResult/critical/acknowledge", "labResult/critical/handle"],
            "inpatient_order": ["inpatientOrder/execute"],
            "emar": ["emar/administer"],
            "station_handoff": ["station/task/create", "station/task/transition"],
            "discharge": ["discharge/doDischarge"],
            "integration": ["integration/outbox/{event_id}/retry"],
        }
        for key, actions in branches.items():
            for action in actions:
                with self.subTest(key=key, action=action):
                    index = codes(key).index(f"POST /api/{action}")
                    self.assertIn("when", WORKFLOWS[key]["steps"][index])

    def test_drug_administration_is_kept_on_the_barcode_path(self):
        office = WORKFLOWS["inpatient_order"]["steps"]
        execute = codes("inpatient_order").index("POST /api/inpatientOrder/execute")
        self.assertIn("requires_barcode", office[execute]["when"])
        self.assertIn("requires_barcode", office[execute - 1]["check"])
        self.assertNotIn("POST /api/inpatientOrder/execute", codes("emar"))

    def test_discharge_uses_the_individual_admission_bill(self):
        workflow = codes("discharge")
        self.assertLess(
            workflow.index("GET /api/inpatientCharge/getDailyBill"),
            workflow.index("POST /api/discharge/doDischarge"),
        )
        self.assertNotIn("GET /api/inpatientCharge/getSummary", workflow)

    def test_station_transition_is_bracketed_by_current_context_reads(self):
        steps = WORKFLOWS["station_handoff"]["steps"]
        index = codes("station_handoff").index("POST /api/station/task/transition")
        for step in (steps[index - 1], steps[index + 1]):
            self.assertEqual(step["code"], "POST /api/station/context")
        self.assertIn("version", steps[index]["requires"])
        self.assertIn("actions", steps[index]["requires"])
