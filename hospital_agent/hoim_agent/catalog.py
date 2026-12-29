"""Compile fixed FastAPI contracts into closed, locally resolvable MCP inputs."""

import hashlib
import json
import os
import re
from functools import cache
from pathlib import Path

from .gateway import Rejected

_CATALOG = json.loads(Path(__file__).with_name("operations.json").read_text(encoding="utf-8"))
OPERATIONS = _CATALOG["operations"]
DEFINITIONS = _CATALOG["schemas"]
JSON = "application/json"
INLINE = {JSON, "text/plain", "text/event-stream"}
# Credentials are bound to the entire account operation, including its target.
PRIVATE_BODIES = frozenset(
    {
        "POST /api/login",
        "POST /api/register",
        "POST /api/user/create",
        "POST /api/user/resetPassword",
        "POST /api/doctorManagement/register",
    }
)
SELF_INFO = "POST /api/userInfo"
PROVIDERS = {"POST /api/ai/admin/providers", "PUT /api/ai/admin/providers/{provider_id}"}
CASE_QUERIES = frozenset(
    {
        "GET /api/ai/charge-reconciliation/cases",
        "GET /api/ai/coding-evidence/cases",
        "GET /api/ai/satisfaction-sources/cases",
    }
)
ATTACHMENT = r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$"


def module(code: str) -> str:
    return OPERATIONS[code]["module"].removesuffix(".py")


def download(code: str) -> bool:
    op = OPERATIONS[code]
    return op.get("response_attachment", False) or op["response_type"] not in INLINE


def needs_review(code: str) -> bool:
    return not code.startswith("GET ") or download(code)


def _name(code: str) -> str:
    parts = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", code.replace(" /api/", " /"))
    name = "his_" + re.sub("[^a-z0-9]+", "_", parts.lower()).strip("_")
    if len(name) > 64:
        name = name[:51] + "_" + hashlib.sha256(code.encode()).hexdigest()[:12]
    return name


NAMES = {code: _name(code) for code in OPERATIONS}
CODES = {name: code for code, name in NAMES.items()}
if len(CODES) != len(NAMES):
    raise RuntimeError("MCP tool names must be unique")


def _selection(key: str, valid: set[str]) -> set[str]:
    raw = os.environ.get(key)
    if raw is None:
        return valid
    selected = {value.strip() for value in raw.split(",")}
    if not selected <= valid:
        raise ValueError(key)
    return selected


def host_operations() -> frozenset[str]:
    modules = _selection("HOIM_HIS_MODULES", {module(code) for code in OPERATIONS})
    selected = _selection("HOIM_HIS_OPERATIONS", set(OPERATIONS))
    return frozenset(code for code in selected if module(code) in modules)


def visible(allowed: frozenset[str], grants: frozenset[str]) -> frozenset[str]:
    return frozenset(
        code for code in allowed if f"MCP {code}" in grants and (code in grants or OPERATIONS[code]["auth"] == "PUBLIC")
    )


def object_schema(properties: dict, required=()) -> dict:
    return {"type": "object", "properties": properties, "required": list(required), "additionalProperties": False}


def resolve(schema: dict) -> dict:
    if "$ref" in schema:
        return DEFINITIONS[schema["$ref"].split("/")[-1]]
    return schema


def attachments(code: str) -> set[str]:
    entry = OPERATIONS[code]
    if entry["media_type"] != "multipart/form-data":
        return set()
    return {
        name
        for name, field in resolve(entry["body"])["properties"].items()
        if field.get("contentMediaType") == "application/octet-stream"
    }


def _standalone(schema: dict) -> dict:
    """Bundle only reachable definitions. Never resolve references over the network."""
    definitions = {}

    def visit(node):
        if isinstance(node, str) and node.startswith("#/components/schemas/"):
            name = node.split("/")[-1]
            if name not in definitions:
                definitions[name] = {}
                definitions[name] = visit(DEFINITIONS[name])
            return f"#/$defs/{name}"
        if isinstance(node, list):
            return [visit(item) for item in node]
        if isinstance(node, dict):
            return {key: visit(val) for key, val in node.items()}
        return node

    result = visit(schema)
    if definitions:
        result["$defs"] = definitions
    return result


