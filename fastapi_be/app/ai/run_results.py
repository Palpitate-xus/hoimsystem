"""Assemble authorized run details from the stored payload and its bounded result references."""

import json
from dataclasses import dataclass
from types import ModuleType

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai import (
    bed_context,
    bed_storage,
    coding_evidence_context,
    coding_evidence_storage,
    inventory_context,
    inventory_storage,
    roster_context,
    roster_storage,
    sofa_context,
    sofa_storage,
    supply_context,
    supply_storage,
    surgery_context,
    surgery_storage,
)
from app.ai.adr_sources import ADR_SOURCE_FEATURES
from app.ai.models import AIRun
from app.ai.observation_windows import RISK_FEATURES
from app.ai.pathway_sources import PATHWAY_SOURCE_FEATURES


@dataclass(frozen=True)
class ResultBinding:
    domain: str
    context: ModuleType
    storage: ModuleType
    fields: tuple[str, ...]
    session_error: str
    reference_error: str

    def matches(self, context: dict) -> bool:
        key = f"{self.domain}_binding"
        # A present but empty coding marker must still be checked.
        return key in context if self.domain == "coding" else bool(context.get(key))


RESULT_BINDINGS = {
    68: ResultBinding(
        "coding",
        coding_evidence_context,
        coding_evidence_storage,
        ("coding_source", "coding_case", "coding_binding"),
        "完整编码证据任务须在授权数据库会话内展开",
        "完整编码草稿引用不能由其他模式读取",
    ),
    67: ResultBinding(
        "inventory",
        inventory_context,
        inventory_storage,
        ("inventory_source", "inventory_scenario", "inventory_binding"),
        "完整库存比较任务须在授权数据库会话内展开",
        "完整库存结果引用不能由其他模式读取",
    ),
    66: ResultBinding(
        "supply",
        supply_context,
        supply_storage,
        ("supply_source", "supply_series", "supply_binding"),
        "完整物资预测任务须在授权数据库会话内展开",
        "完整物资预测结果引用不能由其他模式读取",
    ),
    65: ResultBinding(
        "surgery",
        surgery_context,
        surgery_storage,
        ("surgery_source", "surgery_scenario", "surgery_binding"),
        "完整手术任务须在授权数据库会话内展开",
        "完整手术结果引用不能由其他模式读取",
    ),
    63: ResultBinding(
        "roster",
        roster_context,
        roster_storage,
        ("roster_source", "roster_plan"),
        "完整排班任务须在授权数据库会话内展开",
        "完整排班结果引用不能由其他模式读取",
    ),
    64: ResultBinding(
        "bed",
        bed_context,
        bed_storage,
        ("bed_source", "bed_series", "bed_binding"),
        "完整床位任务须在授权数据库会话内展开",
        "完整床位结果引用不能由其他模式读取",
    ),
    42: ResultBinding(
        "sofa",
        sofa_context,
        sofa_storage,
        ("sofa_source", "sofa_assessment"),
        "完整SOFA任务须在授权数据库会话内展开",
        "SOFA完整结果引用不能由其他任务模式读取",
    ),
}


def _expand_bound_results(db: Session | None, run: AIRun, context: dict) -> dict:
    result = json.loads(run.result_json)
    data = {}
    for binding in RESULT_BINDINGS.values():
        domain = binding.domain
        referenced = result.get("schema_version") == f"{domain}_result_ref_v1"
        if not binding.matches(context):
            if referenced:
                raise HTTPException(409, binding.reference_error)
            continue
        if db is None:
            raise HTTPException(409, binding.session_error)
        expanded = binding.context.expand_context(db, context)
        if run.status == "succeeded" or referenced:
            result = binding.storage.expand_result(db, run)
        keys = binding.fields
        if domain == "sofa" and context["sofa_binding"]["kind"] != "daily":
            domain = "sofa_change"
            keys = ("sofa_change_source", "sofa_change_assessment")
        data[f"{domain}_findings"] = {key: expanded[key] for key in keys}
    data["result"] = result
    return data


def result_fields(db: Session | None, run: AIRun, number: int, payload: dict) -> dict:
    """Expose only the fields selected for this feature, never the full task payload."""
    context = payload.get("context", {})
    data = _expand_bound_results(db, run, context)
    if number in RISK_FEATURES:
        data["observation_findings"] = context.get("observation_window")
    for feature, domain in ((41, "news2"), (43, "aki"), (42, "qsofa")):
        if number == feature and context.get(f"{domain}_source"):
            data[f"{domain}_findings"] = {key: context[key] for key in (f"{domain}_source", f"{domain}_assessment")}
    if number == 47 and context.get("support_source"):
        data["support_findings"] = {key: context[key] for key in ("support_source", "support_source_provenance", "support_public_hash")}
    data["evidence"] = json.loads(run.evidence_json)
    tools = payload.get("tools", {})
    data["tool_findings"] = {
        key: tools[key] for key in ("icd_candidates", "perioperative_timing", "prescription_review", "billing_reconciliation", "appointment_candidates", "hospital_navigation") if key in tools
    }
    if number == 77:
        data["incident_findings"] = {
            key: context[key] for key in ("scope_note", "snapshot_time", "missing_data", "truncated_sources", "incident_source_scope", "incident_record", "incident_rca_records") if key in context
        }
    if number in {1, 5, 7, 9}:
        data["consultation_findings"] = context.get("consultation_sources")
    if number in ADR_SOURCE_FEATURES:
        data["adr_findings"] = context.get("adr_sources")
    if number in PATHWAY_SOURCE_FEATURES:
        data["pathway_findings"] = context.get("pathway_sources")
    if context.get("nursing_source_review"):
        data["nursing_findings"] = context["nursing_source_review"]
    if number == 21:
        data["audio_findings"] = {key: context[key] for key in ("scope", "scope_note", "audio_source", "missing_data") if key in context}
    if number == 36:
        data["image_findings"] = {key: context[key] for key in ("scope", "scope_note", "image_source", "missing_data") if key in context}
    if number == 37:
        data["ecg_findings"] = {key: context[key] for key in ("scope", "scope_note", "ecg_source", "missing_data") if key in context}
    if number == 62:
        data["forecast_findings"] = {key: context[key] for key in ("scope", "scope_note", "forecast_source", "series_revision", "missing_data") if key in context}
    if number in {61, 62, 63, 64, 65, 66, 67, 70}:
        keys = (
            "scope",
            "source_domain",
            "department_ids",
            "department_names",
            "since",
            "until",
            "snapshot_time",
            "missing_data",
            "truncated_sources",
            "scope_note",
            "saved_daily_metrics",
            "recorded_registrations",
            "recorded_hourly_registrations",
            "recorded_schedules",
            "recorded_schedule_changes",
            "recorded_admissions",
            "recorded_discharges",
            "current_active_admissions",
            "ward_capacity",
            "supply_inventory",
            "surgical_applications",
            "surgical_schedules",
            "surgical_recorded_overlaps",
            "surgical_completed_intervals",
            "feedback_rating_summary",
            "feedback_rating_series",
            "reviewed_feedback_excerpts",
        )
        data["operational_findings"] = {key: context[key] for key in keys if key in context}
    return data
