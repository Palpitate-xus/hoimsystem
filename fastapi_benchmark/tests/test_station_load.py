"""The load runner must reject bad data and never inherit deployed service targets."""

import asyncio
import sys
from copy import deepcopy
from pathlib import Path

import httpx
import pytest
from sqlalchemy.engine import make_url

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import station_cases as cases
import station_load as load
import station_runtime as runtime


def test_environment_is_private_and_fresh(tmp_path, monkeypatch):
    for key in (
        "DATABASE_URL",
        "BENCHMARK_DATABASE_URL",
        "REDIS_URL",
        "PACS_OUTBOUND_URL",
        "SECRET_KEY",
        "PGHOST",
        "PGDATABASE",
        "HTTP_PROXY",
        "HTTPS_PROXY",
    ):
        monkeypatch.setenv(key, "external")
    env = runtime.environment(tmp_path)
    assert "external" not in env.values()
    assert env["SCHEDULER_ENABLED"] == "false"
    assert env["REDIS_URL"] == ""
    assert runtime.environment(tmp_path)["SECRET_KEY"] != env["SECRET_KEY"]
    assert Path(env["TRANSPORT_RSA_KEY_FILE"]).parent == tmp_path
    url = make_url(env["DATABASE_URL"])
    assert url.database == "hoimsystem_benchmark"
    assert url.host is None
    assert url.query["host"] == str(tmp_path)


def test_isolation_rejects_truncated_socket_name(tmp_path):
    with pytest.raises(ValueError, match="socket"), runtime.cluster(tmp_path, tmp_path / ("x" * 110), {}):
        pytest.fail("unexpected cluster")


def test_fair_mix_and_separate_authorization_checks():
    mix = cases.workload()
    guards = cases.access_checks()
    assert len({c.name for c in mix + guards}) == len(mix) + len(guards)
    assert all(case.status == 200 and case.expected for case in mix)
    assert {key: sum(c.name.startswith(key) for c in mix) for key in "OWNLPI"} == dict.fromkeys("OWNLPI", 3)
    assert {c.status for c in guards} == {401, 403, 200}


def test_nearest_rank_errors_and_elapsed_throughput():
    samples = [load.Sample("N1", i, "payload" if i <= 4 else None, 0) for i in range(1, 101)]
    row = load.summary(samples[::-1], 2)
    assert (row["p50"], row["p95"], row["p99"]) == (50, 95, 99)
    assert row["success_qps"] == 48
    assert row["errors"] == {"N1:payload": 4}
    assert row["failed"] == row["error_pct"] == 4
    assert load.summary([], 1)["p99"] is None


def reply(case, data, **overrides):
    payload = {"code": 200, "total": case.total, "data": data, **overrides}
    return cases.check(case, httpx.Response(200, json=payload))


def test_response_validation_is_not_limited_to_status_codes():
    sample = cases.workload()[0]
    assert reply(sample, sample.expected) is None
    assert reply(sample, sample.expected, total=17) == "total"
    assert reply(sample, sample.expected, code=403) == "business"
    assert reply(sample, sample.expected[::-1]) == "payload"
    assert reply(sample, []) == "payload"
    assert cases.check(sample, httpx.Response(200, text="invalid")) == "non_json"
    assert cases.check(sample, httpx.Response(500)) == "http_500"
    guard = cases.access_checks()[0]
    assert cases.check(guard, httpx.Response(401, json={"data": sample.expected})) == "disclosed_data"


def test_wrong_patient_nurse_and_imaging_report_fail_validation():
    mix = {c.name: c for c in cases.workload()}
    stay = mix["N1"]
    data = deepcopy(stay.expected)
    data[0]["patient_identity"] = "sensitive"
    assert reply(stay, data) == "unexpected_identity"
    for name, field, wrong in [("W3", "patient_id", True), ("N2", "nurse_name", "other"), ("I1", "report", {})]:
        rows = deepcopy(mix[name].expected)
        rows[0][field] = wrong
        assert reply(mix[name], rows) == "payload"


def test_pharmacy_verifies_both_drugs_without_assuming_line_order():
    case = next(c for c in cases.workload() if c.name == "P3")
    row = deepcopy(case.expected)
    row[0]["phas"] = [{"name": f"模拟品种{i:02}", "number": 1, "pharmaceutical_id": i} for i in [3, 1]]
    assert reply(case, row) is None
    row[0]["phas"][1]["number"] = 2
    assert reply(case, row) == "dispense_lines"


def test_timeout_is_counted_once_and_not_retried():
    calls = []

    def timeout(request):
        calls.append(request)
        raise httpx.ReadTimeout("synthetic timeout")

    async def run():
        async with httpx.AsyncClient(base_url="http://127.0.0.1", transport=httpx.MockTransport(timeout)) as client:
            return await load.execute(client, {"doctor": "session"}, cases.workload()[0])

    sample = asyncio.run(run())
    assert sample.error == "ReadTimeout"
    assert len(calls) == 1
    assert calls[0].headers["accesstoken"] == "session"
