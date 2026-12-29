"""Keep the packaged MCP operation catalog aligned with the hospital API."""

import json
import re

import pytest

from app.main import app
from app.routers import observability
from scripts.export_mcp_catalog import BACKEND, OUTPUT, PROBES, XLSX, build_catalog, render

ROWS = json.loads((BACKEND / "rbac_matrix.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def catalog():
    return build_catalog(app.openapi(), ROWS)


def test_packaged_contract_is_current(catalog):
    assert OUTPUT.read_text(encoding="utf-8") == render(catalog), "Run python scripts/export_mcp_catalog.py"


def test_catalog_contains_only_registered_business_routes_and_probes(catalog):
    operations = catalog["operations"]
    assert {f"{method} {route.path}" for route in observability.router.routes for method in route.methods} == PROBES
    assert len(operations) == len(ROWS)
    assert "GET /" not in operations
    for row in ROWS:
        key = f"{row['method']} {row['path']}"
        op = operations[key]
        for field in ("module", "function", "auth"):
            assert op[field] == row[field], key
        assert re.search(r"[\u4e00-\u9fff]", op["title"]), key
        assert re.search(r"[\u4e00-\u9fff]", op["module_label"]), key
        assert op["description"], key
        assert set(op["path"]["required"]) == set(re.findall(r"\{([^}]+)\}", row["path"])), key
        assert "accesstoken" not in op["headers"]["properties"]


def test_openapi_arguments_keep_names_types_and_required_fields(catalog):
    for path, methods in app.openapi()["paths"].items():
        if path == "/":
            continue
        for method, spec in methods.items():
            op = catalog["operations"][f"{method.upper()} {path}"]
            for param in spec.get("parameters", []):
                if param["name"].lower() == "accesstoken":
                    continue
                group = op["headers" if param["in"] == "header" else param["in"]]
                assert group["properties"][param["name"]] == param["schema"]
                assert (param["name"] in group["required"]) == param.get("required", False)
            request = spec.get("requestBody")
            if not request:
                assert op["body"] is op["media_type"] is None
                assert not op["body_required"]
                continue
            assert op["body_required"] == request.get("required", False)
            original = request["content"][op["media_type"]]["schema"]
            if not original.get("additionalProperties"):
                assert op["body"] == original


def _references(value):
    if isinstance(value, list):
        for item in value:
            yield from _references(item)
    elif isinstance(value, dict):
        if "$ref" in value:
            yield value["$ref"]
        for item in value.values():
            yield from _references(item)


def test_all_schema_references_resolve_locally(catalog):
    references = set(_references(catalog))
    assert references
    for ref in references:
        assert ref.startswith("#/components/schemas/")
        assert ref.removeprefix("#/components/schemas/") in catalog["schemas"], ref


def test_file_fields_and_special_response_formats(catalog):
    operations = catalog["operations"]
    uploads = {}
    for key, op in operations.items():
        if op["media_type"] != "multipart/form-data":
            continue
        schema = catalog["schemas"][op["body"]["$ref"].split("/")[-1]]
        files = {name for name, field in schema["properties"].items() if field.get("contentMediaType") == "application/octet-stream"}
        assert files <= set(schema["required"])
        uploads[key] = files
    assert uploads == {
        "POST /api/ai/audio-assets": {"file"},
        "POST /api/ai/ecg-assets": {"header", "signal"},
        "POST /api/ai/image-assets": {"image"},
        "POST /api/dataImportExport/import/{entity}": {"file"},
        "POST /api/upload/avatar": {"file"},
        "POST /api/upload/report": {"file"},
    }
    stream = operations["GET /api/events/stream"]
    assert stream["response_type"] == "text/event-stream"
    assert list(stream["headers"]["properties"]) == ["Last-Event-ID"]
    assert operations["GET /metrics"]["response_type"] == "text/plain"
    assert operations["GET /api/invoice/pdf/{invoice_id}"]["response_type"] == "application/pdf"
    assert operations["GET /api/dataImportExport/export/{entity}"]["response_type"] == XLSX
    assert operations["GET /api/ai/image-assets/{asset_id}/content"]["response_type"] == "application/dicom"
    assert operations["POST /api/research/export"]["response_type"] == "text/csv"
    assert operations["POST /api/research/export/package"]["response_type"] == "application/zip"


def test_downloads_are_distinct_from_inline_json_events_and_metrics(catalog):
    downloads = {key: op["response_type"] for key, op in catalog["operations"].items() if op["response_attachment"]}
    assert downloads == {
        "GET /api/ai/audio-assets/{asset_id}/content": "audio/*",
        "GET /api/ai/ecg-assets/{asset_id}/content": "application/octet-stream",
        "GET /api/ai/image-assets/{asset_id}/content": "application/dicom",
        "GET /api/ai/image-assets/{asset_id}/pixels": "application/octet-stream",
        "GET /api/backup/download/{filename}": "application/octet-stream",
        "GET /api/dataImportExport/export/{entity}": XLSX,
        "GET /api/dataImportExport/template/{entity}": XLSX,
        "GET /api/insuranceCatalog/template": XLSX,
        "GET /api/invoice/pdf/{invoice_id}": "application/pdf",
        "GET /api/uploads/avatars/{filename}": "image/*",
        "GET /api/uploads/reports/{filename}": "application/octet-stream",
        "POST /api/ai/deidentification/releases/{release_id}/download": "application/json",
        "POST /api/research/export": "text/csv",
        "POST /api/research/export/package": "application/zip",
    }


def test_legacy_dict_hints_and_runtime_validated_models(catalog):
    operations = catalog["operations"]
    reset = operations["POST /api/user/resetPassword"]["body"]
    assert set(reset["required"]) == {"user_id", "new_password"}
    assert reset["properties"]["new_password"]["writeOnly"] is True
    assert "default" not in reset["properties"]["new_password"]
    faq = operations["PUT /api/navigation/faq/update"]["body"]
    assert faq["additionalProperties"] is True
    assert {"faq_id", "question", "answer"} <= faq["properties"].keys()
    assert "max_daily_dose" in operations["POST /api/rxReviewRule/update"]["body"]["properties"]
    assert "不可删除" in operations["POST /api/nursingRecord/delete"]["description"]
    assert operations["POST /api/ai/charge-reconciliation/cases"]["body"]["$ref"].endswith("/CaseCreate")
    assert catalog["schemas"]["CaseCreate"]["properties"]["request"]["$ref"].endswith("/CaptureRequest")
    assert "detail" in catalog["schemas"]["ManualScoreRequest"]["required"]


def test_route_drift_and_duplicate_entries_are_rejected():
    spec = app.openapi()
    with pytest.raises(ValueError, match="Duplicate"):
        build_catalog(spec, [*ROWS, ROWS[0]])
    with pytest.raises(ValueError, match="Route drift"):
        build_catalog(spec, ROWS[1:])
    with pytest.raises(ValueError, match="Route drift"):
        build_catalog(spec, [*ROWS, {**ROWS[0], "path": "/api/not-mounted"}])
