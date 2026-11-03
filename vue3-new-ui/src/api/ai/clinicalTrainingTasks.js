import request from "@/utils/request";
import { providerSnapshotKeys } from "./providerRetrySnapshot";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "../sofaSchema";
import {
  trainingCanonical as canonical,
  trainingDigest as digest,
  trainingTextHash as textHash,
  trainingBytes as bytes,
  trainingId as id,
  trainingHash as hash,
  trainingKeys as keys,
  trainingSame as same,
  trainingPositive as positive,
  trainingClock as clock,
  trainingWhole as whole,
  trainingPick as pick,
  trainingScalar as scalar,
  decodeTrainingPart,
  decodeTrainingResponse,
  parseTrainingJson,
} from "./clinicalTrainingCore";
import { verifyTrainingSubmission, trainingStaffRoles } from "./clinicalTrainingSources";
import packed from "./clinicalTrainingTaskSchemas.json";
import fixed from "./clinicalTrainingTaskPolicy.json";

const schemas = decodeGeneratedSchemas(packed),
  BASE = "/ai/clinical-training",
  WIRE = "canonical_json_body_no_envelope";
const schema = (name, v) =>
    Object.hasOwn(schemas, name) && generatedSchemaMatches(schemas, name, v),
  nullable = (v, f) => v === null || f(v),
  distinct = (v) => Array.isArray(v) && new Set(v).size === v.length;
const bounded = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max,
  text = (v, min, max) => scalar(v) && Array.from(v).length >= min && Array.from(v).length <= max;
export function trainingTemperatureValid(raw) {
  if (typeof raw !== "string" || raw.length > 128) return false;
  const m = raw.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/u);
  if (!m) return false;
  const all = m[2] + (m[3] ?? ""),
    digits = all.replace(/^0+/u, "");
  if (!digits) return true;
  const exponent = Number(m[4] ?? 0);
  if (m[1] === "-" || !Number.isSafeInteger(exponent) || Math.abs(exponent) > 10000) return false;
  const position = m[2].length + exponent - (all.length - digits.length);
  return (
    position < 1 ||
    (position === 1 && (digits[0] < "2" || (digits[0] === "2" && /^0*$/u.test(digits.slice(1)))))
  );
}
export const trainingTaskPolicy = Object.freeze(structuredClone(fixed));
export const trainingTaskObjectives = Object.freeze({ ...fixed.objectives });
export const trainingTaskFormSchema = (name) =>
  Object.hasOwn(schemas, name) ? structuredClone(schemas[name]) : null;
