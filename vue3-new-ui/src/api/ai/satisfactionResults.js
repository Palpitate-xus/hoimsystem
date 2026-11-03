import {
  supportCanonical as canonical,
  supportDigest as digest,
  supportHash as sha,
  supportId as uuid,
} from "@/api/inpatientSupport";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "@/api/sofaSchema";
import {
  verifySatisfactionSource,
  verifySatisfactionFrozenCase,
  satisfactionReferencesValid,
} from "./satisfactionSources";
import { parseOriginalJson } from "./nativeOriginalJson";
import packed from "./satisfactionResultSchemas.json";

const schemas = decodeGeneratedSchemas(packed.schemas),
  encoder = new TextEncoder(),
  constant = packed.constants;
export const satisfactionResultBudgets = Object.freeze({
  source: 8388608,
  result: 8388608,
  context: 33554432,
  run: 41943040,
  trace: 83886080,
});
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => canonical(a) === canonical(b);
const keys = (v, wanted) => object(v) && same(Object.keys(v).sort(), [...wanted].sort()),
  pick = (v, wanted) => Object.fromEntries(wanted.map((k) => [k, v[k]]));
const scalar = (v) =>
  typeof v === "string" &&
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(v);
const scalars = (v) =>
  typeof v === "string"
    ? scalar(v)
    : Array.isArray(v)
      ? v.every(scalars)
      : object(v)
        ? Object.entries(v).every(([k, x]) => scalar(k) && scalars(x))
        : v === null ||
          typeof v === "boolean" ||
          (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER);
const bytes = (v) => encoder.encode(typeof v === "string" ? v : canonical(v)).length,
  bounded = (v, n) => scalars(v) && bytes(v) <= n;
const model = (name, v, max = satisfactionResultBudgets.result) =>
  bounded(v, max) && generatedSchemaMatches(schemas, name, v);
const integer = (v, min = 0, max = 2147483647) => Number.isSafeInteger(v) && v >= min && v <= max;
const strip = (v) =>
  v.replace(
    /^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/gu,
    ""
  );
const date = (v) => {
  try {
    return (
      typeof v === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(v) &&
      !v.startsWith("0000-") &&
      new Date(v + "T00:00:00.000Z").toISOString() === v + "T00:00:00.000Z"
    );
  } catch {
    return false;
  }
};
export const satisfactionClock = (v) => {
  try {
    return (
      scalar(v) &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(v) &&
      !v.startsWith("0000-") &&
      new Date(v.slice(0, 23) + "Z").toISOString() === v.slice(0, 23) + "Z"
    );
  } catch {
    return false;
  }
};
const legacyClock = (v) => {
  if (!scalar(v) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(v)) return null;
  const [a, b = ""] = v.split("."),
    normalized = a + "." + b.padEnd(6, "0") + "Z";
  return satisfactionClock(normalized) ? normalized : null;
};
export const satisfactionResultSchema = (name) =>
  Object.hasOwn(schemas, name) ? structuredClone(schemas[name]) : null;
