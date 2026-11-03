import request from "@/utils/request";
import { providerSnapshotKeys } from "./providerRetrySnapshot";
import {
  supportCanonical as canonical,
  supportDigest as digest,
  supportId as uuid,
  supportHash as hash,
} from "../inpatientSupport";
import { documentUtf8, documentBytesHash, documentClock } from "./documentEvidence";
import { parseOriginalJson, scalarJsonValue } from "./researchCohortOriginalJson";
import {
  verifyResearchCase,
  researchCaseAnchors,
  researchCaseAnchorsValid,
} from "./researchCohortCases";
import {
  researchCohortResultPolicy as policy,
  researchWholePart,
  verifyResearchResult,
} from "./researchCohortResults";
const base = "/ai/research-cohort/tasks",
  object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => canonical(a) === canonical(b),
  keys = (v, n) => object(v) && same(Object.keys(v).sort(), [...n].sort()),
  positive = (v) => Number.isSafeInteger(v) && v > 0;
const states = ["queued", "running", "succeeded", "failed", "cancelled"],
  parts = ["source", "scope", "result", "task"];
const metaKeys = [
  "schema_version",
  "run_id",
  "feature_key",
  "status",
  "preview",
  "error_code",
  "error_message",
  "latency_ms",
  "create_time",
  "start_time",
  "finish_time",
  "split_artifacts",
  "research_cohort_case_id",
  "scope_id",
  "source_projection_hash",
  "source_binding_hash",
  "binding",
  "clinical_parts_available",
  "protected_hashes_are_opaque",
  "cancellation_pending",
  "usage",
];
const artifactKeys = [
  "case_id",
  "config_revision",
  "context_digest",
  "created_audit_event_id",
  "dispatch_event_id",
  "evidence_hash",
  "execution_snapshot_hash",
  "input_hash",
  "instructions_digest",
  "metadata_hash",
  "prompt_id",
  "prompt_snapshot_hash",
  "prompt_version",
  "provider_id",
  "provider_revision",
  "recorded_at",
  "requested_by",
  "run_id",
  "schema_version",
  "scope_id",
  "source_binding_hash",
  "source_bytes",
  "source_projection_hash",
  "usage_event_id",
];
const rawNames = ["input_json", "evidence_json", "context_metadata_json"],
  rawHash = ["input_hash", "evidence_hash", "metadata_hash"];
const id = (v) => {
  if (!uuid(v)) throw new Error("科研任务需要规范UUID");
  return v;
};
const audit = (v = { auditOnly: false }) => {
  if (!keys(v, ["auditOnly"]) || typeof v.auditOnly !== "boolean")
    throw new Error("请明确科研审计读取方式");
  return { audit_only: v.auditOnly };
};
export function researchTaskSelectionValid(v) {
  try {
    return (
      object(v) &&
      Object.keys(v).every((k) => ["research_cohort_case_id", "question"].includes(k)) &&
      uuid(v.research_cohort_case_id) &&
      (!Object.hasOwn(v, "question") ||
        v.question === null ||
        (typeof v.question === "string" &&
          Array.from(v.question).length <= 2000 &&
          documentUtf8(v.question).length <= 8000)) &&
      scalarJsonValue(v)
    );
  } catch {
    return false;
  }
}
export function decodeResearchTaskResponse(raw) {
  const b =
    raw instanceof ArrayBuffer
      ? new Uint8Array(raw)
      : ArrayBuffer.isView(raw)
        ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
        : null;
  if (!b || b.byteLength < 1 || b.byteLength > policy.max_bytes + 128)
    throw new Error("完整科研任务独立回执超过8MiB或没有原UTF8字节");
  const v = parseOriginalJson(
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b),
    policy.max_bytes + 128
  );
  if (
    !keys(v, ["code", "msg", "data"]) ||
    v.code !== 200 ||
    typeof v.msg !== "string" ||
    !researchWholePart(v.data)
  )
    throw new Error("科研任务完整回执闭集无法核对");
  return v;
}
const read = (url, params = {}) =>
  request({ url, method: "get", params, responseType: "arraybuffer", retry: 0 }).then(
    decodeResearchTaskResponse
  );