export function trainingTaskSelectionValid(v) {
  return schema("TrainingTaskSelection", v);
}
export function trainingRunHasMarkers(value) {
  const seen = new Set(),
    stack = [value];
  let count = 0;
  while (stack.length) {
    const v = stack.pop();
    if (v === null || typeof v !== "object" || seen.has(v)) continue;
    seen.add(v);
    if (++count > 100000) return true;
    if (
      v.feature_key === "clinical_training" ||
      v.input_mode === "clinical_training_evidence" ||
      (typeof v.schema_version === "string" &&
        /^clinical_training_(?:task_|binding_part_|split_trace_|feedback_source_)/u.test(
          v.schema_version
        )) ||
      Object.hasOwn(v, "clinical_training_submission_id")
    )
      return true;
    for (const x of Object.values(v)) if (x !== null && typeof x === "object") stack.push(x);
  }
  return false;
}
export function verifyTrainingSharedDirectoryRow(v) {
  try {
    if (!trainingRunHasMarkers(v)) return false;
    const extra = ["provider_id", "feedback_count"];
    if (
      !keys(v, [...Object.keys(schemas.TrainingTaskMetadata.properties), ...extra]) ||
      !nullable(v.provider_id, positive) ||
      !bounded(v.feedback_count, 0, 2147483647)
    )
      return false;
    return verifyTrainingTaskMetadata(
      Object.fromEntries(Object.entries(v).filter(([key]) => !extra.includes(key)))
    );
  } catch {
    return false;
  }
}
export function verifyTrainingUsage(v) {
  return (
    schema("TrainingUsage", v) &&
    v.complete === (v.input_tokens !== null && v.output_tokens !== null) &&
    (v.model_call_attempted !== false || (v.input_tokens === 0 && v.output_tokens === 0)) &&
    (v.model_call_attempted !== null || (v.input_tokens === null && v.output_tokens === null))
  );
}
export function verifyTrainingTaskMetadata(
  v,
  { runId = null, submissionId = null, objective = null, requestedBy = null } = {}
) {
  try {
    if (
      !schema("TrainingTaskMetadata", v) ||
      !clock(v.create_time) ||
      !nullable(v.start_time, clock) ||
      !nullable(v.finish_time, clock) ||
      (v.start_time !== null && v.start_time < v.create_time) ||
      (v.finish_clock_basis === "not_finished") !== (v.finish_time === null) ||
      (v.parts_state === "available") !== (v.binding !== null) ||
      (v.usage === null) !== (v.usage_event_id === null) ||
      (v.usage !== null && !verifyTrainingUsage(v.usage)) ||
      (v.usage !== null && v.receipt_pending) ||
      (runId !== null && v.run_id !== runId) ||
      (requestedBy !== null && v.requested_by !== requestedBy)
    )
      return false;
    if (
      v.binding !== null &&
      ((submissionId !== null && v.binding.clinical_training_submission_id !== submissionId) ||
        (objective !== null && v.binding.objective !== objective))
    )
      return false;
    if (v.parts_state === "available") {
      if (
        v.status === "queued" &&
        (v.start_time !== null ||
          v.finish_time !== null ||
          v.usage !== null ||
          v.receipt_pending ||
          v.error_code !== null ||
          v.error_message !== null)
      )
        return false;
      if (
        v.status === "running" &&
        (v.start_time === null ||
          v.finish_time !== null ||
          v.usage !== null ||
          v.error_code !== null ||
          v.error_message !== null)
      )
        return false;
      if (["succeeded", "failed", "cancelled"].includes(v.status) && v.finish_time === null)
        return false;
      if (
        v.status === "succeeded" &&
        (v.start_time === null ||
          v.error_code !== null ||
          v.error_message !== null ||
          v.usage?.model_call_attempted !== true)
      )
        return false;
      if (
        (v.status === "failed" && v.usage === null) ||
        (v.status === "cancelled" && v.usage === null && !v.receipt_pending)
      )
        return false;
    }
    // Legacy terminal clocks retain seconds precision. They do not imply that a
    // cancellation preceded the original UTC6 claim within that same second.
    const begin = v.start_time ?? v.create_time;
    return (
      v.finish_time === null ||
      (v.finish_clock_basis === "legacy_run_seconds"
        ? v.finish_time.slice(0, 19) >= begin.slice(0, 19)
        : v.finish_time >= begin)
    );
  } catch {
    return false;
  }
}
export function verifyTrainingTaskDescriptor(v) {
  return (
    keys(v, [
      "feature_key",
      "native_task_version",
      "objectives",
      "parts",
      "parts_wire",
      "max_part_utf8_bytes",
      "grade_policy",
    ]) &&
    v.feature_key === "clinical_training" &&
    v.native_task_version === fixed.native_task_version &&
    same(v.objectives, fixed.objectives) &&
    same(v.parts, fixed.parts) &&
    v.parts_wire === WIRE &&
    v.max_part_utf8_bytes === fixed.whole_bytes &&
    v.grade_policy === "server_score_unchanged"
  );
}
export function verifyTrainingTaskDirectory(v, { page = 1, size = 20 } = {}) {
  return (
    keys(v, ["items", "page", "size", "has_more", "pagination_basis"]) &&
    v.page === page &&
    bounded(page, 1, 100000) &&
    v.size === size &&
    bounded(size, 1, 50) &&
    typeof v.has_more === "boolean" &&
    v.pagination_basis ===
      "committed_opaque_task_candidates_before_independent_current_part_authorization" &&
    Array.isArray(v.items) &&
    v.items.length <= size &&
    distinct(v.items.map((x) => x.run_id)) &&
    v.items.every((x) => verifyTrainingTaskMetadata(x)) &&
    whole(v, 1048576)
  );
}
function partValid(p) {
  return (
    keys(p, ["raw", "value", "wire"]) &&
    keys(p.wire, ["parts_wire"]) &&
    p.wire.parts_wire === WIRE &&
    same(decodeTrainingPart(p.raw).value, p.value) &&
    p.raw === canonical(p.value)
  );
}
function rawFrame(raw, max) {
  const v = parseTrainingJson(raw, max);
  if (raw !== canonical(v)) throw new Error("实际完整快照必须保留原canonical字节");
  return v;
}
export async function verifyTrainingFeedbackSource(
  v,
  { sourceId = null, sourceHash = null, current = () => true } = {}
) {
  try {
    if (
      !current() ||
      !schema("TrainingFeedbackSource", v) ||
      !whole(v) ||
      (sourceId !== null && v.source_id !== sourceId) ||
      !verifyTrainingSubmission(v.submission, v.lesson) ||
      v.submission.public_source_sha256 !== (await digest(v.lesson)) ||
      v.feedback.public_source_sha256 !== v.submission.public_source_sha256 ||
      v.feedback.submission_sha256 !== (await digest(v.submission)) ||
      v.references.lesson_id !== v.lesson.lesson_id ||
      v.feedback.lesson_id !== v.lesson.lesson_id ||
      v.feedback.question_count !== v.lesson.questions.length ||
      !same(
        v.feedback.questions.map((q) => q.question_id),
        v.lesson.questions.map((q) => q.question_id)
      )
    )
      return false;
    const refs = v.references.references,
      refIds = refs.map((x) => x.document_id),
      outcomes = [];
    if (!distinct(refIds) || !same(refIds, [...refIds].sort())) return false;
    for (const q of v.feedback.questions) {
      const question = v.lesson.questions.find((x) => x.question_id === q.question_id),
        answer = v.submission.answers.find((x) => x.question_id === q.question_id);
      if (
        !distinct(q.correct_option_ids) ||
        !q.correct_option_ids.every((k) => question.options.some((o) => o.option_id === k)) ||
        (question.selection === "single" && q.correct_option_ids.length !== 1) ||
        !same(q.selected_option_ids, answer.selected_option_ids) ||
        !distinct(q.reference_ids) ||
        !q.reference_ids.every((k) => refIds.includes(k))
      )
        return false;
      const outcome = !answer.selected_option_ids.length
        ? "explicitly_unanswered"
        : same([...answer.selected_option_ids].sort(), [...q.correct_option_ids].sort())
          ? "matches_reviewed_key"
          : "differs_from_reviewed_key";
      if (outcome !== q.outcome) return false;
      outcomes.push(outcome);
    }
    if (!same([...new Set(v.feedback.questions.flatMap((q) => q.reference_ids))].sort(), refIds))
      return false;
    for (const r of refs)
      if (
        !scalar(r.content) ||
        bytes(r.content) < 1 ||
        bytes(r.content) > 65535 ||
        (await textHash(r.content)) !== r.content_utf8_sha256 ||
        !current()
      )
        return false;
    return (
      [
        ["matching_count", "matches_reviewed_key"],
        ["differing_count", "differs_from_reviewed_key"],
        ["unanswered_count", "explicitly_unanswered"],
      ].every(
        ([key, outcome]) => v.feedback[key] === outcomes.filter((x) => x === outcome).length
      ) &&
      (sourceHash === null || (await digest(v)) === sourceHash) &&
      current()
    );
  } catch {
    return false;
  }
}
export async function verifyTrainingDraft(d, source, objective, { current = () => true } = {}) {
  try {
    if (
      !current() ||
      !schema("TrainingFeedbackDraft", d) ||
      !whole(d) ||
      d.source_id !== source.source_id ||
      d.source_sha256 !== (await digest(source)) ||
      d.feedback_sha256 !== (await digest(source.feedback)) ||
      d.objective !== objective ||
      !distinct(d.explanations.map((x) => x.question_id))
    )
      return false;
    const questions = new Map(source.feedback.questions.map((q) => [q.question_id, q])),
      refs = new Map(source.references.references.map((r) => [r.document_id, r]));
    const scope = (ids) => distinct(ids) && ids.every((k) => questions.has(k));
    function citations(evidence, ids) {
      if (!scope(ids)) return false;
      const supported = new Set();
      for (const e of evidence) {
        if (e.end_codepoint <= e.start_codepoint || bytes(e.quote) > 65535) return false;
        let original;
        if (e.target === "reviewed_rationale") {
          if (!ids.includes(e.question_id) || e.document_id !== null) return false;
          original = questions.get(e.question_id).reviewed_rationale;
          supported.add(e.question_id);
        } else {
          if (e.question_id !== null || !refs.has(e.document_id)) return false;
          const members = ids.filter((k) => questions.get(k).reference_ids.includes(e.document_id));
          if (!members.length) return false;
          members.forEach((k) => supported.add(k));
          original = refs.get(e.document_id).content;
        }
        const chars = Array.from(original);
        if (
          e.end_codepoint > chars.length ||
          chars.slice(e.start_codepoint, e.end_codepoint).join("") !== e.quote
        )
          return false;
      }
      return same([...supported].sort(), [...ids].sort());
    }
    return (
      d.explanations.every((x) => citations(x.evidence, [x.question_id])) &&
      d.revision_steps.every((x) => citations(x.evidence, x.question_ids)) &&
      d.gaps.every((x) => scope(x.question_ids)) &&
      current()
    );
  } catch {
    return false;
  }
}
function actor(v, roles = trainingStaffRoles) {
  return (
    keys(v, ["user_id", "user_role", "token_invalid_before"]) &&
    positive(v.user_id) &&
    roles.includes(v.user_role) &&
    nullable(v.token_invalid_before, clock)
  );
}
async function frames(t, b, m) {
  const p = rawFrame(t.prompt_snapshot_json, 262144),
    e = rawFrame(t.execution_snapshot_json, 262144),
    c = e.configuration,
    v = e.feature_validation,
    r = e.provider_snapshot;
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
    p.schema_version !== "clinical_training_prompt_snapshot_v1" ||
    p.native_task_version !== fixed.native_task_version ||
    p.system_prompt !== fixed.system_prompt ||
    !text(p.task_prompt, 1, 65535) ||
    bytes(p.task_prompt) > 65535 ||
    !text(p.catalog_version, 1, 160) ||
    p.instructions_digest !== b.binding.instructions_digest ||
    (await textHash(p.system_prompt + "\n\n" + p.task_prompt)) !== p.instructions_digest ||
    (await textHash(t.prompt_snapshot_json)) !== b.binding.prompt_snapshot_hash ||
    (await textHash(t.execution_snapshot_json)) !== b.binding.execution_snapshot_hash
  )
    return false;
  if (
    p.prompt_id !== b.prompt_id ||
    p.prompt_version !== b.prompt_version ||
    !(
      (p.origin === "packaged_task" && p.prompt_id === null && p.prompt_version === 0) ||
      (p.origin === "database_version" &&
        id(p.prompt_id) &&
        bounded(p.prompt_version, 1, 2147483647))
    )
  )
    return false;
  if (
    !keys(e, [
      "schema_version",
      "feature_key",
      "preview",
      "requester_epoch",
      "configuration",
      "provider_snapshot",
      "feature_validation",
    ]) ||
    e.schema_version !== "clinical_training_execution_snapshot_v1" ||
    e.feature_key !== "clinical_training" ||
    e.preview !== m.preview ||
    !actor(e.requester_epoch) ||
    e.requester_epoch.user_id !== m.requested_by ||
    !keys(c, ["revision", "enabled", "allowed_roles", "daily_limit", "active_prompt_id"]) ||
    c.revision !== b.config_revision ||
    ![0, 1].includes(c.enabled) ||
    !bounded(c.daily_limit, 1, 1000000) ||
    !nullable(c.active_prompt_id, id) ||
    c.active_prompt_id !== p.prompt_id ||
    !distinct(c.allowed_roles) ||
    !same(c.allowed_roles, [...c.allowed_roles].sort()) ||
    !c.allowed_roles.every((x) => typeof x === "string" && fixed.platform_roles.includes(x)) ||
    !c.allowed_roles.includes(e.requester_epoch.user_role)
  )
    return false;
  if (
    !providerSnapshotKeys(r, [
      "provider_id",
      "revision",
      "name",
      "kind",
      "api_base",
      "model",
      "timeout_seconds",
      "max_output_tokens",
      "validation_report",
      "temperature_decimal",
      "allows_patient_data",
      "effective_output_limit",
    ]) ||
    r.provider_id !== b.provider_id ||
    r.revision !== b.provider_revision ||
    !["chat", "responses"].includes(r.kind) ||
    !text(r.name, 1, 200) ||
    !text(r.model, 1, 200) ||
    !scalar(r.validation_report) ||
    !bounded(r.timeout_seconds, 1, 300) ||
    !bounded(r.max_output_tokens, 1, 1000000) ||
    !bounded(r.effective_output_limit, 1, r.max_output_tokens) ||
    typeof r.allows_patient_data !== "boolean" ||
    !trainingTemperatureValid(r.temperature_decimal)
  )
    return false;
  const endpoint = new URL(r.api_base);
  if (
    !["http:", "https:"].includes(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    !keys(v, ["status", "note", "validated_by", "validated_at", "current_validator"]) ||
    !scalar(v.status) ||
    !scalar(v.note) ||
    !nullable(v.validated_by, positive) ||
    !nullable(v.validated_at, clock) ||
    !nullable(v.current_validator, (x) => actor(x, ["super_admin"]))
  )
    return false;
  if (
    m.preview
      ? e.requester_epoch.user_role !== "super_admin"
      : c.enabled !== 1 ||
        v.status !== "validated" ||
        !v.note ||
        v.validated_at === null ||
        v.current_validator === null ||
        v.current_validator.user_id !== v.validated_by ||
        (v.current_validator.token_invalid_before !== null &&
          v.validated_at < v.current_validator.token_invalid_before)
  )
    return false;
  const raw = Object.fromEntries(Object.entries(t.raw).map(([k, s]) => [k, rawFrame(s, 65535)])),
    binding = b.binding;
  return (
    same(raw.input_json, {
      schema_version: "clinical_training_task_ref_v1",
      ...pick(binding, [
        "clinical_training_submission_id",
        "objective",
        "source_projection_hash",
        "source_binding_hash",
        "prompt_snapshot_hash",
        "execution_snapshot_hash",
      ]),
    }) &&
    same(raw.context_metadata_json, {
      schema_version: "clinical_training_task_metadata_v1",
      ...pick(binding, ["clinical_training_submission_id", "objective", "instructions_digest"]),
      provider_id: b.provider_id,
      provider_revision: b.provider_revision,
    })
  );
}
export async function verifyTrainingTaskParts(
  metadata,
  parts,
  {
    runId = null,
    submissionId = null,
    objective = null,
    requestedBy = null,
    current = () => true,
  } = {}
) {
  try {
    if (
      !current() ||
      !verifyTrainingTaskMetadata(metadata, { runId, submissionId, objective, requestedBy }) ||
      metadata.parts_state !== "available" ||
      !keys(parts, fixed.parts) ||
      !Object.values(parts).every(partValid)
    )
      return false;
    const t = parts.task.value,
      s = parts.source.value,
      b = parts.binding.value,
      d = parts.result.value,
      m = metadata;
    if (
      !schema("TrainingTaskPart", t) ||
      !schema("TrainingBindingPart", b) ||
      [t, b].some((x) => x.run_id !== m.run_id || !same(x.binding, m.binding)) ||
      b.requested_by !== m.requested_by ||
      !clock(b.recorded_at) ||
      b.recorded_at !== m.create_time ||
      !nullable(b.claimed_at, clock) ||
      !nullable(b.dispatched_at, clock) ||
      b.source_bytes !== bytes(parts.source.raw) ||
      b.usage_event_id !== m.usage_event_id ||
      !(await verifyTrainingFeedbackSource(s, {
        sourceId: m.binding.clinical_training_submission_id,
        sourceHash: m.binding.source_projection_hash,
        current,
      })) ||
      !(await frames(t, b, m)) ||
      !current()
    )
      return false;
    if (
      (b.claim_event_id === null) !== (b.lease_token === null) ||
      (b.claim_event_id === null) !== (b.claimed_at === null) ||
      (b.dispatch_event_id === null) !== (b.dispatched_at === null) ||
      (b.usage_event_id === null) !== (b.usage_receipt_json === null) ||
      b.claimed_at !== m.start_time ||
      (b.claimed_at !== null && b.claimed_at < b.recorded_at) ||
      (b.dispatched_at !== null && (b.claimed_at === null || b.dispatched_at < b.claimed_at)) ||
      !distinct(
        [b.created_audit_event_id, b.claim_event_id, b.dispatch_event_id, b.usage_event_id].filter(
          (x) => x !== null
        )
      )
    )
      return false;
    const evidence = rawFrame(t.raw.evidence_json, 65535);
    if (
      !same(evidence, [
        {
          kind: "reviewed_actual_training_practice",
          source_id: s.source_id,
          source_projection_hash: m.binding.source_projection_hash,
          source_binding_hash: m.binding.source_binding_hash,
          feedback_hash: await digest(s.feedback),
        },
      ])
    )
      return false;
    if (
      (m.status === "queued" && (b.claim_event_id !== null || b.dispatch_event_id !== null)) ||
      (m.status === "running" && b.claim_event_id === null) ||
      m.receipt_pending !== (b.dispatch_event_id !== null && b.usage_event_id === null)
    )
      return false;
    if (b.usage_receipt_json !== null) {
      const r = rawFrame(b.usage_receipt_json, 65535);
      if (
        !schema("TrainingUsageEvent", r) ||
        !verifyTrainingUsage(r.usage) ||
        !clock(r.recorded_at) ||
        r.recorded_at !== m.finish_time ||
        m.finish_clock_basis !== "actual_usage_receipt_utc6" ||
        r.recorded_at < (b.dispatched_at ?? b.claimed_at ?? b.recorded_at) ||
        !same(r.usage, m.usage) ||
        r.submission_id !== s.source_id ||
        r.requested_by !== m.requested_by ||
        r.run_id !== m.run_id ||
        r.status !== m.status ||
        r.error_code !== m.error_code ||
        !same(
          pick(r, ["claim_event_id", "dispatch_event_id", "created_audit_event_id", "lease_token"]),
          pick(b, ["claim_event_id", "dispatch_event_id", "created_audit_event_id", "lease_token"])
        ) ||
        !same(
          pick(r, ["source_projection_hash", "source_binding_hash", "instructions_digest"]),
          pick(m.binding, ["source_projection_hash", "source_binding_hash", "instructions_digest"])
        ) ||
        (r.claim_event_id === null &&
          (r.dispatch_event_id !== null ||
            r.status === "succeeded" ||
            r.usage.model_call_attempted !== false)) ||
        (r.usage.model_call_attempted !== false && r.dispatch_event_id === null)
      )
        return false;
      if (m.status === "succeeded") {
        if (
          !(await verifyTrainingDraft(d, s, m.binding.objective, { current })) ||
          r.result_hash !== (await textHash(parts.result.raw)) ||
          r.result_reference_hash !==
            (await digest({
              schema_version: "clinical_training_result_ref_v1",
              run_id: m.run_id,
              source_projection_hash: m.binding.source_projection_hash,
              instructions_digest: m.binding.instructions_digest,
              result_sha256: r.result_hash,
              result_bytes: bytes(parts.result.raw),
            }))
        )
          return false;
      } else if (
        d !== null ||
        r.result_hash !== null ||
        r.result_reference_hash !== (await textHash("{}"))
      )
        return false;
    } else if (
      d !== null ||
      m.status === "succeeded" ||
      m.status === "failed" ||
      (m.status === "cancelled" && (!m.receipt_pending || m.error_code !== "TASK_CANCELLED"))
    )
      return false;
    // source_binding_hash and receipt terminal_header_hash are opaque protected
    // SQL anchors, not browser-reconstructible private Source/Run proofs.
    return current();
  } catch {
    return false;
  }
}
export function verifyTrainingSplitTrace(v, { runId = null } = {}) {
  try {
    return (
      keys(v, [
        "schema_version",
        "run",
        "parts_require_independent_current_reads",
        "parts_wire",
        "parts",
      ]) &&
      v.schema_version === "clinical_training_split_trace_v1" &&
      verifyTrainingTaskMetadata(v.run, { runId }) &&
      v.parts_require_independent_current_reads === true &&
      v.parts_wire === WIRE &&
      same(
        v.parts,
        v.run.parts_state === "available"
          ? Object.fromEntries(
              fixed.parts.map((k) => [k, `/api${BASE}/tasks/${v.run.run_id}/parts/${k}`])
            )
          : {}
      )
    );
  } catch {
    return false;
  }
}
export function verifyTrainingCancelAck(v, { runId = null } = {}) {
  return (
    schema("TrainingCancelAcknowledgement", v) &&
    (runId === null || v.run_id === runId) &&
    (v.receipt_pending ? v.usage_event_id === null : true)
  );
}
function uuid(v) {
  if (!id(v)) throw new Error("请明确实际培训任务UUID");
  return v;
}
const read = (path, params) =>
  request({ url: BASE + path, method: "get", params, responseType: "arraybuffer", retry: 0 }).then(
    decodeTrainingResponse
  );
