import json
import os
import re
import unittest
from unittest.mock import patch

from hoim_agent.catalog import (
    CODES,
    NAMES,
    OPERATIONS,
    host_operations,
    input_schema,
    module,
    needs_review,
    validate,
    visible,
)
from hoim_agent.gateway import Rejected
from hoim_agent.navigation import Navigator
from hoim_agent.transport import route
from hoim_agent.workflows import WORKFLOWS

LIST = "GET /api/admission/getList"
CREATE = "POST /api/admission/create"
DETAIL = "GET /api/admission/detail"


class NavigationTests(unittest.TestCase):
    def test_every_operation_has_a_standalone_contract_and_fallback(self):
        all_codes = frozenset(OPERATIONS)
        nav = Navigator(all_codes)
        self.assertEqual(len(CODES), len(OPERATIONS))
        for code, entry in OPERATIONS.items():
            with self.subTest(code=code):
                name = NAMES[code]
                self.assertRegex(name, r"^his_[a-z0-9_]{1,60}$")
                self.assertEqual(nav.operation(name), code)
                schema = input_schema(code)
                serialized = json.dumps(schema)
                self.assertNotIn("#/components/", serialized)
                for ref in re.findall(r'"\$ref": "#/\$defs/([^"]+)"', serialized):
                    self.assertIn(ref, schema["$defs"])
                values = {key: 1 for key in entry["path"]["properties"]}
                self.assertNotIn("{", route(code, {"path": values}))
                steps = nav.guide("module:" + module(code))["steps"]
                self.assertIn(code, {item["operation"] for item in steps[1]["choose_one"]})
                if not code.startswith("GET "):
                    self.assertTrue(needs_review(code))

    def test_workflow_choices_hide_unauthorized_steps(self):
        nav = Navigator(frozenset({LIST, DETAIL}))
        self.assertIn("admission", {g["workflow"] for g in nav.find("入院")["workflows"]})
        guide = nav.guide("admission")
        self.assertTrue(guide["steps"][3]["handoff"])
        self.assertNotIn(CREATE, json.dumps(guide))
        self.assertNotIn(CREATE, json.dumps(nav.describe(LIST)))
        self.assertEqual(nav.describe(DETAIL)["required"], ["query.admission_id"])
        self.assertEqual(nav.find(module_id="admission", limit=1)["next_offset"], 1)
        with self.assertRaises(Rejected):
            nav.operation(NAMES[CREATE])
        with self.assertRaises(Rejected):
            nav.guide("module:doctor")

    def test_each_curated_step_resolves_and_describes_a_next_check(self):
        nav = Navigator(frozenset(OPERATIONS))
        for key, guide in WORKFLOWS.items():
            for number, step in enumerate(guide["steps"], 1):
                context = nav.context(step["code"], key, number)
                self.assertEqual(context["current"]["check"], step["check"])
                if number == len(guide["steps"]):
                    self.assertEqual(context["after_check"], [])
                else:
                    self.assertEqual(context["after_check"][0]["step"], number + 1)
        self.assertEqual([s["step"] for s in nav.context(LIST, "admission")["after_check"]], [3, 4, 5])
        with self.assertRaisesRegex(Rejected, "step_required"):
            nav.context("GET /api/appointmentManagement/getList", "appointment")
        with self.assertRaisesRegex(Rejected, "workflow_mismatch"):
            nav.context(CREATE, "admission", 2)

    def test_host_limits_and_grants_are_intersected(self):
        with patch.dict(os.environ, {"HOIM_HIS_MODULES": "admission", "HOIM_HIS_OPERATIONS": f"{LIST},GET /metrics"}):
            self.assertEqual(host_operations(), {LIST})
        with patch.dict(os.environ, {"HOIM_HIS_OPERATIONS": ""}):
            with self.assertRaises(ValueError):
                host_operations()
        allowed = frozenset({LIST, CREATE, DETAIL, "GET /metrics"})
        grants = frozenset({LIST, "MCP " + LIST, CREATE, "MCP " + DETAIL, "MCP GET /metrics"})
        self.assertEqual(visible(allowed, grants), {LIST, "GET /metrics"})

    def test_patient_scoped_case_queries_require_explicit_scope_or_named_audit(self):
        for code in ("GET /api/ai/charge-reconciliation/cases", "GET /api/ai/coding-evidence/cases"):
            schema = input_schema(code)
            self.assertIn("query", schema["required"])
            for invalid in ({}, {"patient_id": 3}, {"admission_id": "A1"}, {"audit_only": False}):
                with self.assertRaises(Rejected):
                    validate(schema, {"query": invalid})
            validate(schema, {"query": {"patient_id": 3, "admission_id": "A1"}})
            validate(schema, {"query": {"audit_only": True}})
        with self.assertRaises(Rejected):
            validate(
                input_schema("GET /api/ai/charge-reconciliation/cases"),
                {"query": {"audit_only": True, "patient_id": 3}},
            )

    def test_satisfaction_queries_require_a_complete_date_range_and_cohort(self):
        schema = input_schema("GET /api/ai/satisfaction-sources/cases")
        dates = {"date_from": "2026-12-01", "date_to": "2026-12-29"}
        cohort = {**dates, "scope_kind": "explicit_doctor_cohort"}
        for invalid in (
            {},
            dates,
            cohort,
            {**cohort, "doctor_ids": []},
            {**cohort, "doctor_ids": [1, 1]},
            {**dates, "scope_kind": "hospital_reviews", "doctor_ids": [1]},
            {"audit_only": True, **dates},
        ):
            with self.assertRaises(Rejected):
                validate(schema, {"query": invalid})
        for valid in (
            {"audit_only": True},
            {**dates, "scope_kind": "hospital_reviews"},
            {**cohort, "doctor_ids": [1, 2]},
        ):
            validate(schema, {"query": valid})
