import request from "@/utils/request";
import registry from "./surgeryScenarioSchemas.json";
import fields from "./surgeryScenarioFields.json";
import fixed from "./surgeryFixedPolicy.json";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "../sofaSchema";
import { supportCanonical, supportDigest, supportHash, supportId } from "../inpatientSupport";
import {
  surgeryPositive,
  surgeryClock,
  surgeryBasis,
  surgeryRequestValid,
  surgerySchemaMatches,
  verifySurgerySource,
  verifySurgeryRegistry,
  verifySurgerySafeResourceOriginal,
} from "./surgerySources";
import { projectSurgerySnapshot } from "./surgeryProjection";
const schemas = decodeGeneratedSchemas(registry),
  object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => supportCanonical(a) === supportCanonical(b),
  keys = (v, names) => object(v) && same(Object.keys(v).sort(), [...names].sort()),
  pick = (v, names) => Object.fromEntries(names.map((k) => [k, v[k]])),
  unique = (v) => new Set(v).size === v.length,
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
  immutable = [
    "scenario_id",
    "pool_id",
    "department_id",
    "schema_version",
    "as_of",
    "created_at",
    "created_by",
    "content_hash",
    "collection_digest",
    "projection_hash",
    "source_id",
  ];
const segment = (id) => {
    if (!supportId(id)) throw new Error("手术场景标识须为规范小写UUID");
    return id;
  },
  read = (url, params) => request({ url, method: "get", params, retry: 0 }),
  write = (url, data) =>
    request({
      url,
      method: "post",
      data: JSON.stringify(data),
      headers: { "Content-Type": "application/json" },
      retry: 0,
    });
export const surgeryScenarioSchemaMatches = (name, value, definition = null) =>
  generatedSchemaMatches(schemas, name, value, definition);
export const surgeryScenarioFormSchema = (name) =>
  ["ScenarioCreate", "CaptureRequest"].includes(name)
    ? JSON.parse(JSON.stringify(schemas[name]))
    : null;
export const surgeryReferencesValid = (value) =>
  keys(value, ["surgery_scenario_id"]) && supportId(value.surgery_scenario_id);
export const getSurgeryScenarios = (params) => read("ai/surgery-scenarios", params);
export const getSurgeryScenario = (id, { audit_only = false } = {}) => {
  if (typeof audit_only !== "boolean") throw new Error("场景审计标记须明确布尔值");
  return read(`ai/surgery-scenarios/${segment(id)}`, { audit_only });
};
export const previewSurgeryScenario = (body) => {
  if (!surgeryScenarioRequestValid("CaptureRequest", body))
    throw new Error("捕获须明确资源池、原时区日期、UTC截止与业务原申请全集");
  return write("ai/surgery-sources/preview", body);
};
export const createSurgeryScenario = (body) => {
  if (!surgeryScenarioRequestValid("ScenarioCreate", body))
    throw new Error("场景完整字段、原件审阅、有限候选或明确缺项尚不完整");
  return write("ai/surgery-scenarios", body);
};
export const reviewSurgeryScenario = (id, body) => {
  if (!surgeryRequestValid("SourceReview", body))
    throw new Error("场景审核须绑定原版本、完整SHA与明确依据");
  return write(`ai/surgery-scenarios/${segment(id)}/review`, body);
};
export const revokeSurgeryScenario = (id, body) => {
  if (!surgeryRequestValid("SourceRevoke", body))
    throw new Error("场景撤销依据须20非空白字符、最多1000字符及4000UTF8字节");
  return write(`ai/surgery-scenarios/${segment(id)}/revoke`, body);
};
const day = (value) =>
  typeof value === "string" &&
  /^[1-9]\d{3}-\d\d-\d\d$/.test(value) &&
  new Date(value + "T00:00:00.000Z").toISOString().slice(0, 10) === value;
const addDay = (value, n) =>
  new Date(Date.parse(value + "T00:00:00.000Z") + 86400000 * n).toISOString().slice(0, 10);
function localDate(clock, zone, midnight = false) {
  if (!surgeryClock(clock)) return null;
  const p = Object.fromEntries(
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
      .formatToParts(new Date(clock))
      .filter((v) => v.type !== "literal")
      .map((v) => [v.type, v.value])
  );
  if (
    midnight &&
    (p.hour !== "00" || p.minute !== "00" || p.second !== "00" || !clock.endsWith(".000000Z"))
  )
    return null;
  return `${p.year}-${p.month}-${p.day}`;
}
function periodSelection(p) {
  try {
    const today = localDate(p.as_of, p.business_timezone);
    return (
      day(p.date_from) &&
      day(p.date_to) &&
      p.date_from >= today &&
      p.date_to >= p.date_from &&
      p.date_to <= addDay(p.date_from, 30) &&
      p.date_to <= addDay(today, 366)
    );
  } catch {
    return false;
  }
}
function originalSemantics(v, key = "") {
  if (Array.isArray(v)) return v.every((item) => originalSemantics(item, key));
  if (!object(v)) return true;
  if (
    Object.hasOwn(v, "value") &&
    Object.hasOwn(v, "absent_reason") &&
    (v.value === null) !== (v.absent_reason !== null)
  )
    return false;
  if (v.start_at !== undefined && v.end_at !== undefined && v.start_at >= v.end_at) return false;
  for (const [name, value] of Object.entries(v))
    if (
      (name === "basis_note" && !surgeryBasis(value)) ||
      (name.endsWith("_basis_note") && value !== null && !surgeryBasis(value)) ||
      (name.endsWith("_at") && value !== null && !surgeryClock(value)) ||
      !originalSemantics(value, name)
    )
      return false;
  return true;
}
const reference = (m) =>
  pick(m, ["source_record_id", "expected_content_hash", "expected_governance_hash"]);
