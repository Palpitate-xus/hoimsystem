import request from "@/utils/request";
import registry from "./bedResultSchemas.json";
import fixed from "./bedFixedPolicy.json";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "./sofaSchema";
import { supportCanonical, supportDigest, supportHash, supportId } from "./inpatientSupport";
import { bedClock, bedPositive, bedReviewBasisValid } from "./bedSources";
import {
  bedSeriesSchemaMatches,
  projectBedSeriesSource,
  verifyBedSeriesSnapshot,
} from "./bedSeries";
import { bedFractionValid, computeBedEvidence } from "./bedMath";

const schemas = decodeGeneratedSchemas(registry),
  object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => supportCanonical(a) === supportCanonical(b),
  keys = (v, k) => object(v) && same(Object.keys(v).sort(), [...k].sort()),
  pick = (v, k) => Object.fromEntries(k.map((key) => [key, v[key]])),
  bytes = (v) => new TextEncoder().encode(supportCanonical(v)).length;
const gov = [
    "status",
    "revision",
    "reviewed_by",
    "reviewed_at",
    "review_basis_note",
    "revoked_by",
    "revoked_at",
    "revoke_reason",
  ],
  identity = [
    "series_id",
    "department_id",
    "ward_id",
    "schema_version",
    "as_of",
    "created_at",
    "created_by",
    "content_hash",
    "collection_digest",
    "projection_hash",
    "source_id",
  ];
const runtimeFields = [
  "engine",
  "python_version",
  "engine_versions",
  "core_sha256",
  "recipe_digest",
  "input_policy_digest",
  "timezone_database_digest",
  "clinical_validation",
  "operational_validation",
  "prompt_handling",
  "coverage_guarantee",
  "runtime_digest",
  "model_version",
];
export const bedResultSchemaMatches = (name, value) => generatedSchemaMatches(schemas, name, value);
export const bedReferencesValid = (v) =>
  keys(v, ["bed_series_id", "horizon_days"]) &&
  supportId(v.bed_series_id) &&
  [7, 14].includes(v.horizon_days) &&
  Number.isSafeInteger(v.horizon_days);
