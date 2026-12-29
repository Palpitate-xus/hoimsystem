"""Check the clinical handoffs against the backend route inventory."""

import json
import unittest
from pathlib import Path

from hoim_agent.catalog import PRIVATE_BODIES
from hoim_agent.workflows import WORKFLOWS


def codes(workflow: str) -> list[str]:
    return [step["code"] for step in WORKFLOWS[workflow]["steps"]]


class WorkflowTests(unittest.TestCase):
    def test_staff_provisioning_and_revocation_require_distinct_decisions(self):
        steps = WORKFLOWS["staff_account"]["steps"]
        self.assertEqual(steps[0]["code"], "GET /api/user/getList")
        self.assertIn("POST /api/user/create", PRIVATE_BODIES)
        self.assertEqual([step["code"] for step in steps if "when" in step], [
            "POST /api/user/create", "POST /api/user/revokeSessions",
        ])
        self.assertEqual(steps[-1]["code"], "GET /api/access/audit")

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
            "archive_loan": [
                "medicalRecordArchive/borrow",
                "medicalRecordArchive/borrowApprove",
                "medicalRecordArchive/return",
            ],
            "quality_rca": ["rca/create", "rca/advance"],
            "hqms": ["hqms/create", "hqms/batchImport", "hqms/submit"],
            "ai_image": ["ai/image-assets", "ai/context", "ai/runs"],
            "ai_knowledge": ["ai/admin/knowledge", "ai/admin/knowledge/{document_id}/review"],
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
            "hqms": ["hqms/create", "hqms/batchImport", "hqms/submit"],
            "schedule_change": ["scheduleChange/approve", "scheduleChange/reject"],
            "quality_rca": ["rca/advance"],
            "integration": ["integration/outbox/{event_id}/retry"],
        }
        for key, actions in branches.items():
            for action in actions:
                with self.subTest(key=key, action=action):
                    index = codes(key).index(f"POST /api/{action}")
                    self.assertIn("when", WORKFLOWS[key]["steps"][index])

    def test_charge_workflows_use_the_request_field_for_each_operation(self):
        catalog_path = Path(__file__).resolve().parents[1] / "hoim_agent/operations.json"
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        for key, endpoint in (
            ("charge", "chargeManagement/charge"),
            ("charge", "invoice/create"),
            ("payment", "payment/create"),
            ("refund", "chargeManagement/refund"),
        ):
            with self.subTest(key=key, endpoint=endpoint):
                code = f"POST /api/{endpoint}"
                body = catalog["operations"][code]["body"]
                if "$ref" in body:
                    body = catalog["schemas"][body["$ref"].split("/")[-1]]
                instructions = WORKFLOWS[key]["steps"][codes(key).index(code)]["requires"]
                for field in body["required"]:
                    self.assertRegex(instructions, rf"\b{field}\b")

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

    def test_ai_source_reviews_require_a_current_eligible_record_before_submitting(self):
        sources = {
            "ai_charge": "charge-reconciliation/cases/{identifier}",
            "ai_inventory": "inventory-scenarios/{scenario_id}",
            "ai_roster": "roster-plans/{plan_id}",
        }
        for key, source in sources.items():
            with self.subTest(key=key):
                steps = WORKFLOWS[key]["steps"]
                operations = codes(key)
                review = operations.index(f"POST /api/ai/{source}/review")
                run = operations.index("POST /api/ai/runs")
                self.assertIn("can_review", steps[review]["when"])
                self.assertEqual(operations[review - 1], f"GET /api/ai/{source}")
                self.assertEqual(operations[review + 1], f"GET /api/ai/{source}")
                self.assertIn("eligible", steps[review + 1]["check"])
                self.assertLess(review + 1, run)
                self.assertIn("when", steps[run])
                self.assertNotIn("POST /api/purchase/create", operations)
                self.assertNotIn("POST /api/scheduleChange/approve", operations)
                self.assertNotIn("POST /api/chargeManagement/refund", operations)

    def test_dedicated_ai_tasks_read_the_same_task_before_accessing_parts(self):
        for key, prefix in (("ai_training", "clinical-training"), ("ai_operations", "operations-support")):
            with self.subTest(key=key):
                base = f"/api/ai/{prefix}"
                operations = codes(key)
                self.assertEqual(operations[0], f"GET {base}/task-descriptor")
                submit = operations.index(f"POST {base}/tasks")
                self.assertEqual(operations[submit + 1], f"GET {base}/tasks/{{run_id}}")
                self.assertEqual(operations[submit + 2], f"GET {base}/tasks/{{run_id}}/parts/{{part_name}}")
                self.assertIn("available", WORKFLOWS[key]["steps"][submit + 2]["when"])

    def test_grant_creation_and_revocation_are_distinct_choices(self):
        steps = WORKFLOWS["ai_grants"]["steps"]
        create = codes("ai_grants").index("POST /api/ai/admin/grants")
        revoke = codes("ai_grants").index("DELETE /api/ai/admin/grants/{grant_id}")
        self.assertNotEqual(steps[create]["when"], steps[revoke]["when"])
        self.assertEqual(steps[-1]["code"], "GET /api/ai/admin/grants")

    def test_equipment_return_to_service_is_separate_from_work_order_completion(self):
        steps = WORKFLOWS["equipment_service"]["steps"]
        operations = codes("equipment_service")
        completion = operations.index("POST /api/equipment/maintenance/status")
        inspection = operations.index("POST /api/equipment/inspection/create")
        self.assertLess(completion, inspection)
        self.assertEqual(steps[-1]["code"], "POST /api/equipment/status")
        self.assertIn("when", steps[-1])
        self.assertIn("pass_flag", steps[inspection]["requires"])
