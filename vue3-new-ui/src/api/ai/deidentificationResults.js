import fixed from "./deidentificationTaskFixed.json";
import {
  deidentificationPolicy as policy,
  deidentificationCanonical as canonical,
  deidentificationDigest as digest,
  deidentificationTextHash as textHash,
  deidentificationHash as sha,
  deidentificationId as uuid,
  deidentificationClock as clock,
  keys,
  pick,
  same,
  positive,
  ordered,
  scalar,
  bytes,
} from "./deidentificationCore";
import {
  deidentificationTaskSchemaMatches as schema,
  deidentificationReferencesValid,
  deidentificationTaskInputValid,
} from "./deidentificationTasks";
import {
  verifyDeidentificationSnapshot,
  projectDeidentificationSnapshot,
  deidentificationMetadataValid,
} from "./deidentificationSources";
import { verifyDeidentificationDocument } from "./deidentificationCore";
import { deidentificationWireValue, parseDeidentificationJson } from "./deidentificationWire";
export const deidentificationCandidateCategories = Object.freeze({
  direct_identifier: "直接标识候选",
  quasi_identifier: "组合标识候选",
  possible_identifier: "可能标识候选",
  uncertain: "不确定候选",
});
const guarded = (v) =>
  v === null ||
  typeof v === "boolean" ||
  (typeof v === "string" && scalar(v)) ||
  (typeof v === "number" &&
    Number.isFinite(v) &&
    (!Number.isInteger(v) || Number.isSafeInteger(v))) ||
  (Array.isArray(v) && v.every(guarded)) ||
  (v !== null &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.entries(v).every(
      ([k, x]) => !["__proto__", "constructor", "prototype"].includes(k) && scalar(k) && guarded(x)
    ));