async function validSource(source) {
  if (!(await verifySatisfactionSource(source))) return false;
  const s = source.safe_snapshot,
    days = (Date.parse(s.date_to) - Date.parse(s.date_from)) / 86400000 + 1;
  if (!date(s.date_from) || !date(s.date_to) || days < 1 || days > 366) return false;
  const eligible = new Map();
  for (const m of s.member_manifest)
    if (m.kind === "excerpt" && m.eligibility === "eligible_manual_claim")
      eligible.set(m.review_token, (eligible.get(m.review_token) || 0) + 1);
  return s.selected_excerpts.every((e) => eligible.get(e.review_token) === 1);
}
export async function verifySatisfactionDraft(source, draft) {
  try {
    if (
      !(await validSource(source)) ||
      !model("SatisfactionEvidenceDraft", draft) ||
      draft.satisfaction_source_id !== source.source_id ||
      draft.safe_projection_hash !== source.safe_projection_hash
    )
      return false;
    const excerpts = new Map(
        source.safe_snapshot.selected_excerpts.map((e) => [e.excerpt_token, e])
      ),
      seen = new Set();
    for (const t of draft.themes) {
      const identity = canonical(t);
      if (seen.has(identity)) return false;
      seen.add(identity);
      if (
        ["title", "observation", "clarification_question"].some(
          (k) => Array.from(strip(t[k])).length < 4 || bytes(t[k]) > 8000
        ) ||
        new Set(t.cited_excerpt_tokens).size !== t.cited_excerpt_tokens.length ||
        !same(
          [...new Set(t.citations.map((c) => c.excerpt_token))].sort(),
          [...t.cited_excerpt_tokens].sort()
        )
      )
        return false;
      const spans = new Set();
      for (const c of t.citations) {
        const e = excerpts.get(c.excerpt_token),
          span = canonical([c.excerpt_token, c.start, c.end]);
        if (
          !e ||
          spans.has(span) ||
          c.end <= c.start ||
          c.end > Array.from(e.text).length ||
          Array.from(e.text).slice(c.start, c.end).join("") !== c.quote ||
          c.text_hash !== e.text_hash ||
          bytes(c.quote) > 16000
        )
          return false;
        spans.add(span);
      }
    }
    return true;
  } catch {
    return false;
  }
}
const mean = (v) => (v === null ? "未知（没有有效1–5评分）" : `${v.numerator}/${v.denominator}`);
export async function expectedSatisfactionResult(source, draft) {
  try {
    if (!(await verifySatisfactionDraft(source, draft))) return null;
    const s = source.safe_snapshot,
      a = s.all_member_statistics,
      k = s.known_period_statistics,
      n = draft.themes.length;
    const result = {
      summary: `本次完整保留${a.record_count}条已记录评价，形成${n}项待人工复核的部分摘录主题，未作总体或因果结论。`,
      sections: [
        {
          title: "完整记录与原日期缺口",
          content: `全部${a.record_count}条评价、${s.member_manifest.length}个评价及摘录版本根；原日期未知${s.unknown_date_member_count}条，实际父链未能核实${s.unresolved_parent_count}条。日期范围仅指原存储日历，时区未知。`,
          source_ids: [source.source_id],
        },
        {
          title: "全成员原评分精确统计",
          content: `有效1–5评分${a.valid_score_count}条，NULL评分${a.null_score_count}条，异常评分${a.invalid_score_count}条；有效评分精确均分${mean(a.mean_valid_score)}。直方图1至5分别为${[1, 2, 3, 4, 5].map((v) => String(a.histogram[String(v)])).join("、")}条。`,
          source_ids: [source.source_id],
        },
        {
          title: "已知日期属于本期的原评分",
          content: `已知日期本期成员${k.record_count}条，有效1–5评分${k.valid_score_count}条，NULL评分${k.null_score_count}条，异常评分${k.invalid_score_count}条；有效评分精确均分${mean(k.mean_valid_score)}，不把未知日期成员强行归入本期。`,
          source_ids: [source.source_id],
        },
      ],
      warnings: [...constant.warnings],
      missing_data: [...constant.missing_data],
      recorded_statistics: {
        all_member_statistics: a,
        known_period_statistics: k,
        unknown_date_member_count: s.unknown_date_member_count,
        unresolved_parent_count: s.unresolved_parent_count,
        complete_member_root_count: s.member_manifest.length,
        selected_excerpt_count: s.selected_excerpts.length,
        proposed_theme_count: n,
      },
      satisfaction_analysis: draft,
    };
    return model("SatisfactionGenerationResult", result) ? result : null;
  } catch {
    return null;
  }
}
export async function verifySatisfactionResult(source, result) {
  try {
    if (!model("SatisfactionGenerationResult", result)) return false;
    const expected = await expectedSatisfactionResult(source, result.satisfaction_analysis);
    return expected !== null && same(expected, result);
  } catch {
    return false;
  }
}
export async function verifySatisfactionBinding(binding, source, frozenCase) {
  try {
    if (
      !model("SatisfactionContextBinding", binding) ||
      !(await validSource(source)) ||
      !(await verifySatisfactionFrozenCase(frozenCase)) ||
      !same(source, frozenCase.public_source)
    )
      return false;
    const s = source.safe_snapshot,
      expected = {
        schema_version: "satisfaction_context_binding_v1",
        case_id: source.case_id,
        revision: 2,
        source_id: source.source_id,
        content_hash: source.content_hash,
        case_governance_hash: source.governance_hash,
        projection_hash: await digest(source),
        collection_digest: source.collection_digest,
        safe_projection_hash: source.safe_projection_hash,
        member_manifest_hash: s.member_manifest_hash,
        scope_kind: s.scope_kind,
        date_from: s.date_from,
        date_to: s.date_to,
      };
    return same(binding, expected);
  } catch {
    return false;
  }
}
const shortKeys = [
  "scope",
  "source_domain",
  "department_ids",
  "selected_sources",
  "satisfaction_binding",
  "scope_note",
  "missing_data",
  "truncated_sources",
  "snapshot_time",
];
function shortContext(binding, clock) {
  return {
    scope: binding.scope_kind,
    source_domain: "recorded_satisfaction_review_case",
    department_ids: [],
    selected_sources: { satisfaction_case_id: binding.case_id },
    satisfaction_binding: binding,
    scope_note: constant.scope_note,
    missing_data: [...constant.context_missing_data],
    truncated_sources: [],
    snapshot_time: clock,
  };
}
export async function verifySatisfactionContext(
  context,
  { references = null, auditOnly = false } = {}
) {
  try {
    if (
      !keys(context, [...shortKeys, "satisfaction_source", "satisfaction_case"]) ||
      !bounded(context, satisfactionResultBudgets.context) ||
      !satisfactionClock(context.snapshot_time) ||
      !(await verifySatisfactionBinding(
        context.satisfaction_binding,
        context.satisfaction_source,
        context.satisfaction_case
      )) ||
      context.snapshot_time < context.satisfaction_case.reviewed_at ||
      !same(
        pick(context, shortKeys),
        shortContext(context.satisfaction_binding, context.snapshot_time)
      )
    )
      return false;
    if (
      typeof auditOnly !== "boolean" ||
      (!auditOnly && context.satisfaction_case.status !== "published")
    )
      return false;
    return (
      references === null ||
      (satisfactionReferencesValid(references) && same(references, context.selected_sources))
    );
  } catch {
    return false;
  }
}
const findingsKeys = ["satisfaction_source", "satisfaction_case", "satisfaction_binding"];
export async function verifySatisfactionFindings(
  findings,
  { references = null, auditOnly = false } = {}
) {
  try {
    return (
      typeof auditOnly === "boolean" &&
      keys(findings, findingsKeys) &&
      bounded(findings, satisfactionResultBudgets.context) &&
      (auditOnly || findings.satisfaction_case.status === "published") &&
      (await verifySatisfactionBinding(
        findings.satisfaction_binding,
        findings.satisfaction_source,
        findings.satisfaction_case
      )) &&
      (references === null ||
        (satisfactionReferencesValid(references) &&
          references.satisfaction_case_id === findings.satisfaction_binding.case_id))
    );
  } catch {
    return false;
  }
}
export function verifySatisfactionUsage(value) {
  try {
    return (
      model("SatisfactionUsage", value) &&
      value.complete === (value.input_tokens !== null && value.output_tokens !== null) &&
      (value.model_call_attempted !== false ||
        (value.input_tokens === 0 && value.output_tokens === 0)) &&
      (value.model_call_attempted !== null ||
        (value.input_tokens === null && value.output_tokens === null))
    );
  } catch {
    return false;
  }
}
const runKeys = [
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
  "input_tokens",
  "output_tokens",
  "latency_ms",
  "create_time",
  "start_time",
  "finish_time",
  "feature_name",
  "requires_human_review",
  "context_metadata",
  "usage",
];
const metadataKeys = [
  "clinical_context_fingerprint",
  "context_digest",
  "department_ids",
  "feature_revision",
  "instructions_digest",
  "missing_data",
  "model_version",
  "snapshot_time",
  "source_count",
  "tool_fingerprint",
  "validation_status",
];
function metadataValid(m, r) {
  return (
    keys(m, metadataKeys) &&
    sha(m.clinical_context_fingerprint) &&
    sha(m.context_digest) &&
    m.context_digest === r.context_digest &&
    same(m.department_ids, []) &&
    integer(m.feature_revision, 1) &&
    sha(m.instructions_digest) &&
    same(m.missing_data, constant.context_missing_data) &&
    scalar(m.model_version) &&
    m.model_version.length > 0 &&
    Array.from(m.model_version).length <= 160 &&
    satisfactionClock(m.snapshot_time) &&
    m.source_count === 1 &&
    sha(m.tool_fingerprint) &&
    ["unreviewed", "pilot", "validated", "suspended"].includes(m.validation_status)
  );
}
const statuses = ["queued", "running", "succeeded", "failed", "cancelled"];
function runMetadata(r, expected) {
  if (
    !uuid(r.run_id) ||
    r.feature_key !== constant.feature_key ||
    r.patient_id !== null ||
    r.encounter_ref !== null ||
    !statuses.includes(r.status) ||
    ![0, 1].includes(r.preview) ||
    !integer(r.prompt_version) ||
    !integer(r.provider_revision, 1) ||
    !sha(r.context_digest) ||
    !scalar(r.feature_name) ||
    !strip(r.feature_name) ||
    Array.from(r.feature_name).length > 160 ||
    r.requires_human_review !== true ||
    !verifySatisfactionUsage(r.usage) ||
    !metadataValid(r.context_metadata, r) ||
    !integer(r.input_tokens, 0, 2000000) ||
    !integer(r.output_tokens, 0, 2000000) ||
    (r.latency_ms !== null && !integer(r.latency_ms, 0, Number.MAX_SAFE_INTEGER)) ||
    (r.error_code !== null && (!scalar(r.error_code) || Array.from(r.error_code).length > 64)) ||
    (r.error_message !== null && !scalar(r.error_message))
  )
    return false;
  const created = legacyClock(r.create_time),
    started = r.start_time === null ? null : legacyClock(r.start_time),
    finished = r.finish_time === null ? null : legacyClock(r.finish_time);
  if (
    !created ||
    (r.start_time !== null && !started) ||
    (r.finish_time !== null && !finished) ||
    (started && started < created) ||
    (finished && finished < (started || created))
  )
    return false;
  if (
    ["queued", "running"].includes(r.status) &&
    (r.latency_ms !== null ||
      !same(r.usage, {
        input_tokens: null,
        output_tokens: null,
        complete: false,
        model_call_attempted: null,
      }))
  )
    return false;
  if (
    (r.status === "queued" &&
      (started !== null ||
        finished !== null ||
        r.latency_ms !== null ||
        r.error_code !== null ||
        r.error_message !== null)) ||
    (r.status === "running" &&
      (started === null ||
        finished !== null ||
        r.error_code !== null ||
        r.error_message !== null)) ||
    (["succeeded", "failed", "cancelled"].includes(r.status) && finished === null)
  )
    return false;
  if (
    r.status === "succeeded" &&
    (r.usage.model_call_attempted !== true ||
      r.error_code !== null ||
      r.error_message !== null ||
      started === null ||
      r.latency_ms === null)
  )
    return false;
  for (const field of ["input_tokens", "output_tokens"])
    if (r[field] !== (r.usage[field] === null ? 0 : r.usage[field])) return false;
  return (
    (expected.runId === undefined || expected.runId === r.run_id) &&
    (expected.contextDigest === undefined || expected.contextDigest === r.context_digest)
  );
}
export async function verifySatisfactionReceipt(receipt, expected = {}) {
  try {
    return (
      keys(receipt, runKeys) &&
      bounded(receipt, satisfactionResultBudgets.run) &&
      runMetadata(receipt, expected)
    );
  } catch {
    return false;
  }
}
export async function verifySatisfactionRun(run, expected = {}) {
  try {
    if (
      !keys(run, [...runKeys, "result", "evidence", "satisfaction_findings"]) ||
      !bounded(run, satisfactionResultBudgets.run) ||
      !runMetadata(run, expected) ||
      !(await verifySatisfactionFindings(run.satisfaction_findings, {
        references: expected.references ?? null,
        auditOnly: expected.auditOnly ?? false,
      }))
    )
      return false;
    const f = run.satisfaction_findings,
      b = f.satisfaction_binding,
      m = run.context_metadata,
      context = shortContext(b, m.snapshot_time);
    if (
      m.snapshot_time < f.satisfaction_case.reviewed_at ||
      (await digest(context)) !== run.context_digest ||
      (await digest(
        pick(
          context,
          shortKeys.filter((k) => k !== "snapshot_time")
        )
      )) !== m.clinical_context_fingerprint ||
      (await digest({})) !== m.tool_fingerprint
    )
      return false;
    if (
      !same(run.evidence, [
        {
          source_id: b.source_id,
          kind: "operational_record",
          title: "完整评价与明确选择人工摘录的安全冻结依据",
          content: canonical({ satisfaction_binding: b }),
        },
      ])
    )
      return false;
    return run.status === "succeeded"
      ? await verifySatisfactionResult(f.satisfaction_source, run.result)
      : keys(run.result, []);
  } catch {
    return false;
  }
}
const markers = new Set([
  "satisfaction_findings",
  "satisfaction_binding",
  "satisfaction_source",
  "satisfaction_case",
  "satisfaction_case_id",
  "satisfaction_analysis",
  "satisfaction_artifact",
  "frozen_satisfaction_audit",
]);
export function satisfactionRunHasMarkers(value) {
  if (!object(value)) return false;
  if (value.feature_key === constant.feature_key) return true;
  const scan = (v) =>
    Array.isArray(v)
      ? v.some(scan)
      : object(v)
        ? Object.entries(v).some(
            ([k, x]) =>
              markers.has(k) ||
              (k === "schema_version" && x === "satisfaction_result_ref_v1") ||
              (k === "source_domain" && x === "recorded_satisfaction_review_case") ||
              scan(x)
          )
        : false;
  return scan(value);
}
export async function resolveSatisfactionEvidence(evidence, findings, expected = {}) {
  try {
    if (!(await verifySatisfactionFindings(findings, expected))) return null;
    const b = findings.satisfaction_binding;
    if (
      !same(evidence, {
        source_id: b.source_id,
        kind: "operational_record",
        title: "完整评价与明确选择人工摘录的安全冻结依据",
        content: canonical({ satisfaction_binding: b }),
      })
    )
      return null;
    return {
      title: evidence.title,
      source: JSON.parse(canonical(findings.satisfaction_source)),
      case: JSON.parse(canonical(findings.satisfaction_case)),
      raw_content_hash_verification: findings.satisfaction_case.raw_content_hash_verification,
    };
  } catch {
    return null;
  }
}

