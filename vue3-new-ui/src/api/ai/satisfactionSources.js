import request from "@/utils/request";
import {
  supportCanonical as canonical,
  supportDigest as digest,
  supportHash as sha,
  supportId as uuid,
} from "@/api/inpatientSupport";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "@/api/sofaSchema";
import packed from "./satisfactionSchemas.json";

const schemas = decodeGeneratedSchemas(packed.schemas),
  encoder = new TextEncoder();
export const satisfactionPolicy = structuredClone(packed.policy);
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => canonical(a) === canonical(b);
const pick = (v, ks) => Object.fromEntries(ks.map((k) => [k, v[k]])),
  keys = (v, ks) => object(v) && same(Object.keys(v).sort(), [...ks].sort());
const positive = (v) => Number.isSafeInteger(v) && v > 0 && v <= 2147483647,
  bytes = (v) => encoder.encode(typeof v === "string" ? v : canonical(v)).length;
const scalar = (v) =>
  typeof v === "string" &&
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(v);
function allScalars(v) {
  return typeof v === "string"
    ? scalar(v)
    : Array.isArray(v)
      ? v.every(allScalars)
      : object(v)
        ? Object.entries(v).every(([k, x]) => scalar(k) && allScalars(x))
        : v === null || typeof v === "boolean" || Number.isSafeInteger(v);
}
const model = (name, v, maxBytes = 8388608) =>
  generatedSchemaMatches(schemas, name, v) && allScalars(v) && bytes(v) <= maxBytes;
export const satisfactionSchema = (name) =>
  Object.hasOwn(schemas, name) ? structuredClone(schemas[name]) : null;
const basis = (v, max) =>
  scalar(v) &&
  Array.from(v).length >= 20 &&
  Array.from(v).length <= max &&
  !!pythonStrip(v) &&
  bytes(v) <= 4000;
export const satisfactionBasis = (v) => basis(v, 4000);
export const satisfactionRevokeBasis = (v) => basis(v, 1000);
export const satisfactionReferencesValid = (v) =>
  keys(v, ["satisfaction_case_id"]) && uuid(v.satisfaction_case_id);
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
const clock = (v) => {
  try {
    return (
      typeof v === "string" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(v) &&
      !v.startsWith("0000-") &&
      new Date(v.slice(0, 23) + "Z").toISOString() === v.slice(0, 23) + "Z"
    );
  } catch {
    return false;
  }
};
function legacy(v) {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(v))
    return null;
  const [x, fraction = ""] = v.replace(" ", "T").split("."),
    normalized = x + "." + fraction.padEnd(6, "0");
  return clock(normalized + "Z") ? normalized : null;
}
const sortedUnique = (v) =>
  Array.isArray(v) &&
  same(
    v,
    [...new Set(v)].sort((a, b) => (typeof a === "number" ? a - b : a < b ? -1 : a > b ? 1 : 0))
  );
function scopeValid(v) {
  if (
    !model("CaptureRequest", v) ||
    !date(v.date_from) ||
    !date(v.date_to) ||
    !sortedUnique(v.doctor_ids)
  )
    return false;
  const days = (Date.parse(v.date_to) - Date.parse(v.date_from)) / 86400000 + 1;
  return (
    days >= 1 &&
    days <= 366 &&
    (v.scope_kind === "hospital_reviews"
      ? v.doctor_ids.length === 0
      : v.doctor_ids.length > 0 && v.doctor_ids.length <= 256)
  );
}
export function satisfactionRequestValid(name, v) {
  try {
    if (!model(name, v)) return false;
    if (name === "CaptureRequest") return scopeValid(v);
    if (name === "CaseCreate")
      return (
        scopeValid(v.request) &&
        satisfactionBasis(v.basis_note) &&
        new Set(v.selected_excerpts.map((e) => e.excerpt_id)).size === v.selected_excerpts.length
      );
    if (name === "SourceReview") return satisfactionBasis(v.basis_note);
    if (name === "SourceRevoke") return satisfactionRevokeBasis(v.basis_note);
    return false;
  } catch {
    return false;
  }
}
const read = (url, params = {}) =>
  request({
    url,
    method: "get",
    params,
    paramsSerializer: (values) => {
      const query = new URLSearchParams();
      for (const [k, value] of Object.entries(values))
        for (const item of Array.isArray(value) ? value : [value])
          if (item !== null && item !== undefined) query.append(k, String(item));
      return query.toString();
    },
    retry: 0,
  });
