import request from "@/utils/request";
import { observationTime } from "@/api/inpatientObservations";
import {
  supportCanonical,
  supportDigest,
  supportHash,
  supportId,
  supportUtc,
} from "@/api/inpatientSupport";

export const rosterSourceKinds = Object.freeze({
  qualification: { label: "人员资质原核实", prefix: "roster_qualification" },
  duty_interval: { label: "实际班次原区间", prefix: "roster_duty" },
  availability: { label: "人员可用性原区间", prefix: "roster_availability" },
  work_rule_policy: { label: "科室工时规则原版本", prefix: "roster_work_policy" },
});
export const rosterSourceStates = Object.freeze({
  draft: "待审核草稿",
  published: "已审核发布",
  rejected: "审核拒绝",
  revoked: "已撤销",
});
const base = "ai/roster-sources",
  read = (url, params) => request({ url, method: "get", params, retry: 0 }),
  write = (url, data) =>
    request({
      url,
      method: "post",
      data: JSON.stringify(data),
      headers: { "Content-Type": "application/json" },
      retry: 0,
    });
const kindPath = (kind) => {
    if (typeof kind !== "string" || !Object.hasOwn(rosterSourceKinds, kind))
      throw new Error("排班原来源类型无效");
    return kind;
  },
  segment = (id) => {
    if (!supportId(id)) throw new Error("排班原来源标识须为规范UUID");
    return id;
  };
export const getRosterSourceOptions = (params) => read(`${base}/options`, params);
export const getRosterSources = (kind, params) => read(`${base}/${kindPath(kind)}`, params);
export const getRosterSource = (kind, id) => read(`${base}/${kindPath(kind)}/${segment(id)}`);
export const createRosterSource = (kind, data) => write(`${base}/${kindPath(kind)}`, data);
export const reviewRosterSource = (kind, id, data) =>
  write(`${base}/${kindPath(kind)}/${segment(id)}/review`, data);
export const revokeRosterSource = (kind, id, data) =>
  write(`${base}/${kindPath(kind)}/${segment(id)}/revoke`, data);
export const getAdminRosterSources = (params) => read("ai/admin/roster-sources", params);
export const getAdminRosterSource = (id) => read(`ai/admin/roster-sources/${segment(id)}`);
export const rosterPositive = (value) =>
  Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value),
  keys = (value, names) =>
    object(value) &&
    Object.keys(value).sort().join(",") === names.split(",").filter(Boolean).sort().join(","),
  pick = (row, fields) => Object.fromEntries(fields.map((key) => [key, row[key]])),
  bytes = (value) =>
    new TextEncoder().encode(typeof value === "string" ? value : supportCanonical(value)).length;
export const rosterBasisValid = (value, maximum = 4000) =>
  typeof value === "string" &&
  Array.from(value).length <= maximum &&
  Array.from(value).filter((char) => !/[\s\u0085\u001c-\u001f]/u.test(char)).length >= 20;
export const rosterReviewBasisValid = (value) => rosterBasisValid(value) && bytes(value) <= 4000;
export const rosterClock = (value) => {
  try {
    return (
      typeof value === "string" && Number(value.slice(0, 4)) >= 1000 && supportUtc(value) === value
    );
  } catch {
    return false;
  }
};
const span = (value) =>
    object(value) &&
    rosterClock(value.start_at) &&
    rosterClock(value.end_at) &&
    value.start_at < value.end_at,
  member = (value, values) => values.includes(value),
  job = (value) => typeof value === "string" && /^[a-z][a-z0-9_]{0,47}$/.test(value),
  absent = (value) => member(value, ["unknown", "not_applicable"]),
  text = (value, min, max) =>
    typeof value === "string" && Array.from(value).length >= min && Array.from(value).length <= max;
export const rosterConstraintValid = (value) =>
  keys(value, "value,absent_reason") &&
  (value.value === null
    ? absent(value.absent_reason)
    : Number.isSafeInteger(value.value) &&
      value.value >= 0 &&
      value.value <= 150119987 &&
      value.absent_reason === null);
