"""One optional summary for a host-selected encounter, with no clinical writes."""

import asyncio
import re

from pydantic import Field

from .gateway import IDENTIFIER, Gateway, Rejected
from .worklists import Arguments


class Encounter(Arguments):
    patient_id: int = Field(gt=0)
    encounter_ref: str = Field(pattern=IDENTIFIER)


class Receipt(Encounter):
    run_id: str = Field(pattern=IDENTIFIER)


REQUIRED = {
    "AI patient_summary",
    "GET /api/ai/features",
    "GET /api/ai/encounters",
    "GET /api/ai/runs/{run_id}",
}
SUBMIT = REQUIRED | {"MCP read_summary", "POST /api/ai/runs"}


async def validate_encounter(api: Gateway, args: Encounter) -> None:
    if (args.patient_id, args.encounter_ref) != api.settings.encounter:
        raise Rejected("scope_mismatch")
    features = (await api.request("/ai/features"))["data"]
    if not any(
        feature.get("key") == "patient_summary"
        and feature.get("enabled") is True
        and feature.get("provider_configured") is True
        and feature.get("validation_status") == "validated"
        for feature in features
    ):
        raise Rejected("feature_unavailable")
    params = {"feature_key": "patient_summary", "patient_id": args.patient_id}
    options = (await api.request("/ai/encounters", params=params))["data"]
    if not any(row.get("encounter_ref") == args.encounter_ref for row in options):
        raise Rejected("scope_mismatch")


def receipt(data: dict, args: Encounter) -> dict:
    run_id = data.get("run_id")
    if (
        not isinstance(run_id, str)
        or not re.fullmatch(IDENTIFIER, run_id)
        or data.get("patient_id") != args.patient_id
        or data.get("encounter_ref") != args.encounter_ref
        or data.get("feature_key") != "patient_summary"
        or data.get("preview") not in (0, False)
        or data.get("status") not in {"queued", "running", "succeeded", "failed", "cancelled"}
    ):
        raise Rejected("scope_mismatch")
    return {"run_id": run_id, "status": data["status"], "requires_human_review": True}


class Summary:
    def __init__(self):
        self.run_id: str | None = None
        self._attempted = False
        self._lock = asyncio.Lock()

    async def propose(self, api: Gateway, args: Encounter) -> dict:
        async with self._lock:
            await validate_encounter(api, args)
            if self._attempted:
                raise Rejected("submission_already_attempted")
            self._attempted = True
            draft = {"feature_key": "patient_summary", "input": {}, "preview": False, **args.model_dump()}
            result = receipt((await api.request("/ai/runs", draft=draft))["data"], args)
            self.run_id = result["run_id"]
            return result

    async def read(self, api: Gateway, args: Receipt) -> dict:
        if self.run_id != args.run_id:
            raise Rejected("scope_mismatch")
        await validate_encounter(api, args)
        data = (await api.request("/ai/runs/" + args.run_id))["data"]
        output = receipt(data, args)
        if output["run_id"] != args.run_id:
            raise Rejected("scope_mismatch")
        if output["status"] == "succeeded":
            report = data["result"]
            if not isinstance(report.get("summary"), str) or not 1 <= len(report["summary"]) <= 4000:
                raise Rejected("unexpected_response")
            output["summary"] = report["summary"]
            for key in ("warnings", "missing_data"):
                values = report[key]
                if not isinstance(values, list) or not all(isinstance(value, str) for value in values):
                    raise Rejected("unexpected_response")
                if sum(map(len, values)) > 5000:
                    raise Rejected("response_too_large")
                output[key] = values
        return output