const write = (url, data, name) => {
  if (!satisfactionRequestValid(name, data))
    throw new Error("须明确真实医生范围、日期、完整来源与审核依据");
  return request({
    url,
    method: "post",
    data: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
};
const id = (value) => {
  if (!uuid(value)) throw new Error("评价证据标识须为规范UUID");
  return value;
};
export const getSatisfactionOptions = () => read("/ai/satisfaction-sources/options");
export const getSatisfactionDoctors = (params) => read("/ai/satisfaction-sources/doctors", params);
export const getSatisfactionCases = (params) => read("/ai/satisfaction-sources/cases", params);
export const getSatisfactionCase = (identifier, { auditOnly = false } = {}) =>
  read(`/ai/satisfaction-sources/cases/${id(identifier)}`, { audit_only: auditOnly });
export const previewSatisfactionSource = (value) =>
  write("/ai/satisfaction-sources/cases/preview", value, "CaptureRequest");
export const createSatisfactionCase = (value) =>
  write("/ai/satisfaction-sources/cases", value, "CaseCreate");
export const reviewSatisfactionCase = (identifier, value) =>
  write(`/ai/satisfaction-sources/cases/${id(identifier)}/review`, value, "SourceReview");
export const revokeSatisfactionCase = (identifier, value) =>
  write(`/ai/satisfaction-sources/cases/${id(identifier)}/revoke`, value, "SourceRevoke");
const govKeys = [
  "status",
  "revision",
  "reviewed_at",
  "reviewed_by",
  "review_basis_note",
  "revoked_at",
  "revoked_by",
  "revoke_reason",
];
const excerptBody = [
  "excerpt_id",
  "review_id",
  "version",
  "source_hash",
  "department_id",
  "redacted_text",
  "text_hash",
  "change_note",
  "created_by",
  "create_time",
];
const excerptGov = [
  "status",
  "revision",
  "privacy_checked",
  "faithfulness_checked",
  "review_note",
  "reviewed_by",
  "reviewed_at",
  "retired_by",
  "retired_at",
];
const textDigest = async (v) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(v))), (x) =>
    x.toString(16).padStart(2, "0")
  ).join("");
