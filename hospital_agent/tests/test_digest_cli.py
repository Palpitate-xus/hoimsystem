"""Command line defaults, rate limits and failure output."""

import io
import json
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest.mock import patch

from hoim_agent import digest


class CLITests(unittest.TestCase):
    def run_cli(self, *args):
        out, err = io.StringIO(), io.StringIO()
        with patch.object(sys, "argv", ["digest", *args]), redirect_stdout(out), redirect_stderr(err):
            try:
                code = digest.main()
            except SystemExit as exc:
                code = exc.code
        return code, out.getvalue(), err.getvalue()

    def test_single_run_unchanged(self):
        with patch.object(digest, "collect", return_value={"sections": []}) as collect:
            code, out, err = self.run_cli()
            self.assertEqual((code, json.loads(out), err), (0, {"sections": []}, ""))
            collect.assert_awaited_once_with(5, 2)
            self.run_cli("--limit", "3", "--admissions", "0")
            collect.assert_awaited_with(3, 0)

    def test_watch_bounds_and_single_run_flags(self):
        with patch.object(digest, "watch") as watch:
            for args in [("0",), ("29",), ("86401",), ("1.5",), ("60", "--admissions", "1"), ("60", "--limit", "2")]:
                code, out, err = self.run_cli("--watch", *args)
                self.assertEqual((code, out), (2, ""))
                self.assertIn("--watch", err)
            watch.assert_not_called()
            for seconds in (30, 86400):
                self.assertEqual(self.run_cli("--watch", str(seconds)), (0, "", ""))
                watch.assert_awaited_with(seconds)

    def test_failure_exits_and_never_prints_partial_data(self):
        with patch.object(digest, "watch", side_effect=RuntimeError("sensitive")):
            code, out, err = self.run_cli("--watch", "60")
            self.assertEqual((code, out), (1, ""))
            self.assertNotIn("sensitive", err)
            self.assertTrue(err)
