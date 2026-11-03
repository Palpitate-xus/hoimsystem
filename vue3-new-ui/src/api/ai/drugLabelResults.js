import {
  supportCanonical as canonical,
  supportDigest as digest,
  supportId as uuid,
  supportHash as sha,
} from "../inpatientSupport";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "../sofaSchema";
import {
  documentBytesHash,
  documentUtf8,
  documentClock,
  documentCodepointSlice,
} from "./documentEvidence";
import { parseDocumentFrozenJson } from "./documentExtractionResults";
import {
  drugLabelSchema,
  drugLabelSchemaMatches,
  drugLabelSourcePolicy,
  verifyDrugLabelSource,
} from "./drugLabelSources";
import registry from "./drugLabelTaskSchemas.json";
import links from "./drugLabelTaskSchemaLinks.json";
import fixed from "./drugLabelTaskFixed.json";
const schemas = decodeGeneratedSchemas(registry),
  external = {};
for (const name of [
  "Identity",
  "SourceCreate",
  "CAS",
  "RevokeRequest",
  "ProfessionalSign",
  "ProfessionalReference",
  "SourceReview",
  "SourceSnapshot",
  "ProfessionalSnapshot",
  "ProfessionalGovernance",
  "ProfessionalRecord",
  "SourceGovernance",
  "SourceRecord",
  "DrugLabelPublicSource",
]) {
  const schema = drugLabelSchema(name);
  Object.assign(external, schema.$defs || {});
  const { $defs, ...body } = schema;
  external[name] = body;
}
for (const [name, names] of Object.entries(links))
  for (const key of names) {
    if (!Object.hasOwn(external, key)) throw new Error("缺少完整来源schema");
    schemas[name].$defs[key] = structuredClone(external[key]);
  }
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => canonical(a) === canonical(b),
  keys = (v, n) => object(v) && same(Object.keys(v).sort(), n.split(",").sort()),
  bytes = (v) => documentUtf8(typeof v === "string" ? v : canonical(v)).length,
  positive = (v) => Number.isSafeInteger(v) && v > 0 && v <= 2147483647;