export const getTrainingTaskDescriptor = () => read("/task-descriptor");
export const getTrainingTaskFeatures = () =>
  request({ url: "/ai/features", method: "get", responseType: "arraybuffer", retry: 0 }).then(
    decodeTrainingResponse
  );
export function verifyTrainingFeature(v) {
  try {
    return (
      keys(v, [
        "number",
        "key",
        "name",
        "category",
        "priority",
        "engine",
        "scope",
        "source_reference_keys",
        "inputs",
        "deliverables",
        "requires_knowledge",
        "clinical",
        "requires_operational_validation",
        "requires_patient_data_permission",
        "default_roles",
        "catalog_version",
        "input_mode",
        "enabled",
        "allowed_roles",
        "validation_status",
        "prompt_version",
        "revision",
        "implementation_status",
        "daily_limit",
        "provider_configured",
      ]) &&
      v.number === 80 &&
      v.key === "clinical_training" &&
      v.engine === "llm" &&
      v.scope === "input" &&
      v.input_mode === "clinical_training_evidence" &&
      same(v.source_reference_keys, ["clinical_training_submission_id"]) &&
      v.clinical === false &&
      v.requires_knowledge === false &&
      v.requires_patient_data_permission === false &&
      v.requires_operational_validation === true &&
      typeof v.enabled === "boolean" &&
      typeof v.provider_configured === "boolean" &&
      bounded(v.revision, 0, 2147483647) &&
      bounded(v.prompt_version, 0, 2147483647) &&
      bounded(v.daily_limit, 1, 1000000) &&
      distinct(v.allowed_roles) &&
      v.allowed_roles.every((x) => fixed.platform_roles.includes(x)) &&
      distinct(v.default_roles) &&
      same([...v.default_roles].sort(), [...trainingStaffRoles].sort()) &&
      [
        "name",
        "category",
        "priority",
        "catalog_version",
        "validation_status",
        "implementation_status",
      ].every((k) => text(v[k], 1, 200)) &&
      ["inputs", "deliverables"].every(
        (k) => Array.isArray(v[k]) && v[k].every((x) => text(x, 1, 2000))
      )
    );
  } catch {
    return false;
  }
}
export function createTrainingTask(v, { preview = false } = {}) {
  if (!trainingTaskSelectionValid(v) || typeof preview !== "boolean")
    throw new Error("请选择实际已提交练习与明确教学目标");
  return request({
    url: BASE + "/tasks",
    method: "post",
    data: canonical({ ...v, preview }),
    headers: { "Content-Type": "application/json" },
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
}
export const getTrainingTask = (identifier) => read("/tasks/" + uuid(identifier));
// The common Main dispatcher returns this same dedicated closed metadata.
// Keep the original bytes; no generic summary fallback is permitted.
export const getTrainingSharedTask = (identifier) =>
  request({
    url: "/ai/runs/" + uuid(identifier),
    method: "get",
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
export function createTrainingSharedTask(v, { preview = false } = {}) {
  if (!trainingTaskSelectionValid(v) || typeof preview !== "boolean")
    throw new Error("请选择本次实际提交和教学目标");
  return request({
    url: "/ai/runs",
    method: "post",
    data: canonical({
      feature_key: "clinical_training",
      input: v,
      ...(preview ? { preview: true } : {}),
    }),
    headers: { "Content-Type": "application/json" },
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
}
export const getTrainingTaskTrace = (identifier) => read("/tasks/" + uuid(identifier) + "/trace");
export function getTrainingTasks({ submissionId = null, page = 1, size = 20 } = {}) {
  if (!nullable(submissionId, id) || !bounded(page, 1, 100000) || !bounded(size, 1, 50))
    throw new Error("请核对实际提交与任务目录页");
  return read("/tasks", {
    ...(submissionId === null ? {} : { submission_id: submissionId }),
    page,
    size,
  });
}
export function getTrainingTaskPart(identifier, name) {
  if (!fixed.parts.includes(name)) throw new Error("任务须读取四个独立完整分件");
  let wire;
  return request({
    url: BASE + "/tasks/" + uuid(identifier) + "/parts/" + name,
    method: "get",
    responseType: "arraybuffer",
    retry: 0,
    transformResponse: [
      (raw, headers) => {
        wire = { parts_wire: headers["x-ai-parts-wire"] ?? null };
        return raw;
      },
    ],
  }).then((raw) => Object.freeze({ ...decodeTrainingPart(raw), wire: Object.freeze(wire) }));
}
export const cancelTrainingSharedTask = (identifier) =>
  request({
    url: "/ai/runs/" + uuid(identifier) + "/cancel",
    method: "post",
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
export const cancelTrainingTask = (identifier) =>
  request({
    url: BASE + "/tasks/" + uuid(identifier) + "/cancel",
    method: "post",
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
export function recordTrainingSharedTaskFeedback(identifier, v) {
  if (
    !keys(v, ["outcome", "comment"]) ||
    !["accepted", "rejected", "modified"].includes(v.outcome) ||
    !text(v.comment, 0, 2000)
  )
    throw new Error("请核对实际教学说明人工反馈");
  return request({
    url: "/ai/runs/" + uuid(identifier) + "/feedback",
    method: "post",
    data: canonical(v),
    headers: { "Content-Type": "application/json" },
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
}
export function recordTrainingTaskFeedback(identifier, v) {
  if (
    !keys(v, ["outcome", "comment"]) ||
    !["accepted", "rejected", "modified"].includes(v.outcome) ||
    !text(v.comment, 0, 2000)
  )
    throw new Error("请核对实际教学草稿反馈");
  return request({
    url: BASE + "/tasks/" + uuid(identifier) + "/feedback",
    method: "post",
    data: canonical(v),
    headers: { "Content-Type": "application/json" },
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
}
