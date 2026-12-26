"""Keep performance reports comparable, including failures and concurrent audit writes."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from benchmark_client import check_audit, metrics


class BenchmarkTests(unittest.TestCase):
    def test_nearest_rank_includes_failures_but_throughput_excludes_them(self):
        result = metrics("fixture", 2, [i / 1000 for i in range(100, 0, -1)], failures=3)
        self.assertEqual([result[key] for key in ("p50_ms", "p95_ms", "p99_ms")], [50, 95, 99])
        self.assertEqual((result["passed_pct"], result["passed_per_s"]), (97, 48.5))
        cold = metrics("cold", 6, [0.5, 0.3, 0.4, 0.1, 0.2], failures=0)
        self.assertEqual((cold["p50_ms"], cold["p95_ms"], cold["p99_ms"]), (300, 500, 500))

    def test_audit_requires_unique_complete_pairs_and_expected_denials(self):
        tools = ["tools/list"] * 4 + ["list_admissions"] * 6 + ["list_inpatient_orders", "list_pharmacy_queue"]
        starts = [dict(at="test", request_id=str(i), tool=tool, outcome="started") for i, tool in enumerate(tools)]
        ends = [dict(event, outcome="ok") for event in starts]
        ends[-1]["outcome"] = "access_denied"

        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "bench.jsonl"

            def check(events):
                path.write_text("".join(json.dumps(event) + "\n" for event in events))
                with patch.dict(os.environ, HOIM_AUDIT_FILE=str(path)):
                    return check_audit(cold_starts=1, sessions=2, samples=1)

            self.assertTrue(check(starts + ends[::-1]))
            self.assertFalse(check(starts + ends[:-1]))
            self.assertFalse(check(starts + starts + ends))
            self.assertFalse(check(starts + ends[:-1] + [dict(ends[-1], outcome="ok")]))
            self.assertFalse(check(starts + ends[:-1] + [dict(ends[-1], patient_id=1)]))
            self.assertFalse(check([starts[0], ends[0], starts[0], ends[0]] + starts[2:] + ends[2:]))