export const checkBedProvider = (id, revision) => {
  if (!bedPositive(id) || !bedPositive(revision))
    throw new Error("床位服务标识和版本须为实际正整数");
  return request({
    url: `ai/admin/providers/${id}/bed-capabilities`,
    method: "post",
    data: JSON.stringify({ expected_revision: revision }),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
};
export async function verifyBedRuntime(v) {
  try {
    return (
      bedResultSchemaMatches("BedRuntime", v) &&
      same(v.core_sha256, fixed.core_sha256) &&
      same(Object.keys(v.engine_versions).sort(), [
        "fastapi",
        "pydantic",
        "pydantic-settings",
        "uvicorn",
      ]) &&
      [v.python_version, ...Object.values(v.engine_versions)].every(
        (s) => typeof s === "string" && /^\d+\.\d+\.\d+(?:[A-Za-z0-9.+_-]{0,50})?$/.test(s)
      ) &&
      v.recipe_digest === fixed.recipe_digest &&
      v.input_policy_digest === fixed.input_policy_digest &&
      (await supportDigest(
        pick(
          v,
          runtimeFields.filter((k) => !["runtime_digest", "model_version"].includes(k))
        )
      )) === v.runtime_digest &&
      v.model_version === `bed:${v.runtime_digest}`
    );
  } catch {
    return false;
  }
}
export async function verifyBedCapabilities(v) {
  try {
    return (
      bytes(v) <= 65536 &&
      bedResultSchemaMatches("BedCapabilities", v) &&
      same(v.recipe, fixed.recipe) &&
      same(v.input_policy, fixed.input_policy) &&
      (await supportDigest(v.recipe)) === v.recipe_digest &&
      (await supportDigest(v.input_policy)) === v.input_policy_digest &&
      (await verifyBedRuntime(pick(v, runtimeFields)))
    );
  } catch {
    return false;
  }
}
async function frozenSeries(row, departmentId, wardId) {
  if (
    !keys(row, [
      ...identity,
      ...gov,
      "governance_hash",
      "snapshot",
      "public_source",
      "frozen_task_view",
      "can_record",
      "can_review",
      "can_revoke",
    ]) ||
    row.frozen_task_view !== true ||
    [row.can_record, row.can_review, row.can_revoke].some((x) => x !== false) ||
    !supportId(row.series_id) ||
    row.schema_version !== "bed_series_private_v1" ||
    !bedPositive(row.department_id) ||
    !bedPositive(row.ward_id) ||
    !bedPositive(row.created_by) ||
    (departmentId !== null && row.department_id !== departmentId) ||
    (wardId !== null && row.ward_id !== wardId) ||
    !bedClock(row.as_of) ||
    !bedClock(row.created_at) ||
    row.as_of > row.created_at ||
    !bedClock(row.reviewed_at) ||
    row.reviewed_at < row.created_at ||
    !bedPositive(row.reviewed_by) ||
    !bedReviewBasisValid(row.review_basis_note) ||
    !["published", "revoked"].includes(row.status) ||
    row.revision !== (row.status === "published" ? 2 : 3) ||
    !["content_hash", "governance_hash", "projection_hash", "collection_digest"].every((k) =>
      supportHash(row[k])
    ) ||
    row.source_id !== `bed_series:${row.series_id}:${row.content_hash.slice(0, 12)}`
  )
    return false;
  if (
    row.status === "revoked"
      ? !bedPositive(row.revoked_by) ||
        !bedClock(row.revoked_at) ||
        row.revoked_at < row.reviewed_at ||
        !bedSeriesSchemaMatches("SeriesRevoke", {
          expected_revision: 2,
          reason: row.revoke_reason,
        }) ||
        !row.revoke_reason.trim()
      : row.revoked_at !== null || row.revoked_by !== null || row.revoke_reason !== ""
  )
    return false;
  if (
    !(await verifyBedSeriesSnapshot(row.snapshot)) ||
    (await supportDigest(row.snapshot)) !== row.content_hash ||
    [
      "series_id",
      "schema_version",
      "department_id",
      "ward_id",
      "created_by",
      "as_of",
      "collection_digest",
    ].some((k) => row[k] !== row.snapshot[k]) ||
    row.snapshot.captured_at !== row.created_at ||
    (await supportDigest(pick(row, gov))) !== row.governance_hash ||
    !bedSeriesSchemaMatches("BedSource", row.public_source) ||
    (await supportDigest(row.public_source)) !== row.projection_hash
  )
    return false;
  const publication = {
    ...pick(row, gov),
    status: "published",
    revision: 2,
    revoked_by: null,
    revoked_at: null,
    revoke_reason: "",
  };
  return same(
    await projectBedSeriesSource(row.snapshot, await supportDigest(publication)),
    row.public_source
  );
}
export function bedBinding(row, horizon) {
  const s = row.public_source;
  return {
    schema_version: "bed_context_binding_v1",
    series_id: row.series_id,
    department_id: row.department_id,
    ward_id: row.ward_id,
    revision: 2,
    source_id: s.source_id,
    content_hash: row.content_hash,
    series_governance_hash: s.governance_hash,
    projection_hash: row.projection_hash,
    scope_token: s.scope_token,
    member_manifest_hash: s.member_manifest_hash,
    collection_digest: row.collection_digest,
    ...pick(s, [
      "historical_collection_digest",
      "current_membership_digest",
      "future_scenario_collection_digest",
      "rule_id",
      "recipe_digest",
      "input_policy_digest",
    ]),
    horizon_days: horizon,
  };
}
export async function verifyBedContext(
  packet,
  departmentId = null,
  wardId = null,
  references = null
) {
  try {
    const row = packet?.bed_series,
      source = packet?.bed_source,
      binding = packet?.bed_binding;
    return (
      (!references ||
        (bedReferencesValid(references) &&
          references.bed_series_id === row?.series_id &&
          references.horizon_days === binding?.horizon_days)) &&
      bedResultSchemaMatches("BedContextBinding", binding) &&
      (await frozenSeries(row, departmentId, wardId)) &&
      same(source, row.public_source) &&
      same(binding, bedBinding(row, binding.horizon_days))
    );
  } catch {
    return false;
  }
}
function fractionsValid(v) {
  if (Array.isArray(v)) return v.every(fractionsValid);
  if (!object(v)) return true;
  if (Object.hasOwn(v, "numerator") || Object.hasOwn(v, "denominator")) return bedFractionValid(v);
  return Object.values(v).every(fractionsValid);
}
export async function verifyBedAnalysis(
  source,
  value,
  projectionHash = null,
  expectedHorizon = null
) {
  try {
    if (
      bytes(value) > 8388608 ||
      !bedSeriesSchemaMatches("BedSource", source) ||
      !bedResultSchemaMatches("BedAnalysis", value) ||
      !fractionsValid(value) ||
      (expectedHorizon !== null &&
        (!Number.isSafeInteger(expectedHorizon) || value.horizon_days !== expectedHorizon)) ||
      !(await verifyBedRuntime(value.local_runtime)) ||
      value.rule_id !== source.rule_id ||
      source.recipe_digest !== fixed.recipe_digest ||
      source.input_policy_digest !== fixed.input_policy_digest
    )
      return false;
    const digest = await supportDigest(source);
    if (
      (projectionHash !== null && projectionHash !== digest) ||
      !same(value.source_binding, {
        ...pick(source, [
          "series_id",
          "source_id",
          "content_hash",
          "governance_hash",
          "rule_id",
          "recipe_digest",
          "input_policy_digest",
          "member_manifest_hash",
          "historical_collection_digest",
          "current_membership_digest",
          "future_scenario_collection_digest",
        ]),
        projection_hash: digest,
      })
    )
      return false;
    // Recompute every reported forecast, prefix, calibration residual, metric,
    // capacity integral and pressure witness from the bound original projection.
    return same(
      pick(value, [
        "history_days",
        "primary_census_status",
        "targets",
        "capacity_days",
        "future_pressure",
        "summary_status",
      ]),
      computeBedEvidence(source, value.horizon_days)
    );
  } catch {
    return false;
  }
}
export async function resolveBedEvidence(
  evidence,
  packet,
  departmentId = null,
  wardId = null,
  references = null
) {
  try {
    if (
      !(await verifyBedContext(packet, departmentId, wardId, references)) ||
      evidence?.source_id !== packet.bed_source.source_id ||
      typeof evidence.content !== "string"
    )
      return null;
    const parsed = JSON.parse(evidence.content);
    if (!keys(parsed, ["bed_binding"]) || !same(parsed.bed_binding, packet.bed_binding))
      return null;
    return {
      ...evidence,
      content: JSON.stringify(
        {
          ...pick(packet.bed_series, [...identity, ...gov, "governance_hash"]),
          snapshot: packet.bed_series.snapshot,
        },
        null,
        2
      ),
    };
  } catch {
    return null;
  }
}
