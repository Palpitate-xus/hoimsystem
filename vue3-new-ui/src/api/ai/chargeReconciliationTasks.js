import request from "@/utils/request";
import { supportCanonical as canonical, supportId as uuid } from "@/api/inpatientSupport";
import {
  chargeScopeValid,
  chargeCaseReferencesValid,
  getChargeReconciliationCase,
  verifyChargeReconciliationCase,
} from "./chargeReconciliationSources";
import {
  verifyChargeContext,
  verifyChargeRun,
  verifyChargeQueuedReceipt,
} from "./chargeReconciliationResults";
import { scalarJsonValue } from "./nativeOriginalJson";
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => canonical(a) === canonical(b),
  own = (v, k) => Object.hasOwn(v, k),
  encoder = new TextEncoder(),
  hash = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v),
  positive = (v) => Number.isSafeInteger(v) && v > 0 && v <= 2147483647;
export function chargeTaskInputValid(input, { allowEmpty = false } = {}) {
  try {
    return (
      object(input) &&
      scalarJsonValue(input) &&
      Object.keys(input).every((k) => ["charge_case_id", "question"].includes(k)) &&
      (!own(input, "charge_case_id") ? allowEmpty : uuid(input.charge_case_id)) &&
      (!own(input, "question") ||
        input.question === null ||
        (typeof input.question === "string" &&
          Array.from(input.question).length <= 2000 &&
          encoder.encode(input.question).length <= 8000))
    );
  } catch {
    return false;
  }
}
const id = (v) => {
    if (!uuid(v)) throw new Error("完整账目任务标识无效");
    return v;
  },
  scope = (v) => {
    if (!chargeScopeValid(v)) throw new Error("须明确真实患者及本次住院");
    return v;
  },
  json = (v) => ({ data: JSON.stringify(v), headers: { "Content-Type": "application/json" } });
export function previewChargeTask(patientScope, input) {
  scope(patientScope);
  if (!chargeTaskInputValid(input)) throw new Error("仅接受规范完整账目引用与明确问题");
  return request({
    url: "/ai/context",
    method: "post",
    ...json({
      feature_key: "charge_reconciliation",
      patient_id: patientScope.patient_id,
      encounter_ref: patientScope.admission_id,
      source_refs: { charge_case_id: input.charge_case_id },
    }),
    retry: 0,
  });
}
export function createChargeTask(patientScope, input, preview) {
  scope(patientScope);
  if (!chargeTaskInputValid(input) || typeof preview !== "boolean")
    throw new Error("完整账目引用或明确试运行标志无效");
  return request({
    url: "/ai/runs",
    method: "post",
    ...json({
      feature_key: "charge_reconciliation",
      patient_id: patientScope.patient_id,
      encounter_ref: patientScope.admission_id,
      input,
      preview,
    }),
    retry: 0,
  });
}
export const getChargeTask = (runId) =>
  request({ url: `/ai/runs/${id(runId)}`, method: "get", retry: 0 });
export function getChargeTaskHistory(patientScope, caseId = null) {
  scope(patientScope);
  if (caseId !== null && !uuid(caseId)) throw new Error("历史账目范围无效");
  return request({
    url: "/ai/runs",
    method: "get",
    params: {
      feature_key: "charge_reconciliation",
      patient_id: patientScope.patient_id,
      encounter_ref: patientScope.admission_id,
      charge_native_only: true,
      ...(caseId === null ? {} : { charge_case_id: caseId }),
      limit: 30,
    },
    retry: 0,
  });
}
export const cancelChargeTask = (runId) =>
  request({ url: `/ai/runs/${id(runId)}/cancel`, method: "post", retry: 0 });
