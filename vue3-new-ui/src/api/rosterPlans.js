import request from "@/utils/request";
import packed from "./rosterSchemas.json";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "./sofaSchema";
import { rosterBasisValid, rosterClock, rosterPositive, verifyRosterSource } from "./rosterSources";
import { supportCanonical, supportDigest, supportHash, supportId } from "./inpatientSupport";
const schemas = decodeGeneratedSchemas(packed),
  base = "ai/roster-plans",
  read = (url, params) => request({ url, method: "get", params, retry: 0 }),
  write = (url, data) =>
    request({
      url,
      method: "post",
      data: JSON.stringify(data),
      headers: { "Content-Type": "application/json" },
      retry: 0,
    });
const segment = (id) => {
  if (!supportId(id)) throw new Error("排班计划标识须为规范UUID");
  return id;
};
export const previewRosterPlan = (data) => write(`${base}/preview`, data);
export const createRosterPlan = (data) => write(base, data);
export const getRosterPlans = (params) => read(base, params);
export const getRosterPlan = (id) => read(`${base}/${segment(id)}`);
export const reviewRosterPlan = (id, data) => write(`${base}/${segment(id)}/review`, data);
export const revokeRosterPlan = (id, data) => write(`${base}/${segment(id)}/revoke`, data);
export const getAdminRosterPlans = (params) => read("ai/admin/roster-plans", params);
export const getAdminRosterPlan = (id) => read(`ai/admin/roster-plans/${segment(id)}`);
export const checkRosterProvider = (id, revision) => {
  if (!rosterPositive(id) || !rosterPositive(revision))
    throw new Error("排班服务标识与版本须为规范正整数");
  return write(`ai/admin/providers/${id}/roster-capabilities`, { expected_revision: revision });
};
export const rosterSchemaMatches = (name, value, definition = null) =>
  generatedSchemaMatches(schemas, name, value, definition);
export const rosterReferencesValid = (value) =>
  object(value) &&
  Object.keys(value).length === 1 &&
  Object.hasOwn(value, "roster_plan_id") &&
  supportId(value.roster_plan_id);
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value),
  same = (a, b) => supportCanonical(a) === supportCanonical(b),
  keys = (v, names) => object(v) && same(Object.keys(v).sort(), names.split(",").sort()),
  pick = (v, names) => Object.fromEntries(names.map((k) => [k, v[k]])),
  distinct = (items) => new Set(items).size === items.length;
const gov = [
  "status",
  "revision",
  "reviewed_by",
  "reviewed_at",
  "review_basis_note",
  "revoked_by",
  "revoked_at",
  "revoke_reason",
];
const manifestFields = [
  "source_record_id",
  "source_kind",
  "department_id",
  "doctor_id",
  "schema_version",
  "recorded_at",
  "created_by",
  "source_id",
  "content_hash",
  "governance_hash",
  "status",
  "revision",
  "parent_current",
  "eligible",
  "exclusion_reasons",
];
export const rosterLocalDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number(value.slice(0, 4)) >= 1000 &&
  new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
const nextDate = (value) =>
  new Date(Date.parse(`${value}T00:00:00.000Z`) + 86400000).toISOString().slice(0, 10);
function localParts(value, zone) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(value))
      .filter((row) => row.type !== "literal")
      .map((row) => [row.type, row.value])
  );
}
function localDate(value, zone) {
  const p = localParts(value, zone);
  return `${p.year}-${p.month}-${p.day}`;
}
const countValue = (row) =>
  row.value === null
    ? ["unknown", "not_applicable"].includes(row.absent_reason)
    : row.absent_reason === null;
const interval = (row) =>
  rosterClock(row?.start_at) && rosterClock(row?.end_at) && row.start_at < row.end_at;
