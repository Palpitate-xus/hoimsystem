import request from "@/utils/request";
import { supportCanonical, supportDigest, supportId } from "../inpatientSupport";
import { documentUtf8, documentClock, verifyDocumentOriginal } from "./documentEvidence";
import {
  documentExtractionCoverageNote,
  documentExtractionSchemaMatches,
  verifyDocumentExtractionContext,
  verifyDocumentExtractionRun,
  getDocumentExtractionTrace,
} from "./documentExtractionResults";
const own = (v, k) => Object.hasOwn(v, k),
  object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => supportCanonical(a) === supportCanonical(b),
  keys = (v, n) => object(v) && same(Object.keys(v).sort(), n.split(",").sort()),
  hash = (s) => typeof s === "string" && /^[a-f0-9]{64}$/u.test(s),
  positive = (n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647;
const whitespace =
  /[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/gu;
export function documentTaskInputValid(input, { allowEmpty = false } = {}) {
  try {
    if (
      !object(input) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
      Object.keys(input).some((k) => !["document_original_id", "question"].includes(k)) ||
      (own(input, "document_original_id") && !supportId(input.document_original_id)) ||
      (!allowEmpty && !own(input, "document_original_id"))
    )
      return false;
    if (
      own(input, "question") &&
      input.question !== null &&
      (typeof input.question !== "string" ||
        Array.from(input.question).length < 1 ||
        Array.from(input.question).length > 2000 ||
        !input.question.replace(whitespace, "").length ||
        documentUtf8(input.question).length > 8000)
    )
      return false;
    return allowEmpty || documentExtractionSchemaMatches("DocumentExtractionRequest", input);
  } catch {
    return false;
  }
}
export async function verifyDocumentTaskPreview(
  value,
  input,
  original,
  { current = () => true } = {}
) {
  try {
    if (
      !current() ||
      !documentTaskInputValid(input) ||
      !keys(value, "context,metadata,evidence,document_original,model_preview") ||
      !(await verifyDocumentOriginal(original, { current })) ||
      !(await verifyDocumentExtractionContext(value.context, value.document_original, {
        current,
      })) ||
      value.document_original.snapshot.original_id !== input.document_original_id ||
      value.document_original.content_hash !== original.content_hash ||
      value.document_original.governance_hash !== original.governance_hash
    )
      return false;
    const ctx = value.context,
      b = ctx.document_binding,
      expectedEvidence = [
        {
          source_id: `document_original:${b.original.original_id}:${b.original.content_hash.slice(0, 12)}`,
          kind: "document_original",
          ...b.original,
          source_digest: b.source_digest,
          raw_bytes_hash: ctx.document_source.raw_bytes_hash,
        },
      ],
      meta = {
        snapshot_time: ctx.snapshot_time,
        source_count: 1,
        department_ids: [],
        context_digest: await supportDigest(ctx),
        clinical_context_fingerprint: await supportDigest(
          Object.fromEntries(Object.entries(ctx).filter(([k]) => k !== "snapshot_time"))
        ),
        missing_data: [documentExtractionCoverageNote],
      };
    return (
      current() &&
      same(value.metadata, meta) &&
      same(value.evidence, expectedEvidence) &&
      same(value.model_preview, {
        document_source: ctx.document_source,
        question: input.question ?? null,
      })
    );
  } catch {
    return false;
  }
}
export function documentTaskReceiptValid(row, { originalId, preview = null, runId = null } = {}) {
  try {
    if (
      !object(row) ||
      !supportId(row.run_id) ||
      (runId !== null && row.run_id !== runId) ||
      row.feature_key !== "guideline_ingestion" ||
      row.document_original_id !== originalId ||
      !supportId(originalId) ||
      row.patient_id !== null ||
      row.encounter_ref !== null ||
      !["queued", "running", "succeeded", "failed", "cancelled"].includes(row.status) ||
      !Number.isSafeInteger(row.preview) ||
      ![0, 1].includes(row.preview) ||
      (preview !== null && row.preview !== Number(preview)) ||
      row.requires_human_review !== true ||
      !hash(row.context_digest) ||
      !positive(row.provider_revision) ||
      !Number.isSafeInteger(row.prompt_version) ||
      row.prompt_version < 0
    )
      return false;
    const m = row.context_metadata,
      u = row.usage_receipt,
      token = (v) => v === null || (Number.isSafeInteger(v) && v >= 0 && v <= 2000000);
    return (
      keys(
        m,
        "snapshot_time,source_count,department_ids,context_digest,clinical_context_fingerprint,missing_data,feature_revision,validation_status,tool_fingerprint,instructions_digest,model_version"
      ) &&
      m.context_digest === row.context_digest &&
      documentClock(m.snapshot_time) &&
      hash(m.clinical_context_fingerprint) &&
      hash(m.tool_fingerprint) &&
      positive(m.feature_revision) &&
      ["unreviewed", "pilot", "validated", "suspended"].includes(m.validation_status) &&
      same(m.missing_data, [documentExtractionCoverageNote]) &&
      m.source_count === 1 &&
      same(m.department_ids, []) &&
      hash(m.instructions_digest) &&
      typeof m.model_version === "string" &&
      m.model_version.length > 0 &&
      keys(u, "input_tokens,output_tokens,complete,model_call_attempted") &&
      token(u.input_tokens) &&
      token(u.output_tokens) &&
      typeof u.complete === "boolean" &&
      u.complete === (u.input_tokens !== null && u.output_tokens !== null) &&
      [true, false, null].includes(u.model_call_attempted) &&
      row.input_tokens === u.input_tokens &&
      row.output_tokens === u.output_tokens &&
      Object.entries(row).every(
        ([k, v]) => !k.endsWith("_findings") || k === "document_extraction_findings" || v === null
      )
    );
  } catch {
    return false;
  }
}
function id(value) {
  if (!supportId(value)) throw new Error("任务或原文标识无效");
  return value;
}
export const previewDocumentTask = (input) => {
  if (!documentTaskInputValid(input)) throw new Error("仅接受明确原文ID和未改写的有效问题");
  return request({
    url: "ai/document-extraction/context",
    method: "post",
    data: JSON.stringify(input),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
};
export const createDocumentTask = (input, preview) => {
  if (!documentTaskInputValid(input) || typeof preview !== "boolean")
    throw new Error("原文引用或明确试运行标志无效");
  return request({
    url: "ai/runs",
    method: "post",
    data: JSON.stringify({ feature_key: "guideline_ingestion", input, preview }),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
};
export const getDocumentTask = (runId) =>
  request({ url: `ai/runs/${id(runId)}`, method: "get", retry: 0 });
export const getDocumentTaskHistory = (originalId) =>
  request({
    url: "ai/runs",
    method: "get",
    params: { feature_key: "guideline_ingestion", document_original_id: id(originalId) },
    retry: 0,
  });
export const cancelDocumentTask = (runId) =>
  request({ url: `ai/runs/${id(runId)}/cancel`, method: "post", retry: 0 });
export function feedbackDocumentTask(runId, outcome, comment) {
  if (
    !["accepted", "rejected", "modified"].includes(outcome) ||
    typeof comment !== "string" ||
    Array.from(comment).length > 2000 ||
    documentUtf8(comment).length > 8000
  )
    throw new Error("反馈合同无效");
  return request({
    url: `ai/runs/${id(runId)}/feedback`,
    method: "post",
    data: JSON.stringify({ outcome, comment }),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
}
export async function readVerifiedDocumentTask(
  runId,
  { original, receipt = null, expectedInput = null, preview = null, current = () => true } = {}
) {
  if (!current() || !original?.eligible) throw new Error("当前所选原件无效");
  const [detail, trace] = await Promise.all([
    getDocumentTask(runId),
    getDocumentExtractionTrace(runId),
  ]);
  if (!current()) return null;
  const run = detail.data,
    frozen = trace.data;
  if (
    !(await verifyDocumentExtractionRun(run, frozen, {
      runId,
      originalId: original.snapshot.original_id,
      current,
    })) ||
    run.document_original.content_hash !== original.content_hash ||
    run.document_original.governance_hash !== original.governance_hash ||
    (receipt &&
      (run.context_digest !== receipt.context_digest ||
        run.prompt_version !== receipt.prompt_version ||
        run.provider_revision !== receipt.provider_revision)) ||
    (expectedInput !== null && !same(frozen.frozen_request.payload.input, expectedInput)) ||
    (preview !== null && run.preview !== Number(preview))
  )
    throw new Error("完整任务与当前原件、明确提交或短回执不符");
  return current() ? { run, trace: frozen } : null;
}
