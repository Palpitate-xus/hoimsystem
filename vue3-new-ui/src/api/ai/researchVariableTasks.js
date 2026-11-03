import request from "@/utils/request";
import {
  supportCanonical as canonical,
  supportDigest as digest,
  supportId as uuid,
  supportHash as hash,
} from "../inpatientSupport";
import { documentClock, documentUtf8, documentBytesHash } from "./documentEvidence";
import {
  researchVariableFixed as fixed,
  researchVariableSchemaMatches as schema,
  researchVariableWhole as whole,
  researchVariableBytes as bytes,
  parseResearchVariableJson,
  verifyResearchVariablePrivateScope,
  verifyResearchVariableResult,
} from "./researchVariableProofs";

const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  own = (v, k) => Object.hasOwn(v, k),
  same = (a, b) => canonical(a) === canonical(b),
  keys = (v, n) => object(v) && same(Object.keys(v).sort(), [...n].sort());
const pick = (v, n) => Object.fromEntries(n.map((k) => [k, v[k]])),
  omit = (v, n) => Object.fromEntries(Object.entries(v).filter(([k]) => !n.includes(k))),
  positive = (v) => Number.isSafeInteger(v) && v > 0 && v <= 2147483647;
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
  "requested_by",
  "error_code",
  "error_message",
  "latency_ms",
  "create_time",
  "start_time",
  "finish_time",
  "feature_name",
  "requires_human_review",
  "context_metadata",
  "research_variable_batch_id",
  "research_variable_artifact",
  "research_variable_findings",
  "result",
  "result_reference",
  "usage_receipt",
  "usage_receipt_status",
  "input_tokens",
  "output_tokens",
  "automatic_clinical_write",
  "automatic_export",
  "frozen_audit",
  "parts",
];
const partNames = ["binding", "source", "scope", "result", "receipt"];
export function researchVariableRunHasNativeMarkers(value) {
  try {
    if (!object(value)) return false;
    if (
      value.feature_key === fixed.feature_key ||
      [
        "research_variable_task_trace_v1",
        "research_variable_result_ref_v1",
        "research_variable_task_snapshot_v1",
      ].includes(value.schema_version) ||
      [
        "research_variable_batch_id",
        "research_variable_artifact",
        "research_variable_findings",
      ].some((k) => own(value, k))
    )
      return true;
    if (
      (object(value.result) &&
        (own(value.result, "research_variable_extraction") ||
          value.result.schema_version === "research_variable_result_ref_v1")) ||
      value.result_reference?.schema_version === "research_variable_result_ref_v1" ||
      value.input_mode === fixed.input_mode ||
      (object(value.input) && own(value.input, fixed.reference_key))
    )
      return true;
    if (
      value.source_domain === fixed.source_domain ||
      (object(value.selected_sources) && own(value.selected_sources, fixed.reference_key)) ||
      value.scope?.source_domain === fixed.source_domain ||
      (object(value.scope?.selected_sources) &&
        own(value.scope.selected_sources, fixed.reference_key))
    )
      return true;
    if (
      value.context_metadata?.source_domain === fixed.source_domain ||
      value.operational_findings?.source_domain === fixed.source_domain
    )
      return true;
    for (const root of [value.frozen_request, value.frozen_snapshot]) {
      const input = root?.payload?.input,
        context = root?.payload?.context;
      if (
        (object(input) && own(input, fixed.reference_key)) ||
        (object(context?.scope?.selected_sources) &&
          own(context.scope.selected_sources, fixed.reference_key)) ||
        context?.scope?.source_domain === fixed.source_domain ||
        root?.schema_version === "research_variable_task_snapshot_v1"
      )
        return true;
    }
    return false;
  } catch {
    return true;
  }
}
export async function researchVariableBindingReference(binding) {
  return {
    schema_version: "research_variable_task_binding_ref_v1",
    batch_id: binding.batch_id,
    scope_id: binding.request_authorization.scope_id,
    requested_by: binding.request_authorization.requested_by,
    binding_hash: await digest(binding),
    request_authorization_hash: binding.request_authorization_hash,
    source_projection_hash: binding.source_projection_hash,
    private_scope_hash: binding.private_scope_hash,
  };
}
// A preview has no Run. Both preview and Run use this same complete Source,
// Scope and request-purpose proof instead of manufacturing a synthetic Run.
export async function verifyResearchVariableBinding(
  binding,
  source,
  privateScope,
  { batchId = null, current = () => true } = {}
) {
  try {
    if (
      !current() ||
      !schema("VariableTaskBinding", binding) ||
      !whole(binding, fixed.max_binding_bytes) ||
      binding.request_authorization_hash !== (await digest(binding.request_authorization)) ||
      (batchId !== null && binding.batch_id !== batchId)
    )
      return false;
    const access = binding.request_authorization,
      scope = privateScope.snapshot.capture.scope_original,
      patients = access.patient_authorizations;
    if (
      !same(
        patients.map((row) => row.patient_id),
        [...new Set(patients.map((row) => row.patient_id))].sort((a, b) => a - b)
      ) ||
      new Set(patients.map((row) => row.authorization_id)).size !== patients.length ||
      binding.source_id !==
        `research_variables:${binding.batch_id}:${binding.batch_content_hash.slice(0, 12)}` ||
      source.external_model_use !== "recorded_permitted" ||
      !same(
        patients.map((row) => row.patient_id),
        scope.payload.patient_ids
      ) ||
      access.scope_id !== scope.identity.scope_id ||
      access.scope_content_hash !== scope.content_hash ||
      access.scope_governance_hash !== scope.governance_hash ||
      (access.actor_token_invalid_before !== null &&
        !documentClock(access.actor_token_invalid_before))
    )
      return false;
    return (
      (await verifyResearchVariablePrivateScope(privateScope, source, binding, { current })) &&
      bytes(source) === binding.source_bytes &&
      source.source_id === binding.source_id &&
      source.documents_hash === binding.documents_hash &&
      (await digest(source.recipe)) === binding.source_recipe_hash &&
      current()
    );
  } catch {
    return false;
  }
}
function receipt(value) {
  return (
    schema("VariableUsageReceipt", value) &&
    value.complete === (value.input_tokens !== null && value.output_tokens !== null) &&
    (value.model_call_attempted !== false ||
      (value.input_tokens === 0 && value.output_tokens === 0)) &&
    (value.model_call_attempted !== null ||
      (value.input_tokens === null && value.output_tokens === null))
  );
}
function phase(anchor) {
  for (const name of ["recorded_at", "actor_token_invalid_before", "claimed_at", "dispatched_at"])
    if (anchor[name] !== null && !documentClock(anchor[name])) return false;
  const claim = [anchor.claim_event_id, anchor.claim_lease, anchor.claimed_at],
    present = claim.map((v) => v !== null);
  if (
    present.some(Boolean) !== present.every(Boolean) ||
    (anchor.dispatch_event_id === null) !== (anchor.dispatched_at === null) ||
    (anchor.claimed_at !== null && anchor.claimed_at < anchor.recorded_at) ||
    (anchor.dispatched_at !== null &&
      (anchor.claimed_at === null || anchor.dispatched_at < anchor.claimed_at))
  )
    return false;
  const ids = [
    anchor.create_event_id,
    anchor.claim_event_id,
    anchor.dispatch_event_id,
    anchor.usage_event_id,
  ].filter((v) => v !== null);
  return new Set(ids).size === ids.length;
}
function runBasics(run, identifier, auditOnly) {
  if (
    !keys(run, names) ||
    !uuid(identifier) ||
    run.run_id !== identifier ||
    run.feature_key !== fixed.feature_key ||
    run.patient_id !== null ||
    run.encounter_ref !== null ||
    !["queued", "running", "succeeded", "failed", "cancelled"].includes(run.status) ||
    ![0, 1].includes(run.preview) ||
    !Number.isSafeInteger(run.prompt_version) ||
    run.prompt_version < 0 ||
    !positive(run.provider_revision) ||
    !positive(run.requested_by) ||
    typeof run.feature_name !== "string" ||
    run.requires_human_review !== true ||
    run.automatic_clinical_write !== false ||
    run.automatic_export !== false ||
    run.result !== null ||
    run.frozen_audit !== auditOnly ||
    !hash(run.context_digest) ||
    !uuid(run.research_variable_batch_id) ||
    !keys(run.research_variable_findings, ["binding"]) ||
    !schema("VariableBindingReference", run.research_variable_findings.binding) ||
    !schema("VariableTaskAnchorRecord", run.research_variable_artifact) ||
    !phase(run.research_variable_artifact)
  )
    return false;
  for (const clock of ["create_time", "start_time", "finish_time"])
    if (run[clock] !== null && !documentClock(run[clock])) return false;
  if (
    run.create_time === null ||
    (run.latency_ms !== null && (!Number.isSafeInteger(run.latency_ms) || run.latency_ms < 0)) ||
    (run.error_code !== null && typeof run.error_code !== "string") ||
    (run.error_message !== null && typeof run.error_message !== "string")
  )
    return false;
  const a = run.research_variable_artifact,
    floor = (at) => at.replace(/\.\d{6}Z$/u, ".000000Z");
  if (
    run.create_time !== floor(a.recorded_at) ||
    (a.claimed_at === null ? run.start_time !== null : run.start_time !== floor(a.claimed_at))
  )
    return false;
  if (
    a.run_id !== identifier ||
    a.batch_id !== run.research_variable_batch_id ||
    a.requested_by !== run.requested_by ||
    a.context_digest !== run.context_digest
  )
    return false;
  const prefix = auditOnly ? "/ai/admin/runs" : "/ai/runs";
  if (
    !keys(run.parts, partNames) ||
    partNames.some(
      (name) => run.parts[name] !== `${prefix}/${identifier}/research-variables/${name}`
    )
  )
    return false;
  if (run.usage_receipt_status === "pending") {
    if (
      run.usage_receipt !== null ||
      run.input_tokens !== null ||
      run.output_tokens !== null ||
      a.usage_event_id !== null ||
      run.latency_ms !== null
    )
      return false;
    if (run.status === "queued")
      return (
        a.claim_event_id === null &&
        a.dispatch_event_id === null &&
        run.start_time === null &&
        run.finish_time === null &&
        run.result_reference === null
      );
    if (run.status === "running")
      return (
        a.claim_event_id !== null &&
        run.start_time !== null &&
        run.finish_time === null &&
        run.result_reference === null
      );
    return (
      run.status === "cancelled" &&
      run.error_code === "TASK_CANCELLED" &&
      a.dispatch_event_id !== null &&
      run.finish_time !== null &&
      run.result_reference === null
    );
  }
  if (
    run.usage_receipt_status !== "recorded" ||
    !receipt(run.usage_receipt) ||
    a.usage_event_id === null ||
    run.input_tokens !== run.usage_receipt.input_tokens ||
    run.output_tokens !== run.usage_receipt.output_tokens ||
    !["succeeded", "failed", "cancelled"].includes(run.status) ||
    run.finish_time === null ||
    run.latency_ms === null
  )
    return false;
  return run.status === "succeeded"
    ? schema("VariableResultReference", run.result_reference) &&
        a.dispatch_event_id !== null &&
        run.usage_receipt.model_call_attempted === true
    : run.result_reference === null;
}
function sourceParts(parts, reference) {
  if (
    !keys(parts, [
      "binding",
      "source",
      "scope",
      "receipt",
      ...(own(parts, "result") ? ["result"] : []),
    ]) ||
    !keys(parts.binding, ["schema_version", "binding"]) ||
    parts.binding.schema_version !== "research_variable_task_binding_part_v1" ||
    !keys(parts.source, ["schema_version", "binding", "source"]) ||
    parts.source.schema_version !== "research_variable_task_source_part_v1" ||
    !keys(parts.scope, ["schema_version", "binding", "private_scope"]) ||
    parts.scope.schema_version !== "research_variable_task_scope_part_v1" ||
    !keys(parts.receipt, ["schema_version", "binding", "receipt_status", "usage_receipt"]) ||
    parts.receipt.schema_version !== "research_variable_receipt_part_v1"
  )
    return false;
  return ["source", "scope", "receipt"].every((name) => same(parts[name].binding, reference));
}
async function verifyTrace(trace, run, binding, reference, current) {
  if (
    !keys(trace, [
      "schema_version",
      "run",
      "frozen_request",
      "frozen_evidence",
      "frozen_context_metadata",
      "raw_frozen_json",
      "research_variable_artifact",
      "request_authorization",
      "request_authorization_hash",
      "result_reference",
      "usage_receipt",
      "parts",
      "frozen_audit",
      "execution_current",
    ]) ||
    trace.schema_version !== "research_variable_task_trace_v1" ||
    trace.frozen_audit !== true ||
    trace.execution_current !== false ||
    !runBasics(trace.run, run.run_id, true) ||
    !same(omit(trace.run, ["parts", "frozen_audit"]), omit(run, ["parts", "frozen_audit"])) ||
    !same(trace.research_variable_artifact, run.research_variable_artifact) ||
    !same(trace.parts, trace.run.parts) ||
    !same(trace.result_reference, run.result_reference) ||
    !same(trace.usage_receipt, run.usage_receipt) ||
    !same(trace.request_authorization, binding.request_authorization) ||
    trace.request_authorization_hash !== binding.request_authorization_hash
  )
    return false;
  const f = trace.frozen_request,
    a = run.research_variable_artifact,
    m = run.context_metadata;
  if (
    !schema("VariableTaskSnapshot", f) ||
    !keys(trace.raw_frozen_json, ["input_json", "evidence_json", "context_metadata_json"]) ||
    !same(f.payload.context.research_variable_binding, reference) ||
    f.payload.input.research_variable_batch_id !== binding.batch_id ||
    !same(f.payload.context.question, f.payload.input.question) ||
    !same(f.payload.tools, {}) ||
    f.system_prompt !== fixed.system_prompt ||
    f.provider_snapshot.revision !== run.provider_revision ||
    f.prompt_origin.prompt_version !== run.prompt_version ||
    (f.prompt_origin.prompt_version === 0) !== (f.prompt_origin.prompt_id === null) ||
    f.provider_snapshot.effective_output_limit > f.provider_snapshot.max_output_tokens ||
    f.actor_epoch.token_invalid_before !==
      binding.request_authorization.actor_token_invalid_before ||
    f.actor_epoch.user_role !== binding.request_authorization.actor_role ||
    !same(f.payload.context.scope, {
      source_domain: fixed.source_domain,
      selected_sources: { research_variable_batch_id: binding.batch_id },
    }) ||
    !same(f.payload.context.missing_data, fixed.limitations)
  )
    return false;
  const provider = f.provider_snapshot;
  if (
    provider.allows_patient_data !== true ||
    typeof provider.temperature !== "number" ||
    !Number.isFinite(provider.temperature)
  )
    return false;
  const v = f.feature_validation;
  if (
    (v.validated_by === null) !== (v.validated_at === null) ||
    (v.validated_at !== null &&
      (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{6})?$/u.test(v.validated_at) ||
        v.validated_at.endsWith(".000000") ||
        !documentClock(
          v.validated_at.replace(" ", "T") + (v.validated_at.includes(".") ? "Z" : ".000000Z")
        )))
  )
    return false;
  if (
    (f.actor_epoch.token_invalid_before !== null &&
      f.actor_epoch.token_invalid_before > f.payload.context.snapshot_time) ||
    f.batch_publication.reviewed_at > f.payload.context.snapshot_time
  )
    return false;
  const inputs = [
    ["input_json", "input_hash", f],
    ["evidence_json", "evidence_hash", trace.frozen_evidence],
    ["context_metadata_json", "metadata_hash", trace.frozen_context_metadata],
  ];
  for (const [name, anchor, typed] of inputs) {
    const raw = trace.raw_frozen_json[name];
    if (
      typeof raw !== "string" ||
      bytes(raw) > fixed.max_run_text_bytes ||
      (await documentBytesHash(raw)) !== a[anchor] ||
      !same(parseResearchVariableJson(raw, fixed.max_run_text_bytes), typed) ||
      !current()
    )
      return false;
  }
  const evidence = [
    {
      source_id: binding.source_id,
      kind: "research_variable_batch",
      content_hash: binding.batch_content_hash,
      governance_hash: binding.batch_governance_hash,
      source_digest: binding.source_projection_hash,
      documents_hash: binding.documents_hash,
      coverage: "all_declared_recorded_candidates_no_inferred_absence_or_automatic_winner",
    },
  ];
  const context = f.payload.context,
    expected = {
      snapshot_time: context.snapshot_time,
      source_count: 1,
      department_ids: [],
      context_digest: await digest(context),
      clinical_context_fingerprint: await digest(omit(context, ["snapshot_time"])),
      missing_data: fixed.limitations,
      feature_revision: v.feature_revision,
      validation_status: v.status,
      tool_fingerprint: await digest({}),
      instructions_digest: await documentBytesHash(f.system_prompt + "\n\n" + f.task_prompt),
      model_version: provider.model,
      source_projection_hash: binding.source_projection_hash,
      request_authorization_hash: binding.request_authorization_hash,
    };
  return (
    same(m, expected) &&
    same(trace.frozen_context_metadata, m) &&
    same(f.payload.evidence, evidence) &&
    same(trace.frozen_evidence, evidence) &&
    (await digest([f.system_prompt, f.task_prompt])) === a.prompt_hash &&
    (await documentBytesHash(f.system_prompt + "\n\n" + f.task_prompt)) === a.instructions_digest &&
    (await digest({
      batch_id: binding.batch_id,
      content_hash: binding.batch_content_hash,
      governance: f.batch_publication,
      last_event_id: binding.batch_last_event_id,
    })) === binding.batch_governance_hash &&
    current()
  );
}
export async function verifyResearchVariableRun(
  run,
  parts,
  {
    runId = run?.run_id,
    batchId = null,
    auditOnly = false,
    trace = null,
    current = () => true,
  } = {}
) {
  try {
    if (
      typeof auditOnly !== "boolean" ||
      !current() ||
      !whole(run) ||
      !whole(parts.binding) ||
      !whole(parts.source) ||
      !whole(parts.scope) ||
      !whole(parts.receipt) ||
      !runBasics(run, runId, auditOnly)
    )
      return null;
    const b = parts.binding.binding,
      a = run.research_variable_artifact,
      m = run.context_metadata,
      s = parts.source.source;
    if (
      !(await verifyResearchVariableBinding(b, s, parts.scope.private_scope, { batchId, current }))
    )
      return null;
    const ref = await researchVariableBindingReference(b);
    if (
      !sourceParts(parts, ref) ||
      !same(run.research_variable_findings.binding, ref) ||
      a.batch_id !== b.batch_id ||
      a.scope_id !== b.request_authorization.scope_id ||
      a.requested_by !== b.request_authorization.requested_by ||
      a.task_acl_id !== b.request_authorization.acl_id ||
      a.actor_role !== b.request_authorization.actor_role ||
      a.actor_token_invalid_before !== b.request_authorization.actor_token_invalid_before ||
      a.batch_content_hash !== b.batch_content_hash ||
      a.scope_content_hash !== b.request_authorization.scope_content_hash ||
      a.scope_governance_hash !== b.request_authorization.scope_governance_hash ||
      a.request_authorization_hash !== b.request_authorization_hash ||
      a.source_bytes !== b.source_bytes ||
      a.binding_bytes !== bytes(b) ||
      a.binding_hash !== ref.binding_hash ||
      a.source_hash !== b.source_projection_hash
    )
      return null;
    const metadataKeys = [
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
      "source_projection_hash",
      "request_authorization_hash",
    ];
    if (
      !keys(m, metadataKeys) ||
      !documentClock(m.snapshot_time) ||
      m.snapshot_time !== a.recorded_at ||
      m.snapshot_time < parts.scope.private_scope.proof.governance.reviewed_at ||
      (b.request_authorization.actor_token_invalid_before !== null &&
        b.request_authorization.actor_token_invalid_before > m.snapshot_time) ||
      m.source_count !== 1 ||
      !same(m.department_ids, []) ||
      !hash(m.clinical_context_fingerprint) ||
      !same(m.missing_data, fixed.limitations) ||
      !positive(m.feature_revision) ||
      !["unreviewed", "pilot", "validated", "suspended"].includes(m.validation_status) ||
      typeof m.model_version !== "string" ||
      !m.model_version.length ||
      m.instructions_digest !== a.instructions_digest ||
      m.source_projection_hash !== b.source_projection_hash ||
      m.request_authorization_hash !== b.request_authorization_hash ||
      m.context_digest !== run.context_digest ||
      m.tool_fingerprint !== (await digest({})) ||
      (await digest(m)) !== a.metadata_hash ||
      !same(parts.receipt.usage_receipt, run.usage_receipt) ||
      parts.receipt.receipt_status !== run.usage_receipt_status
    )
      return null;
    if (run.status === "succeeded") {
      const p = parts.result,
        r = run.result_reference;
      if (
        !p ||
        !whole(p) ||
        !keys(p, ["schema_version", "binding", "reference", "result", "usage_receipt"]) ||
        p.schema_version !== "research_variable_result_part_v1" ||
        !same(p.binding, ref) ||
        !same(p.reference, r) ||
        !same(p.usage_receipt, run.usage_receipt) ||
        r.run_id !== runId ||
        r.accepted_lease !== a.claim_lease ||
        r.source_hash !== a.source_hash ||
        r.instructions_digest !== a.instructions_digest ||
        !documentClock(r.accepted_at) ||
        run.finish_time !== r.accepted_at.replace(/\.\d{6}Z$/u, ".000000Z") ||
        r.accepted_at < a.dispatched_at ||
        [a.create_event_id, a.claim_event_id, a.dispatch_event_id, a.usage_event_id].includes(
          r.accept_audit_event_id
        ) ||
        (await digest(p.result)) !== r.result_hash ||
        bytes(p.result) !== r.result_bytes ||
        !(await verifyResearchVariableResult(p.result, s, a.instructions_digest, { current }))
      )
        return null;
    } else if (own(parts, "result")) return null;
    if (trace !== null && (!whole(trace) || !(await verifyTrace(trace, run, b, ref, current))))
      return null;
    return current()
      ? {
          level:
            trace === null
              ? "literal_source_and_server_frozen_task_anchors"
              : "literal_source_and_raw_frozen_task",
          hmacIdentityBasis: fixed.hmac_validation_basis,
          automaticExport: false,
          automaticClinicalWrite: false,
        }
      : null;
  } catch {
    return null;
  }
}
export function decodeResearchVariableResponse(raw, { wrapped = true } = {}) {
  if (!(raw instanceof ArrayBuffer) && !ArrayBuffer.isView(raw))
    throw new Error("完整任务须按原UTF8分件读取");
  const data =
    raw instanceof ArrayBuffer
      ? new Uint8Array(raw)
      : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (!data.length || data.length > fixed.max_wire_bytes)
    throw new Error("完整任务分件超过8MiB，未截断");
  const value = parseResearchVariableJson(
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data)
  );
  if (!wrapped) return value;
  if (!keys(value, ["code", "msg", "data"]) || value.code !== 200 || typeof value.msg !== "string")
    throw new Error("任务外层回执闭集无效");
  return value.data;
}
const id = (value) => {
  if (!uuid(value)) throw new Error("任务须为明确规范UUID");
  return value;
};
const read = (url, params = {}, wrapped = true) =>
  request({ url, method: "get", params, responseType: "arraybuffer", retry: 0 }).then((raw) =>
    decodeResearchVariableResponse(raw, { wrapped })
  );