function breaksValid(rows, start, end, complete, status) {
  let previous = start;
  return (
    typeof complete === "boolean" &&
    ["verified", "unknown"].includes(status) &&
    rows.every((row) => {
      const valid =
        interval(row) &&
        row.start_at >= previous &&
        row.end_at <= end &&
        (row.counted_as_work === null
          ? ["unknown", "not_applicable"].includes(row.counted_as_work_absent_reason)
          : typeof row.counted_as_work === "boolean" && row.counted_as_work_absent_reason === null);
      previous = row.end_at;
      return valid;
    }) &&
    (status !== "verified" ||
      (complete && rows.every((row) => typeof row.counted_as_work === "boolean")))
  );
}
export function rosterPlanRequestValid(value) {
  try {
    if (
      !rosterSchemaMatches("PlanRequest", value) ||
      !rosterLocalDate(value.date_from) ||
      !rosterLocalDate(value.date_to) ||
      value.date_from > value.date_to ||
      (Date.parse(value.date_to) - Date.parse(value.date_from)) / 86400000 >= 31 ||
      !rosterBasisValid(value.personnel_coverage.basis) ||
      !rosterBasisValid(value.session_requirements_coverage.basis)
    )
      return false;
    localParts("2026-01-01T00:00:00.000000Z", value.business_timezone);
    const people = value.staff.map((row) => row.doctor_id),
      sessions = new Map(value.sessions.map((row) => [row.session_key, row])),
      pairs = value.options.map((row) => `${row.doctor_id}:${row.session_key}`);
    if (
      !distinct(people) ||
      sessions.size !== value.sessions.length ||
      !distinct(pairs) ||
      pairs.length !== people.length * sessions.size ||
      value.staff.some(
        (row) =>
          !interval(row.all_locations_duty_coverage) ||
          !rosterBasisValid(row.all_locations_duty_coverage.basis)
      )
    )
      return false;
    for (const row of value.sessions)
      if (
        !supportId(row.session_key) ||
        !interval(row) ||
        !rosterLocalDate(row.business_date) ||
        row.business_date < value.date_from ||
        row.business_date > value.date_to ||
        localDate(row.start_at, value.business_timezone) !== row.business_date ||
        row.minimum_staff > row.maximum_staff ||
        !countValue(row.required_slots) ||
        !countValue(row.facility_slot_ceiling) ||
        !rosterBasisValid(row.requirements_basis) ||
        !rosterBasisValid(row.capacity_basis)
      )
        return false;
    for (const row of value.options) {
      const session = sessions.get(row.session_key);
      if (
        !people.includes(row.doctor_id) ||
        !session ||
        !countValue(row.cost_points) ||
        !countValue(row.slot_capacity) ||
        !rosterBasisValid(row.basis) ||
        !breaksValid(
          row.breaks,
          session.start_at,
          session.end_at,
          row.breaks_complete,
          row.time_accounting_status
        )
      )
        return false;
    }
    return (
      value.submitted_candidate === null ||
      (distinct(value.submitted_candidate.map((row) => `${row.doctor_id}:${row.session_key}`)) &&
        value.submitted_candidate.every((row) =>
          pairs.includes(`${row.doctor_id}:${row.session_key}`)
        ))
    );
  } catch {
    return false;
  }
}
export async function verifyRosterPreview(value, request) {
  try {
    if (
      !rosterPlanRequestValid(request) ||
      !keys(
        value,
        "department_id,cohort,fact_manifest,collection_digest,planning_start_at,planning_end_at,business_dates,capture_mode,capacity_basis"
      ) ||
      value.department_id !== request.department_id ||
      !Array.isArray(value.cohort) ||
      value.cohort.length > 512 ||
      value.cohort.some(
        (row) =>
          !keys(row, "doctor_id,department_id") ||
          !rosterPositive(row.doctor_id) ||
          row.department_id !== request.department_id
      ) ||
      !same(
        value.cohort.map((row) => row.doctor_id),
        [...value.cohort.map((row) => row.doctor_id)].sort((a, b) => a - b)
      ) ||
      !distinct(value.cohort.map((row) => row.doctor_id)) ||
      !same(
        value.cohort.map((row) => row.doctor_id),
        request.staff.map((row) => row.doctor_id).sort((a, b) => a - b)
      ) ||
      !Array.isArray(value.fact_manifest) ||
      value.fact_manifest.length > 32768 ||
      !distinct(value.fact_manifest.map((row) => row.source_record_id)) ||
      value.fact_manifest.some(
        (row) =>
          !keys(row, manifestFields.join(",")) ||
          !supportId(row.source_record_id) ||
          !supportHash(row.content_hash) ||
          !supportHash(row.governance_hash) ||
          row.department_id !== request.department_id
      ) ||
      value.capture_mode !== "current_capture" ||
      value.capacity_basis !== "declared_scenario_capacity_not_live_bookable_inventory" ||
      !periodValid(value, request)
    )
      return false;
    return (
      (await supportDigest({ cohort: value.cohort, fact_manifest: value.fact_manifest })) ===
      value.collection_digest
    );
  } catch {
    return false;
  }
}
function periodValid(value, request) {
  if (
    !rosterClock(value.planning_start_at) ||
    !rosterClock(value.planning_end_at) ||
    value.planning_start_at >= value.planning_end_at ||
    !Array.isArray(value.business_dates)
  )
    return false;
  const dates = [];
  for (let day = request.date_from; day <= request.date_to; day = nextDate(day)) dates.push(day);
  if (!same(value.business_dates, dates)) return false;
  for (const [stamp, day] of [
    [value.planning_start_at, request.date_from],
    [value.planning_end_at, nextDate(request.date_to)],
  ]) {
    const p = localParts(stamp, request.business_timezone);
    if (
      localDate(stamp, request.business_timezone) !== day ||
      p.hour !== "00" ||
      p.minute !== "00" ||
      p.second !== "00" ||
      !stamp.endsWith(".000000Z")
    )
      return false;
  }
  return request.sessions.every(
    (row) => row.start_at >= value.planning_start_at && row.end_at <= value.planning_end_at
  );
}
async function uuid5(namespace, name) {
  const bytes = new Uint8Array(16 + new TextEncoder().encode(name).length);
  namespace
    .replaceAll("-", "")
    .match(/../g)
    .forEach((pair, index) => (bytes[index] = parseInt(pair, 16)));
  bytes.set(new TextEncoder().encode(name), 16);
  const raw = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes)).slice(0, 16);
  raw[6] = (raw[6] & 15) | 80;
  raw[8] = (raw[8] & 63) | 128;
  const hex = Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export async function projectRosterSource(snapshot, governanceHash) {
  const req = snapshot.request,
    mapping = snapshot.mapping,
    eligible = snapshot.facts.filter((row) => row.eligible),
    published = new Map(
      await Promise.all(
        eligible.map(async (row) => {
          const payload = JSON.parse(supportCanonical(row.payload));
          payload.basis_hash = await supportDigest(payload.evidence_basis_note);
          delete payload.evidence_basis_note;
          payload.ref = {
            kind: row.source_kind,
            ...pick(row, [
              "source_record_id",
              "source_id",
              "content_hash",
              "governance_hash",
              "status",
              "revision",
              "recorded_at",
            ]),
          };
          if (row.source_kind === "qualification") {
            payload.authorized_job_hashes = await Promise.all(
              payload.authorized_job_keys.map(supportDigest)
            );
            delete payload.authorized_job_keys;
          }
          if (row.source_kind === "duty_interval") {
            payload.job_key_hash =
              payload.job_key === null ? null : await supportDigest(payload.job_key);
            delete payload.job_key;
          }
          if (row.source_kind === "work_rule_policy") {
            payload.policy_reference_hash = await supportDigest(payload.policy_reference);
            delete payload.policy_reference;
          }
          return [row.source_record_id, payload];
        })
      )
    );
  const staff = await Promise.all(
    snapshot.cohort.map(async (person) => {
      const declared = req.staff.find(
          (row) => row.doctor_id === person.doctor_id
        ).all_locations_duty_coverage,
        owned = eligible.filter((row) => row.doctor_id === person.doctor_id),
        group = (kind) =>
          owned
            .filter((row) => row.source_kind === kind)
            .map((row) => published.get(row.source_record_id));
      return {
        staff_id: mapping.staff[person.doctor_id],
        identity_binding_hash: await supportDigest(person),
        qualifications: group("qualification"),
        duties: group("duty_interval"),
        availability: group("availability"),
        all_locations_duty_coverage: {
          start_at: declared.start_at,
          end_at: declared.end_at,
          status: declared.status,
          basis_hash: await supportDigest(declared.basis),
        },
      };
    })
  );
  const sessions = await Promise.all(
    req.sessions.map(async (row) => ({
      ...pick(row, [
        "business_date",
        "start_at",
        "end_at",
        "minimum_staff",
        "maximum_staff",
        "required_slots",
        "facility_slot_ceiling",
      ]),
      session_id: mapping.sessions[row.session_key],
      required_job_hash: await supportDigest(row.required_job_key),
      requirements_basis_hash: await supportDigest(row.requirements_basis),
      capacity_basis_hash: await supportDigest(row.capacity_basis),
    }))
  );
  const options = await Promise.all(
    req.options.map(async (row) => ({
      ...pick(row, [
        "cost_points",
        "slot_capacity",
        "breaks",
        "breaks_complete",
        "time_accounting_status",
      ]),
      option_id: mapping.options[`${row.doctor_id}:${row.session_key}`],
      staff_id: mapping.staff[row.doctor_id],
      session_id: mapping.sessions[row.session_key],
      basis_hash: await supportDigest(row.basis),
    }))
  );
  const digest = await supportDigest(snapshot);
  return {
    schema_version: "roster_source_v1",
    problem_id: snapshot.problem_id,
    source_id: `roster_problem:${snapshot.problem_id}:${digest.slice(0, 12)}`,
    content_hash: digest,
    problem_governance_hash: governanceHash,
    ...pick(snapshot, [
      "scope_binding_hash",
      "manifest_digest",
      "planning_start_at",
      "planning_end_at",
      "business_dates",
      "as_of",
      "captured_at",
      "capture_mode",
    ]),
    ...pick(snapshot.algorithm, ["rule_id", "recipe_digest", "input_policy_digest"]),
    objective_mode: req.objective_mode,
    business_timezone: req.business_timezone,
    personnel_coverage: req.personnel_coverage.status,
    personnel_coverage_basis_hash: await supportDigest(req.personnel_coverage.basis),
    session_requirements_coverage: req.session_requirements_coverage.status,
    session_requirements_coverage_basis_hash: await supportDigest(
      req.session_requirements_coverage.basis
    ),
    staff,
    sessions,
    options,
    work_policies: staff.length
      ? eligible
          .filter((row) => row.source_kind === "work_rule_policy")
          .map((row) => ({
            ...published.get(row.source_record_id),
            applicable_staff_ids: staff.map((row) => row.staff_id),
          }))
      : [],
    submitted_candidate:
      req.submitted_candidate === null
        ? null
        : req.submitted_candidate.map(
            (row) => mapping.options[`${row.doctor_id}:${row.session_key}`]
          ),
  };
}
export async function verifyRosterSnapshot(snapshot) {
  try {
    if (
      !keys(
        snapshot,
        "schema_version,problem_id,department_id,created_by,as_of,captured_at,capture_mode,request,collection_digest,cohort,facts,fact_manifest,mapping,planning_start_at,planning_end_at,business_dates,scope_binding_hash,manifest_digest,algorithm"
      ) ||
      snapshot.schema_version !== "roster_plan_private_v1" ||
      !supportId(snapshot.problem_id) ||
      !rosterPositive(snapshot.created_by) ||
      !rosterClock(snapshot.as_of) ||
      !rosterClock(snapshot.captured_at) ||
      snapshot.as_of > snapshot.captured_at ||
      new TextEncoder().encode(supportCanonical(snapshot)).length > 8388608
    )
      return false;
    const request = snapshot.request,
      preview = {
        ...pick(snapshot, [
          "department_id",
          "cohort",
          "fact_manifest",
          "collection_digest",
          "planning_start_at",
          "planning_end_at",
          "business_dates",
          "capture_mode",
        ]),
        capacity_basis: "declared_scenario_capacity_not_live_bookable_inventory",
      };
    if (
      !(await verifyRosterPreview(preview, request)) ||
      !Array.isArray(snapshot.facts) ||
      snapshot.facts.length !== snapshot.fact_manifest.length ||
      !same(
        snapshot.fact_manifest,
        snapshot.facts.map((row) => pick(row, manifestFields))
      ) ||
      !same(
        snapshot.facts.map((row) => row.source_record_id),
        snapshot.facts.map((row) => row.source_record_id).sort()
      ) ||
      (await supportDigest(snapshot.fact_manifest)) !== snapshot.manifest_digest ||
      (await supportDigest({ department_id: snapshot.department_id, cohort: snapshot.cohort })) !==
        snapshot.scope_binding_hash
    )
      return false;
    for (const row of snapshot.facts)
      if (
        row.audit_only !== false ||
        row.recorded_at > snapshot.as_of ||
        !(await verifyRosterSource(row, row.source_kind, snapshot.department_id)) ||
        (row.eligible &&
          row.doctor_id !== null &&
          !snapshot.cohort.some((person) => person.doctor_id === row.doctor_id))
      )
        return false;
    const algorithm = snapshot.algorithm;
    if (
      !keys(algorithm, "rule_id,recipe,recipe_digest,input_policy,input_policy_digest") ||
      algorithm.rule_id !== "roster_declared_constraints_v1" ||
      (await supportDigest(algorithm.recipe)) !== algorithm.recipe_digest ||
      (await supportDigest(algorithm.input_policy)) !== algorithm.input_policy_digest ||
      !same(algorithm.recipe.input_policy, algorithm.input_policy)
    )
      return false;
    if (!keys(snapshot.mapping, "staff,sessions,options")) return false;
    const map = { staff: {}, sessions: {}, options: {} };
    for (const row of snapshot.cohort)
      map.staff[row.doctor_id] = await uuid5(snapshot.problem_id, String(row.doctor_id));
    for (const row of request.sessions)
      map.sessions[row.session_key] = await uuid5(snapshot.problem_id, row.session_key);
    for (const row of request.options)
      map.options[`${row.doctor_id}:${row.session_key}`] = await uuid5(
        snapshot.problem_id,
        `${row.doctor_id}:${row.session_key}`
      );
    return same(map, snapshot.mapping);
  } catch {
    return false;
  }
}
const metadataFields = [
    "plan_id",
    "department_id",
    "schema_version",
    "as_of",
    "created_at",
    "created_by",
    "content_hash",
    "collection_digest",
    "projection_hash",
    "source_id",
    ...gov,
    "governance_hash",
  ],
  currentFields = [
    "snapshot",
    "public_source",
    "source_current",
    "eligible",
    "exclusion_reasons",
    "can_record",
    "can_review",
    "can_revoke",
    "audit_only",
    "capacity_purpose",
  ];