const blank =
    /[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/gu,
  meaningful = (s) => typeof s === "string" && s.replace(blank, "").length > 0;
const traceKeys = [
  "requested_by",
  "provider_id",
  "snapshot_complete",
  "frozen_request",
  "raw_frozen_json",
];
export const drugLabelTaskSchemaMatches = (name, value) =>
  Object.hasOwn(schemas, name) && generatedSchemaMatches(schemas, name, value);
export const drugLabelCoverageNote = fixed.coverage_note;
export const drugLabelFieldNames = Object.freeze([...fixed.field_names]);
export const parseDrugLabelFrozenJson = parseDocumentFrozenJson;
function bounded(value, max = 8388608) {
  let nodes = 0;
  function visit(v, depth) {
    if (++nodes > 100000 || depth > 64) throw new Error("资料结构超限");
    if (typeof v === "string") {
      documentUtf8(v);
      return;
    }
    if (typeof v === "number") {
      if (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v)))
        throw new Error("数值超出精确范围");
      return;
    }
    if (v === null || typeof v === "boolean") return;
    if (Array.isArray(v)) {
      v.forEach((x) => visit(x, depth + 1));
      return;
    }
    if (!object(v) || ![null, Object.prototype].includes(Object.getPrototypeOf(v)))
      throw new Error("非JSON对象");
    for (const [k, x] of Object.entries(v)) {
      if (["__proto__", "constructor", "prototype"].includes(k)) throw new Error("原型键");
      documentUtf8(k);
      visit(x, depth + 1);
    }
  }
  visit(value, 0);
  return bytes(value) <= max;
}
export function drugLabelTaskInputValid(v) {
  try {
    return (
      drugLabelTaskSchemaMatches("DrugLabelRequest", v) &&
      bounded(v, 65535) &&
      (v.question === undefined || v.question === null || bytes(v.question) <= 8000)
    );
  } catch {
    return false;
  }
}
export function drugLabelReferencesValid(v) {
  return keys(v, "drug_label_source_binding_id") && uuid(v.drug_label_source_binding_id);
}
const published = (v) => ({
  ...v,
  status: "published",
  revision: 2,
  revoked_by: null,
  revoked_at: null,
  revoke_reason: "",
});
async function sourceProjection(
  source,
  record,
  { auditOnly = false, allowFrozenAudit = false, current = () => true } = {}
) {
  if (
    !current() ||
    typeof auditOnly !== "boolean" ||
    (auditOnly && !allowFrozenAudit) ||
    !drugLabelSchemaMatches("DrugLabelPublicSource", source) ||
    !bounded(source) ||
    !(await verifyDrugLabelSource(record, { auditOnly, current, execution: !auditOnly }))
  )
    return false;
  const s = record.snapshot,
    o = s.original,
    p = record.professional_review,
    g = record.governance;
  if (
    !p ||
    !["published", "revoked"].includes(g.status) ||
    g.professional === null ||
    !documentClock(source.clocks.source_published_at)
  )
    return false;
  const gov = published(g),
    binding = {
      source_binding_id: s.source_binding_id,
      content_hash: record.content_hash,
      governance_hash: await digest(gov),
      identity_hash: s.identity_hash,
      original: {
        original_id: o.snapshot.original_id,
        content_hash: o.content_hash,
        governance_hash: o.governance_hash,
      },
      professional: gov.professional,
    },
    q = p.snapshot;
  const expected = {
    schema_version: "drug_label_extraction_source_v1",
    source_id: record.source_id,
    binding,
    sku: {
      sku_token: source.sku.sku_token,
      name: s.identity.name,
      barcode: s.identity.barcode,
      status: s.identity.status,
      comparison_fields: ["name", "barcode", "status"],
      private_identity_basis: "actual_pharmaceutical_id_name_barcode_status",
    },
    text: o.snapshot.text,
    raw_bytes_hash: o.snapshot.raw_bytes_hash,
    raw_bytes_length: o.snapshot.raw_bytes_length,
    codepoint_length: o.snapshot.codepoint_length,
    declared_version: o.snapshot.metadata.version,
    version_basis: "submitter_declared_not_independently_verified",
    professional_scope: {
      signature_basis: q.signature_basis,
      catalog_match_review: q.catalog_match_review,
      provided_text_version_review: q.provided_text_version_review,
      basis_digest: await digest({
        signature_basis: q.signature_basis,
        catalog_match_review: q.catalog_match_review,
        provided_text_version_review: q.provided_text_version_review,
        basis_note: q.basis_note,
      }),
      scope_note:
        "Only the explicitly compared catalog identity and the complete submitted text/version were reviewed; official identity, complete official leaflet coverage and clinical meaning remain unverified.",
      licensure_status: "unknown",
    },
    release_basis_digest: await documentBytesHash(s.basis_note),
    technical_review_basis_digest: await documentBytesHash(gov.review_basis_note),
    clocks: {
      original_recorded_at: o.snapshot.recorded_at,
      original_published_at: o.governance.reviewed_at,
      source_recorded_at: s.recorded_at,
      professional_signed_at: q.signed_at,
      source_published_at: gov.reviewed_at,
    },
    missing_catalog_or_authority_evidence: drugLabelSourcePolicy.missing_evidence,
    clinical_validation: "not_provided",
    privacy_basis: "technical_identifiers_are_pseudonymous_original_text_not_guaranteed_anonymous",
    span_coordinate_space: "unicode_codepoint_half_open",
    normalization: "none",
    automatic_clinical_rule: false,
  };
  // sku_token is a server-bound opaque per-task HMAC. The private seed never
  // reaches this browser; this check does not claim to recompute that secret.
  if (
    !same(source, expected) ||
    bytes(source.text) !== source.raw_bytes_length ||
    Array.from(source.text).length !== source.codepoint_length ||
    (await documentBytesHash(source.text)) !== source.raw_bytes_hash
  )
    return false;
  const times = Object.values(source.clocks);
  return times.every(documentClock) && same([...times].sort(), times) && current();
}
function shortContext(context) {
  const { drug_label_source, ...short } = context;
  return short;
}
function evidence(binding) {
  return [
    {
      source_id: binding.source_id,
      kind: "drug_label_source",
      title: "明确目录身份与受审完整说明书绑定",
      content: canonical({ drug_label_binding: binding }),
    },
    {
      source_id: `document_original:${binding.source.original.original_id}:${binding.source.original.content_hash.slice(0, 12)}`,
      kind: "document_original",
      title: "完整说明书原文与精确字节依据",
      content: canonical({
        original: binding.source.original,
        raw_bytes_hash: binding.raw_bytes_hash,
        raw_bytes_length: binding.raw_bytes_length,
        codepoint_length: binding.codepoint_length,
      }),
    },
  ];
}
async function bindingFor(source) {
  return {
    schema_version: "drug_label_context_binding_v1",
    source_id: source.source_id,
    source: source.binding,
    source_projection_hash: await digest(source),
    raw_bytes_hash: source.raw_bytes_hash,
    raw_bytes_length: source.raw_bytes_length,
    codepoint_length: source.codepoint_length,
  };
}
async function metadataFor(context, meta) {
  return {
    snapshot_time: context.snapshot_time,
    source_count: 2,
    department_ids: [],
    context_digest: await digest(context),
    clinical_context_fingerprint: await digest(
      Object.fromEntries(Object.entries(context).filter(([key]) => key !== "snapshot_time"))
    ),
    missing_data: fixed.missing_data,
    feature_revision: meta.feature_revision,
    validation_status: meta.validation_status,
    tool_fingerprint: await digest({}),
    instructions_digest: meta.instructions_digest,
    model_version: meta.model_version,
  };
}
function scopeMatches(source, record, expected) {
  if (!object(expected)) return false;
  if (
    expected.pharmaceuticalId !== undefined &&
    expected.pharmaceuticalId !== null &&
    (!positive(expected.pharmaceuticalId) ||
      record.snapshot.identity.pharmaceutical_id !== expected.pharmaceuticalId)
  )
    return false;
  if (
    expected.references !== undefined &&
    expected.references !== null &&
    (!drugLabelReferencesValid(expected.references) ||
      expected.references.drug_label_source_binding_id !== source.binding.source_binding_id)
  )
    return false;
  return true;
}
async function contextProof(context, record, meta, ev, expected, options) {
  const { current = () => true } = options;
  if (
    !drugLabelTaskSchemaMatches("DrugLabelExpandedContext", context) ||
    !drugLabelTaskSchemaMatches("DrugLabelTaskMetadata", meta) ||
    !(await sourceProjection(context.drug_label_source, record, options)) ||
    !scopeMatches(context.drug_label_source, record, expected)
  )
    return false;
  const short = shortContext(context),
    b = await bindingFor(context.drug_label_source);
  return (
    current() &&
    documentClock(short.snapshot_time) &&
    short.snapshot_time >= context.drug_label_source.clocks.source_published_at &&
    same(short, {
      scope: "input",
      source_domain: "released_drug_label_original",
      selected_sources: { drug_label_source_binding_id: b.source.source_binding_id },
      drug_label_binding: b,
      scope_note: fixed.scope_note,
      missing_data: fixed.missing_data,
      truncated_sources: [],
      snapshot_time: short.snapshot_time,
    }) &&
    same(meta, await metadataFor(short, meta)) &&
    same(ev, evidence(b)) &&
    current()
  );
}
export async function verifyDrugLabelContext(value, expected = {}, options = {}) {
  try {
    return (
      bounded(value) &&
      drugLabelTaskSchemaMatches("DrugLabelPreview", value) &&
      (await contextProof(
        value.context,
        value.drug_label_source_record,
        value.metadata,
        value.evidence,
        expected,
        options
      ))
    );
  } catch {
    return false;
  }
}
export async function verifyDrugLabelResult(
  result,
  source,
  instructionsDigest,
  { current = () => true } = {}
) {
  try {
    if (
      !current() ||
      !sha(instructionsDigest) ||
      !drugLabelTaskSchemaMatches("DrugLabelGenerationResult", result) ||
      !bounded(result)
    )
      return false;
    const draft = result.drug_label_extraction;
    if (
      !same(draft.binding, {
        source: source.binding,
        source_projection_hash: await digest(source),
        raw_bytes_hash: source.raw_bytes_hash,
        instructions_digest: instructionsDigest,
      })
    )
      return false;
    const proposals = new Set();
    for (const field of draft.fields) {
      const key = canonical(field),
        spans = new Set();
      if (
        proposals.has(key) ||
        !meaningful(field.review_question) ||
        bytes(field.review_question) > 8000
      )
        return false;
      proposals.add(key);
      for (const span of field.spans) {
        const id = `${span.start}:${span.end}`;
        if (
          spans.has(id) ||
          span.start >= span.end ||
          span.end > source.codepoint_length ||
          Array.from(span.quote).length !== span.end - span.start ||
          documentCodepointSlice(source.text, span.start, span.end) !== span.quote
        )
          return false;
        spans.add(id);
      }
    }
    const explanation = structuredClone(fixed.explanation);
    explanation.summary = explanation.summary.replace("{count}", String(draft.fields.length));
    for (const section of explanation.sections) section.source_ids = [source.source_id];
    return current() && same(result, { ...explanation, drug_label_extraction: draft });
  } catch {
    return false;
  }
}
function oldClock(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/u.test(value)) return false;
  return documentClock(value + ".000000Z");
}
function usage(run) {
  const r = run.usage_receipt;
  if (r === null)
    return (
      run.input_tokens === null &&
      run.output_tokens === null &&
      run.usage_receipt_status === "pending" &&
      ["queued", "running", "cancelled"].includes(run.status)
    );
  if (
    !drugLabelTaskSchemaMatches("DrugLabelUsageReceipt", r) ||
    run.usage_receipt_status !== "recorded" ||
    r.run_id !== run.run_id ||
    r.status !== run.status ||
    r.input_tokens !== run.input_tokens ||
    r.output_tokens !== run.output_tokens
  )
    return false;
  if (
    (r.model_call_attempted === false && (r.input_tokens !== 0 || r.output_tokens !== 0)) ||
    (r.model_call_attempted === null && (r.input_tokens !== null || r.output_tokens !== null))
  )
    return false;
  return run.status !== "succeeded" || r.model_call_attempted === true;
}
export async function verifyDrugLabelRun(run, expected = {}, options = {}) {
  try {
    const { current = () => true, auditOnly = false, allowFrozenAudit = false } = options;
    if (
      !current() ||
      typeof auditOnly !== "boolean" ||
      (auditOnly && !allowFrozenAudit) ||
      !drugLabelTaskSchemaMatches("DrugLabelRunDetail", run) ||
      !bounded(run) ||
      (expected.runId !== undefined &&
        expected.runId !== null &&
        (!uuid(expected.runId) || run.run_id !== expected.runId)) ||
      !oldClock(run.create_time) ||
      (run.start_time !== null && !oldClock(run.start_time)) ||
      (run.finish_time !== null && !oldClock(run.finish_time)) ||
      !usage(run)
    )
      return false;
    const f = run.drug_label_findings,
      a = run.drug_label_artifact,
      b = f.drug_label_binding,
      m = run.context_metadata,
      source = f.drug_label_source;
    if (
      !drugLabelTaskInputValid(f.input) ||
      f.input.drug_label_source_binding_id !== run.drug_label_source_binding_id ||
      !same(f.context.drug_label_binding, b) ||
      !(await contextProof(
        { ...f.context, drug_label_source: source },
        f.drug_label_source_record,
        m,
        run.evidence,
        expected,
        options
      )) ||
      !same(b, await bindingFor(source))
    )
      return false;
    if (
      a.run_id !== run.run_id ||
      a.source_binding_id !== run.drug_label_source_binding_id ||
      a.source_binding_id !== b.source.source_binding_id ||
      a.source_binding_hash !== (await digest(b)) ||
      a.context_digest !== run.context_digest ||
      run.context_digest !== m.context_digest ||
      a.created_at < f.context.snapshot_time ||
      !documentClock(a.created_at) ||
      (a.accepted_at !== null && (!documentClock(a.accepted_at) || a.accepted_at < a.created_at)) ||
      new Set([a.create_event_id, a.receipt_event_id, a.accept_event_id].filter((x) => x !== null))
        .size !==
        [a.create_event_id, a.receipt_event_id, a.accept_event_id].filter((x) => x !== null).length
    )
      return false;
    const tuple = [a.accept_event_id, a.accepted_at, a.result_hash, a.result_bytes];
    if (
      tuple.some((x) => x !== null) !== tuple.every((x) => x !== null) ||
      (a.receipt_event_id === null) !== (run.usage_receipt === null)
    )
      return false;
    if (run.usage_receipt !== null) {
      const r = run.usage_receipt;
      if (
        r.source_binding_hash !== a.source_binding_hash ||
        r.input_hash !== a.input_hash ||
        r.evidence_hash !== a.evidence_hash ||
        r.metadata_hash !== a.metadata_hash ||
        r.result_hash !== a.result_hash
      )
        return false;
    }
    if (run.status === "succeeded") {
      if (
        tuple.some((x) => x === null) ||
        !run.usage_receipt ||
        run.usage_receipt.lease_token === null ||
        !(await verifyDrugLabelResult(run.result, source, m.instructions_digest, { current })) ||
        (await documentBytesHash(canonical(run.result))) !== a.result_hash ||
        bytes(run.result) !== a.result_bytes
      )
        return false;
    } else if (run.result !== null || tuple.some((x) => x !== null)) return false;
    return current();
  } catch {
    return false;
  }
}
function validationClock(value) {
  return (
    value === null ||
    (typeof value === "string" &&
      /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{6})?$/u.test(value) &&
      !value.endsWith(".000000") &&
      documentClock(value.replace(" ", "T") + (value.includes(".") ? "Z" : ".000000Z")))
  );
}
export async function verifyDrugLabelTrace(trace, run, expected = {}, options = {}) {
  try {
    const { current = () => true, allowFrozenAudit = false } = options;
    if (
      !allowFrozenAudit ||
      !current() ||
      !drugLabelTaskSchemaMatches("DrugLabelRunTrace", trace) ||
      !bounded(trace) ||
      !(await verifyDrugLabelRun(run, expected, {
        ...options,
        auditOnly: run.drug_label_findings.drug_label_source_record.audit_only,
      }))
    )
      return false;
    const base = Object.fromEntries(
      Object.entries(trace).filter(([key]) => !traceKeys.includes(key))
    );
    if (
      !(await verifyDrugLabelRun(base, expected, { ...options, auditOnly: true })) ||
      !same(trace.drug_label_artifact, run.drug_label_artifact) ||
      trace.status !== run.status ||
      !same(trace.result, run.result) ||
      !same(trace.usage_receipt, run.usage_receipt)
    )
      return false;
    const a = trace.drug_label_artifact,
      f = trace.frozen_request,
      m = trace.context_metadata,
      p = f.provider_snapshot,
      v = f.feature_validation,
      ctx = trace.drug_label_findings.context;
    if (
      trace.requested_by !== a.requested_by ||
      p.provider_id !== trace.provider_id ||
      p.revision !== trace.provider_revision ||
      p.allows_patient_data !== true ||
      p.effective_output_limit > p.max_output_tokens ||
      !validationClock(v.validated_at) ||
      (v.validated_at === null) !== (v.validated_by === null) ||
      f.system_prompt !== fixed.system_prompt ||
      !meaningful(f.task_prompt) ||
      !same(f.payload.input, trace.drug_label_findings.input) ||
      !same(f.payload.context, ctx) ||
      !same(f.payload.tools, {}) ||
      !same(f.payload.evidence, trace.evidence) ||
      m.feature_revision !== v.feature_revision ||
      m.validation_status !== v.status ||
      m.model_version !== p.model
    )
      return false;
    if (
      a.prompt_hash !== (await digest([f.system_prompt, f.task_prompt])) ||
      m.instructions_digest !==
        (await documentBytesHash(f.system_prompt + "\n\n" + f.task_prompt)) ||
      !same(m, run.context_metadata) ||
      !same(trace.drug_label_findings.drug_label_source, run.drug_label_findings.drug_label_source)
    )
      return false;
    for (const [key, value, hash] of [
      ["input_json", f, a.input_hash],
      ["evidence_json", trace.evidence, a.evidence_hash],
      ["context_metadata_json", m, a.metadata_hash],
    ]) {
      const raw = trace.raw_frozen_json[key];
      if (!same(parseDrugLabelFrozenJson(raw), value) || (await documentBytesHash(raw)) !== hash)
        return false;
    }
    return current();
  } catch {
    return false;
  }
}
export const drugLabelTaskProofScope = Object.freeze({
  ordinary:
    "已核对当前可见完整Source、模型投影、逐字结果与绑定；原始Task三JSON字节哈希及私有HMAC作为服务端锚，浏览器未重建私有映射。",
  trace: "另按Super获授权原Task三JSON字符串逐字UTF8核对；私有HMAC seed不提供，未宣称浏览器重算。",
});