export const rosterPolicyConstraints = Object.freeze([
  "max_single_duty_presence_minutes",
  "max_work_minutes_rolling_24h",
  "max_work_minutes_rolling_7d",
  "minimum_rest_minutes",
]);
export function rosterPayloadValid(kind, value) {
  try {
    if (!object(value) || !rosterBasisValid(value.evidence_basis_note) || bytes(value) > 262144)
      return false;
    if (kind === "qualification")
      return (
        keys(
          value,
          "evidence_basis_note,employment_status,qualification_status,authorized_job_keys,valid_from_at,valid_until_at,expiry_status"
        ) &&
        member(value.employment_status, ["active", "inactive", "unknown"]) &&
        member(value.qualification_status, ["verified", "not_verified", "unknown"]) &&
        Array.isArray(value.authorized_job_keys) &&
        value.authorized_job_keys.length <= 128 &&
        value.authorized_job_keys.every(job) &&
        new Set(value.authorized_job_keys).size === value.authorized_job_keys.length &&
        rosterClock(value.valid_from_at) &&
        member(value.expiry_status, ["known", "unknown", "not_applicable"]) &&
        (value.expiry_status === "known"
          ? rosterClock(value.valid_until_at) && value.valid_until_at > value.valid_from_at
          : value.valid_until_at === null)
      );
    if (kind === "availability")
      return (
        keys(value, "evidence_basis_note,start_at,end_at,availability,basis_kind") &&
        span(value) &&
        member(value.availability, ["available", "unavailable", "unknown"]) &&
        member(value.basis_kind, [
          "staff_declaration",
          "approved_leave",
          "administrative_confirmation",
          "other",
        ])
      );
    if (kind === "duty_interval") {
      if (
        !keys(
          value,
          "evidence_basis_note,start_at,end_at,commitment_status,work_location,job_key,job_key_absent_reason,breaks,breaks_complete,time_accounting_status"
        ) ||
        !span(value) ||
        !member(value.commitment_status, ["committed", "completed", "cancelled", "unknown"]) ||
        !member(value.work_location, [
          "home_department",
          "other_department",
          "external",
          "unknown",
        ]) ||
        !(value.job_key === null
          ? absent(value.job_key_absent_reason)
          : job(value.job_key) && value.job_key_absent_reason === null) ||
        !Array.isArray(value.breaks) ||
        value.breaks.length > 256 ||
        typeof value.breaks_complete !== "boolean" ||
        !member(value.time_accounting_status, ["verified", "unknown"])
      )
        return false;
      let previous = value.start_at;
      for (const row of value.breaks) {
        if (
          !keys(row, "start_at,end_at,counted_as_work,counted_as_work_absent_reason") ||
          !span(row) ||
          row.start_at < previous ||
          row.end_at > value.end_at ||
          !(row.counted_as_work === null
            ? absent(row.counted_as_work_absent_reason)
            : typeof row.counted_as_work === "boolean" &&
              row.counted_as_work_absent_reason === null)
        )
          return false;
        previous = row.end_at;
      }
      return (
        value.time_accounting_status !== "verified" ||
        (value.breaks_complete &&
          value.breaks.every((row) => typeof row.counted_as_work === "boolean"))
      );
    }
    return (
      kind === "work_rule_policy" &&
      keys(
        value,
        `evidence_basis_note,effective_from_at,effective_until_at,effective_until_absent_reason,${rosterPolicyConstraints.join(",")},fixed_work_windows,policy_reference`
      ) &&
      rosterClock(value.effective_from_at) &&
      (value.effective_until_at === null
        ? absent(value.effective_until_absent_reason)
        : rosterClock(value.effective_until_at) &&
          value.effective_until_at > value.effective_from_at &&
          value.effective_until_absent_reason === null) &&
      rosterPolicyConstraints.every((key) => rosterConstraintValid(value[key])) &&
      text(value.policy_reference, 5, 2000) &&
      value.policy_reference.trim().length >= 5 &&
      Array.isArray(value.fixed_work_windows) &&
      value.fixed_work_windows.length <= 64 &&
      value.fixed_work_windows.every(
        (row) =>
          keys(row, "start_at,end_at,minimum_work_minutes,maximum_work_minutes") &&
          span(row) &&
          observationTime(row.end_at).microseconds - observationTime(row.start_at).microseconds <=
            31622400000000n &&
          rosterConstraintValid(row.minimum_work_minutes) &&
          rosterConstraintValid(row.maximum_work_minutes) &&
          (row.minimum_work_minutes.value === null ||
            row.maximum_work_minutes.value === null ||
            row.minimum_work_minutes.value <= row.maximum_work_minutes.value)
      )
    );
  } catch {
    return false;
  }
}
const identityFields = [
    "source_record_id",
    "source_kind",
    "department_id",
    "doctor_id",
    "schema_version",
    "recorded_at",
    "created_by",
  ],
  governanceFields = [
    "status",
    "revision",
    "reviewed_by",
    "reviewed_at",
    "review_basis_note",
    "revoked_by",
    "revoked_at",
    "revoke_reason",
  ],
  reasonCodes = [
    "original_department_missing",
    "original_doctor_missing",
    "doctor_department_binding_changed",
  ];