const write = (url, value) =>
  request({
    url,
    method: "post",
    data: JSON.stringify(value),
    headers: { "Content-Type": "application/json" },
    responseType: "arraybuffer",
    retry: 0,
  }).then((raw) => decodeResearchVariableResponse(raw));
export function researchVariableSelectionValid(value) {
  try {
    return (
      schema("VariableTaskSelection", value) &&
      whole(value, fixed.max_run_text_bytes) &&
      (!own(value, "question") ||
        value.question === null ||
        (Array.from(value.question).length <= 2000 && bytes(value.question) <= 8000))
    );
  } catch {
    return false;
  }
}
export function researchVariableTaskReceiptValid(
  value,
  { batchId, preview = null, bindingReference = null, auditOnly = false } = {}
) {
  try {
    return (
      typeof auditOnly === "boolean" &&
      runBasics(value, value?.run_id, auditOnly) &&
      uuid(batchId) &&
      value.research_variable_batch_id === batchId &&
      (preview === null || (typeof preview === "boolean" && value.preview === Number(preview))) &&
      (bindingReference === null ||
        same(value.research_variable_findings.binding, bindingReference))
    );
  } catch {
    return false;
  }
}
export const previewResearchVariableTask = (input) => {
  if (!researchVariableSelectionValid(input)) throw new Error("请明确所选变量批次和原样问题");
  return write("/ai/research-variables/context", input);
};
export const createResearchVariableTask = (input, { preview = false } = {}) => {
  if (!researchVariableSelectionValid(input) || typeof preview !== "boolean")
    throw new Error("完整任务选择或预览状态无效");
  return write("/ai/runs", { feature_key: fixed.feature_key, input, preview });
};
export const getResearchVariableTask = (value) => read(`/ai/runs/${id(value)}`);
export const getResearchVariableTrace = (value) => read(`/ai/admin/runs/${id(value)}`);
export function getResearchVariableTaskPart(value, part, { auditOnly = false } = {}) {
  if (!partNames.includes(part) || typeof auditOnly !== "boolean")
    throw new Error("完整分件名称或显式审计状态无效");
  return read(
    `/ai/${auditOnly ? "admin/" : ""}runs/${id(value)}/research-variables/${part}`,
    {},
    false
  );
}
export function getResearchVariableHistory({ batchId = null, limit = 30 } = {}) {
  if (batchId !== null) id(batchId);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error("历史页容量无效");
  return read("/ai/runs", {
    feature_key: fixed.feature_key,
    ...(batchId === null ? {} : { research_variable_batch_id: batchId }),
    limit,
  });
}
export const cancelResearchVariableTask = (value) => write(`/ai/runs/${id(value)}/cancel`, {});
export function feedbackResearchVariableTask(value, { outcome, comment = "" }) {
  if (
    !["accepted", "modified", "rejected"].includes(outcome) ||
    typeof comment !== "string" ||
    Array.from(comment).length > 2000 ||
    bytes(comment) > 8000
  )
    throw new Error("请明确填写人工复核意见");
  return write(`/ai/runs/${id(value)}/feedback`, { outcome, comment });
}