export function surgeryScenarioRequestValid(name, value, collection = null) {
  try {
    if (
      !surgeryScenarioSchemaMatches(name, value) ||
      bytes(value) > 8388608 ||
      !periodSelection(value.period) ||
      !originalSemantics(value)
    )
      return false;
    if (name === "CaptureRequest")
      return same(value.application_ids, [...new Set(value.application_ids)].sort());
    if (
      name !== "ScenarioCreate" ||
      !unique(value.cases.map((c) => c.application_id)) ||
      !unique(value.resources.map((r) => r.resource_id)) ||
      !unique(value.members.map((m) => m.source_record_id)) ||
      !same(
        value.person_partition.resource_ids,
        [...new Set(value.person_partition.resource_ids)].sort()
      )
    )
      return false;
    const members = new Map(value.members.map((m) => [m.source_record_id, m])),
      resources = new Set(value.resources.map((r) => r.resource_id));
    let starts = 0;
    for (const c of value.cases) {
      if (
        !same(
          c.starts.map((s) => s.start_at),
          [...new Set(c.starts.map((s) => s.start_at))].sort()
        ) ||
        c.starts.some((s) => !surgeryClock(s.start_at) || s.start_at < value.period.as_of)
      )
        return false;
      starts += c.starts.length;
      const demands = [c.room, ...c.roles, ...c.equipment];
      if (!unique(demands.map((d) => d.slot_id)) || demands.some((d) => d.slot_id === "patient"))
        return false;
      for (const d of demands) {
        if (
          !unique(
            d.choices.map((x) => x.resource_id + "\0" + (x.duty_source?.source_record_id || ""))
          )
        )
          return false;
        for (const choice of d.choices) {
          if (!resources.has(choice.resource_id)) return false;
          const person = c.roles.includes(d);
          if (person ? choice.duty_binding_status === null : choice.duty_binding_status !== null)
            return false;
          if (
            (choice.duty_binding_status === null &&
              (choice.duty_source !== null || choice.duty_basis_note !== null)) ||
            (choice.duty_binding_status === "verified" &&
              (choice.duty_source === null || choice.duty_basis_note === null)) ||
            (choice.duty_binding_status === "unknown" &&
              (choice.duty_source !== null || choice.duty_basis_note === null))
          )
            return false;
        }
      }
      for (const [ref, kind] of [
        [c.requirements, "case_requirements"],
        [c.duration_estimate, "case_duration_estimate"],
        ...c.roles.flatMap((d) =>
          d.choices
            .filter((x) => x.duty_source !== null)
            .map((x) => [x.duty_source, "resource_availability_busy"])
        ),
      ]) {
        const m = members.get(ref.source_record_id);
        if (!m || m.source_kind !== kind || m.selection !== "confirmed" || !same(reference(m), ref))
          return false;
      }
    }
    if (starts > 8192 || value.person_partition.resource_ids.some((id) => !resources.has(id)))
      return false;
    if (collection) {
      if (
        !same(
          value.cases.map((c) => c.application_id).sort(),
          collection.request.application_ids
        ) ||
        value.expected_capture_digest !== collection.collection_digest ||
        !same(
          value.resources.map((r) => r.resource_id).sort(),
          collection.resources.map((r) => r.resource_id)
        ) ||
        !same(
          value.members.map((m) => m.source_record_id).sort(),
          collection.member_manifest.map((m) => m.source_record_id)
        )
      )
        return false;
      for (const r of collection.resources) {
        const d = value.resources.find((d) => d.resource_id === r.resource_id);
        if (
          d.expected_resource_hash !== r.content_hash ||
          d.expected_membership_id !== r.membership.membership_id ||
          d.expected_membership_hash !== r.membership.content_hash ||
          d.expected_membership_governance_hash !== r.membership.governance_hash
        )
          return false;
      }
      for (const m of value.members) {
        const original = collection.member_manifest.find(
          (r) => r.source_record_id === m.source_record_id
        );
        if (
          m.source_kind !== original.source_kind ||
          m.expected_content_hash !== original.content_hash ||
          m.expected_governance_hash !== original.governance_hash ||
          (m.selection === "confirmed" && !original.eligible_for_new_use)
        )
          return false;
      }
      if (
        !same(
          value.person_partition.resource_ids,
          collection.resources.filter((r) => r.resource_kind === "person").map((r) => r.resource_id)
        )
      )
        return false;
    }
    return true;
  } catch {
    return false;
  }
}
function periodValid(period, input) {
  try {
    return (
      keys(period, ["business_timezone", "date_from", "date_to", "days"]) &&
      same(
        pick(period, ["business_timezone", "date_from", "date_to"]),
        pick(input, ["business_timezone", "date_from", "date_to"])
      ) &&
      Array.isArray(period.days) &&
      period.days.length >= 1 &&
      period.days.length <= 31 &&
      period.days.at(-1).business_date === input.date_to &&
      period.days.every(
        (d, i) =>
          keys(d, ["business_date", "start_at", "end_at"]) &&
          d.business_date === addDay(input.date_from, i) &&
          d.start_at < d.end_at &&
          localDate(d.start_at, input.business_timezone, true) === d.business_date &&
          localDate(d.end_at, input.business_timezone, true) === addDay(d.business_date, 1)
      )
    );
  } catch {
    return false;
  }
}
export async function verifySurgeryCollection(c, expected = null) {
  try {
    if (
      !keys(c, fields.collection) ||
      c.schema_version !== "surgery_capture_v1" ||
      bytes(c) > 8388608 ||
      !surgeryScenarioRequestValid("CaptureRequest", c.request) ||
      (expected !== null && !same(c.request, expected)) ||
      !periodValid(c.period, c.request.period) ||
      c.as_of !== c.request.period.as_of ||
      !surgeryClock(c.captured_at) ||
      c.captured_at < c.as_of ||
      !keys(c.pool, ["pool_id", "department_id", "content_hash", "governance_hash"]) ||
      c.pool.pool_id !== c.request.pool_id ||
      !surgeryPositive(c.pool.department_id) ||
      !supportHash(c.pool.content_hash) ||
      !supportHash(c.pool.governance_hash) ||
      !Array.isArray(c.cases) ||
      !same(
        c.cases.map((r) => r.application_id),
        c.request.application_ids
      ) ||
      c.cases.some(
        (r) =>
          !surgeryScenarioSchemaMatches("CaseMetadata", r) ||
          r.department_id !== c.pool.department_id
      ) ||
      !Array.isArray(c.registry_manifest) ||
      !Array.isArray(c.resources) ||
      !Array.isArray(c.source_records) ||
      !Array.isArray(c.member_manifest) ||
      !Array.isArray(c.known_gaps) ||
      c.known_gaps.some(
        (g) =>
          !keys(g, ["code", "commitment"]) ||
          typeof g.code !== "string" ||
          !supportHash(g.commitment)
      )
    )
      return false;
    const registryMap = new Map(),
      order = [],
      clocks = [];
    for (const m of c.registry_manifest) {
      if (
        !surgeryScenarioSchemaMatches("RegistryMetadata", m) ||
        (m.registry_kind === "person_account"
          ? !supportHash(m.identity_state_hash)
          : Object.hasOwn(m, "identity_state_hash"))
      )
        return false;
      const key = m.registry_kind + "\0" + m.registry_record_id;
      if (registryMap.has(key)) return false;
      registryMap.set(key, m);
      order.push(key);
      for (const name of ["recorded_at", "reviewed_at", "revoked_at"])
        if (m[name] !== null) {
          if (!surgeryClock(m[name]) || m[name] > c.as_of) return false;
          clocks.push(m[name]);
        }
    }
    if (!same(order, [...order].sort())) return false;
    const pool = registryMap.get("pool\0" + c.request.pool_id);
    if (
      !pool ||
      pool.content_hash !== c.pool.content_hash ||
      pool.governance_hash !== c.pool.governance_hash ||
      !pool.eligible_for_new_use ||
      pool.status !== "published" ||
      pool.exclusion_reasons.length
    )
      return false;
    if (
      !same(
        c.resources.map((r) => r.resource_id),
        [...new Set(c.resources.map((r) => r.resource_id))].sort()
      )
    )
      return false;
    for (const r of c.resources) {
      const original = r.original,
        m = r.membership,
        res = registryMap.get("resource\0" + r.resource_id),
        member = registryMap.get("pool_membership\0" + m.membership_id);
      if (
        !keys(r, [
          "resource_id",
          "resource_kind",
          "content_hash",
          "original",
          "membership",
          "physical_condition",
        ]) ||
        !keys(m, ["membership_id", "content_hash", "governance_hash", "original"]) ||
        !res ||
        !member ||
        !res.eligible_for_new_use ||
        !member.eligible_for_new_use ||
        member.status !== "published" ||
        res.exclusion_reasons.length ||
        member.exclusion_reasons.length ||
        res.content_hash !== r.content_hash ||
        member.content_hash !== m.content_hash ||
        member.governance_hash !== m.governance_hash ||
        (await supportDigest(original)) !== r.content_hash ||
        (await supportDigest(m.original)) !== m.content_hash ||
        original.resource_id !== r.resource_id ||
        original.resource_kind !== r.resource_kind ||
        m.original.membership_id !== m.membership_id ||
        m.original.resource_id !== r.resource_id ||
        m.original.pool_id !== c.request.pool_id ||
        m.original.parent_binding.resource.content_hash !== r.content_hash ||
        !same(m.original.parent_binding.pool, c.pool) ||
        !surgeryRequestValid("RegistryCreate", { payload: m.original.payload }) ||
        !surgerySchemaMatches("RegistryParentBinding", m.original.parent_binding)
      )
        return false;
      if (
        !(await verifySurgeryRegistry(
          {
            ...original,
            content_hash: r.content_hash,
            governance: null,
            governance_hash: null,
            eligible_for_new_use: true,
            exclusion_reasons: [],
            audit_only: true,
            can_review: false,
            can_revoke: false,
          },
          "resource"
        ))
      )
        return false;
    }
    const meta = c.source_records.map((r) => r.metadata);
    if (
      !same(meta, c.member_manifest) ||
      !same(
        meta.map((m) => m.source_record_id),
        [...new Set(meta.map((m) => m.source_record_id))].sort()
      )
    )
      return false;
    for (const record of c.source_records) {
      const m = record.metadata;
      if (
        !keys(record, ["representation", "metadata", "original", "governance", "capsule"]) ||
        !surgeryScenarioSchemaMatches("SourceMetadata", m) ||
        m.source_id !== `surgery_fact:${m.source_record_id}:${m.content_hash.slice(0, 12)}` ||
        m.eligible_for_new_use !== (m.exclusion_reasons.length === 0) ||
        (m.status !== "published") !== m.exclusion_reasons.includes("source_not_published")
      )
        return false;
      for (const name of ["recorded_at", "reviewed_at", "revoked_at"])
        if (m[name] !== null) {
          if (!surgeryClock(m[name]) || m[name] > c.as_of) return false;
          clocks.push(m[name]);
        }
      if (record.representation === "authorized_case_original") {
        if (
          record.capsule !== null ||
          m.resource_id !== null ||
          !c.request.application_ids.includes(m.application_id)
        )
          return false;
        if (record.original === null) {
          if (m.eligible_for_new_use || record.governance !== null) return false;
        } else {
          const original = record.original,
            actual = c.cases.find((c) => c.application_id === m.application_id);
          if (
            !(await verifySurgerySource(original)) ||
            !same(pick(original, Object.keys(m)), m) ||
            !same(pick(original, gov), record.governance) ||
            (await supportDigest(record.governance)) !== m.governance_hash ||
            !actual ||
            Object.entries(original.parent_binding.case).some(([k, v]) => !same(actual[k], v))
          )
            return false;
        }
      } else if (record.representation === "safe_resource_original") {
        const cap = record.capsule;
        if (
          record.original !== null ||
          record.governance !== null ||
          m.application_id !== null ||
          !c.resources.some((r) => r.resource_id === m.resource_id) ||
          !(await verifySurgerySafeResourceOriginal(cap)) ||
          !same(
            pick(cap, [
              "source_record_id",
              "source_kind",
              "resource_id",
              "status",
              "revision",
              "recorded_at",
              "reviewed_at",
              "eligible_for_new_use",
              "exclusion_reasons",
            ]),
            pick(m, [
              "source_record_id",
              "source_kind",
              "resource_id",
              "status",
              "revision",
              "recorded_at",
              "reviewed_at",
              "eligible_for_new_use",
              "exclusion_reasons",
            ])
          ) ||
          cap.source_content_hash !== m.content_hash ||
          cap.source_governance_hash !== m.governance_hash
        )
          return false;
      } else return false;
    }
    const digests = {
      case_collection_digest: await supportDigest(c.cases),
      resource_collection_digest: await supportDigest({
        resources: c.resources,
        registry_manifest: c.registry_manifest,
      }),
      busy_collection_digest: await supportDigest({
        gaps: c.known_gaps,
        sources: c.source_records.filter(
          (r) => r.metadata.source_kind === "resource_availability_busy"
        ),
      }),
      fact_collection_digest: await supportDigest(c.source_records),
      private_manifest_digest: await supportDigest(meta),
    };
    return (
      clocks.length > 0 &&
      c.max_available_at === [...clocks].sort().at(-1) &&
      fields.digests.every((k) => digests[k] === c[k]) &&
      (await supportDigest(
        Object.fromEntries(
          Object.entries(c).filter(([k]) => !["captured_at", "collection_digest"].includes(k))
        )
      )) === c.collection_digest
    );
  } catch {
    return false;
  }
}
export async function verifySurgerySnapshot(s) {
  try {
    if (
      !surgeryScenarioSchemaMatches("PrivateSnapshot", s) ||
      bytes(s) > 8388608 ||
      !surgeryScenarioRequestValid("ScenarioCreate", s.request, s.collection) ||
      !(await verifySurgeryCollection(s.collection, {
        pool_id: s.pool_id,
        period: s.request.period,
        application_ids: s.request.cases.map((c) => c.application_id).sort(),
      })) ||
      s.pool_id !== s.request.pool_id ||
      s.department_id !== s.collection.pool.department_id ||
      s.as_of !== s.collection.as_of ||
      s.captured_at !== s.collection.captured_at ||
      s.collection_digest !== s.collection.collection_digest ||
      s.request.expected_capture_digest !== s.collection_digest
    )
      return false;
    const p = s.rule_profile;
    return (
      keys(p, [
        "schema_version",
        "profile_token",
        "rule_id",
        "rule_version",
        "recipe",
        "recipe_hash",
        "input_policy",
        "input_policy_hash",
      ]) &&
      p.schema_version === "surgery_rule_profile_v1" &&
      supportId(p.profile_token) &&
      p.rule_id === "surgery_declared_stage_resources_v1" &&
      p.rule_version === "1" &&
      (await supportDigest(p.recipe)) === p.recipe_hash &&
      (await supportDigest(p.input_policy)) === p.input_policy_hash &&
      same(p.recipe.input_policy, p.input_policy)
    );
  } catch {
    return false;
  }
}
function stateValid(row, redacted = false) {
  if (
    !["draft", "published", "rejected", "revoked"].includes(row.status) ||
    !Number.isSafeInteger(row.revision)
  )
    return false;
  const reviewed = row.reviewed_at !== null;
  if (
    reviewed
      ? !surgeryClock(row.reviewed_at) ||
        row.reviewed_at < row.created_at ||
        !surgeryPositive(row.reviewed_by)
      : row.reviewed_by !== null
  )
    return false;
  if (
    row.status === "draft"
      ? row.revision !== 1 || reviewed
      : ["published", "rejected"].includes(row.status)
        ? row.revision !== 2 || !reviewed
        : row.revision !== (reviewed ? 3 : 2) ||
          !surgeryClock(row.revoked_at) ||
          !surgeryPositive(row.revoked_by) ||
          row.revoked_at < (row.reviewed_at || row.created_at)
  )
    return false;
  if (row.status !== "revoked" && (row.revoked_by !== null || row.revoked_at !== null))
    return false;
  if (redacted) return row.review_basis_note === null && row.revoke_reason === null;
  return (
    (reviewed ? surgeryBasis(row.review_basis_note) : row.review_basis_note === "") &&
    (row.status === "revoked"
      ? surgeryRequestValid("SourceRevoke", {
          expected_revision: row.revision - 1,
          expected_content_hash: row.content_hash,
          basis_note: row.revoke_reason,
        })
      : row.revoke_reason === "")
  );
}
function identityValid(row, { poolId = null, departmentId = null } = {}) {
  return (
    row &&
    row.schema_version === "surgery_scenario_private_v1" &&
    supportId(row.scenario_id) &&
    supportId(row.pool_id) &&
    surgeryPositive(row.department_id) &&
    surgeryPositive(row.created_by) &&
    (poolId === null || row.pool_id === poolId) &&
    (departmentId === null || row.department_id === departmentId) &&
    surgeryClock(row.as_of) &&
    surgeryClock(row.created_at) &&
    row.as_of <= row.created_at &&
    ["content_hash", "collection_digest", "governance_hash"].every((k) => supportHash(row[k])) &&
    (row.projection_hash === null || supportHash(row.projection_hash)) &&
    row.source_id === `surgery_scenario:${row.scenario_id}:${row.content_hash.slice(0, 12)}`
  );
}
export function surgeryScenarioMetadataValid(row, expected = {}) {
  try {
    const names = [
      ...immutable,
      ...gov.filter((k) => !["review_basis_note", "revoke_reason"].includes(k)),
      "governance_hash",
      "detail_required",
      "candidate_only",
      "automatic_booking",
    ];
    return (
      keys(row, names) &&
      identityValid(row, expected) &&
      row.detail_required === true &&
      row.candidate_only === true &&
      row.automatic_booking === false &&
      stateValid({ ...row, review_basis_note: null, revoke_reason: null }, true)
    );
  } catch {
    return false;
  }
}
async function fullScenario(row) {
  if (
    !stateValid(row) ||
    !(await verifySurgerySnapshot(row.snapshot)) ||
    (await supportDigest(row.snapshot)) !== row.content_hash ||
    !same(
      pick(row, [
        "scenario_id",
        "pool_id",
        "department_id",
        "schema_version",
        "as_of",
        "created_by",
        "collection_digest",
      ]),
      pick(row.snapshot, [
        "scenario_id",
        "pool_id",
        "department_id",
        "schema_version",
        "as_of",
        "created_by",
        "collection_digest",
      ])
    ) ||
    row.created_at !== row.snapshot.captured_at ||
    (await supportDigest(pick(row, gov))) !== row.governance_hash
  )
    return false;
  const published = row.status === "published" || (row.status === "revoked" && row.revision === 3);
  const publication = {
      ...pick(row, gov),
      status: "published",
      revision: 2,
      revoked_by: null,
      revoked_at: null,
      revoke_reason: "",
    },
    projected = await projectSurgerySnapshot(
      row.snapshot,
      published ? await supportDigest(publication) : "0".repeat(64)
    );
  if (!same(row.local_resolution, projected.local_resolution)) return false;
  if (published)
    return (
      row.public_source !== null &&
      surgeryScenarioSchemaMatches("SurgerySource", row.public_source) &&
      same(row.public_source, projected.source) &&
      (await supportDigest(row.public_source)) === row.projection_hash &&
      (!Object.hasOwn(row, "projection_issues") || same(row.projection_issues, projected.issues))
    );
  return (
    row.public_source === null &&
    row.projection_hash === null &&
    (!Object.hasOwn(row, "projection_issues") || same(row.projection_issues, projected.issues))
  );
}
export async function verifySurgeryScenario(
  row,
  { poolId = null, departmentId = null, auditOnly = null } = {}
) {
  try {
    const names = [
      ...immutable,
      ...gov,
      "governance_hash",
      "snapshot",
      "public_source",
      "local_resolution",
      "projection_issues",
      "source_current",
      "eligible",
      "exclusion_reasons",
      "can_review",
      "can_revoke",
      "audit_only",
      "candidate_only",
      "automatic_booking",
    ];
    if (
      !keys(row, names) ||
      !identityValid(row, { poolId, departmentId }) ||
      (auditOnly !== null && row.audit_only !== auditOnly) ||
      [row.source_current, row.eligible, row.can_review, row.can_revoke, row.audit_only].some(
        (v) => typeof v !== "boolean"
      ) ||
      row.candidate_only !== true ||
      row.automatic_booking !== false ||
      !Array.isArray(row.exclusion_reasons) ||
      !unique(row.exclusion_reasons) ||
      row.exclusion_reasons.some(
        (x) =>
          ![
            "original_collection_changed",
            "scenario_draft",
            "scenario_rejected",
            "scenario_revoked",
            "scenario_period_or_algorithm_changed",
          ].includes(x)
      ) ||
      row.eligible !== (row.exclusion_reasons.length === 0) ||
      !row.source_current !== row.exclusion_reasons.includes("original_collection_changed") ||
      (row.status !== "published") !== row.exclusion_reasons.includes("scenario_" + row.status) ||
      !Array.isArray(row.projection_issues) ||
      (row.can_review && (row.status !== "draft" || !row.source_current)) ||
      (row.can_revoke && !["draft", "published"].includes(row.status))
    )
      return false;
    const visible =
      row.audit_only ||
      row.exclusion_reasons.length === 0 ||
      same(row.exclusion_reasons, ["scenario_draft"]);
    if (!visible)
      return (
        stateValid(row, true) &&
        row.snapshot === null &&
        row.public_source === null &&
        row.local_resolution === null &&
        row.projection_issues.length === 0
      );
    return (
      (await fullScenario(row)) &&
      (!row.eligible ||
        (row.public_source.rule_binding.recipe_hash === fixed.recipe_digest &&
          row.public_source.rule_binding.input_policy_hash === fixed.input_policy_digest))
    );
  } catch {
    return false;
  }
}
export function surgeryBinding(row) {
  const s = row.public_source;
  return {
    schema_version: "surgery_context_binding_v1",
    scenario_id: s.scenario_id,
    pool_id: row.pool_id,
    department_id: row.department_id,
    revision: 2,
    source_id: s.source_id,
    content_hash: s.content_hash,
    governance_hash: s.governance_hash,
    projection_hash: row.projection_hash,
    scope_token: s.scope_token,
    original_scope_hash: s.original_scope_hash,
    ...s.collection,
    ...s.rule_binding,
  };
}
export async function verifySurgeryContext(
  packet,
  { poolId = null, departmentId = null, references = null } = {}
) {
  try {
    const row = packet?.surgery_scenario,
      source = packet?.surgery_source,
      binding = packet?.surgery_binding;
    if (
      !row ||
      !surgeryScenarioSchemaMatches("SurgeryContextBinding", binding) ||
      !keys(row, [
        ...immutable,
        ...gov,
        "governance_hash",
        "snapshot",
        "public_source",
        "local_resolution",
        "frozen_task_view",
        "can_record",
        "can_review",
        "can_revoke",
        "automatic_booking",
      ]) ||
      !identityValid(row, { poolId, departmentId }) ||
      row.frozen_task_view !== true ||
      [row.can_record, row.can_review, row.can_revoke, row.automatic_booking].some(
        (v) => v !== false
      ) ||
      !["published", "revoked"].includes(row.status) ||
      row.revision !== (row.status === "published" ? 2 : 3) ||
      !(await fullScenario(row)) ||
      !same(source, row.public_source) ||
      !same(binding, surgeryBinding(row)) ||
      (references !== null &&
        (!surgeryReferencesValid(references) || references.surgery_scenario_id !== row.scenario_id))
    )
      return false;
    const basic = ["surgery_source", "surgery_scenario", "surgery_binding"],
      context = [
        "scope",
        "source_domain",
        "department_ids",
        "pool_ids",
        "selected_sources",
        "scope_note",
        "missing_data",
        "truncated_sources",
        "snapshot_time",
        ...basic,
      ];
    if (keys(packet, basic)) return true;
    return (
      keys(packet, context) &&
      packet.scope === "department" &&
      packet.source_domain === "surgery_declared_stage_resources" &&
      same(packet.department_ids, [row.department_id]) &&
      same(packet.pool_ids, [row.pool_id]) &&
      same(packet.selected_sources, { surgery_scenario_id: row.scenario_id }) &&
      Array.isArray(packet.truncated_sources) &&
      packet.truncated_sources.length === 0 &&
      surgeryClock(packet.snapshot_time) &&
      typeof packet.scope_note === "string" &&
      Array.isArray(packet.missing_data) &&
      packet.missing_data.every((v) => typeof v === "string")
    );
  } catch {
    return false;
  }
}
export async function verifySurgeryAnalysis(source, value) {
  try {
    if (
      !surgeryScenarioSchemaMatches("SurgeryAnalysis", value) ||
      bytes(value) > 8388608 ||
      value.objective_mode !== source.objective_mode ||
      !same(value.source_binding, {
        ...pick(source, ["scenario_id", "source_id", "content_hash", "governance_hash"]),
        projection_hash: await supportDigest(source),
        collection_digest: source.collection.collection_digest,
      }) ||
      value.local_runtime.recipe_digest !== source.rule_binding.recipe_hash ||
      value.local_runtime.input_policy_digest !== source.rule_binding.input_policy_hash
    )
      return false;
    const runtime = value.local_runtime,
      descriptor = pick(
        runtime,
        fixed.runtime_fields.filter((k) => !["runtime_digest", "model_version"].includes(k))
      );
    if (
      (await supportDigest(descriptor)) !== runtime.runtime_digest ||
      runtime.model_version !== `surgery:${runtime.runtime_digest}` ||
      !same(runtime.core_sha256, fixed.core_sha256)
    )
      return false;
    const cases = new Map(source.cases.map((c) => [c.case_id, c])),
      resources = new Map(source.resources.map((r) => [r.resource_id, r])),
      facts = new Set(source.manifest.map((m) => m.fact_id)),
      duties = new Map(source.duties.map((d) => [d.duty_id, d]));
    if (
      value.definite_search.graph !== "definite" ||
      value.optimistic_search.graph !== "optimistic"
    )
      return false;
    for (const proof of [value.definite_search, value.optimistic_search])
      if (
        proof.expanded_nodes > proof.work_limits.node_limit ||
        proof.primitive_operations > proof.work_limits.operation_limit ||
        proof.frontier_nodes > proof.work_limits.frontier_limit
      )
        return false;
    const solution = value.solution;
    if (solution) {
      if (
        solution.scheduled_count !== solution.assignments.length ||
        !unique(solution.assignments.map((a) => a.case_id)) ||
        !unique(solution.deferred_case_ids) ||
        solution.deferred_case_ids.some((id) => !cases.has(id) || cases.get(id).required) ||
        !same(
          [...solution.assignments.map((a) => a.case_id), ...solution.deferred_case_ids].sort(),
          [...cases.keys()].sort()
        ) ||
        solution.optional_scheduled_count !==
          solution.assignments.filter((a) => !cases.get(a.case_id)?.required).length
      )
        return false;
      for (const a of solution.assignments) {
        const c = cases.get(a.case_id);
        if (
          !c ||
          !c.starts.some((s) => s.start_at === a.start_at) ||
          !c.room.choices.some((x) => x.resource_id === a.room_id) ||
          resources.get(a.room_id)?.kind !== "room" ||
          !same(a.roles.map((r) => r.slot_id).sort(), c.roles.map((r) => r.slot_id).sort()) ||
          !same(a.equipment.map((r) => r.slot_id).sort(), c.equipment.map((r) => r.slot_id).sort())
        )
          return false;
        for (const r of a.roles) {
          const d = c.roles.find((d) => d.slot_id === r.slot_id);
          if (
            resources.get(r.person_id)?.kind !== "person" ||
            !d.choices.some(
              (x) =>
                x.resource_id === r.person_id && (x.duty_binding?.duty_id ?? null) === r.duty_id
            ) ||
            (r.duty_id !== null && duties.get(r.duty_id)?.person_id !== r.person_id)
          )
            return false;
        }
        for (const e of a.equipment)
          if (
            resources.get(e.equipment_id)?.kind !== "equipment" ||
            !c.equipment
              .find((d) => d.slot_id === e.slot_id)
              .choices.some((x) => x.resource_id === e.equipment_id)
          )
            return false;
      }
      for (const o of solution.occupancies)
        if (
          !cases.has(o.case_id) ||
          !surgeryClock(o.start_at) ||
          !surgeryClock(o.end_at) ||
          o.start_at >= o.end_at ||
          (o.resource_id !== null && !resources.has(o.resource_id)) ||
          o.ref_ids.some((id) => !facts.has(id))
        )
          return false;
      const { candidate_digest, ...body } = solution;
      if ((await supportDigest(body)) !== candidate_digest) return false;
      if (
        solution.status === "feasible_under_declared_scope" &&
        (solution.violations.length || solution.unknowns.some((w) => w.code !== "cost_unknown"))
      )
        return false;
    }
    for (const w of [
      ...value.input_issues,
      ...(solution?.violations || []),
      ...(solution?.unknowns || []),
    ])
      if (
        w.case_ids.some((id) => !cases.has(id)) ||
        w.resource_ids.some((id) => !resources.has(id)) ||
        w.ref_ids.some((id) => !facts.has(id))
      )
        return false;
    if (value.feasible_incumbent_objective !== null) {
      if (
        !solution ||
        solution.status !== "feasible_under_declared_scope" ||
        value.feasible_incumbent_objective.penalty_points !== solution.exact_penalty_points ||
        value.feasible_incumbent_objective.optional_scheduled_count !==
          (source.objective_mode === "all_required_then_min_declared_cost"
            ? null
            : solution.optional_scheduled_count)
      )
        return false;
    }
    if (
      (value.best_feasible_optional_count !== null &&
        (value.best_feasible_optional_count > source.cases.filter((c) => !c.required).length ||
          (solution?.status === "feasible_under_declared_scope" &&
            value.best_feasible_optional_count < solution.optional_scheduled_count))) ||
      (solution?.status === "feasible_under_declared_scope" &&
        value.best_feasible_optional_count === null)
    )
      return false;
    const period = [source.period.days[0].start_at, source.period.days.at(-1).end_at],
      closed =
        source.problem_coverage.finite_domains_status === "attested_complete" &&
        ["cases", "resources"].every((k) => {
          const c = source.problem_coverage[k];
          return (
            c.status === "attested_complete" && c.start_at <= period[0] && c.end_at >= period[1]
          );
        }) &&
        source.cases.every((c) =>
          [
            c.start_domain_status,
            c.room.domain_status,
            ...c.roles.map((r) => r.domain_status),
            ...c.equipment.map((r) => r.domain_status),
          ].every((v) => v === "attested_complete")
        );
    if (
      (value.scope_status === "closed_declared_problem" && !closed) ||
      (value.solve_status === "input_unknown" &&
        value.scope_status !== "incomplete_declared_problem") ||
      (value.scope_status === "incomplete_declared_problem" &&
        value.solve_status !== "input_unknown")
    )
      return false;
    const exact = value.feasible_incumbent_objective,
      bound = value.optimistic_objective_bound;
    let primaryGap = null,
      penaltyGap = null;
    if (source.objective_mode === "all_required_then_min_declared_cost") {
      if ([exact, bound].some((v) => v && v.optional_scheduled_count !== null)) return false;
      if (exact && bound) {
        const gap = BigInt(exact.penalty_points) - BigInt(bound.penalty_points);
        if (gap < 0n) return false;
        penaltyGap = String(gap);
      }
    } else {
      if ([exact, bound].some((v) => v && v.optional_scheduled_count === null)) return false;
      if (bound && value.best_feasible_optional_count !== null) {
        primaryGap = bound.optional_scheduled_count - value.best_feasible_optional_count;
        if (primaryGap < 0) return false;
      }
      if (
        exact &&
        bound &&
        primaryGap === 0 &&
        exact.optional_scheduled_count === bound.optional_scheduled_count
      ) {
        const gap = BigInt(exact.penalty_points) - BigInt(bound.penalty_points);
        if (gap < 0n) return false;
        penaltyGap = String(gap);
      }
    }
    if (
      value.optional_count_gap !== primaryGap ||
      value.penalty_gap_when_count_bound_closed !== penaltyGap
    )
      return false;
    if (
      value.solve_status === "optimal_proven" &&
      (value.scope_status !== "closed_declared_problem" ||
        !solution ||
        solution.status !== "feasible_under_declared_scope" ||
        !same(value.feasible_incumbent_objective, value.optimistic_objective_bound))
    )
      return false;
    if (
      value.solve_status === "infeasible_proven" &&
      (solution !== null ||
        value.scope_status !== "closed_declared_problem" ||
        value.optimistic_search.termination !== "exhausted")
    )
      return false;
    return true;
  } catch {
    return false;
  }
}
export async function verifySurgeryRun(run, expected = {}) {
  try {
    if (
      run?.feature_key !== "surgery_scheduling" ||
      !supportId(run.run_id) ||
      !["queued", "running", "succeeded", "failed", "cancelled"].includes(run.status) ||
      run.patient_id !== null ||
      run.encounter_ref !== null ||
      !object(run.result) ||
      [
        "bed_findings",
        "roster_findings",
        "sofa_findings",
        "sofa_change_findings",
        "qsofa_findings",
        "support_findings",
      ].some((k) => run[k] !== undefined && run[k] !== null) ||
      Object.keys(run.result).some((k) => k.endsWith("_analysis") && k !== "surgery_analysis")
    )
      return false;
    const packet = run.surgery_findings || run.frozen_request?.payload?.context;
    if (!(await verifySurgeryContext(packet, expected))) return false;
    if (run.status === "succeeded") {
      if (
        !run.result.surgery_analysis ||
        !(await verifySurgeryAnalysis(packet.surgery_source, run.result.surgery_analysis))
      )
        return false;
    } else if (Object.keys(run.result).length !== 0) return false;
    const department = packet.surgery_binding.department_id;
    if (
      run.context_metadata &&
      (!same(run.context_metadata.department_ids, [department]) ||
        run.context_metadata.context_digest !== run.context_digest)
    )
      return false;
    if (
      run.operational_findings &&
      Object.keys(run.operational_findings).length &&
      (!same(run.operational_findings.department_ids, [department]) ||
        run.operational_findings.scope !== "department" ||
        run.operational_findings.source_domain !== "surgery_declared_stage_resources")
    )
      return false;
    if (run.frozen_request) {
      const f = run.frozen_request.payload;
      if (
        !f ||
        (run.snapshot_complete !== undefined && run.snapshot_complete !== true) ||
        !(await verifySurgeryContext(f.context, expected)) ||
        !same(f.context.surgery_binding, packet.surgery_binding) ||
        !object(f.input) ||
        Object.keys(f.input).some((k) => !["surgery_scenario_id", "question"].includes(k)) ||
        f.input.surgery_scenario_id !== packet.surgery_binding.scenario_id ||
        (Object.hasOwn(f.input, "question") &&
          (typeof f.input.question !== "string" || Array.from(f.input.question).length > 12000))
      )
        return false;
    }
    return true;
  } catch {
    return false;
  }
}
export async function resolveSurgeryEvidence(evidence, packet, expected = {}) {
  try {
    if (
      !(await verifySurgeryContext(packet, expected)) ||
      evidence?.source_id !== packet.surgery_binding.source_id ||
      evidence.kind !== "operational_record" ||
      typeof evidence.content !== "string"
    )
      return null;
    const parsed = JSON.parse(evidence.content);
    if (
      !keys(parsed, ["surgery_binding"]) ||
      !same(parsed.surgery_binding, packet.surgery_binding) ||
      evidence.content !== supportCanonical(parsed)
    )
      return null;
    return {
      ...evidence,
      content: JSON.stringify(
        { surgery_binding: packet.surgery_binding, surgery_scenario: packet.surgery_scenario },
        null,
        2
      ),
    };
  } catch {
    return null;
  }
}
