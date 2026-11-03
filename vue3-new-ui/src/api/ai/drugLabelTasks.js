import request from "@/utils/request";
import { supportCanonical, supportId } from "../inpatientSupport";
import { documentUtf8 } from "./documentEvidence";
import {
  drugLabelTaskInputValid,
  drugLabelTaskSchemaMatches,
  verifyDrugLabelContext,
  verifyDrugLabelRun,
  verifyDrugLabelTrace,
} from "./drugLabelResults";
const KEY = "drug_label_extraction",
  own = (v, k) => Object.hasOwn(v, k),
  object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => supportCanonical(a) === supportCanonical(b),
  id = (v) => {
    if (!supportId(v)) throw new Error("说明书任务需要规范UUID");
    return v;
  };
export function drugLabelInitialInputValid(v) {
  try {
    if (v === null || v === undefined) return true;
    if (
      !object(v) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(v)) ||
      Object.keys(v).some((k) => !["drug_label_source_binding_id", "question"].includes(k))
    )
      return false;
    return drugLabelTaskInputValid({
      ...v,
      ...(!own(v, "drug_label_source_binding_id")
        ? { drug_label_source_binding_id: "00000000-0000-0000-0000-000000000001" }
        : {}),
    });
  } catch {
    return false;
  }
}
export const drugLabelTaskSourceAnchors = (row) => ({
  source_binding_id: row.snapshot.source_binding_id,
  source_id: row.source_id,
  content_hash: row.content_hash,
  governance_hash: row.governance_hash,
  identity_hash: row.snapshot.identity_hash,
  identity: structuredClone(row.snapshot.identity),
  original: {
    original_id: row.snapshot.original.snapshot.original_id,
    content_hash: row.snapshot.original.content_hash,
    governance_hash: row.snapshot.original.governance_hash,
  },
  professional: {
    professional_review_id: row.professional_review.snapshot.professional_review_id,
    content_hash: row.professional_review.content_hash,
    governance_hash: row.professional_review.governance_hash,
  },
});
export function drugLabelTaskReceiptValid(
  row,
  { sourceId = null, runId = null, preview = null } = {}
) {
  try {
    return (
      drugLabelTaskSchemaMatches("DrugLabelRunSummary", row) &&
      (sourceId === null || row.drug_label_source_binding_id === sourceId) &&
      (runId === null || row.run_id === runId) &&
      (preview === null || row.preview === Number(preview)) &&
      (row.usage_receipt === null
        ? row.input_tokens === null &&
          row.output_tokens === null &&
          row.usage_receipt_status === "pending"
        : ["recorded"].includes(row.usage_receipt_status) &&
          row.usage_receipt.run_id === row.run_id &&
          row.usage_receipt.status === row.status &&
          row.input_tokens === row.usage_receipt.input_tokens &&
          row.output_tokens === row.usage_receipt.output_tokens)
    );
  } catch {
    return false;
  }
}
const post = (url, data) =>
  request({
    url,
    method: "post",
    data: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
export const previewDrugLabelTask = (input) => {
  if (!drugLabelTaskInputValid(input)) throw new Error("须明确规范来源引用与原样可选问题");
  return post("ai/drug-label/context", input);
};
export const createDrugLabelTask = (input, preview = false) => {
  if (!drugLabelTaskInputValid(input) || typeof preview !== "boolean")
    throw new Error("本次来源或试运行标记无效");
  return post("ai/runs", { feature_key: KEY, input, preview });
};
export const getDrugLabelTask = (runId) =>
  request({ url: `ai/runs/${id(runId)}`, method: "get", retry: 0 });
export const getDrugLabelTaskTrace = (runId) =>
  request({ url: `ai/admin/runs/${id(runId)}`, method: "get", retry: 0 });
export const getDrugLabelTaskHistory = (sourceId) =>
  request({
    url: "ai/runs",
    method: "get",
    params: { feature_key: KEY, drug_label_source_binding_id: id(sourceId) },
    retry: 0,
  });
export const cancelDrugLabelTask = (runId) =>
  request({ url: `ai/runs/${id(runId)}/cancel`, method: "post", retry: 0 });
export function feedbackDrugLabelTask(runId, outcome, comment) {
  if (
    !["accepted", "rejected", "modified"].includes(outcome) ||
    typeof comment !== "string" ||
    Array.from(comment).length > 2000 ||
    documentUtf8(comment).length > 8000
  )
    throw new Error("人工反馈超出明确范围");
  return post(`ai/runs/${id(runId)}/feedback`, { outcome, comment });
}
export async function verifyDrugLabelTaskPreview(value, selection, { current = () => true } = {}) {
  try {
    return (
      current() &&
      !!selection &&
      (await verifyDrugLabelContext(
        value,
        {
          references: selection.references,
          pharmaceuticalId: selection.source.identity.pharmaceutical_id,
        },
        { current }
      )) &&
      same(drugLabelTaskSourceAnchors(value.drug_label_source_record), selection.source) &&
      current()
    );
  } catch {
    return false;
  }
}
export async function readVerifiedDrugLabelTask(
  runId,
  {
    selection,
    receipt = null,
    expectedInput = null,
    preview = null,
    trace = false,
    allowFrozenAudit = false,
    current = () => true,
  } = {}
) {
  if (!current() || !selection) throw new Error("须明确重读并选择当前来源");
  const detail = (await getDrugLabelTask(runId)).data;
  if (!current()) return null;
  const expected = {
      runId,
      references: selection.references,
      pharmaceuticalId: selection.source.identity.pharmaceutical_id,
    },
    options = {
      current,
      allowFrozenAudit,
      auditOnly:
        allowFrozenAudit &&
        detail.drug_label_findings?.drug_label_source_record?.audit_only === true,
    };
  if (
    !(await verifyDrugLabelRun(detail, expected, options)) ||
    !same(
      drugLabelTaskSourceAnchors(detail.drug_label_findings.drug_label_source_record),
      selection.source
    ) ||
    (receipt &&
      (detail.context_digest !== receipt.context_digest ||
        detail.prompt_version !== receipt.prompt_version ||
        detail.provider_revision !== receipt.provider_revision)) ||
    (expectedInput !== null && !same(detail.drug_label_findings.input, expectedInput)) ||
    (preview !== null && detail.preview !== Number(preview))
  )
    throw new Error("完整任务与明确提交、来源签署或短回执不符");
  let audit = null;
  if (trace) {
    audit = (await getDrugLabelTaskTrace(runId)).data;
    if (!current()) return null;
    if (
      !(await verifyDrugLabelTrace(audit, detail, expected, { ...options, allowFrozenAudit: true }))
    )
      throw new Error("Super原JSON与完整任务无法核对");
  }
  return current() ? { run: detail, trace: audit } : null;
}
