"""Export FastAPI request contracts and RBAC labels for the standalone MCP server."""

import argparse
import ast
import json
import os
import secrets
import sys
from functools import cache
from pathlib import Path

from pydantic.json_schema import models_json_schema

BACKEND = Path(__file__).resolve().parents[1]
OUTPUT = BACKEND.parent / "hospital_agent" / "hoim_agent" / "operations.json"
sys.path.insert(0, str(BACKEND))

from app.access_labels import MODULE_LABELS, permission_label
from app.medication_data import DoseRuleFields

# The observability router deliberately opts out of public OpenAPI.
PROBES = {"GET /health/live", "GET /health/ready", "GET /metrics"}

DESCRIPTIONS = {
    "GET /api/ai/ecg-assets/{asset_id}/content": "下载心电文件，part 选 pair 获取 ZIP 包，选 header 或 signal 获取单个文件。",
    "GET /api/uploads/reports/{filename}": "下载上传的 PDF、图片或 DICOM 报告附件。",
    "POST /api/nursingRecord/delete": "护理文书不可删除，请通过更正记录补录",
    "POST /api/temperatureRecord/delete": "体温单记录不可删除，请通过更正记录补录",
}

# Handlers returning Response/FileResponse/StreamingResponse directly still report
# application/json in FastAPI's generated OpenAPI document.
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
# The MCP host stores files as artifacts even when HTTP serves them inline
# (avatars, pixel data) or their format is JSON (deidentification releases).
FILE_RESPONSES = {
    "POST /api/ai/deidentification/releases/{release_id}/download": "application/json",
    "GET /api/invoice/pdf/{invoice_id}": "application/pdf",
    "GET /api/ai/audio-assets/{asset_id}/content": "audio/*",
    "GET /api/ai/ecg-assets/{asset_id}/content": "application/octet-stream",
    "GET /api/ai/image-assets/{asset_id}/pixels": "application/octet-stream",
    "GET /api/ai/image-assets/{asset_id}/content": "application/dicom",
    "GET /api/backup/download/{filename}": "application/octet-stream",
    "GET /api/uploads/avatars/{filename}": "image/*",
    "GET /api/uploads/reports/{filename}": "application/octet-stream",
    "GET /api/dataImportExport/template/{entity}": XLSX,
    "GET /api/dataImportExport/export/{entity}": XLSX,
    "GET /api/insuranceCatalog/template": XLSX,
    "POST /api/research/export": "text/csv",
    "POST /api/research/export/package": "application/zip",
}
RESPONSE_TYPES = {
    **FILE_RESPONSES,
    "GET /metrics": "text/plain",
    "GET /api/events/stream": "text/event-stream",
}

# These handlers validate dicts inline, so their required fields are absent
# from OpenAPI. Never include a sample credential or infer a default password.
USER_ID = {"type": "integer"}
ACCOUNT_FIELDS = {
    "POST /api/user/resetPassword": {
        "user_id": USER_ID,
        "new_password": {"type": "string", "format": "password", "writeOnly": True},
    },
    "POST /api/user/updateRole": {"user_id": USER_ID, "user_role": {"type": "string"}},
    "POST /api/user/delete": {"user_id": USER_ID},
}


@cache
def _inline_models() -> dict:
    """Late import keeps database settings isolated until the CLI sets up SQLite."""
    from app.ai.charge_reconciliation_contract import CaptureRequest, CaseCreate, SourceReview, SourceRevoke
    from app.clinical_scores import ManualScoreRequest

    # These handlers validate raw JSON dicts with Pydantic after FastAPI dispatch.
    return {
        "POST /api/ai/charge-reconciliation/cases/preview": CaptureRequest,
        "POST /api/ai/charge-reconciliation/cases": CaseCreate,
        "POST /api/ai/charge-reconciliation/cases/{identifier}/review": SourceReview,
        "POST /api/ai/charge-reconciliation/cases/{identifier}/revoke": SourceRevoke,
        "POST /api/icuScore/create": ManualScoreRequest,
    }


@cache
def _handlers(module: str) -> dict:
    source = (BACKEND / "app" / "routers" / module).read_text(encoding="utf-8")
    return {node.name: node for node in ast.parse(source).body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))}


def _field_names(handler):
    """Suggest literal keys read by legacy req: dict handlers, keeping the dict open."""
    for node in ast.walk(handler):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.args:
            if node.func.attr not in {"get", "pop"}:
                continue
            obj, key = node.func.value, node.args[0]
        elif isinstance(node, ast.Subscript) and isinstance(node.ctx, ast.Load):
            obj, key = node.value, node.slice
        elif isinstance(node, ast.Compare) and isinstance(node.ops[0], (ast.In, ast.NotIn)):
            obj, key = node.comparators[0], node.left
        else:
            continue
        if not isinstance(obj, ast.Name) or obj.id != "req":
            continue
        if isinstance(key, ast.Constant) and isinstance(key.value, str):
            yield key.value
        elif isinstance(key, ast.Name):
            # Some partial updates iterate over a tuple of editable column names.
            for loop in ast.walk(handler):
                if not isinstance(loop, ast.For) or not isinstance(loop.target, ast.Name) or loop.target.id != key.id:
                    continue
                if isinstance(loop.iter, (ast.Tuple, ast.List)) and node in ast.walk(loop):
                    yield from (item.value for item in loop.iter.elts if isinstance(item, ast.Constant) and isinstance(item.value, str))