function statistics(rows) {
  const histogram = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let nulls = 0,
    invalid = 0;
  for (const r of rows) {
    if (r.score_status === "valid_1_to_5") histogram[String(r.recorded_score)]++;
    else if (r.score_status === "null") nulls++;
    else invalid++;
  }
  const count = Object.values(histogram).reduce((a, b) => a + b, 0),
    total = Object.entries(histogram).reduce((n, [k, v]) => n + Number(k) * v, 0);
  let a = total,
    b = count;
  while (b) {
    const next = a % b;
    a = b;
    b = next;
  }
  return {
    record_count: rows.length,
    valid_score_count: count,
    null_score_count: nulls,
    invalid_score_count: invalid,
    histogram,
    mean_valid_score: count ? { numerator: total / a, denominator: count / a } : null,
  };
}
export async function verifySatisfactionSafeSnapshot(s) {
  try {
    if (
      !model("SafeSnapshot", s) ||
      !date(s.date_from) ||
      !date(s.date_to) ||
      s.reviews.length + s.member_manifest.filter((m) => m.kind === "excerpt").length !==
        s.member_manifest.length ||
      s.member_manifest.length > 8192 ||
      !sha(s.policy_hash)
    )
      return false;
    if (
      s.scope_kind === "hospital_reviews"
        ? s.doctor_cohort_size !== null
        : !positive(s.doctor_cohort_size) || s.doctor_cohort_size > 256
    )
      return false;
    const reviews = new Map(s.reviews.map((r) => [r.review_token, r]));
    if (reviews.size !== s.reviews.length) return false;
    for (const r of s.reviews) {
      if (
        r.date_status === "in_period_legacy_naive"
          ? !(
              date(r.recorded_date) &&
              r.recorded_date >= s.date_from &&
              r.recorded_date <= s.date_to
            )
          : r.recorded_date !== null
      )
        return false;
      if (
        r.score_status === "valid_1_to_5"
          ? !Number.isInteger(r.recorded_score) || r.recorded_score < 1 || r.recorded_score > 5
          : r.recorded_score !== null
      )
        return false;
    }
    if (
      s.unknown_date_member_count !==
        s.reviews.filter((r) => r.date_status === "unknown_legacy_clock").length ||
      s.unresolved_parent_count !==
        s.reviews.filter((r) => r.parent_status === "unresolved_actual_links").length ||
      !same(statistics(s.reviews), s.all_member_statistics) ||
      !same(
        statistics(s.reviews.filter((r) => r.date_status === "in_period_legacy_naive")),
        s.known_period_statistics
      )
    )
      return false;
    const sorted = [...s.member_manifest].sort((a, b) =>
      a.kind === b.kind
        ? a.member_token < b.member_token
          ? -1
          : a.member_token > b.member_token
            ? 1
            : 0
        : a.kind < b.kind
          ? -1
          : 1
    );
    if (
      !same(sorted, s.member_manifest) ||
      new Set(s.member_manifest.map((m) => m.member_token)).size !== s.member_manifest.length ||
      (await digest(s.member_manifest)) !== s.member_manifest_hash
    )
      return false;
    const reviewMembers = s.member_manifest.filter((m) => m.kind === "review");
    if (
      reviewMembers.length !== reviews.size ||
      reviewMembers.some(
        (m) =>
          !reviews.has(m.member_token) ||
          m.review_token !== m.member_token ||
          m.content_hash !== reviews.get(m.member_token).content_hash ||
          m.governance_hash !== null ||
          m.selected ||
          m.status !== "not_applicable" ||
          m.version !== null ||
          m.revision !== null ||
          m.eligibility !== "original_record" ||
          m.exclusion_reasons.length
      )
    )
      return false;
    const selected = s.member_manifest.filter((m) => m.kind === "excerpt" && m.selected);
    if (
      selected.length !== s.selected_excerpts.length ||
      new Set(s.selected_excerpts.map((e) => e.excerpt_token)).size !==
        s.selected_excerpts.length ||
      new Set(s.selected_excerpts.map((e) => e.review_token)).size !== s.selected_excerpts.length
    )
      return false;
    for (const m of s.member_manifest.filter((m) => m.kind === "excerpt"))
      if (
        !reviews.has(m.review_token) ||
        !sha(m.governance_hash) ||
        m.status === "not_applicable" ||
        (m.eligibility === "eligible_manual_claim") !== (m.exclusion_reasons.length === 0) ||
        m.eligibility === "original_record" ||
        (m.eligibility === "eligible_manual_claim" &&
          (m.status !== "published" ||
            m.version === null ||
            m.version < 1 ||
            m.revision === null ||
            m.revision < 2))
      )
        return false;
    for (const e of s.selected_excerpts) {
      const m = selected.find((x) => x.member_token === e.excerpt_token);
      if (
        !m ||
        m.eligibility !== "eligible_manual_claim" ||
        m.review_token !== e.review_token ||
        m.content_hash !== e.original_content_hash ||
        m.governance_hash !== e.original_governance_hash ||
        m.version !== e.version ||
        (await textDigest(e.text)) !== e.text_hash
      )
        return false;
    }
    return true;
  } catch {
    return false;
  }
}
export async function verifySatisfactionSource(s) {
  try {
    return (
      model("SatisfactionSource", s) &&
      s.source_id === `satisfaction_case:${s.case_id}:${s.content_hash.slice(0, 12)}` &&
      s.case_id === s.safe_snapshot.case_id &&
      (await verifySatisfactionSafeSnapshot(s.safe_snapshot)) &&
      (await digest(s.safe_snapshot)) === s.safe_projection_hash
    );
  } catch {
    return false;
  }
}
export async function verifySatisfactionCapture(c, expected = null) {
  try {
    if (
      !model("SafeCapture", c) ||
      !scopeValid(c.request) ||
      (expected && !same(c.request, expected)) ||
      !clock(c.captured_at) ||
      !(await verifySatisfactionSafeSnapshot(c.safe_snapshot)) ||
      (await digest(c.safe_snapshot)) !== c.safe_projection_hash
    )
      return false;
    const safe = c.safe_snapshot;
    if (
      safe.scope_kind !== c.request.scope_kind ||
      safe.date_from !== c.request.date_from ||
      safe.date_to !== c.request.date_to ||
      safe.doctor_cohort_size !==
        (c.request.scope_kind === "hospital_reviews" ? null : c.request.doctor_ids.length)
    )
      return false;
    const members = safe.member_manifest.filter((m) => m.kind === "excerpt");
    if (
      c.excerpt_options.length !== members.length ||
      new Set(c.excerpt_options.map((o) => o.excerpt_id)).size !== c.excerpt_options.length
    )
      return false;
    const grouped = new Map(),
      tokens = new Map();
    for (const o of c.excerpt_options) {
      const m = members.find((m) => m.content_hash === o.content_hash);
      if (
        !m ||
        m.governance_hash !== o.governance_hash ||
        m.status !== o.status ||
        m.version !== o.version ||
        o.eligible !== (m.eligibility === "eligible_manual_claim") ||
        !same(o.exclusion_reasons, m.exclusion_reasons) ||
        (o.eligible ? typeof o.reviewed_text !== "string" : o.reviewed_text !== null)
      )
        return false;
      if (
        (grouped.has(m.review_token) && grouped.get(m.review_token) !== o.review_token) ||
        (tokens.has(o.review_token) && tokens.get(o.review_token) !== m.review_token)
      )
        return false;
      grouped.set(m.review_token, o.review_token);
      tokens.set(o.review_token, m.review_token);
    }
    return true;
  } catch {
    return false;
  }
}