export function feedbackChargeTask(runId, outcome, comment) {
  if (
    !["accepted", "rejected", "modified"].includes(outcome) ||
    typeof comment !== "string" ||
    !scalarJsonValue(comment) ||
    Array.from(comment).length > 2000 ||
    encoder.encode(comment).length > 8000
  )
    throw new Error("须明确有效的本次人工反馈");
  return request({
    url: `/ai/runs/${id(runId)}/feedback`,
    method: "post",
    ...json({ outcome, comment }),
    retry: 0,
  });
}
const names = [
  "run_id",
  "feature_key",
  "status",
  "preview",
  "prompt_version",
  "provider_revision",
  "context_digest",
  "patient_id",
  "encounter_ref",
  "error_code",
  "error_message",
  "latency_ms",
  "create_time",
  "start_time",
  "finish_time",
  "feature_name",
  "requires_human_review",
  "context_metadata",
  "charge_case_id",
  "usage_receipt",
  "input_tokens",
  "output_tokens",
  "usage_receipt_status",
];
export function chargeTaskMetadataValid(row, patientScope, { caseId = null, preview = null } = {}) {
  try {
    if (
      !chargeScopeValid(patientScope) ||
      !object(row) ||
      !same(Object.keys(row).sort(), [...names].sort()) ||
      !scalarJsonValue(row) ||
      !uuid(row.run_id) ||
      row.feature_key !== "charge_reconciliation" ||
      row.patient_id !== patientScope.patient_id ||
      row.encounter_ref !== patientScope.admission_id ||
      !uuid(row.charge_case_id) ||
      (caseId !== null && row.charge_case_id !== caseId) ||
      !["queued", "running", "succeeded", "failed", "cancelled"].includes(row.status) ||
      !Number.isSafeInteger(row.preview) ||
      ![0, 1].includes(row.preview) ||
      (preview !== null && row.preview !== (preview ? 1 : 0)) ||
      row.requires_human_review !== true ||
      !hash(row.context_digest) ||
      !positive(row.provider_revision) ||
      !Number.isSafeInteger(row.prompt_version) ||
      row.prompt_version < 0
    )
      return false;
    const u = row.usage_receipt,
      m = row.context_metadata,
      count = (v) => v === null || (Number.isSafeInteger(v) && v >= 0 && v <= 2000000);
    return (
      object(u) &&
      same(Object.keys(u).sort(), [
        "complete",
        "input_tokens",
        "model_call_attempted",
        "output_tokens",
      ]) &&
      count(u.input_tokens) &&
      count(u.output_tokens) &&
      typeof u.complete === "boolean" &&
      u.complete === (u.input_tokens !== null && u.output_tokens !== null) &&
      [true, false, null].includes(u.model_call_attempted) &&
      !(u.model_call_attempted === false && (u.input_tokens !== 0 || u.output_tokens !== 0)) &&
      !(u.model_call_attempted === null && (u.input_tokens !== null || u.output_tokens !== null)) &&
      row.input_tokens === u.input_tokens &&
      row.output_tokens === u.output_tokens &&
      ["pending", "recorded", "interrupted"].includes(row.usage_receipt_status) &&
      object(m) &&
      same(
        Object.keys(m).sort(),
        [
          "snapshot_time",
          "source_count",
          "department_ids",
          "context_digest",
          "clinical_context_fingerprint",
          "missing_data",
          "feature_revision",
          "validation_status",
          "tool_fingerprint",
          "instructions_digest",
          "model_version",
        ].sort()
      ) &&
      m.source_count === 1 &&
      Array.isArray(m.department_ids) &&
      m.department_ids.every(positive) &&
      new Set(m.department_ids).size === m.department_ids.length &&
      Array.isArray(m.missing_data) &&
      m.missing_data.every((v) => typeof v === "string") &&
      hash(m.instructions_digest) &&
      hash(m.context_digest) &&
      m.context_digest === row.context_digest &&
      hash(m.clinical_context_fingerprint) &&
      hash(m.tool_fingerprint) &&
      positive(m.feature_revision) &&
      ["unreviewed", "pilot", "validated", "suspended"].includes(m.validation_status) &&
      typeof m.model_version === "string" &&
      m.model_version.length > 0
    );
  } catch {
    return false;
  }
}
export async function readCurrentChargeCase(refs, patientScope, { current = () => true } = {}) {
  if (!chargeCaseReferencesValid(refs) || !chargeScopeValid(patientScope))
    throw new Error("当前完整账目范围无效");
  const row = (await getChargeReconciliationCase(refs.charge_case_id, { auditOnly: false })).data;
  if (!current()) return null;
  if (
    row.case_snapshot_id !== refs.charge_case_id ||
    !row.eligible ||
    !(await verifyChargeReconciliationCase(row, {
      patientId: patientScope.patient_id,
      admissionId: patientScope.admission_id,
      auditOnly: false,
    }))
  )
    throw new Error("完整账目原件或当前授权已失效");
  return current() ? row : null;
}
export async function readVerifiedChargeTask(
  runId,
  patientScope,
  {
    caseId,
    receipt = null,
    input = null,
    preview = null,
    allowFrozenAudit = false,
    current = () => true,
  } = {}
) {
  const refs = { charge_case_id: caseId },
    original = await readCurrentChargeCase(refs, patientScope, { current });
  if (!current() || !original) return null;
  const run = (await getChargeTask(runId)).data;
  if (!current()) return null;
  const expected = {
    patientId: patientScope.patient_id,
    admissionId: patientScope.admission_id,
    references: refs,
    runId,
    ...(input === null ? {} : { input }),
  };
  if (!(await verifyChargeRun(run, expected, { current, allowFrozenAudit })) || !current())
    throw new Error("完整账目任务、实际用量或冻结结果无法核对");
  if (
    run.charge_findings.charge_binding.content_hash !== original.content_hash ||
    run.charge_findings.charge_binding.publication_governance_hash !== original.governance_hash ||
    (receipt && !verifyChargeQueuedReceipt(receipt, run)) ||
    (preview !== null && run.preview !== (preview ? 1 : 0))
  )
    throw new Error("任务原件、实际提交或原短回执不一致");
  return current() ? { run, original, references: refs } : null;
}
export async function verifyChargeTaskPreview(
  value,
  patientScope,
  original,
  { current = () => true } = {}
) {
  return (
    current() &&
    !!original &&
    (await verifyChargeContext(
      value,
      {
        patientId: patientScope.patient_id,
        admissionId: patientScope.admission_id,
        references: { charge_case_id: original.case_snapshot_id },
      },
      { current }
    )) &&
    current() &&
    value.context.charge_binding.content_hash === original.content_hash &&
    value.context.charge_binding.publication_governance_hash === original.governance_hash
  );
}