def _body_schema(key: str, row: dict, schema: dict) -> dict:
    if schema.get("type") != "object" or "properties" in schema:
        return schema
    if model := _inline_models().get(key):
        return {"$ref": f"#/components/schemas/{model.__name__}"}
    if key in ACCOUNT_FIELDS:
        fields = ACCOUNT_FIELDS[key]
        return {**schema, "properties": fields, "required": list(fields)}
    handler = _handlers(row["module"])[row["function"]]
    fields = {name: {} for name in _field_names(handler)}
    if key in {"POST /api/rxReviewRule/create", "POST /api/rxReviewRule/update"}:
        fields.update(DoseRuleFields.model_json_schema()["properties"])
    return {**schema, "properties": fields}


def _parameters(operation: dict, location: str) -> dict:
    properties = {}
    required = []
    for parameter in operation.get("parameters", []):
        name = parameter["name"]
        if parameter["in"] != location or (location == "header" and name.lower() == "accesstoken"):
            continue
        properties[name] = parameter["schema"]
        if parameter.get("required"):
            required.append(name)
    return {"type": "object", "properties": properties, "required": required, "additionalProperties": False}


def _operation(key: str, row: dict, spec: dict) -> dict:
    module = row["module"].removesuffix(".py")
    label = permission_label(module, row["method"], row["path"], row["function"])
    description = " ".join(spec.get("description", "").split())[:200]
    request = spec.get("requestBody", {})
    media_type = body = None
    if request:
        (media_type,) = request["content"]
        body = _body_schema(key, row, request["content"][media_type]["schema"])
    response = spec.get("responses", {}).get("200", {}).get("content", {})
    return {
        "module": row["module"],
        "module_label": MODULE_LABELS[module],
        "function": row["function"],
        "title": label,
        "description": DESCRIPTIONS.get(key, description or label),
        "auth": row["auth"],
        "path": _parameters(spec, "path"),
        "query": _parameters(spec, "query"),
        "headers": _parameters(spec, "header"),
        "body": body,
        "body_required": bool(request.get("required")),
        "media_type": media_type,
        "response_type": RESPONSE_TYPES.get(key, next(iter(response), "application/json")),
        "response_attachment": key in FILE_RESPONSES,
        "response_schema": response.get("application/json", {}).get("schema", {}),
    }


def build_catalog(openapi: dict, rows: list[dict]) -> dict:
    matrix = {f"{row['method']} {row['path']}": row for row in rows}
    if len(matrix) != len(rows):
        raise ValueError("Duplicate method and path in rbac_matrix.json")
    specs = {f"{method.upper()} {path}": operation for path, methods in openapi["paths"].items() for method, operation in methods.items() if (method, path) != ("get", "/")}
    missing = matrix.keys() - specs.keys() - PROBES
    extra = specs.keys() - matrix.keys()
    stale = (PROBES | RESPONSE_TYPES.keys() | ACCOUNT_FIELDS.keys() | _inline_models().keys() | DESCRIPTIONS.keys()) - matrix.keys()
    if missing or extra or stale:
        raise ValueError(f"Route drift: missing={sorted(missing)}, extra={sorted(extra)}, stale={sorted(stale)}")
    schemas = openapi["components"]["schemas"]
    _, extra_models = models_json_schema(
        [(model, "validation") for model in _inline_models().values()],
        ref_template="#/components/schemas/{model}",
    )
    conflicts = schemas.keys() & extra_models["$defs"].keys()
    if conflicts:
        raise ValueError(f"Inline model names clash with OpenAPI: {sorted(conflicts)}")
    return {
        "operations": {key: _operation(key, row, specs.get(key, {})) for key, row in matrix.items()},
        "schemas": schemas | extra_models["$defs"],
    }


def render(catalog: dict) -> str:
    return json.dumps(catalog, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if the committed contract is stale")
    args = parser.parse_args()
    os.environ.update(ENVIRONMENT="development", DATABASE_URL="sqlite:///:memory:", SECRET_KEY=secrets.token_urlsafe(32))
    from app.main import app

    rows = json.loads((BACKEND / "rbac_matrix.json").read_text(encoding="utf-8"))
    catalog = build_catalog(app.openapi(), rows)
    content = render(catalog)
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != content:
            raise SystemExit("MCP catalog is stale. Run python scripts/export_mcp_catalog.py")
    else:
        OUTPUT.write_text(content, encoding="utf-8")
    print(f"{len(catalog['operations'])} operations, {len(catalog['schemas'])} schemas: {OUTPUT}")


if __name__ == "__main__":
    main()