export function rosterPlanMetadataValid(row, departmentId = null) {
  try {
    const frozen = row?.frozen_task_view === true,
      full = keys(row, [...metadataFields, ...currentFields].join(",")),
      summary = keys(
        row,
        [
          ...metadataFields.filter((k) => !["review_basis_note", "revoke_reason"].includes(k)),
          ...currentFields.filter((k) => !["snapshot", "public_source"].includes(k)),
        ].join(",")
      );
    if (
      !full &&
      !summary &&
      !(
        frozen &&
        keys(
          row,
          [
            ...metadataFields,
            "snapshot",
            "public_source",
            "frozen_task_view",
            "can_record",
            "can_review",
            "can_revoke",
          ].join(",")
        )
      )
    )
      return false;
    if (
      !supportId(row.plan_id) ||
      !rosterPositive(row.department_id) ||
      (departmentId !== null && row.department_id !== departmentId) ||
      row.schema_version !== "roster_plan_private_v1" ||
      !rosterClock(row.as_of) ||
      !rosterClock(row.created_at) ||
      row.as_of > row.created_at ||
      !rosterPositive(row.created_by) ||
      !["draft", "published", "rejected", "revoked"].includes(row.status) ||
      ![1, 2, 3].includes(row.revision) ||
      !["content_hash", "collection_digest", "governance_hash"].every((key) =>
        supportHash(row[key])
      ) ||
      !(row.projection_hash === null || supportHash(row.projection_hash)) ||
      row.source_id !== `roster_problem:${row.plan_id}:${row.content_hash.slice(0, 12)}`
    )
      return false;
    const reviewed = row.reviewed_at !== null;
    if (
      reviewed
        ? !rosterPositive(row.reviewed_by) ||
          !rosterClock(row.reviewed_at) ||
          row.reviewed_at < row.created_at
        : row.reviewed_by !== null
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
          row.revoked_at < (row.reviewed_at || row.created_at)
        : row.revoked_by !== null || row.revoked_at !== null
    )
      return false;
    if (frozen)
      return row.can_record === false && row.can_review === false && row.can_revoke === false;
    return (
      [
        row.source_current,
        row.eligible,
        row.can_record,
        row.can_review,
        row.can_revoke,
        row.audit_only,
      ].every((v) => typeof v === "boolean") &&
      Array.isArray(row.exclusion_reasons) &&
      distinct(row.exclusion_reasons) &&
      row.exclusion_reasons.every((v) =>
        [
          "original_collection_changed",
          "planning_period_or_algorithm_changed",
          `plan_${row.status}`,
        ].includes(v)
      ) &&
      row.source_current === !row.exclusion_reasons.includes("original_collection_changed") &&
      row.eligible === (row.exclusion_reasons.length === 0) &&
      row.can_record === row.source_current &&
      (!row.can_review || (row.status === "draft" && row.source_current)) &&
      (!row.can_revoke || ["draft", "published"].includes(row.status)) &&
      (row.status === "published" || row.exclusion_reasons.includes(`plan_${row.status}`)) &&
      row.capacity_purpose === "declared_scenario_net_capacity_not_live_bookable_inventory"
    );
  } catch {
    return false;
  }
}
export async function verifyRosterPlan(
  row,
  departmentId = null,
  { audit = false, frozen = false } = {}
) {
  try {
    if (
      !rosterPlanMetadataValid(row, departmentId) ||
      (audit && row.audit_only !== true) ||
      (frozen && row.frozen_task_view !== true)
    )
      return false;
    const visible = row.snapshot !== null;
    if (!visible)
      return (
        !audit &&
        !frozen &&
        row.public_source === null &&
        row.review_basis_note === null &&
        row.revoke_reason === null &&
        row.eligible === false &&
        row.can_review === false
      );
    if (
      !(await verifyRosterSnapshot(row.snapshot)) ||
      (await supportDigest(row.snapshot)) !== row.content_hash ||
      row.snapshot.problem_id !== row.plan_id ||
      row.snapshot.department_id !== row.department_id ||
      row.snapshot.created_by !== row.created_by ||
      row.snapshot.as_of !== row.as_of ||
      row.snapshot.captured_at !== row.created_at ||
      row.snapshot.collection_digest !== row.collection_digest ||
      (await supportDigest(pick(row, gov))) !== row.governance_hash
    )
      return false;
    const reviewed = row.reviewed_at !== null;
    if (
      reviewed
        ? !rosterPositive(row.reviewed_by) ||
          !rosterClock(row.reviewed_at) ||
          row.reviewed_at < row.created_at ||
          !rosterBasisValid(row.review_basis_note) ||
          new TextEncoder().encode(row.review_basis_note).length > 4000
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
          row.revoked_at < (row.reviewed_at || row.created_at) ||
          typeof row.revoke_reason !== "string" ||
          !row.revoke_reason.trim() ||
          Array.from(row.revoke_reason).length > 1000
        : row.revoked_at !== null || row.revoked_by !== null || row.revoke_reason !== ""
    )
      return false;
    const published = row.status === "published" || (row.status === "revoked" && reviewed);
    if (!published) return row.public_source === null && row.projection_hash === null;
    const originalGov = {
        ...pick(row, gov),
        status: "published",
        revision: 2,
        revoked_by: null,
        revoked_at: null,
        revoke_reason: "",
      },
      publicSource = await projectRosterSource(row.snapshot, await supportDigest(originalGov));
    return (
      new TextEncoder().encode(supportCanonical(publicSource)).length <= 8388608 &&
      rosterSchemaMatches("RosterSource", row.public_source) &&
      same(publicSource, row.public_source) &&
      (await supportDigest(publicSource)) === row.projection_hash
    );
  } catch {
    return false;
  }
}
const runtimeFields = [
  "engine",
  "model_version",
  "runtime_digest",
  "python_version",
  "engine_versions",
  "core_sha256",
  "recipe_digest",
  "input_policy_digest",
  "timezone_database_digest",
  "clinical_validation",
  "operational_validation",
  "prompt_handling",
];
async function runtimeValid(runtime) {
  try {
    return (
      rosterSchemaMatches("RosterAnalysis", runtime, "RosterRuntime") &&
      same(Object.keys(runtime.core_sha256).sort(), [
        "roster_config",
        "roster_contract",
        "roster_model",
        "roster_server",
      ]) &&
      same(Object.keys(runtime.engine_versions).sort(), [
        "fastapi",
        "pydantic",
        "pydantic-settings",
        "uvicorn",
      ]) &&
      Object.values(runtime.engine_versions).every(
        (v) => typeof v === "string" && v.length > 0 && v.length <= 80
      ) &&
      (await supportDigest(
        pick(
          runtime,
          runtimeFields.filter((k) => !["model_version", "runtime_digest"].includes(k))
        )
      )) === runtime.runtime_digest &&
      runtime.model_version === `roster:${runtime.runtime_digest}`
    );
  } catch {
    return false;
  }
}
export async function verifyRosterCapabilities(value) {
  try {
    return (
      keys(
        value,
        [
          ...runtimeFields,
          "schema_version",
          "feature_key",
          "rule_id",
          "recipe",
          "input_policy",
          "independent_implementation",
          "max_request_bytes",
          "max_response_bytes",
          "timeout_seconds",
          "scope",
          "plan_only",
        ].join(",")
      ) &&
      new TextEncoder().encode(supportCanonical(value)).length <= 65536 &&
      value.schema_version === "10" &&
      value.feature_key === "roster_optimization" &&
      value.rule_id === "roster_declared_constraints_v1" &&
      value.independent_implementation === true &&
      value.plan_only === true &&
      value.scope ===
        "reviewed_single_department_doctor_cohort_dated_sessions_all_location_duty_context" &&
      Number.isSafeInteger(value.max_request_bytes) &&
      value.max_request_bytes >= 65536 &&
      value.max_request_bytes <= 8388608 &&
      value.max_response_bytes === 8388608 &&
      Number.isSafeInteger(value.timeout_seconds) &&
      value.timeout_seconds >= 1 &&
      value.timeout_seconds <= 110 &&
      (await runtimeValid(pick(value, runtimeFields))) &&
      (await supportDigest(value.recipe)) === value.recipe_digest &&
      (await supportDigest(value.input_policy)) === value.input_policy_digest &&
      same(value.recipe.input_policy, value.input_policy)
    );
  } catch {
    return false;
  }
}
export async function verifyRosterAnalysis(source, value, projectionHash = null) {
  try {
    if (
      new TextEncoder().encode(supportCanonical(value)).length > 8388608 ||
      !rosterSchemaMatches("RosterSource", source) ||
      !rosterSchemaMatches("RosterAnalysis", value) ||
      !same(value.source_binding, {
        ...pick(source, [
          "problem_id",
          "source_id",
          "content_hash",
          "problem_governance_hash",
          "scope_binding_hash",
          "manifest_digest",
          "rule_id",
          "recipe_digest",
          "input_policy_digest",
        ]),
        projection_hash: await supportDigest(source),
      }) ||
      (projectionHash !== null && projectionHash !== value.source_binding.projection_hash) ||
      value.objective_mode !== source.objective_mode ||
      value.optimality_proven !== (value.solve_status === "optimal_proven") ||
      value.infeasibility_proven !== (value.solve_status === "infeasible_proven")
    )
      return false;
    const runtime = value.local_runtime;
    if (
      !(await runtimeValid(runtime)) ||
      runtime.recipe_digest !== source.recipe_digest ||
      runtime.input_policy_digest !== source.input_policy_digest
    )
      return false;
    const options = new Set(source.options.map((row) => row.option_id)),
      staff = new Set(source.staff.map((row) => row.staff_id)),
      sessions = new Set(source.sessions.map((row) => row.session_id)),
      ids = new Set([
        source.source_id,
        ...source.work_policies.map((row) => row.ref.source_id),
        ...source.staff.flatMap((row) =>
          [...row.qualifications, ...row.duties, ...row.availability].map(
            (item) => item.ref.source_id
          )
        ),
      ]);
    for (const candidate of [value.solution, value.submitted_candidate_check].filter(Boolean)) {
      if (
        !distinct(candidate.selected_option_ids) ||
        candidate.selected_option_ids.some((id) => !options.has(id)) ||
        candidate.session_allocations.some((row) => !sessions.has(row.session_id)) ||
        candidate.checks.some(
          (row) =>
            (row.staff_id !== null && !staff.has(row.staff_id)) ||
            (row.session_id !== null && !sessions.has(row.session_id)) ||
            row.option_ids.some((id) => !options.has(id)) ||
            row.source_ids.some((id) => !ids.has(id))
        )
      )
        return false;
    }
    for (const candidate of [value.solution, value.submitted_candidate_check].filter(Boolean)) {
      const selected = candidate.selected_option_ids.map((id) =>
          source.options.find((row) => row.option_id === id)
        ),
        cost = selected.every((row) => row.cost_points.value !== null)
          ? selected.reduce((sum, row) => sum + row.cost_points.value, 0)
          : null;
      const allocations = source.sessions.map((session) => {
        const assigned = selected.filter((row) => row.session_id === session.session_id),
          capacity = assigned.every((row) => row.slot_capacity.value !== null)
            ? assigned.reduce((sum, row) => sum + row.slot_capacity.value, 0)
            : null,
          required = session.required_slots.value,
          ceiling = session.facility_slot_ceiling.value,
          known = capacity !== null && required !== null && ceiling !== null;
        return {
          session_id: session.session_id,
          assigned_staff: assigned.length,
          staff_slot_capacity: capacity,
          required_slots: required,
          facility_slot_ceiling: ceiling,
          planned_slots: known
            ? source.objective_mode === "meet_targets_min_penalty"
              ? required
              : Math.min(capacity, ceiling)
            : null,
          capacity_headroom: known ? Math.max(0, Math.min(capacity, ceiling) - required) : null,
        };
      });
      const total = allocations.every((row) => row.planned_slots !== null)
          ? allocations.reduce((sum, row) => sum + row.planned_slots, 0)
          : null,
        status = candidate.checks.some((row) => row.status === "violated")
          ? "violated"
          : candidate.checks.some((row) => row.status === "unknown")
            ? "unknown"
            : "feasible_under_declared_scope";
      if (
        !same(allocations, candidate.session_allocations) ||
        candidate.cost_points !== cost ||
        candidate.total_planned_slots !== total ||
        candidate.status !== status ||
        candidate.checks.some(
          (row) =>
            [row.witness_start_at, row.witness_end_at].some(
              (value) => value !== null && !rosterClock(value)
            ) ||
            (row.witness_start_at !== null &&
              row.witness_end_at !== null &&
              row.witness_start_at > row.witness_end_at)
        )
      )
        return false;
    }
    if (
      (value.solution && value.solution.status !== "feasible_under_declared_scope") ||
      (source.submitted_candidate === null
        ? value.submitted_candidate_check !== null
        : !value.submitted_candidate_check ||
          !same(
            [...source.submitted_candidate].sort(),
            [...value.submitted_candidate_check.selected_option_ids].sort()
          ))
    )
      return false;
    const incumbent = value.solution
        ? {
            planned_slots:
              source.objective_mode === "meet_targets_min_penalty"
                ? null
                : value.solution.total_planned_slots,
            penalty_points: value.solution.cost_points,
          }
        : null,
      bound = value.optimistic_objective_bound,
      slotGap =
        incumbent && bound && source.objective_mode === "max_slots_then_min_penalty"
          ? bound.planned_slots - incumbent.planned_slots
          : null,
      penaltyGap =
        incumbent &&
        bound &&
        (source.objective_mode === "meet_targets_min_penalty" || slotGap === 0)
          ? incumbent.penalty_points - bound.penalty_points
          : null;
    const infeasible =
        value.optimistic_search.termination === "exhausted" &&
        value.optimistic_search.incumbent_objective === null,
      optimal = !!incumbent && !!bound && same(incumbent, bound),
      expectedStatus =
        value.optimistic_search.termination === "input_unknown"
          ? "input_unknown"
          : infeasible
            ? "infeasible_proven"
            : optimal
              ? "optimal_proven"
              : value.solution
                ? "feasible_not_proven"
                : "feasibility_unknown";
    return (
      value.definite_search.graph === "definite" &&
      value.optimistic_search.graph === "optimistic" &&
      value.definite_search.relaxations.length === 0 &&
      distinct(value.optimistic_search.relaxations) &&
      same(incumbent, value.feasible_incumbent_objective) &&
      same(bound, value.optimistic_search.optimistic_bound) &&
      value.planned_slots_gap === slotGap &&
      value.penalty_gap_when_slot_bound_closed === penaltyGap &&
      value.infeasibility_proven === infeasible &&
      value.optimality_proven === optimal &&
      value.solve_status === expectedStatus
    );
  } catch {
    return false;
  }
}
export async function verifyRosterContext(packet, departmentId = null, references = null) {
  const row = packet?.roster_plan,
    source = packet?.roster_source;
  try {
    return (
      (!references ||
        (rosterReferencesValid(references) && row?.plan_id === references.roster_plan_id)) &&
      (await verifyRosterPlan(row, departmentId, { frozen: true })) &&
      same(source, row.public_source)
    );
  } catch {
    return false;
  }
}
export async function resolveRosterEvidence(
  evidence,
  packet,
  departmentId = null,
  references = null
) {
  try {
    if (
      !(await verifyRosterContext(packet, departmentId, references)) ||
      evidence?.source_id !== packet.roster_source.source_id ||
      typeof evidence.content !== "string"
    )
      return null;
    const parsed = JSON.parse(evidence.content);
    if (
      !keys(parsed, "roster_binding") ||
      !same(parsed.roster_binding, rosterBinding(packet.roster_plan))
    )
      return null;
    return {
      ...evidence,
      content: JSON.stringify(
        {
          ...pick(packet.roster_plan, [
            "plan_id",
            "department_id",
            "content_hash",
            "projection_hash",
            "governance_hash",
            "as_of",
            "created_at",
            "created_by",
            ...gov,
          ]),
          snapshot: packet.roster_plan.snapshot,
        },
        null,
        2
      ),
    };
  } catch {
    return null;
  }
}
export function rosterBinding(row) {
  return {
    schema_version: "roster_context_binding_v1",
    plan_id: row.plan_id,
    department_id: row.department_id,
    revision: 2,
    ...pick(row.public_source, [
      "source_id",
      "content_hash",
      "problem_governance_hash",
      "scope_binding_hash",
      "manifest_digest",
      "rule_id",
      "recipe_digest",
      "input_policy_digest",
    ]),
    projection_hash: row.projection_hash,
    collection_digest: row.collection_digest,
  };
}

export async function verifyRosterPlanTransition(row, original, action, body) {
  try {
    if (
      row.plan_id !== original.plan_id ||
      [
        "department_id",
        "schema_version",
        "as_of",
        "created_at",
        "created_by",
        "content_hash",
        "collection_digest",
        "source_id",
      ].some((k) => row[k] !== original[k]) ||
      row.status !==
        (action === "publish" ? "published" : action === "reject" ? "rejected" : "revoked") ||
      row.revision !== original.revision + 1 ||
      (action === "revoke" && row.projection_hash !== original.projection_hash)
    )
      return false;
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