const traceKeys = [
  "raw_frozen_json",
  "satisfaction_artifact",
  "frozen_satisfaction_audit",
  "requested_by",
  "provider_id",
  "frozen_request",
  "snapshot_complete",
  "feedback",
  "feedback_truncated",
];
const artifactKeys = [
  "schema_version",
  "run_id",
  "case_id",
  "requested_by",
  "input_hash",
  "evidence_hash",
  "metadata_hash",
  "prompt_hash",
  "context_digest",
  "source_binding_hash",
  "result_hash",
  "result_bytes",
  "receipt_event_id",
  "usage_event_id",
  "accepted_lease",
  "created_at",
  "accepted_at",
];
const originalKeys = [
  "catalog_version",
  "feature_validation",
  "payload",
  "provider_snapshot",
  "system_prompt",
  "task_prompt",
];
const textDigest = async (value) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))), (v) =>
    v.toString(16).padStart(2, "0")
  ).join("");
function taskInput(v, caseId) {
  return (
    object(v) &&
    Object.keys(v).every((k) => ["satisfaction_case_id", "question"].includes(k)) &&
    v.satisfaction_case_id === caseId &&
    (!Object.hasOwn(v, "question") ||
      v.question === null ||
      (scalar(v.question) && Array.from(v.question).length <= 2000 && bytes(v.question) <= 8000))
  );
}
function validationClock(v) {
  return (
    v === null ||
    (scalar(v) &&
      /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.(?!000000)\d{6})?$/.test(v) &&
      legacyClock(v.replace(" ", "T")) !== null)
  );
}
function feedbackValid(rows, truncated) {
  if (
    !Array.isArray(rows) ||
    rows.length > 100 ||
    typeof truncated !== "boolean" ||
    (truncated && rows.length !== 100) ||
    new Set(rows.map((v) => v.feedback_id)).size !== rows.length
  )
    return false;
  let prior = null;
  for (const r of rows) {
    if (
      !keys(r, ["feedback_id", "reviewer_id", "outcome", "comment", "create_time"]) ||
      !uuid(r.feedback_id) ||
      !integer(r.reviewer_id, 1) ||
      !["accepted", "rejected", "modified"].includes(r.outcome) ||
      !scalar(r.comment) ||
      Array.from(r.comment).length > 2000 ||
      bytes(r.comment) > 8000 ||
      !legacyClock(r.create_time)
    )
      return false;
    const clock = legacyClock(r.create_time);
    if (prior && (clock > prior.clock || (clock === prior.clock && r.feedback_id < prior.id)))
      return false;
    prior = { clock, id: r.feedback_id };
  }
  return true;
}
export async function verifySatisfactionTrace(trace, expected = {}) {
  try {
    if (
      !keys(trace, [...runKeys, "result", "evidence", "satisfaction_findings", ...traceKeys]) ||
      !bounded(trace, satisfactionResultBudgets.trace) ||
      trace.frozen_satisfaction_audit !== true ||
      trace.snapshot_complete !== true ||
      !integer(trace.requested_by, 1) ||
      !integer(trace.provider_id, 1) ||
      !feedbackValid(trace.feedback, trace.feedback_truncated)
    )
      return false;
    if (
      !(await verifySatisfactionRun(
        pick(trace, [...runKeys, "result", "evidence", "satisfaction_findings"]),
        { ...expected, auditOnly: true }
      ))
    )
      return false;
    const raw = trace.raw_frozen_json,
      a = trace.satisfaction_artifact,
      view = trace.frozen_request,
      b = trace.satisfaction_findings.satisfaction_binding,
      m = trace.context_metadata;
    if (
      !keys(raw, ["input_json", "evidence_json", "context_metadata_json"]) ||
      !keys(a, artifactKeys) ||
      a.schema_version !== "satisfaction_run_artifact_v1" ||
      a.run_id !== trace.run_id ||
      a.case_id !== b.case_id ||
      a.requested_by !== trace.requested_by ||
      !satisfactionClock(a.created_at) ||
      a.created_at < legacyClock(trace.create_time) ||
      a.context_digest !== trace.context_digest ||
      a.source_binding_hash !== (await digest(b)) ||
      ![a.input_hash, a.evidence_hash, a.metadata_hash, a.prompt_hash, a.source_binding_hash].every(
        sha
      )
    )
      return false;
    const original = parseOriginalJson(raw.input_json),
      evidence = parseOriginalJson(raw.evidence_json),
      metadata = parseOriginalJson(raw.context_metadata_json);
    if (
      (await textDigest(raw.input_json)) !== a.input_hash ||
      (await textDigest(raw.evidence_json)) !== a.evidence_hash ||
      (await textDigest(raw.context_metadata_json)) !== a.metadata_hash ||
      !same(evidence, trace.evidence) ||
      !same(metadata, m) ||
      !keys(original, originalKeys) ||
      !keys(view, originalKeys) ||
      !scalar(original.catalog_version) ||
      !strip(original.catalog_version) ||
      original.system_prompt !== constant.system_prompt ||
      !scalar(original.task_prompt) ||
      !strip(original.task_prompt) ||
      bytes(original.task_prompt) > 65535
    )
      return false;
    const p = original.provider_snapshot,
      v = original.feature_validation;
    if (
      !model("SatisfactionFrozenProvider", p) ||
      p.effective_output_limit > p.max_output_tokens ||
      !model("SatisfactionFrozenValidation", v) ||
      !validationClock(v.validated_at) ||
      p.provider_id !== trace.provider_id ||
      p.revision !== trace.provider_revision ||
      p.model !== m.model_version ||
      v.feature_revision !== m.feature_revision ||
      v.status !== m.validation_status ||
      (await digest([original.system_prompt, original.task_prompt])) !== a.prompt_hash ||
      (await textDigest(original.system_prompt + "\n\n" + original.task_prompt)) !==
        m.instructions_digest
    )
      return false;
    const payload = original.payload,
      expanded = view.payload;
    if (
      !keys(payload, ["input", "context", "tools", "evidence"]) ||
      !keys(expanded, ["input", "context", "tools", "evidence"]) ||
      !taskInput(payload.input, b.case_id) ||
      !same(payload.tools, {}) ||
      !same(payload.evidence, trace.evidence) ||
      !same(payload.context, shortContext(b, m.snapshot_time)) ||
      !same(
        pick(
          original,
          originalKeys.filter((k) => k !== "payload")
        ),
        pick(
          view,
          originalKeys.filter((k) => k !== "payload")
        )
      ) ||
      !same(
        pick(payload, ["input", "tools", "evidence"]),
        pick(expanded, ["input", "tools", "evidence"])
      ) ||
      !(await verifySatisfactionContext(expanded.context, {
        references: expected.references ?? null,
        auditOnly: true,
      })) ||
      !same(
        expanded.context.satisfaction_source,
        trace.satisfaction_findings.satisfaction_source
      ) ||
      !same(expanded.context.satisfaction_case, trace.satisfaction_findings.satisfaction_case)
    )
      return false;
    const accepted = [
      "result_hash",
      "result_bytes",
      "receipt_event_id",
      "accepted_lease",
      "accepted_at",
    ];
    if (trace.status === "succeeded") {
      if (
        !sha(a.result_hash) ||
        a.result_hash !== (await digest(trace.result)) ||
        a.result_bytes !== bytes(trace.result) ||
        a.result_bytes > satisfactionResultBudgets.result ||
        !integer(a.receipt_event_id, 1) ||
        !integer(a.usage_event_id, 1) ||
        a.receipt_event_id === a.usage_event_id ||
        !uuid(a.accepted_lease) ||
        !satisfactionClock(a.accepted_at) ||
        a.accepted_at < a.created_at ||
        a.accepted_at < legacyClock(trace.start_time) ||
        a.accepted_at > legacyClock(trace.finish_time)
      )
        return false;
    } else if (accepted.some((k) => a[k] !== null)) return false;
    const pending =
      ["queued", "running"].includes(trace.status) ||
      (trace.status === "cancelled" && trace.latency_ms === null);
    return pending ? a.usage_event_id === null : integer(a.usage_event_id, 1);
  } catch {
    return false;
  }
}