function parentMaps(c) {
  return Object.fromEntries(
    [
      ["doctors", "doctor_id"],
      ["patients", "patient_id"],
      ["visits", "medical_record_id"],
      ["registrations", "registration_uuid"],
      ["reviewers", "user_id"],
    ].map(([key, id]) => [key, new Map(c.parents[key].map((r) => [r[id], r]))])
  );
}
function parentState(c, r, p) {
  const d = p.doctors.get(r.doctor_id),
    patient = p.patients.get(r.patient_id),
    v = p.visits.get(r.visit_id),
    reg = v ? p.registrations.get(v.registration_uuid) : null;
  if (!d || !patient || !v || v.patient_id !== r.patient_id || v.doctor_id !== r.doctor_id)
    return null;
  if (
    v.registration_uuid !== null &&
    (!reg || reg.patient_id !== r.patient_id || reg.doctor_id !== r.doctor_id)
  )
    return null;
  const department = reg ? reg.department_id : d.department_id;
  return c.parents.department_ids.includes(department)
    ? [d, patient, v, reg || null, department]
    : null;
}
async function legacyFingerprint(c, r, p) {
  const state = parentState(c, r, p),
    time = legacy(r.review_time);
  if (!state || !time || !["null", "integer"].includes(r.score.kind)) return null;
  const [d, patient, v, reg, department] = state,
    pythonTime =
      time.slice(0, 19).replace("T", " ") +
      (time.slice(20) === "000000" ? "" : "." + time.slice(20));
  return digest({
    review: {
      ...pick(r, ["review_id", "patient_id", "doctor_id", "visit_id", "comment"]),
      review_time: pythonTime,
      score: r.score.kind === "null" ? null : Number(r.score.text),
    },
    visit: v,
    registration: reg,
    department_id: department,
    patient_identifiers: ["name", "identity", "phone", "address"].map((k) => patient[k]),
    doctor_identifiers: [d.name, d.phone],
  });
}
function minimize(text, p, d) {
  for (const k of ["name", "identity", "phone", "address"])
    if (p[k] && Array.from(p[k]).length >= 2) text = text.split(p[k]).join("[已隐藏直接标识]");
  text = text
    .replace(
      /(?<!\p{Decimal_Number})\p{Decimal_Number}{17}[\p{Decimal_Number}Xx](?!\p{Decimal_Number})/gu,
      "[证件号已隐藏]"
    )
    .replace(
      /(?<!\p{Decimal_Number})1[3-9]\p{Decimal_Number}{9}(?!\p{Decimal_Number})/gu,
      "[手机号已隐藏]"
    );
  for (const value of [d.name, d.phone])
    if (value && Array.from(value).length >= 2)
      text = text.split(value).join("[已隐藏医务人员标识]");
  return text;
}
// Python str.strip uses this exact whitespace set; BOM is an original scalar.
const pythonStrip = (v) =>
  v.replace(
    /^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/gu,
    ""
  );