const summaryFields = [
    ...identityFields,
    "source_id",
    "content_hash",
    "status",
    "revision",
    "reviewed_by",
    "reviewed_at",
    "revoked_by",
    "revoked_at",
    "governance_hash",
    "parent_current",
    "eligible",
    "exclusion_reasons",
    "can_record",
    "can_review",
    "can_revoke",
    "audit_only",
    "eligibility_basis",
  ],
  fullFields = [
    ...summaryFields,
    "review_basis_note",
    "revoke_reason",
    "payload",
    "parent_binding",
  ];
function metadataGovernanceValid(row) {
  const reviewed = row.reviewed_at !== null;
  return (
    (reviewed
      ? rosterPositive(row.reviewed_by) &&
        rosterClock(row.reviewed_at) &&
        row.reviewed_at >= row.recorded_at
      : row.reviewed_by === null) &&
    (row.status === "draft"
      ? row.revision === 1 && !reviewed
      : ["published", "rejected"].includes(row.status)
        ? row.revision === 2 && reviewed
        : row.revision === (reviewed ? 3 : 2)) &&
    (row.status === "revoked"
      ? rosterPositive(row.revoked_by) &&
        rosterClock(row.revoked_at) &&
        row.revoked_at >= (row.reviewed_at || row.recorded_at)
      : row.revoked_at === null && row.revoked_by === null)
  );
}
export function rosterMetadataValid(row, kind, departmentId = null, doctorId = null) {
  try {
    return (
      (keys(row, summaryFields.join(",")) || keys(row, fullFields.join(","))) &&
      typeof row.source_kind === "string" &&
      typeof row.status === "string" &&
      Object.hasOwn(rosterSourceKinds, row.source_kind) &&
      (!kind || row.source_kind === kind) &&
      supportId(row.source_record_id) &&
      rosterPositive(row.department_id) &&
      (departmentId === null || row.department_id === departmentId) &&
      (row.source_kind === "work_rule_policy"
        ? row.doctor_id === null
        : rosterPositive(row.doctor_id)) &&
      (doctorId === null || row.doctor_id === doctorId) &&
      row.schema_version === "roster_fact_v1" &&
      rosterClock(row.recorded_at) &&
      rosterPositive(row.created_by) &&
      supportHash(row.content_hash) &&
      row.source_id ===
        `${rosterSourceKinds[row.source_kind].prefix}:${row.source_record_id}:${row.content_hash.slice(0, 12)}` &&
      Object.hasOwn(rosterSourceStates, row.status) &&
      [1, 2, 3].includes(row.revision) &&
      supportHash(row.governance_hash) &&
      [
        row.parent_current,
        row.eligible,
        row.can_record,
        row.can_review,
        row.can_revoke,
        row.audit_only,
      ].every((v) => typeof v === "boolean") &&
      Array.isArray(row.exclusion_reasons) &&
      new Set(row.exclusion_reasons).size === row.exclusion_reasons.length &&
      row.exclusion_reasons.every(
        (v) =>
          reasonCodes.includes(v) || (v === `source_${row.status}` && row.status !== "published")
      ) &&
      row.parent_current === !row.exclusion_reasons.some((v) => reasonCodes.includes(v)) &&
      row.eligible === (row.parent_current && row.status === "published") &&
      row.eligible === (row.exclusion_reasons.length === 0) &&
      (row.status === "published" || row.exclusion_reasons.includes(`source_${row.status}`)) &&
      metadataGovernanceValid(row) &&
      row.can_record === row.parent_current &&
      (!row.can_review || (row.parent_current && row.status === "draft")) &&
      (!row.can_revoke || ["draft", "published"].includes(row.status)) &&
      row.eligibility_basis ===
        "published_governance_and_current_parent_not_staff_qualification_or_roster_feasibility"
    );
  } catch {
    return false;
  }
}
export async function verifyRosterSource(
  row,
  kind,
  departmentId = null,
  doctorId = null,
  { auditOnly = false } = {}
) {
  try {
    if (
      !keys(row, fullFields.join(",")) ||
      !rosterMetadataValid(row, kind, departmentId, doctorId) ||
      (auditOnly && !row.audit_only)
    )
      return false;
    const visible =
      row.audit_only || (row.parent_current && ["draft", "published"].includes(row.status));
    if (!visible)
      return (
        !auditOnly &&
        row.payload === null &&
        row.parent_binding === null &&
        row.review_basis_note === null &&
        row.revoke_reason === null
      );
    if ((await supportDigest(pick(row, governanceFields))) !== row.governance_hash) return false;
    const reviewed = row.reviewed_at !== null;
    if (
      reviewed
        ? !rosterPositive(row.reviewed_by) ||
          !rosterClock(row.reviewed_at) ||
          row.reviewed_at < row.recorded_at ||
          !rosterReviewBasisValid(row.review_basis_note)
        : row.reviewed_by !== null || row.review_basis_note !== ""
    )
      return false;
    if (
      row.status === "draft"
        ? row.revision !== 1 || reviewed
        : ["published", "rejected"].includes(row.status)
          ? row.revision !== 2 || !reviewed
          : row.revision !== (reviewed ? 3 : 2)
    )
      return false;
    if (
      row.status === "revoked"
        ? !rosterPositive(row.revoked_by) ||
          !rosterClock(row.revoked_at) ||
          row.revoked_at < (row.reviewed_at || row.recorded_at) ||
          !text(row.revoke_reason, 1, 1000) ||
          !row.revoke_reason.trim()
        : row.revoked_at !== null || row.revoked_by !== null || row.revoke_reason !== ""
    )
      return false;
    if (
      !rosterPayloadValid(row.source_kind, row.payload) ||
      !keys(row.parent_binding, "department,doctor") ||
      !keys(row.parent_binding.department, "department_id") ||
      row.parent_binding.department.department_id !== row.department_id ||
      bytes(row.parent_binding) > 32768
    )
      return false;
    if (
      row.source_kind === "work_rule_policy"
        ? row.parent_binding.doctor !== null
        : !keys(row.parent_binding.doctor, "department_id,doctor_id") ||
          row.parent_binding.doctor.department_id !== row.department_id ||
          row.parent_binding.doctor.doctor_id !== row.doctor_id
    )
      return false;
    if (
      row.source_kind === "duty_interval" &&
      row.payload.commitment_status === "completed" &&
      row.payload.end_at > row.recorded_at
    )
      return false;
    return (
      (await supportDigest({
        ...pick(row, identityFields),
        payload: row.payload,
        parent_binding: row.parent_binding,
      })) === row.content_hash
    );
  } catch {
    return false;
  }
}
export function rosterTransitionMatches(row, original, action) {
  return (
    row?.source_record_id === original.source_record_id &&
    identityFields.every((key) => row[key] === original[key]) &&
    row.content_hash === original.content_hash &&
    row.source_id === original.source_id &&
    row.status ===
      (action === "publish" ? "published" : action === "reject" ? "rejected" : "revoked") &&
    row.revision === original.revision + 1
  );
}

export async function verifyRosterTransition(row, original, action, body) {
  try {
    if (!rosterTransitionMatches(row, original, action)) return false;
    const governance =
      action === "revoke"
        ? {
            status: row.status,
            revision: row.revision,
            reviewed_by: original.reviewed_by,
            reviewed_at: original.reviewed_at,
            review_basis_note: original.review_basis_note,
            revoked_by: row.revoked_by,
            revoked_at: row.revoked_at,
            revoke_reason: body.reason,
          }
        : {
            status: row.status,
            revision: row.revision,
            reviewed_by: row.reviewed_by,
            reviewed_at: row.reviewed_at,
            review_basis_note: body.review_basis_note,
            revoked_by: null,
            revoked_at: null,
            revoke_reason: "",
          };
    return (await supportDigest(governance)) === row.governance_hash;
  } catch {
    return false;
  }
}