const whole = (v) => guarded(v) && bytes(canonical(v)) <= 8388608;
function expectedScope(snapshot, expected) {
  return (
    (expected.scope === undefined ||
      expected.scope === null ||
      same(
        pick(snapshot.capture.request, ["scope_id", "scope_content_hash", "scope_governance_hash"]),
        expected.scope
      )) &&
    (expected.patientId === undefined ||
      expected.patientId === null ||
      snapshot.patient_id === expected.patientId) &&
    (expected.references === undefined ||
      (deidentificationReferencesValid(expected.references) &&
        snapshot.case_id === expected.references.deidentification_case_id))
  );
}
function legacyClock(t) {
  return (
    typeof t === "string" &&
    /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{6})?$/.test(t) &&
    !t.endsWith(".000000") &&
    clock(t.replace(" ", "T") + (t.includes(".") ? "Z" : ".000000Z"))
  );
}
function providerValid(p) {
  return (
    schema("FrozenProvider", p) &&
    p.allows_patient_data === true &&
    p.effective_output_limit <= p.max_output_tokens
  );
}
function validationValid(v) {
  return schema("FrozenValidation", v) && (v.validated_at === null || legacyClock(v.validated_at));
}
function executionValid(e) {
  return (
    schema("FrozenExecution", e) &&
    ordered(e.allowed_roles) &&
    e.allowed_roles.includes(e.requester_epoch.user_role) &&
    (e.requester_epoch.token_invalid_before === null ||
      legacyClock(e.requester_epoch.token_invalid_before)) &&
    clock(e.snapshot_time)
  );
}
export async function verifyDeidentificationFrozenPrompt(p, { current = () => true } = {}) {
  try {
    if (
      !current() ||
      !schema("DeidentificationFrozenPrompt", p) ||
      !whole(p) ||
      p.system_prompt !== fixed.system_prompt ||
      bytes(p.system_prompt) > 65535 ||
      bytes(p.task_prompt) > 65535 ||
      p.native_task_version !== fixed.native_task_version ||
      (await textHash(p.system_prompt)) !== p.system_hash ||
      (await textHash(p.task_prompt)) !== p.task_hash ||
      (await digest([p.system_prompt, p.task_prompt])) !== p.prompt_hash ||
      (await textHash(p.system_prompt + "\n\n" + p.task_prompt)) !== p.instructions_digest
    )
      return false;
    if (p.origin === "packaged_catalog")
      return (
        p.prompt_version_id === null && p.version === 0 && p.database_snapshot === null && current()
      );
    const s = p.database_snapshot;
    return (
      p.origin === "database_version" &&
      uuid(p.prompt_version_id) &&
      p.version > 0 &&
      schema("DatabasePromptSnapshot", s) &&
      s.prompt_id === p.prompt_version_id &&
      s.version === p.version &&
      s.task_prompt === p.task_prompt &&
      legacyClock(s.create_time) &&
      current()
    );
  } catch {
    return false;
  }
}
async function frozenSource(snapshot, publication, source, expected, current) {
  if (
    !current() ||
    !deidentificationMetadataValid(publication) ||
    publication.status !== "published" ||
    publication.revision !== 2 ||
    !(await verifyDeidentificationSnapshot(snapshot, { current })) ||
    !expectedScope(snapshot, expected) ||
    snapshot.capture.scope_original.payload.external_model_use !== "recorded_permitted"
  )
    return false;
  if (
    snapshot.case_id !== publication.case_id ||
    snapshot.scope_id !== publication.scope_id ||
    snapshot.recorded_at !== publication.recorded_at ||
    (await digest(snapshot)) !== publication.content_hash ||
    snapshot.capture.collection_digest !== publication.collection_digest ||
    snapshot.capture.manifest_hash !== publication.manifest_hash ||
    (await digest(
      pick(snapshot.capture, ["scope_original", "actor_acl", "patient_authorization"])
    )) !== publication.parent_binding_hash
  )
    return false;
  return current() && same(await projectDeidentificationSnapshot(snapshot, publication), source);
}
async function binding(source) {
  return {
    case_id: source.source_id.split(":")[1],
    source_id: source.source_id,
    content_hash: source.source_content_hash,
    governance_hash: source.source_governance_hash,
    collection_digest: null,
    projection_hash: await digest(source),
  };
}
async function actualBinding(body) {
  const b = await binding(body.public_source);
  b.collection_digest = body.source_snapshot.capture.collection_digest;
  return b;
}
export async function verifyDeidentificationFrozenSourceRecord(body, expected = {}, options = {}) {
  const { current = () => true } = options;
  try {
    return (
      current() &&
      schema("TaskSourceRecord", body) &&
      whole(body) &&
      providerValid(body.provider) &&
      validationValid(body.validation) &&
      executionValid(body.execution) &&
      body.validation.feature_revision === body.execution.feature_revision &&
      (await verifyDeidentificationFrozenPrompt(body.prompt, { current })) &&
      (await frozenSource(
        body.source_snapshot,
        body.publication,
        body.public_source,
        expected,
        current
      )) &&
      current()
    );
  } catch {
    return false;
  }
}
export async function verifyDeidentificationSourcePart(value, expected = {}, options = {}) {
  const { current = () => true } = options;
  try {
    const wire = deidentificationWireValue(value),
      v = wire.data;
    if (
      !current() ||
      !keys(v, ["run_id", "source_artifact", "source_hash", "proof_scope"]) ||
      !uuid(v.run_id) ||
      (expected.runId !== undefined && v.run_id !== expected.runId) ||
      v.proof_scope !== "currently_authorized_complete_frozen_source_not_anonymity" ||
      !sha(v.source_hash) ||
      wire.sourceRaw === null ||
      (await textHash(wire.sourceRaw)) !== v.source_hash
    )
      return false;
    const b = v.source_artifact;
    if (!(await verifyDeidentificationFrozenSourceRecord(b, expected, { current }))) return false;
    return current();
  } catch {
    return false;
  }
}
function token(n) {
  return n === null || (Number.isSafeInteger(n) && n >= 0 && n <= 2000000);
}
export function deidentificationUsageValid(u) {
  return (
    keys(u, ["input_tokens", "output_tokens", "complete", "model_call_attempted"]) &&
    token(u.input_tokens) &&
    token(u.output_tokens) &&
    typeof u.complete === "boolean" &&
    u.complete === (u.input_tokens !== null && u.output_tokens !== null) &&
    [true, false, null].includes(u.model_call_attempted) &&
    (u.model_call_attempted !== false || (u.input_tokens === 0 && u.output_tokens === 0))
  );
}
export function verifyDeidentificationTechnical(value, { runId } = {}) {
  try {
    const v = deidentificationWireValue(value).data;
    return (
      keys(v, [
        "schema_version",
        "run_id",
        "status",
        "create_time",
        "finish_time",
        "error_code",
        "source",
        "result",
        "raw_frozen_json",
        "proof_scope",
        "usage_receipt",
        "opaque_hashes",
      ]) &&
      v.schema_version === "deidentification_safe_task_v1" &&
      uuid(v.run_id) &&
      (runId === undefined || runId === v.run_id) &&
      ["queued", "running", "succeeded", "failed", "cancelled"].includes(v.status) &&
      legacyClock(v.create_time) &&
      (v.finish_time === null || legacyClock(v.finish_time)) &&
      (v.error_code === null || scalar(v.error_code)) &&
      v.source === null &&
      v.result === null &&
      v.raw_frozen_json === null &&
      v.proof_scope === "technical_metadata_and_opaque_hashes_only" &&
      deidentificationUsageValid(v.usage_receipt) &&
      keys(v.opaque_hashes, [
        "source_hash",
        "source_binding_hash",
        "prompt_hash",
        "input_hash",
        "evidence_hash",
        "metadata_hash",
      ]) &&
      Object.values(v.opaque_hashes).every(sha)
    );
  } catch {
    return false;
  }
}
export async function verifyDeidentificationResult(
  result,
  source,
  instructionsDigest,
  { current = () => true } = {}
) {
  try {
    if (
      !current() ||
      !sha(instructionsDigest) ||
      !schema("DeidentificationPublicSource", source) ||
      !whole(source) ||
      !whole(result) ||
      !schema("DeidentificationDraft", result.draft)
    )
      return false;
    for (const d of source.documents) if (!(await verifyDeidentificationDocument(d))) return false;
    const draft = result.draft;
    if (
      draft.source_id !== source.source_id ||
      draft.source_projection_hash !== (await digest(source)) ||
      draft.coverage !== "partial_candidates_only"
    )
      return false;
    const seen = new Set();
    for (const c of draft.candidates) {
      const doc = source.documents.find((d) => d.source_id === c.document_source_id),
        key = canonical([c.document_source_id, c.start, c.end, c.category]);
      if (
        !doc ||
        doc.text === null ||
        c.text_hash !== doc.text_hash ||
        c.start >= c.end ||
        c.end > doc.codepoint_length ||
        Array.from(doc.text).slice(c.start, c.end).join("") !== c.quote ||
        seen.has(key) ||
        bytes(c.review_note) > 4000 ||
        !c.review_note.replace(
          /[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/gu,
          ""
        )
      )
        return false;
      seen.add(key);
    }
    const docs = source.documents,
      expected = {
        schema_version: "deidentification_result_v1",
        source_id: source.source_id,
        source_projection_hash: await digest(source),
        instructions_digest: instructionsDigest,
        draft,
        assessment_status: "model_suggestions_not_reviewed",
        coverage: "partial_candidates_only",
        candidate_count: draft.candidates.length,
        candidate_category_counts: fixed.categories.map((category) => ({
          category,
          count: draft.candidates.filter((c) => c.category === category).length,
        })),
        selected_field_counts: {
          total: docs.length,
          null: docs.filter((d) => d.text === null).length,
          empty: docs.filter((d) => d.text === "").length,
          nonempty: docs.filter((d) => d.text !== null && d.text !== "").length,
        },
        anonymity_guaranteed: false,
        manual_selection_required: true,
        review_created: false,
        release_created: false,
        partial_notice: fixed.partial_notice,
        limitations: [...policy.limitations],
      };
    return same(expected, result) && current();
  } catch {
    return false;
  }
}
export async function verifyDeidentificationContext(value, expected = {}, options = {}) {
  const { current = () => true } = options;
  try {
    const v = deidentificationWireValue(value).data;
    if (
      !keys(v, [
        "context",
        "source",
        "source_snapshot",
        "publication",
        "metadata",
        "evidence",
        "can_execute",
        "can_review",
        "can_export",
      ]) ||
      !whole(v) ||
      [v.can_execute, v.can_review, v.can_export].some((x) => x !== false) ||
      !(await frozenSource(v.source_snapshot, v.publication, v.source, expected, current))
    )
      return false;
    const b = {
      ...(await binding(v.source)),
      collection_digest: v.source_snapshot.capture.collection_digest,
    };
    return (
      schema("PublicBinding", v.context) &&
      same(b, v.context) &&
      keys(v.metadata, [
        "schema_version",
        "binding",
        "snapshot_time",
        "instructions_digest",
        "model_version",
        "feature_revision",
      ]) &&
      v.metadata.schema_version === "deidentification_task_metadata_v1" &&
      same(v.metadata.binding, b) &&
      clock(v.metadata.snapshot_time) &&
      sha(v.metadata.instructions_digest) &&
      scalar(v.metadata.model_version) &&
      !!v.metadata.model_version &&
      positive(v.metadata.feature_revision) &&
      same(v.evidence, [
        {
          source_id: b.source_id,
          kind: "complete_selected_fields_only",
          projection_hash: b.projection_hash,
        },
      ]) &&
      current()
    );
  } catch {
    return false;
  }
}
export async function verifyDeidentificationRun(
  runValue,
  sourceValue,
  technicalValue,
  expected = {},
  options = {}
) {
  const { current = () => true, auditOnly = false } = options;
  try {
    const run = deidentificationWireValue(runValue).data,
      source = deidentificationWireValue(sourceValue).data,
      tech = deidentificationWireValue(technicalValue).data;
    if (
      !keys(run, [
        "run_id",
        "feature_key",
        "patient_id",
        "encounter_ref",
        "status",
        "preview",
        "input_tokens",
        "output_tokens",
        "usage_receipt",
        "error_code",
        "error_message",
        "create_time",
        "finish_time",
        "source_binding",
        "source",
        "result",
        "audit_only",
        "can_execute",
        "can_review",
        "can_export",
        "source_hash",
      ]) ||
      !whole(run) ||
      !uuid(run.run_id) ||
      (expected.runId !== undefined && run.run_id !== expected.runId) ||
      run.feature_key !== "deidentification" ||
      !["queued", "running", "succeeded", "failed", "cancelled"].includes(run.status) ||
      typeof run.preview !== "boolean" ||
      run.audit_only !== auditOnly ||
      run.encounter_ref !== null ||
      [run.can_execute, run.can_review, run.can_export].some((v) => v !== false) ||
      !legacyClock(run.create_time) ||
      (run.finish_time !== null && !legacyClock(run.finish_time)) ||
      (run.error_code !== null && !scalar(run.error_code)) ||
      (run.error_message !== null && !scalar(run.error_message)) ||
      !deidentificationUsageValid(run.usage_receipt) ||
      run.input_tokens !== run.usage_receipt.input_tokens ||
      run.output_tokens !== run.usage_receipt.output_tokens ||
      !verifyDeidentificationTechnical(technicalValue, { runId: run.run_id }) ||
      !same(
        pick(run, ["status", "create_time", "finish_time", "error_code", "usage_receipt"]),
        pick(tech, ["status", "create_time", "finish_time", "error_code", "usage_receipt"])
      ) ||
      !(await verifyDeidentificationSourcePart(
        sourceValue,
        { ...expected, runId: run.run_id },
        { current }
      ))
    )
      return false;
    const b = source.source_artifact,
      binding = await actualBinding(b);
    if (
      source.run_id !== run.run_id ||
      source.source_hash !== run.source_hash ||
      tech.opaque_hashes.source_hash !== run.source_hash ||
      tech.opaque_hashes.source_binding_hash !== (await digest(binding)) ||
      tech.opaque_hashes.prompt_hash !== b.prompt.prompt_hash ||
      run.patient_id !== b.source_snapshot.patient_id ||
      run.preview !== b.execution.preview ||
      !same(run.source_binding, binding) ||
      !same(run.source, b.public_source)
    )
      return false;
    if (run.status === "succeeded")
      return (
        run.usage_receipt.model_call_attempted === true &&
        (await verifyDeidentificationResult(run.result, run.source, b.prompt.instructions_digest, {
          current,
        })) &&
        current()
      );
    return run.result === null && current();
  } catch {
    return false;
  }
}
export async function verifyDeidentificationResultPart(
  value,
  runValue,
  sourceValue,
  technicalValue,
  expected = {},
  options = {}
) {
  try {
    if (
      !(await verifyDeidentificationRun(runValue, sourceValue, technicalValue, expected, options))
    )
      return false;
    const v = deidentificationWireValue(value).data,
      r = deidentificationWireValue(runValue).data;
    return (
      keys(v, [
        "run_id",
        "result",
        "source_binding",
        "usage_receipt",
        "can_review",
        "can_export",
      ]) &&
      v.run_id === r.run_id &&
      same(
        pick(v, ["result", "source_binding", "usage_receipt"]),
        pick(r, ["result", "source_binding", "usage_receipt"])
      ) &&
      v.can_review === false &&
      v.can_export === false &&
      (options.current || (() => true))()
    );
  } catch {
    return false;
  }
}
const promptKeys = [
  "origin",
  "prompt_version_id",
  "version",
  "native_task_version",
  "system_hash",
  "task_hash",
  "prompt_hash",
  "instructions_digest",
];
export async function verifyDeidentificationTrace(
  value,
  runValue,
  sourceValue,
  technicalValue,
  expected = {},
  options = {}
) {
  const { current = () => true, allowAudit = false } = options;
  try {
    if (
      !allowAudit ||
      !(await verifyDeidentificationRun(runValue, sourceValue, technicalValue, expected, {
        ...options,
        auditOnly: deidentificationWireValue(runValue).data.audit_only,
      }))
    )
      return false;
    const trace = deidentificationWireValue(value).data,
      run = deidentificationWireValue(runValue).data,
      s = deidentificationWireValue(sourceValue).data.source_artifact,
      tech = deidentificationWireValue(technicalValue).data;
    if (
      !keys(trace, [
        "run_id",
        "source_artifact",
        "result",
        "raw_frozen_json",
        "usage_receipt",
        "audit_only",
        "can_execute",
        "can_review",
        "can_export",
      ]) ||
      trace.run_id !== run.run_id ||
      trace.audit_only !== true ||
      [trace.can_execute, trace.can_review, trace.can_export].some((v) => v !== false) ||
      !same(trace.source_artifact, s) ||
      !same(trace.result, run.result) ||
      !same(trace.usage_receipt, run.usage_receipt) ||
      !keys(trace.raw_frozen_json, ["input_json", "evidence_json", "context_metadata_json"])
    )
      return false;
    const raw = trace.raw_frozen_json;
    for (const [k, h] of [
      ["input_json", "input_hash"],
      ["evidence_json", "evidence_hash"],
      ["context_metadata_json", "metadata_hash"],
    ])
      if (
        typeof raw[k] !== "string" ||
        bytes(raw[k]) > 65535 ||
        (await textHash(raw[k])) !== tech.opaque_hashes[h]
      )
        return false;
    const task = parseDeidentificationJson(raw.input_json, { maxBytes: 65535 }).value,
      evidence = parseDeidentificationJson(raw.evidence_json, { maxBytes: 65535 }).value,
      metadata = parseDeidentificationJson(raw.context_metadata_json, { maxBytes: 65535 }).value,
      b = await actualBinding(s);
    if (
      !schema("FrozenTaskRecord", task) ||
      !deidentificationTaskInputValid(task.input) ||
      task.input.deidentification_case_id !== s.source_snapshot.case_id ||
      !same(task, {
        schema_version: "deidentification_task_v1",
        catalog_version: s.prompt.catalog_version,
        input: task.input,
        context: b,
        provider: s.provider,
        validation: s.validation,
        execution: s.execution,
        prompt: pick(s.prompt, promptKeys),
      })
    )
      return false;
    return (
      same(evidence, [
        {
          source_id: b.source_id,
          kind: "complete_selected_fields_only",
          projection_hash: b.projection_hash,
        },
      ]) &&
      same(metadata, {
        schema_version: "deidentification_task_metadata_v1",
        binding: b,
        snapshot_time: s.execution.snapshot_time,
        instructions_digest: s.prompt.instructions_digest,
        model_version: s.provider.model,
        feature_revision: s.execution.feature_revision,
      }) &&
      current()
    );
  } catch {
    return false;
  }
}
export function verifyDeidentificationQueuedReceipt(value, runId = null) {
  try {
    const v = deidentificationWireValue(value).data;
    return (
      keys(v, [
        "run_id",
        "feature_key",
        "status",
        "input_tokens",
        "output_tokens",
        "model_call_attempted",
        "detail_required",
      ]) &&
      uuid(v.run_id) &&
      (runId === null || v.run_id === runId) &&
      v.feature_key === "deidentification" &&
      v.status === "queued" &&
      v.input_tokens === null &&
      v.output_tokens === null &&
      v.model_call_attempted === null &&
      v.detail_required === true
    );
  } catch {
    return false;
  }
}
