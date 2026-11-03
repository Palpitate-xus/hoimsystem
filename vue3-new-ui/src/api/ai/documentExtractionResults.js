import request from "@/utils/request";
import registry from "./documentExtractionSchemas.json";
import fixed from "./documentExtractionFixed.json";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "../sofaSchema";
import { supportCanonical, supportDigest, supportId } from "../inpatientSupport";
import {
  documentUtf8,
  documentBytesHash,
  documentClock,
  documentCodepointSlice,
  verifyDocumentOriginal,
  verifyDocumentCandidate,
} from "./documentEvidence";

const schemas = decodeGeneratedSchemas(registry),
  own = (v, k) => Object.hasOwn(v, k),
  object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => supportCanonical(a) === supportCanonical(b),
  keys = (v, n) => object(v) && same(Object.keys(v).sort(), n.split(",").sort()),
  MAX = 65535;
const positive = (n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647,
  hash = (v) => typeof v === "string" && /^[a-f0-9]{64}$/u.test(v),
  count = (s) => Array.from(s).length;
const blanks =
    /[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/gu,
  meaningful = (s) => typeof s === "string" && s.replace(blanks, "").length > 0;
const bytes = (v) => documentUtf8(typeof v === "string" ? v : supportCanonical(v)).length;
export const documentExtractionSchemaMatches = (name, value) =>
  generatedSchemaMatches(schemas, name, value);
export const documentExtractionCoverageNote = fixed.coverage_note;
function tree(value, limit = 8388608) {
  let nodes = 0;
  function visit(v, depth) {
    if (++nodes > 100000 || depth > 64) throw new Error("资料结构超出边界");
    if (typeof v === "string") {
      documentUtf8(v);
      return;
    }
    if (typeof v === "number") {
      if (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v)))
        throw new Error("数值超出精确域");
      return;
    }
    if (v === null || typeof v === "boolean") return;
    if (Array.isArray(v)) {
      v.forEach((x) => visit(x, depth + 1));
      return;
    }
    if (!object(v) || ![Object.prototype, null].includes(Object.getPrototypeOf(v)))
      throw new Error("资料不是JSON对象");
    for (const [k, x] of Object.entries(v)) {
      if (["__proto__", "prototype", "constructor"].includes(k)) throw new Error("不允许原型键");
      documentUtf8(k);
      visit(x, depth + 1);
    }
  }
  visit(value, 0);
  return bytes(value) <= limit;
}
// Hash persisted raw UTF8, never a JavaScript re-encoding of Python float JSON.
// Parse separately to reject duplicate keys/overflow/prototype keys at every level.
export function parseDocumentFrozenJson(text) {
  if (typeof text !== "string" || bytes(text) > MAX) throw new Error("完整任务原JSON超限");
  let at = 0,
    nodes = 0;
  const ws = () => {
    while (/[\x20\x09\x0a\x0d]/u.test(text[at] || "") && at < text.length) at++;
  };
  function string() {
    const start = at++;
    while (at < text.length) {
      const char = text[at++];
      if (char === '"') {
        const value = JSON.parse(text.slice(start, at));
        documentUtf8(value);
        return value;
      }
      if (char === "\\") {
        if (at >= text.length) break;
        at++;
      }
    }
    throw new Error("原JSON字符串未闭合");
  }
  function read(depth) {
    if (++nodes > 20000 || depth > 64) throw new Error("原JSON结构超限");
    ws();
    const char = text[at];
    if (char === '"') return string();
    if (char === "{" || char === "[") {
      const array = char === "[",
        out = array ? [] : Object.create(null),
        seen = new Set();
      at++;
      ws();
      if (text[at] === (array ? "]" : "}")) {
        at++;
        return out;
      }
      while (at < text.length) {
        let key;
        if (!array) {
          if (text[at] !== '"') throw new Error("JSON键须文字");
          key = string();
          if (seen.has(key) || ["__proto__", "prototype", "constructor"].includes(key))
            throw new Error("重复或原型JSON键");
          seen.add(key);
          ws();
          if (text[at++] !== ":") throw new Error("原JSON缺冒号");
        }
        const value = read(depth + 1);
        if (array) out.push(value);
        else out[key] = value;
        ws();
        if (text[at] === (array ? "]" : "}")) {
          at++;
          return out;
        }
        if (text[at++] !== ",") throw new Error("原JSON缺分隔");
        ws();
      }
      throw new Error("原JSON未闭合");
    }
    for (const [word, value] of [
      ["true", true],
      ["false", false],
      ["null", null],
    ])
      if (text.slice(at, at + word.length) === word) {
        at += word.length;
        return value;
      }
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/u.exec(text.slice(at));
    if (!match) throw new Error("原JSON值非法");
    at += match[0].length;
    const value = Number(match[0]);
    if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
      throw new Error("原JSON数值超出精确范围");
    return value;
  }
  const out = read(0);
  ws();
  if (at !== text.length) throw new Error("原JSON有尾随内容");
  return out;
}
function publishedReview(record) {
  const g = record.governance;
  if (g.status === "published") return g;
  if (
    g.status !== "revoked" ||
    g.revision !== 3 ||
    g.privacy_review !== "confirmed" ||
    g.faithfulness_review !== "confirmed"
  )
    return null;
  return {
    ...g,
    status: "published",
    revision: 2,
    revoked_by: null,
    revoked_at: null,
    revoke_reason: "",
  };
}
export async function verifyDocumentExtractionSource(source, { current = () => true } = {}) {
  try {
    return (
      current() &&
      documentExtractionSchemaMatches("DocumentExtractionSource", source) &&
      tree(source, MAX) &&
      bytes(source.text) === source.raw_bytes_length &&
      count(source.text) === source.codepoint_length &&
      (await documentBytesHash(source.text)) === source.raw_bytes_hash &&
      current()
    );
  } catch {
    return false;
  }
}
export async function verifyDocumentExtractionContext(
  context,
  original,
  { auditOnly = false, current = () => true } = {}
) {
  try {
    if (
      typeof auditOnly !== "boolean" ||
      !current() ||
      !documentExtractionSchemaMatches("DocumentExtractionContext", context) ||
      !tree(context, MAX) ||
      !(await verifyDocumentOriginal(original, { current })) ||
      !(await verifyDocumentExtractionSource(context.document_source, { current }))
    )
      return false;
    const review = publishedReview(original);
    if (
      !review ||
      (!auditOnly && !original.eligible) ||
      !documentClock(context.snapshot_time) ||
      context.snapshot_time < review.reviewed_at ||
      !same(context.document_review, review) ||
      !same(context.missing_data, [fixed.coverage_note])
    )
      return false;
    const source = context.document_source,
      s = original.snapshot,
      ref = {
        original_id: s.original_id,
        content_hash: original.content_hash,
        governance_hash: await supportDigest(review),
      };
    const expected = {
      schema_version: "document_extraction_source_v1",
      original: ref,
      raw_bytes_hash: s.raw_bytes_hash,
      raw_bytes_length: s.raw_bytes_length,
      codepoint_length: s.codepoint_length,
      text: s.text,
    };
    return (
      current() &&
      same(source, expected) &&
      same(context.document_binding, {
        schema_version: "document_extraction_binding_v1",
        feature_key: "guideline_ingestion",
        original: ref,
        source_digest: await supportDigest(source),
      })
    );
  } catch {
    return false;
  }
}
function evidence(context) {
  const b = context.document_binding;
  return [
    {
      source_id: `document_original:${b.original.original_id}:${b.original.content_hash.slice(0, 12)}`,
      kind: "document_original",
      ...b.original,
      source_digest: b.source_digest,
      raw_bytes_hash: context.document_source.raw_bytes_hash,
    },
  ];
}
export async function verifyDocumentExtractionResult(
  result,
  source,
  instructionsDigest,
  { current = () => true } = {}
) {
  try {
    if (
      !current() ||
      !hash(instructionsDigest) ||
      !documentExtractionSchemaMatches("DocumentExtractionGenerationResult", result) ||
      !tree(result, MAX) ||
      !(await verifyDocumentExtractionSource(source, { current }))
    )
      return false;
    const draft = result.document_extraction;
    if (
      !same(draft.original, source.original) ||
      draft.raw_bytes_hash !== source.raw_bytes_hash ||
      draft.source_digest !== (await supportDigest(source)) ||
      draft.instructions_digest !== instructionsDigest ||
      draft.automatic_candidate_creation !== false ||
      draft.automatic_knowledge_publication !== false ||
      draft.coverage_note !== fixed.coverage_note ||
      !tree(draft, MAX) ||
      !tree({ spans: draft.spans }, MAX)
    )
      return false;
    const seen = new Set();
    for (const span of draft.spans) {
      const key = supportCanonical(span);
      if (
        seen.has(key) ||
        !meaningful(span.proposed_heading) ||
        bytes(span.proposed_heading) > 800 ||
        span.start >= span.end ||
        span.end > source.codepoint_length ||
        count(span.quote) !== span.end - span.start ||
        bytes(span.quote) > MAX ||
        documentCodepointSlice(source.text, span.start, span.end) !== span.quote
      )
        return false;
      seen.add(key);
    }
    const explanation = JSON.parse(JSON.stringify(fixed.explanation));
    explanation.summary = explanation.summary.replace("{count}", String(draft.spans.length));
    const sourceId = `document_original:${source.original.original_id}:${source.original.content_hash.slice(0, 12)}`;
    for (const section of explanation.sections) section.source_ids = [sourceId];
    return current() && same(result, { ...explanation, document_extraction: draft });
  } catch {
    return false;
  }
}
export function documentExtractionRunHasMarkers(value) {
  try {
    if (!object(value)) return false;
    if (
      value.feature_key === "guideline_ingestion" ||
      [
        "document_extraction_findings",
        "document_original",
        "document_original_id",
        "document_extraction_anchor",
      ].some((k) => own(value, k)) ||
      (object(value.result) && own(value.result, "document_extraction"))
    )
      return true;
    const ctx = value.frozen_request?.payload?.context,
      input = value.frozen_request?.payload?.input;
    return (
      (object(ctx) &&
        ["document_binding", "document_source", "document_review"].some((k) => own(ctx, k))) ||
      (object(input) && own(input, "document_original_id"))
    );
  } catch {
    return true;
  }
}
function validationClock(value) {
  if (value === null) return true;
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{6})?$/u.test(value) ||
    value.endsWith(".000000")
  )
    return false;
  return documentClock(value.replace(" ", "T") + (value.includes(".") ? "Z" : ".000000Z"));
}
function usage(run) {
  const u = run.usage_receipt,
    token = (v) => v === null || (Number.isSafeInteger(v) && v >= 0 && v <= 2000000);
  if (
    !keys(u, "input_tokens,output_tokens,complete,model_call_attempted") ||
    !token(u.input_tokens) ||
    !token(u.output_tokens) ||
    typeof u.complete !== "boolean" ||
    ![null, true, false].includes(u.model_call_attempted) ||
    u.complete !== (u.input_tokens !== null && u.output_tokens !== null) ||
    run.input_tokens !== u.input_tokens ||
    run.output_tokens !== u.output_tokens
  )
    return false;
  return run.status !== "succeeded" || u.model_call_attempted === true;
}
function runBasics(run, id) {
  return (
    object(run) &&
    run.run_id === id &&
    supportId(id) &&
    run.feature_key === "guideline_ingestion" &&
    run.patient_id === null &&
    run.encounter_ref === null &&
    run.requires_human_review === true &&
    ["queued", "running", "succeeded", "failed", "cancelled"].includes(run.status) &&
    Number.isSafeInteger(run.preview) &&
    [0, 1].includes(run.preview) &&
    Number.isSafeInteger(run.prompt_version) &&
    run.prompt_version >= 0 &&
    positive(run.provider_revision) &&
    hash(run.context_digest) &&
    supportId(run.document_original_id) &&
    usage(run) &&
    Object.entries(run).every(
      ([key, value]) =>
        !key.endsWith("_findings") || key === "document_extraction_findings" || value === null
    ) &&
    (run.status === "succeeded" ? object(run.result) : run.result === null)
  );
}
export async function verifyDocumentExtractionRun(
  run,
  trace,
  { runId = run?.run_id, originalId = null, auditOnly = false, current = () => true } = {}
) {
  try {
    if (
      typeof auditOnly !== "boolean" ||
      !current() ||
      !tree(run) ||
      !tree(trace) ||
      !runBasics(run, runId) ||
      !runBasics(trace, runId) ||
      trace.snapshot_complete !== true ||
      !positive(trace.requested_by) ||
      !positive(trace.provider_id) ||
      !same(run.document_extraction_anchor, trace.document_extraction_anchor)
    )
      return false;
    const a = run.document_extraction_anchor,
      ctx = run.document_extraction_findings,
      m = run.context_metadata,
      f = trace.frozen_request;
    if (
      run.prompt_version !== trace.prompt_version ||
      run.preview !== trace.preview ||
      (run.status === "succeeded" &&
        trace.status === "succeeded" &&
        (!same(run.result, trace.result) || !same(run.usage_receipt, trace.usage_receipt)))
    )
      return false;
    if (
      !documentExtractionSchemaMatches("DocumentExtractionAnchorRecord", a) ||
      !documentClock(a.recorded_at) ||
      a.run_id !== runId ||
      a.requested_by !== trace.requested_by ||
      a.original_id !== run.document_original_id ||
      (originalId !== null && a.original_id !== originalId) ||
      trace.document_original_id !== a.original_id ||
      !same(trace.context_metadata, m) ||
      !same(trace.document_extraction_findings, ctx)
    )
      return false;
    if (
      !(await verifyDocumentExtractionContext(ctx, run.document_original, {
        auditOnly,
        current,
      })) ||
      !(await verifyDocumentExtractionContext(ctx, trace.document_original, { auditOnly, current }))
    )
      return false;
    if (
      !keys(
        f,
        "catalog_version,system_prompt,task_prompt,payload,provider_snapshot,feature_validation"
      ) ||
      typeof f.catalog_version !== "string" ||
      f.system_prompt !== fixed.system_prompt ||
      !meaningful(f.task_prompt) ||
      !keys(f.payload, "input,context,tools,evidence") ||
      !same(f.payload.context, ctx) ||
      !same(f.payload.tools, {})
    )
      return false;
    const input = f.payload.input,
      p = f.provider_snapshot,
      v = f.feature_validation;
    if (
      !documentExtractionSchemaMatches("DocumentExtractionRequest", input) ||
      input.document_original_id !== a.original_id ||
      (input.question !== undefined &&
        input.question !== null &&
        (!meaningful(input.question) || bytes(input.question) > 8000)) ||
      !documentExtractionSchemaMatches("DocumentFrozenProvider", p) ||
      typeof p.allows_patient_data !== "boolean" ||
      p.allows_patient_data !== true ||
      typeof p.temperature !== "number" ||
      p.effective_output_limit > p.max_output_tokens ||
      p.provider_id !== trace.provider_id ||
      p.revision !== run.provider_revision ||
      p.revision !== trace.provider_revision ||
      !documentExtractionSchemaMatches("DocumentFrozenValidation", v) ||
      !validationClock(v.validated_at) ||
      (v.validated_at === null) !== (v.validated_by === null)
    )
      return false;
    const source = ctx.document_source,
      ev = evidence(ctx),
      digest = await supportDigest(ctx),
      instructions = await documentBytesHash(f.system_prompt + "\n\n" + f.task_prompt),
      fingerprint = await supportDigest(
        Object.fromEntries(Object.entries(ctx).filter(([key]) => key !== "snapshot_time"))
      );
    const expectedMetadata = {
      snapshot_time: ctx.snapshot_time,
      source_count: 1,
      department_ids: [],
      context_digest: digest,
      clinical_context_fingerprint: fingerprint,
      missing_data: [fixed.coverage_note],
      feature_revision: v.feature_revision,
      validation_status: v.status,
      tool_fingerprint: await supportDigest({}),
      instructions_digest: instructions,
      model_version: p.model,
    };
    if (
      !same(m, expectedMetadata) ||
      !same(run.evidence, ev) ||
      !same(trace.evidence, ev) ||
      !same(f.payload.evidence, ev) ||
      run.context_digest !== digest ||
      trace.context_digest !== digest ||
      a.context_digest !== digest ||
      a.recorded_at < ctx.snapshot_time ||
      a.original_content_hash !== source.original.content_hash ||
      a.original_governance_hash !== source.original.governance_hash ||
      a.source_digest !== (await supportDigest(source)) ||
      a.prompt_hash !== (await supportDigest([f.system_prompt, f.task_prompt]))
    )
      return false;
    for (const [raw, parsed, expectedHash] of [
      [trace.frozen_request_json, f, a.input_hash],
      [trace.frozen_evidence_json, ev, a.evidence_hash],
      [trace.frozen_context_metadata_json, m, a.metadata_hash],
    ])
      if (
        !same(parseDocumentFrozenJson(raw), parsed) ||
        (await documentBytesHash(raw)) !== expectedHash
      )
        return false;
    for (const item of [run, trace])
      if (
        item.status === "succeeded" &&
        !(await verifyDocumentExtractionResult(item.result, source, instructions, { current }))
      )
        return false;
    return current();
  } catch {
    return false;
  }
}
function id(value) {
  if (!supportId(value)) throw new Error("抽取任务标识无效");
  return value;
}
export const getDocumentExtractionTrace = (runId) =>
  request({ url: `ai/admin/runs/${id(runId)}`, method: "get", retry: 0 });
export const saveDocumentDraftCandidate = (runId, ordinal) => {
  if (!Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= fixed.max_spans)
    throw new Error("必须明确选择有效的零起始草稿序号");
  return request({
    url: `ai/runs/${id(runId)}/document-candidates`,
    method: "post",
    data: JSON.stringify({ ordinal }),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
};
export async function verifyDocumentDraftCandidate(
  candidate,
  run,
  ordinal,
  original,
  { current = () => true } = {}
) {
  try {
    const draft = run.result?.document_extraction;
    if (
      !draft ||
      !Number.isSafeInteger(ordinal) ||
      ordinal < 0 ||
      ordinal >= draft.spans.length ||
      !original.eligible ||
      !(await verifyDocumentCandidate(candidate, original, { current }))
    )
      return false;
    return (
      current() &&
      candidate.governance.status === "draft" &&
      candidate.snapshot.recorded_at >= run.document_extraction_anchor.recorded_at &&
      same(candidate.snapshot.proposal, {
        original: draft.original,
        ...draft.spans[ordinal],
        provenance: "unverified_submission",
      })
    );
  } catch {
    return false;
  }
}