def _case_query(code: str, base: dict) -> dict:
    """Surface conditional scope requirements enforced inside the FastAPI handlers."""
    audit = {
        "type": "object",
        "properties": {"audit_only": {"const": True}},
        "required": ["audit_only"],
        "description": "仅超级管理员按审计目的查看目录",
    }
    if code == "GET /api/ai/satisfaction-sources/cases":
        description = "明确起止日期和评价范围。指定医生时按升序传入不重复的 doctor_ids。"
        scope = {
            "required": ["scope_kind", "date_from", "date_to"],
            "properties": {"date_from": {"type": "string"}, "date_to": {"type": "string"}},
            "oneOf": [
                {"properties": {"scope_kind": {"const": "hospital_reviews"}, "doctor_ids": {"maxItems": 0}}},
                {
                    "properties": {
                        "scope_kind": {"const": "explicit_doctor_cohort"},
                        "doctor_ids": {"minItems": 1, "maxItems": 256, "uniqueItems": True},
                    },
                    "required": ["doctor_ids"],
                },
            ],
        }
        audit["properties"].update({key: {"type": "null"} for key in ("scope_kind", "date_from", "date_to")})
        audit["properties"]["doctor_ids"] = {"maxItems": 0}
    else:
        description = "按同一患者和住院编号核对病例。"
        scope = {
            "required": ["patient_id", "admission_id"],
            "properties": {"patient_id": {"type": "integer"}, "admission_id": {"type": "string", "minLength": 1}},
        }
        if code == "GET /api/ai/charge-reconciliation/cases":
            audit["properties"].update({key: {"type": "null"} for key in ("patient_id", "admission_id")})
    return {**base, "description": description + " 超级管理员审计目录可显式指定 audit_only。", "anyOf": [audit, scope]}


@cache
def input_schema(code: str) -> dict:
    op = OPERATIONS[code]
    properties = {key: op[key] for key in ("path", "query") if op[key]["properties"]}
    required = [key for key in properties if properties[key]["required"]]
    if code in CASE_QUERIES:
        properties["query"] = _case_query(code, op["query"])
        required.append("query")
    if "Last-Event-ID" in op["headers"]["properties"]:
        properties["last_event_id"] = {"type": "string", "pattern": "^[a-fA-F0-9]{32}$"}
    if op["body"] and code not in PRIVATE_BODIES and code != SELF_INFO:
        body = resolve(op["body"]).copy()
        if "properties" in body:
            fields = body["properties"].copy()
            for key in attachments(code):
                fields[key] = {"type": "string", "pattern": ATTACHMENT, "description": "宿主提供的附件别名"}
            if code in PROVIDERS:
                fields.pop("api_key", None)
                fields["api_key_env"] = {
                    "type": "string",
                    "pattern": r"^(?:OPENAI_API_KEY|AI_(?:MODEL|PROVIDER_[A-Z0-9_]+)_API_KEY)?$",
                    "description": "仅填写后端凭据环境变量名。修改时沿用原引用，显式留空会清除引用。",
                }
                if code.startswith("PUT "):
                    body["required"] = [*body["required"], "api_key_env"]
                body["additionalProperties"] = False
            body["properties"] = fields
        properties["body"] = body
        if op["body_required"]:
            required.append("body")
    return _standalone(object_schema(properties, required))


class InvalidParameters(Rejected):
    """Explain contract failures without echoing field values or backend exception text."""

    def __init__(self, error):
        super().__init__("invalid_parameters")
        self.hint = {"rule": error.validator}
        location = [str(item) for item in error.absolute_path]
        if location and all(re.fullmatch(r"[A-Za-z0-9_]{1,80}", item) for item in location):
            self.hint["field"] = ".".join(location)
        if error.validator == "required":
            self.hint["missing"] = [name for name in error.validator_value if name not in error.instance]


def validate(schema: dict, values: dict) -> None:
    # Offline documentation generation also uses the catalog in the backend environment.
    from jsonschema import Draft202012Validator

    error = next(Draft202012Validator(schema).iter_errors(values), None)
    if error is not None:
        raise InvalidParameters(error)


def required_inputs(code: str) -> list[str]:
    schema = input_schema(code)
    required = []
    for key in schema["required"]:
        names = schema["properties"][key].get("required")
        required.extend([f"{key}.{name}" for name in names] if names else [key])
    return required