async function originalOptions(c) {
  const p = parentMaps(c),
    reviews = new Map(c.reviews.map((r) => [r.review_id, r])),
    options = [],
    counts = new Map();
  for (const e of c.excerpts) {
    const r = reviews.get(e.review_id),
      state = parentState(c, r, p),
      reasons = [];
    if (e.status !== "published") reasons.push("excerpt_not_published");
    if (!state) reasons.push("unresolved_actual_parent");
    if ((await legacyFingerprint(c, r, p)) !== e.source_hash)
      reasons.push("legacy_source_fingerprint_changed");
    if ((await digest(e.redacted_text)) !== e.text_hash) reasons.push("legacy_text_hash_changed");
    if (e.privacy_checked !== 1) reasons.push("privacy_not_explicitly_checked");
    if (e.faithfulness_checked !== 1) reasons.push("faithfulness_not_explicitly_checked");
    if (p.reviewers.get(e.reviewed_by)?.user_role !== "super_admin")
      reasons.push("reviewer_not_current_super_admin");
    const created = legacy(e.create_time),
      reviewed = legacy(e.reviewed_at);
    if (!created || !reviewed || reviewed < created) reasons.push("legacy_review_clock_unresolved");
    if (
      !pythonStrip(e.review_note) ||
      !pythonStrip(e.change_note) ||
      !pythonStrip(e.redacted_text) ||
      e.version === null ||
      e.version < 1 ||
      e.revision === null ||
      e.revision < 2
    )
      reasons.push("manual_review_basis_incomplete");
    if (state) {
      if (e.department_id !== state[4]) reasons.push("legacy_parent_department_changed");
      if (minimize(e.redacted_text, state[1], state[0]) !== e.redacted_text)
        reasons.push("known_direct_identifier_retained");
    }
    const content = await digest(pick(e, excerptBody)),
      governance = await digest(pick(e, excerptGov));
    options.push({
      e,
      reasons,
      content,
      governance,
      reviewToken: await digest([
        "satisfaction_capture_review",
        c.collection_digest,
        r.review_id,
        await digest(r),
      ]),
    });
    if (!reasons.length) counts.set(e.review_id, (counts.get(e.review_id) || 0) + 1);
  }
  for (const o of options)
    if ((counts.get(o.e.review_id) || 0) > 1)
      o.reasons.push("conflicting_current_published_versions");
  return options;
}
async function verifyProtectedSnapshot(snapshot) {
  if (
    !model("Snapshot", snapshot) ||
    !satisfactionRequestValid("CaseCreate", snapshot.request) ||
    !clock(snapshot.created_at) ||
    !clock(snapshot.collection.captured_at) ||
    snapshot.collection.captured_at > snapshot.created_at
  )
    return false;
  const c = snapshot.collection;
  if (
    !same(snapshot.request.request, c.request) ||
    snapshot.request.expected_collection_digest !== c.collection_digest ||
    !scopeValid(c.request) ||
    c.reviews.length + c.excerpts.length > 8192 ||
    (await digest(pick(c, ["schema_version", "request", "reviews", "excerpts", "parents"]))) !==
      c.collection_digest
  )
    return false;
  for (const [name, key] of [
    ["reviews", "review_id"],
    ["excerpts", "excerpt_id"],
  ])
    if (!sortedUnique(c[name].map((r) => r[key]))) return false;
  const reviewIds = new Set(c.reviews.map((r) => r.review_id));
  if (c.excerpts.some((e) => !reviewIds.has(e.review_id))) return false;
  const p = c.parents,
    targets = {
      doctors: new Set([
        ...c.request.doctor_ids,
        ...c.reviews.map((r) => r.doctor_id).filter((v) => v !== null),
      ]),
      patients: new Set(c.reviews.map((r) => r.patient_id).filter((v) => v !== null)),
      visits: new Set(c.reviews.map((r) => r.visit_id).filter((v) => v !== null)),
      registrations: new Set(p.visits.map((r) => r.registration_uuid).filter((v) => v !== null)),
      reviewers: new Set(c.excerpts.map((e) => e.reviewed_by).filter((v) => v !== null)),
    };
  for (const [name, key] of [
    ["doctors", "doctor_id"],
    ["patients", "patient_id"],
    ["visits", "medical_record_id"],
    ["registrations", "registration_uuid"],
    ["reviewers", "user_id"],
  ])
    if (
      !sortedUnique(p[name].map((r) => r[key])) ||
      p[name].some((r) => !targets[name].has(r[key]))
    )
      return false;
  if (c.request.doctor_ids.some((id) => !p.doctors.some((d) => d.doctor_id === id))) return false;
  const departments = new Set(
    [...p.doctors, ...p.registrations].map((r) => r.department_id).filter((v) => v !== null)
  );
  if (!sortedUnique(p.department_ids) || p.department_ids.some((v) => !departments.has(v)))
    return false;
  for (const r of c.reviews) {
    if (
      c.request.scope_kind === "explicit_doctor_cohort" &&
      !c.request.doctor_ids.includes(r.doctor_id)
    )
      return false;
    const time = legacy(r.review_time);
    if (time && (time.slice(0, 10) < c.request.date_from || time.slice(0, 10) > c.request.date_to))
      return false;
    if (
      (r.score.kind === "null") !== (r.score.text === null) ||
      (r.score.kind === "integer" &&
        (!/^-?(?:0|[1-9]\d*)$/.test(r.score.text) ||
          !Number.isSafeInteger(Number(r.score.text)) ||
          String(Number(r.score.text)) !== r.score.text))
    )
      return false;
  }
  if (
    !keys(snapshot.policy, Object.keys(satisfactionPolicy)) ||
    snapshot.policy.schema_version !== "satisfaction_projection_policy_v1" ||
    !same(snapshot.policy.limits, satisfactionPolicy.limits) ||
    Object.entries(snapshot.policy).some(([k, v]) => k !== "limits" && typeof v !== "string")
  )
    return false;
  const options = await originalOptions(c),
    seen = new Set();
  for (const s of snapshot.request.selected_excerpts) {
    const o = options.find((o) => o.e.excerpt_id === s.excerpt_id);
    if (
      !o ||
      o.reasons.length ||
      o.reviewToken !== s.review_token ||
      o.content !== s.content_hash ||
      o.governance !== s.governance_hash ||
      seen.has(s.review_token)
    )
      return false;
    seen.add(s.review_token);
  }
  return true;
}
export async function projectSatisfactionSnapshot(snapshot, publishedMetadata) {
  try {
    if (!(await verifyProtectedSnapshot(snapshot))) return null;
    const key = await crypto.subtle.importKey(
      "raw",
      Uint8Array.from(snapshot.identity_secret.match(/../g), (v) => parseInt(v, 16)),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const token = async (ns, value) =>
      Array.from(
        new Uint8Array(
          await crypto.subtle.sign("HMAC", key, encoder.encode(canonical([ns, value])))
        ),
        (v) => v.toString(16).padStart(2, "0")
      ).join("");
    const c = snapshot.collection,
      p = parentMaps(c),
      selected = new Set(snapshot.request.selected_excerpts.map((e) => e.excerpt_id)),
      reviews = [],
      manifest = [],
      excerpts = [],
      reviewTokens = new Map();
    for (const r of c.reviews) {
      const opaque = await token("review", r.review_id),
        time = legacy(r.review_time),
        recorded =
          r.score.kind === "integer" && Number(r.score.text) >= 1 && Number(r.score.text) <= 5
            ? Number(r.score.text)
            : null,
        hash = await digest(r);
      reviewTokens.set(r.review_id, opaque);
      reviews.push({
        review_token: opaque,
        content_hash: hash,
        recorded_date: time ? time.slice(0, 10) : null,
        date_status: time ? "in_period_legacy_naive" : "unknown_legacy_clock",
        recorded_score: recorded,
        score_status:
          recorded !== null ? "valid_1_to_5" : r.score.kind === "null" ? "null" : "invalid",
        parent_status: parentState(c, r, p) ? "consistent_actual_links" : "unresolved_actual_links",
        has_comment: !!pythonStrip(r.comment || ""),
      });
      manifest.push({
        kind: "review",
        member_token: opaque,
        review_token: opaque,
        content_hash: hash,
        governance_hash: null,
        status: "not_applicable",
        version: null,
        revision: null,
        selected: false,
        eligibility: "original_record",
        exclusion_reasons: [],
      });
    }
    for (const o of await originalOptions(c)) {
      const e = o.e,
        opaque = await token("excerpt", e.excerpt_id),
        review = reviewTokens.get(e.review_id);
      manifest.push({
        kind: "excerpt",
        member_token: opaque,
        review_token: review,
        content_hash: o.content,
        governance_hash: o.governance,
        status: ["draft", "published", "rejected", "retired"].includes(e.status)
          ? e.status
          : "unknown",
        version: e.version,
        revision: e.revision,
        selected: selected.has(e.excerpt_id),
        eligibility: o.reasons.length ? "ineligible_manual_claim" : "eligible_manual_claim",
        exclusion_reasons: o.reasons,
      });
      if (selected.has(e.excerpt_id))
        excerpts.push({
          excerpt_token: opaque,
          review_token: review,
          original_content_hash: o.content,
          original_governance_hash: o.governance,
          text: e.redacted_text,
          text_hash: await textDigest(e.redacted_text),
          version: e.version,
          review_basis_hash: await token("excerpt_review_basis", e.review_note),
          claim: "legacy_manual_privacy_and_faithfulness_review_not_anonymity_or_fact_verification",
        });
    }
    manifest.sort((a, b) =>
      a.kind === b.kind
        ? a.member_token < b.member_token
          ? -1
          : a.member_token > b.member_token
            ? 1
            : 0
        : a.kind < b.kind
          ? -1
          : 1
    );
    const safe = {
      schema_version: "satisfaction_safe_snapshot_v1",
      case_id: snapshot.case_id,
      scope_kind: c.request.scope_kind,
      doctor_cohort_size:
        c.request.scope_kind === "explicit_doctor_cohort" ? c.request.doctor_ids.length : null,
      date_from: c.request.date_from,
      date_to: c.request.date_to,
      time_basis: "stored_legacy_naive_calendar_timezone_unknown",
      unknown_date_member_count: reviews.filter((r) => r.date_status === "unknown_legacy_clock")
        .length,
      unresolved_parent_count: reviews.filter((r) => r.parent_status === "unresolved_actual_links")
        .length,
      all_member_statistics: statistics(reviews),
      known_period_statistics: statistics(
        reviews.filter((r) => r.date_status === "in_period_legacy_naive")
      ),
      reviews,
      selected_excerpts: excerpts,
      member_manifest: manifest,
      member_manifest_hash: await digest(manifest),
      policy_hash: await digest(snapshot.policy),
    };
    const content = await digest(snapshot),
      source = {
        schema_version: "satisfaction_source_v1",
        source_id: `satisfaction_case:${snapshot.case_id}:${content.slice(0, 12)}`,
        case_id: snapshot.case_id,
        content_hash: content,
        governance_hash: await digest(pick(publishedMetadata, govKeys)),
        collection_digest: c.collection_digest,
        safe_projection_hash: await digest(safe),
        safe_snapshot: safe,
      };
    return (await verifySatisfactionSource(source)) ? source : null;
  } catch {
    return null;
  }
}

function governanceState(r, { full = false } = {}) {
  if (
    !clock(r.created_at) ||
    r.source_id !== `satisfaction_case:${r.case_id}:${r.content_hash.slice(0, 12)}` ||
    !date(r.date_from) ||
    !date(r.date_to)
  )
    return false;
  const reviewed = r.reviewed_at !== null,
    revoked = r.revoked_at !== null;
  if (
    reviewed
      ? !positive(r.reviewed_by) || !clock(r.reviewed_at) || r.reviewed_at < r.created_at
      : r.reviewed_by !== null
  )
    return false;
  if (
    revoked
      ? !positive(r.revoked_by) ||
        !clock(r.revoked_at) ||
        r.revoked_at < (r.reviewed_at || r.created_at)
      : r.revoked_by !== null
  )
    return false;
  if (full && (reviewed ? !satisfactionBasis(r.review_basis_note) : r.review_basis_note !== ""))
    return false;
  if (full && (revoked ? !satisfactionRevokeBasis(r.revoke_reason) : r.revoke_reason !== ""))
    return false;
  return r.status === "draft"
    ? r.revision === 1 && !reviewed && !revoked
    : ["published", "rejected"].includes(r.status)
      ? r.revision === 2 && reviewed && !revoked
      : r.status === "revoked" && revoked && r.revision === (reviewed ? 3 : 2);
}
export async function verifySatisfactionCase(row, { auditOnly = false } = {}) {
  try {
    // The live DTO repeats the complete safe projection, and Super adds the
    // protected original. Each original below keeps its independent8MiB bound.
    if (
      !model("CaseWrapper", row, 33554432) ||
      row.audit_only !== auditOnly ||
      !governanceState(row, { full: auditOnly }) ||
      row.can_record !== false ||
      (row.can_review && (row.status !== "draft" || !row.parent_current)) ||
      (row.can_revoke && !["draft", "published"].includes(row.status)) ||
      row.eligible !==
        (row.status === "published" && row.parent_current && row.exclusion_reasons.length === 0)
    )
      return false;
    if (
      !auditOnly &&
      (row.snapshot !== null || row.review_basis_note !== null || row.revoke_reason !== null)
    )
      return false;
    const visible =
      auditOnly || (["draft", "published"].includes(row.status) && row.parent_current);
    if (!visible)
      return (
        row.safe_snapshot === null &&
        row.safe_projection_hash === null &&
        row.public_source === null
      );
    if (
      !row.safe_snapshot ||
      !(await verifySatisfactionSafeSnapshot(row.safe_snapshot)) ||
      row.safe_snapshot.case_id !== row.case_id ||
      row.safe_snapshot.scope_kind !== row.scope_kind ||
      row.safe_snapshot.date_from !== row.date_from ||
      row.safe_snapshot.date_to !== row.date_to ||
      (await digest(row.safe_snapshot)) !== row.safe_projection_hash
    )
      return false;
    if (auditOnly) {
      const snapshot = row.snapshot;
      if (
        !snapshot ||
        !(await verifyProtectedSnapshot(snapshot)) ||
        (await digest(snapshot)) !== row.content_hash ||
        snapshot.case_id !== row.case_id ||
        snapshot.created_at !== row.created_at ||
        snapshot.created_by !== row.created_by ||
        snapshot.collection.collection_digest !== row.collection_digest ||
        snapshot.collection.request.scope_kind !== row.scope_kind ||
        snapshot.collection.request.date_from !== row.date_from ||
        snapshot.collection.request.date_to !== row.date_to ||
        (await digest(pick(row, govKeys))) !== row.governance_hash
      )
        return false;
      const publication = {
          ...pick(row, govKeys),
          status: "published",
          revision: 2,
          revoked_at: null,
          revoked_by: null,
          revoke_reason: "",
        },
        projected = await projectSatisfactionSnapshot(snapshot, publication);
      if (!projected || !same(projected.safe_snapshot, row.safe_snapshot)) return false;
      if (row.public_source !== null && !same(projected, row.public_source)) return false;
    }
    if (row.public_source === null)
      return (
        ["draft", "rejected"].includes(row.status) ||
        (row.status === "revoked" && row.reviewed_at === null)
      );
    if (
      !(await verifySatisfactionSource(row.public_source)) ||
      row.public_source.case_id !== row.case_id ||
      row.public_source.content_hash !== row.content_hash ||
      row.public_source.collection_digest !== row.collection_digest ||
      !same(row.public_source.safe_snapshot, row.safe_snapshot) ||
      row.public_source.safe_projection_hash !== row.safe_projection_hash ||
      (await digest(row.public_source)) !== row.projection_hash
    )
      return false;
    return row.status === "published"
      ? row.governance_hash === row.public_source.governance_hash
      : row.status === "revoked" && row.reviewed_at !== null;
  } catch {
    return false;
  }
}
export async function verifySatisfactionFrozenCase(row) {
  try {
    const metadata = Object.keys(satisfactionSchema("CaseMetadata").properties),
      extra = [
        "snapshot",
        "safe_snapshot",
        "safe_projection_hash",
        "public_source",
        "projection_hash",
        "frozen_task_view",
        "can_record",
        "can_review",
        "can_revoke",
        "raw_content_hash_verification",
      ];
    if (
      !keys(row, [...metadata, ...extra]) ||
      !model("CaseMetadata", pick(row, metadata)) ||
      !governanceState(row) ||
      row.snapshot !== null ||
      row.review_basis_note !== null ||
      row.revoke_reason !== null ||
      row.frozen_task_view !== true ||
      row.can_record !== false ||
      row.can_review !== false ||
      row.can_revoke !== false ||
      row.raw_content_hash_verification !==
        "protected_full_original_verified_server_side_not_reconstructible_from_safe_view" ||
      !["published", "revoked"].includes(row.status) ||
      row.reviewed_at === null
    )
      return false;
    if (
      !(await verifySatisfactionSource(row.public_source)) ||
      (await digest(row.public_source)) !== row.projection_hash ||
      row.public_source.case_id !== row.case_id ||
      row.public_source.content_hash !== row.content_hash ||
      row.public_source.collection_digest !== row.collection_digest ||
      row.public_source.safe_snapshot.scope_kind !== row.scope_kind ||
      row.public_source.safe_snapshot.date_from !== row.date_from ||
      row.public_source.safe_snapshot.date_to !== row.date_to ||
      !same(row.public_source.safe_snapshot, row.safe_snapshot) ||
      row.public_source.safe_projection_hash !== row.safe_projection_hash
    )
      return false;
    return row.status !== "published" || row.public_source.governance_hash === row.governance_hash;
  } catch {
    return false;
  }
}
export async function verifySatisfactionTransition(after, before, action, body) {
  try {
    if (
      !(await verifySatisfactionCase(after, { auditOnly: after.audit_only })) ||
      !(await verifySatisfactionCase(before, { auditOnly: before.audit_only })) ||
      after.case_id !== before.case_id ||
      after.content_hash !== before.content_hash ||
      after.collection_digest !== before.collection_digest ||
      after.revision !== before.revision + 1 ||
      body.expected_revision !== before.revision
    )
      return false;
    const gov = pick(after, govKeys);
    if (action === "revoke") {
      if (
        after.status !== "revoked" ||
        after.reviewed_at !== before.reviewed_at ||
        after.reviewed_by !== before.reviewed_by ||
        (after.public_source !== null &&
          before.public_source !== null &&
          !same(after.public_source, before.public_source))
      )
        return false;
      gov.review_basis_note = before.review_basis_note;
      gov.revoke_reason = body.basis_note;
      if (gov.review_basis_note === null) return false;
      return (await digest(gov)) === after.governance_hash;
    }
    if (
      !["publish", "reject"].includes(action) ||
      before.status !== "draft" ||
      after.status !== (action === "publish" ? "published" : "rejected") ||
      after.review_basis_note !== body.basis_note
    )
      return false;
    return (await digest(gov)) === after.governance_hash;
  } catch {
    return false;
  }
}
export function satisfactionOptionsValid(v) {
  return (
    keys(v, [
      "scope_kinds",
      "can_create_hospital",
      "can_create_cohort",
      "can_review",
      "can_audit_protected",
      "max_doctors",
      "max_days",
      "max_roots",
      "max_bytes",
      "max_scope_metadata_scanned",
      "statistical_unit",
      "time_basis",
      "privacy_review",
    ]) &&
    [
      canonical(["hospital_reviews", "explicit_doctor_cohort"]),
      canonical(["explicit_doctor_cohort"]),
    ].includes(canonical(v.scope_kinds)) &&
    ["can_create_hospital", "can_create_cohort", "can_review", "can_audit_protected"].every(
      (k) => typeof v[k] === "boolean"
    ) &&
    v.can_create_cohort === true &&
    v.can_review === v.can_audit_protected &&
    v.can_create_hospital === v.can_review &&
    v.max_doctors === 256 &&
    v.max_days === 366 &&
    v.max_roots === 8192 &&
    v.max_bytes === 8388608 &&
    v.max_scope_metadata_scanned === 200000 &&
    v.statistical_unit === "stored_review_record_not_visit_response_or_complaint" &&
    v.time_basis === "stored_legacy_naive_calendar_timezone_unknown" &&
    v.privacy_review === "legacy_manual_claim_not_guaranteed_anonymity"
  );
}
function pageValid(v, query, extras = []) {
  return (
    keys(v, ["items", "total", "page", "page_size", ...extras]) &&
    Array.isArray(v.items) &&
    Number.isSafeInteger(v.total) &&
    v.total >= v.items.length &&
    positive(v.page) &&
    positive(v.page_size) &&
    v.page_size <= 100 &&
    v.items.length <= v.page_size &&
    (query.page === undefined || query.page === v.page) &&
    (query.page_size === undefined || query.page_size === v.page_size)
  );
}
export function satisfactionDoctorsValid(v, q = {}) {
  return (
    pageValid(v, q, ["scope_note"]) &&
    typeof v.scope_note === "string" &&
    new Set(v.items.map((r) => r.doctor_id)).size === v.items.length &&
    v.items.every(
      (r) =>
        keys(r, ["doctor_id", "name", "department_id"]) &&
        positive(r.doctor_id) &&
        (r.name === null || scalar(r.name)) &&
        (r.department_id === null || positive(r.department_id))
    )
  );
}
export function satisfactionDirectoryValid(v, q = {}) {
  try {
    return (
      pageValid(v, q, ["detail_required"]) &&
      v.detail_required === true &&
      new Set(v.items.map((r) => r.case_id)).size === v.items.length &&
      v.items.every(
        (r) =>
          model("CaseMetadata", { ...r, review_basis_note: null, revoke_reason: null }) &&
          !Object.hasOwn(r, "review_basis_note") &&
          !Object.hasOwn(r, "revoke_reason") &&
          governanceState(r) &&
          (q.scope_kind === undefined || q.scope_kind === r.scope_kind) &&
          (q.date_from === undefined || q.date_from === r.date_from) &&
          (q.date_to === undefined || q.date_to === r.date_to)
      )
    );
  } catch {
    return false;
  }
}

// This ordinary terminal branch verifies the closed technical receipt only. Its
// hidden prior review note makes the complete governanceSHA irreconstructible.
// It never asserts that the submitted private basis was cryptographically rebuilt.
export async function verifySatisfactionTerminalMetadata(after, before, body) {
  try {
    return (
      (await verifySatisfactionCase(after, { auditOnly: false })) &&
      (await verifySatisfactionCase(before, { auditOnly: false })) &&
      satisfactionRequestValid("SourceRevoke", body) &&
      after.status === "revoked" &&
      ["draft", "published"].includes(before.status) &&
      after.revision === before.revision + 1 &&
      body.expected_revision === before.revision &&
      [
        "case_id",
        "source_id",
        "content_hash",
        "collection_digest",
        "created_at",
        "created_by",
        "scope_kind",
        "date_from",
        "date_to",
        "projection_hash",
        "reviewed_at",
        "reviewed_by",
      ].every((k) => after[k] === before[k])
    );
  } catch {
    return false;
  }
}