export const getResearchTask = (runId, options) => read(`${base}/${id(runId)}`, audit(options));
export function getResearchTaskPart(runId, part, options) {
  if (!parts.includes(part)) throw new Error("请选择明确科研分件");
  return read(`${base}/${id(runId)}/parts/${part}`, audit(options));
}
export function createResearchTask(value, { preview = false } = {}) {
  if (!researchTaskSelectionValid(value) || typeof preview !== "boolean")
    throw new Error("只接受明确科研Case引用和原问题");
  return request({
    url: base,
    method: "post",
    params: { preview },
    data: JSON.stringify(value),
    headers: { "Content-Type": "application/json" },
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeResearchTaskResponse);
}
export const cancelResearchTask = (runId) =>
  request({
    url: `${base}/${id(runId)}/cancel`,
    method: "post",
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeResearchTaskResponse);
export function getResearchTasks(value = {}) {
  if (
    !object(value) ||
    Object.keys(value).some(
      (k) => !["case_id", "status", "page", "size", "audit_only"].includes(k)
    ) ||
    (Object.hasOwn(value, "case_id") && !uuid(value.case_id)) ||
    (Object.hasOwn(value, "status") && !states.includes(value.status)) ||
    (Object.hasOwn(value, "page") && (!positive(value.page) || value.page > 100000)) ||
    (Object.hasOwn(value, "size") && (!positive(value.size) || value.size > 100)) ||
    (Object.hasOwn(value, "audit_only") && typeof value.audit_only !== "boolean")
  )
    throw new Error("科研任务目录范围或分页无效");
  return read(base, value);
}
export function researchUsageValid(v) {
  try {
    if (
      !keys(v, ["input_tokens", "output_tokens", "complete", "model_call_attempted"]) ||
      ![null, true, false].includes(v.model_call_attempted) ||
      typeof v.complete !== "boolean" ||
      !["input_tokens", "output_tokens"].every(
        (k) => v[k] === null || (Number.isSafeInteger(v[k]) && v[k] >= 0)
      ) ||
      v.complete !== (v.input_tokens !== null && v.output_tokens !== null)
    )
      return false;
    if (v.model_call_attempted === false)
      return v.input_tokens === 0 && v.output_tokens === 0 && v.complete;
    return v.model_call_attempted !== null || (v.input_tokens === null && v.output_tokens === null);
  } catch {
    return false;
  }
}
export async function verifyResearchTaskMetadata(
  v,
  { runId = null, caseId = null, current = () => true } = {}
) {
  try {
    if (
      !current() ||
      !keys(v, metaKeys) ||
      !scalarJsonValue(v) ||
      !uuid(v.run_id) ||
      !uuid(v.research_cohort_case_id) ||
      !uuid(v.scope_id) ||
      (runId !== null && v.run_id !== runId) ||
      (caseId !== null && v.research_cohort_case_id !== caseId) ||
      v.schema_version !== "research_cohort_task_metadata_v1" ||
      v.feature_key !== "research_cohort" ||
      !states.includes(v.status) ||
      typeof v.preview !== "boolean" ||
      v.split_artifacts !== true ||
      !documentClock(v.create_time) ||
      !["start_time", "finish_time"].every(
        (k) => v[k] === null || (documentClock(v[k]) && v[k] >= v.create_time)
      ) ||
      (v.finish_time !== null && v.start_time !== null && v.finish_time < v.start_time) ||
      !["error_code", "error_message"].every((k) => v[k] === null || typeof v[k] === "string") ||
      (v.latency_ms !== null && (!Number.isSafeInteger(v.latency_ms) || v.latency_ms < 0)) ||
      !["source_projection_hash", "source_binding_hash"].every((k) => hash(v[k])) ||
      !["clinical_parts_available", "protected_hashes_are_opaque", "cancellation_pending"].every(
        (k) => typeof v[k] === "boolean"
      ) ||
      v.protected_hashes_are_opaque === v.clinical_parts_available ||
      !researchUsageValid(v.usage)
    )
      return false;
    if (v.clinical_parts_available) {
      if (
        !researchCaseAnchorsValid(v.binding) ||
        v.binding.case_id !== v.research_cohort_case_id ||
        v.binding.scope_id !== v.scope_id ||
        v.binding.projection_hash !== v.source_projection_hash ||
        (await digest(v.binding)) !== v.source_binding_hash
      )
        return false;
    } else if (v.binding !== null) return false;
    if (
      (v.status === "queued" &&
        (v.start_time !== null ||
          v.finish_time !== null ||
          v.usage.model_call_attempted !== false)) ||
      (v.status === "running" && (v.start_time === null || v.finish_time !== null)) ||
      (v.status === "succeeded" &&
        (v.start_time === null ||
          v.finish_time === null ||
          v.usage.model_call_attempted !== true ||
          v.error_code !== null ||
          v.error_message !== null)) ||
      (v.status === "failed" && v.finish_time === null) ||
      (v.status === "cancelled" && !v.cancellation_pending && v.finish_time === null) ||
      (v.cancellation_pending &&
        (v.status !== "cancelled" ||
          v.finish_time !== null ||
          v.usage.model_call_attempted !== null))
    )
      return false;
    return current();
  } catch {
    return false;
  }
}
export function researchTaskDirectoryValid(v, { page = 1, size = 20, caseId = null } = {}) {
  try {
    const names = [
      "run_id",
      "feature_key",
      "status",
      "preview",
      "create_time",
      "finish_time",
      "case_id",
      "scope_id",
      "source_projection_hash",
      "source_binding_hash",
      "schema_version",
      "detail_required",
      "no_clinical_body_in_directory",
    ];
    return (
      keys(v, ["items", "page", "size", "total"]) &&
      v.page === page &&
      v.size === size &&
      positive(page) &&
      positive(size) &&
      size <= 100 &&
      Number.isSafeInteger(v.total) &&
      v.total >= 0 &&
      Array.isArray(v.items) &&
      v.items.length === Math.max(0, Math.min(size, v.total - (page - 1) * size)) &&
      new Set(v.items.map((r) => r.run_id)).size === v.items.length &&
      v.items.every(
        (r) =>
          keys(r, names) &&
          r.schema_version === "research_cohort_task_directory_item_v1" &&
          uuid(r.run_id) &&
          uuid(r.case_id) &&
          uuid(r.scope_id) &&
          (caseId === null || r.case_id === caseId) &&
          r.feature_key === "research_cohort" &&
          states.includes(r.status) &&
          typeof r.preview === "boolean" &&
          documentClock(r.create_time) &&
          (r.finish_time === null || documentClock(r.finish_time)) &&
          hash(r.source_projection_hash) &&
          hash(r.source_binding_hash) &&
          r.detail_required === true &&
          r.no_clinical_body_in_directory === true
      )
    );
  } catch {
    return false;
  }
}
function promptValid(p, a) {
  if (
    !keys(p, [
      "schema_version",
      "prompt_id",
      "prompt_version",
      "origin",
      "catalog_version",
      "native_task_version",
      "system_prompt",
      "task_prompt",
      "instructions_digest",
    ]) ||
    p.schema_version !== "research_prompt_snapshot_v1" ||
    p.system_prompt !== policy.system_prompt ||
    p.native_task_version !== policy.native_task_version ||
    typeof p.catalog_version !== "string" ||
    p.catalog_version.length === 0 ||
    typeof p.task_prompt !== "string" ||
    !p.task_prompt.replace(/\ufeff/gu, "").trim() ||
    documentUtf8(p.task_prompt).length > 65535 ||
    p.prompt_id !== a.prompt_id ||
    p.prompt_version !== a.prompt_version ||
    p.instructions_digest !== a.instructions_digest
  )
    return false;
  return p.origin === "packaged_catalog"
    ? p.prompt_id === null &&
        p.prompt_version === 0 &&
        p.task_prompt === policy.packaged_task_prompt
    : p.origin === "database_version" && uuid(p.prompt_id) && positive(p.prompt_version);
}
function executionValid(e, a, p, metadata) {
  if (
    !keys(e, [
      "schema_version",
      "feature_key",
      "requester_epoch",
      "configuration",
      "provider_snapshot",
      "feature_validation",
    ]) ||
    e.schema_version !== "research_execution_snapshot_v1" ||
    e.feature_key !== "research_cohort" ||
    !keys(e.requester_epoch, ["user_id", "user_role", "token_invalid_before"]) ||
    e.requester_epoch.user_id !== a.requested_by ||
    !["super_admin", "admin", "director"].includes(e.requester_epoch.user_role) ||
    (e.requester_epoch.token_invalid_before !== null &&
      !documentClock(e.requester_epoch.token_invalid_before))
  )
    return false;
  const c = e.configuration,
    v = e.provider_snapshot,
    f = e.feature_validation;
  if (
    !keys(c, ["revision", "enabled", "allowed_roles", "daily_limit", "active_prompt_id"]) ||
    c.revision !== a.config_revision ||
    ![0, 1].includes(c.enabled) ||
    !positive(c.daily_limit) ||
    c.active_prompt_id !== p.prompt_id ||
    !Array.isArray(c.allowed_roles) ||
    new Set(c.allowed_roles).size !== c.allowed_roles.length ||
    !c.allowed_roles.every((x) => typeof x === "string") ||
    (e.requester_epoch.user_role !== "super_admin" &&
      !c.allowed_roles.includes(e.requester_epoch.user_role))
  )
    return false;
  if (
    !providerSnapshotKeys(v, [
      "provider_id",
      "revision",
      "name",
      "kind",
      "api_base",
      "model",
      "timeout_seconds",
      "max_output_tokens",
      "validation_report",
      "temperature",
      "allows_patient_data",
      "effective_output_limit",
    ]) ||
    v.provider_id !== a.provider_id ||
    v.revision !== a.provider_revision ||
    !positive(v.provider_id) ||
    !positive(v.revision) ||
    !["chat", "responses"].includes(v.kind) ||
    !["name", "api_base", "model", "validation_report"].every((k) => typeof v[k] === "string") ||
    !v.model.trim() ||
    !Number.isFinite(v.temperature) ||
    !Number.isSafeInteger(v.timeout_seconds) ||
    v.timeout_seconds < 1 ||
    v.timeout_seconds > 300 ||
    !positive(v.max_output_tokens) ||
    v.max_output_tokens > 1000000 ||
    !positive(v.effective_output_limit) ||
    v.effective_output_limit > v.max_output_tokens ||
    v.allows_patient_data !== true
  )
    return false;
  if (
    !keys(f, ["status", "note", "validated_by", "validated_at", "feature_revision"]) ||
    !["validated", "unvalidated", "revoked"].includes(f.status) ||
    typeof f.note !== "string" ||
    (f.validated_by !== null && !positive(f.validated_by)) ||
    (f.validated_at !== null && !documentClock(f.validated_at)) ||
    f.feature_revision !== a.config_revision
  )
    return false;
  return metadata.preview
    ? e.requester_epoch.user_role === "super_admin"
    : c.enabled === 1 && f.status === "validated";
}
export async function verifyResearchTaskParts(
  metadata,
  value,
  { auditOnly = false, current = () => true } = {}
) {
  try {
    const expected = metadata.status === "succeeded" ? parts : ["source", "scope", "task"];
    if (
      typeof auditOnly !== "boolean" ||
      !(await verifyResearchTaskMetadata(metadata, { current })) ||
      !metadata.clinical_parts_available ||
      !keys(value, expected) ||
      !Object.values(value).every(researchWholePart)
    )
      return false;
    const t = value.task,
      a = t?.artifact,
      p = t?.prompt_snapshot,
      e = t?.execution_snapshot,
      b = t?.source_binding;
    if (
      !keys(t, [
        ...rawNames,
        ...rawHash,
        "schema_version",
        "run_id",
        "artifact",
        "source_binding",
        "prompt_snapshot",
        "execution_snapshot",
        "case_metadata",
      ]) ||
      t.schema_version !== "research_cohort_task_part_v1" ||
      t.run_id !== metadata.run_id ||
      !keys(a, artifactKeys) ||
      a.run_id !== metadata.run_id ||
      a.case_id !== metadata.research_cohort_case_id ||
      a.scope_id !== metadata.scope_id ||
      a.schema_version !== "research_cohort_run_artifact_v1" ||
      !documentClock(a.recorded_at) ||
      !positive(a.requested_by) ||
      !positive(a.created_audit_event_id) ||
      !["provider_id", "provider_revision", "config_revision"].every((k) => positive(a[k])) ||
      !["dispatch_event_id", "usage_event_id"].every((k) => a[k] === null || positive(a[k])) ||
      new Set(
        [a.created_audit_event_id, a.dispatch_event_id, a.usage_event_id].filter((x) => x !== null)
      ).size !==
        [a.created_audit_event_id, a.dispatch_event_id, a.usage_event_id].filter((x) => x !== null)
          .length ||
      !same(b, metadata.binding) ||
      !promptValid(p, a) ||
      !executionValid(e, a, p, metadata)
    )
      return false;
    if (
      (metadata.status === "queued" &&
        (a.dispatch_event_id !== null || a.usage_event_id !== null)) ||
      (metadata.status === "running" && a.usage_event_id !== null) ||
      (metadata.cancellation_pending && a.usage_event_id !== null) ||
      (["succeeded", "failed", "cancelled"].includes(metadata.status) &&
        !metadata.cancellation_pending &&
        (a.usage_event_id === null ||
          (metadata.usage.model_call_attempted !== false && a.dispatch_event_id === null)))
    )
      return false;
    if (
      (await digest(b)) !== a.source_binding_hash ||
      (await digest(p)) !== a.prompt_snapshot_hash ||
      (await digest(e)) !== a.execution_snapshot_hash ||
      (await documentBytesHash(p.system_prompt + "\n\n" + p.task_prompt)) !==
        a.instructions_digest ||
      (await digest(value.source)) !== a.source_projection_hash ||
      a.source_projection_hash !== metadata.source_projection_hash ||
      a.source_binding_hash !== metadata.source_binding_hash ||
      documentUtf8(canonical(value.source)).length !== a.source_bytes ||
      a.source_bytes > policy.max_bytes
    )
      return false;
    const full = { ...t.case_metadata, snapshot: value.scope, public_source: value.source },
      verified = await verifyResearchCase(full, {
        caseId: a.case_id,
        scopeId: a.scope_id,
        auditOnly,
        current,
      });
    if (
      !verified?.fullOriginalVerified ||
      !same(researchCaseAnchors(full), b) ||
      value.source.external_model_use !== "recorded_permitted" ||
      a.recorded_at < value.source.captured_at
    )
      return false;
    const parsed = {};
    for (let i = 0; i < rawNames.length; i++) {
      const k = rawNames[i],
        h = rawHash[i];
      if (
        typeof t[k] !== "string" ||
        documentUtf8(t[k]).length > 65535 ||
        t[h] !== a[h] ||
        (await documentBytesHash(t[k])) !== a[h]
      )
        return false;
      parsed[k] = parseOriginalJson(t[k], 65535);
    }
    const question = parsed.input_json.question;
    if (!researchTaskSelectionValid({ research_cohort_case_id: a.case_id, question })) return false;
    const input = {
        schema_version: "research_cohort_task_ref_v1",
        research_cohort_case_id: a.case_id,
        source_projection_hash: a.source_projection_hash,
        source_binding_hash: a.source_binding_hash,
        prompt_snapshot_hash: a.prompt_snapshot_hash,
        execution_snapshot_hash: a.execution_snapshot_hash,
        question,
      },
      evidence = [
        {
          kind: "recorded_research_cohort",
          source_id: value.source.source_id,
          source_projection_hash: a.source_projection_hash,
          source_binding_hash: a.source_binding_hash,
        },
      ],
      meta = {
        schema_version: "research_cohort_task_metadata_v1",
        case_id: a.case_id,
        scope_id: a.scope_id,
        source_id: value.source.source_id,
        scope_token: value.source.scope_token,
        public_manifest_hash: value.source.member_manifest_hash,
        instructions_digest: a.instructions_digest,
        model_version: e.provider_snapshot.model,
      };
    if (
      !same(parsed.input_json, input) ||
      !same(parsed.evidence_json, evidence) ||
      !same(parsed.context_metadata_json, meta) ||
      t.input_json !== canonical(input) ||
      t.evidence_json !== canonical(evidence) ||
      t.context_metadata_json !== canonical(meta) ||
      (await digest({
        source_binding: b,
        question,
        instructions_digest: a.instructions_digest,
        execution_snapshot_hash: a.execution_snapshot_hash,
      })) !== a.context_digest
    )
      return false;
    if (
      metadata.status === "succeeded" &&
      !(await verifyResearchResult(value.result, value.source, { current }))
    )
      return false;
    return current();
  } catch {
    return false;
  }
}
