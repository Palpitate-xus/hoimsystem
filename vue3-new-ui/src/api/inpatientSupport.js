import request from "@/utils/request";
import { observationTime } from "@/api/inpatientObservations";
export const supportKinds = Object.freeze({
  map: { label: "原始平均动脉压MAP", schema: "inpatient_map_v1", prefix: "map_observation" },
  respiratory_support: {
    label: "呼吸支持核实区间",
    schema: "respiratory_support_v1",
    prefix: "respiratory_support",
  },
  arterial_pair: {
    label: "动脉血气与FiO₂明确配对",
    schema: "arterial_pair_review_v1",
    prefix: "arterial_pair",
  },
  vasoactive: {
    label: "血管活性药连续给入区间",
    schema: "vasoactive_interval_v1",
    prefix: "vasoactive_interval",
  },
  infection_episode: {
    label: "医生感染episode核实",
    schema: "infection_episode_v1",
    prefix: "infection_episode",
  },
});
const read = (url, params) => request({ url, method: "get", params, retry: 0 });
const write = (url, data) =>
  request({
    url,
    method: "post",
    data: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
const kindPath = (kind) => {
  if (!Object.hasOwn(supportKinds, kind)) throw new Error("原资料类型不在固定契约中");
  return kind;
};
const segment = (id) => {
  if (!supportId(id)) throw new Error("原标识须为规范UUID");
  return id;
};
export const getSupportOptions = (params) => read("inpatient-support/options", params);
export const getSupportSources = (kind, params) =>
  read(`inpatient-support/${kindPath(kind)}`, params);
export const getSupportSource = (kind, id, params) =>
  read(`inpatient-support/${kindPath(kind)}/${segment(id)}`, params);
export const createSupportSource = (kind, data) =>
  write(`inpatient-support/${kindPath(kind)}`, data);
export const revokeSupportSource = (kind, id, data) =>
  write(`inpatient-support/${kindPath(kind)}/${segment(id)}/revoke`, data);
export const getAdminSupportSources = (kind, params) =>
  read(`ai/admin/support-sources/${kindPath(kind)}`, params);
export const getAdminSupportSource = (kind, id) =>
  read(`ai/admin/support-sources/${kindPath(kind)}/${segment(id)}`);
export const supportId = (value) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
export const supportHash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export const supportCanonical = (value) => JSON.stringify(ordered(value));
function ordered(value) {
  return Array.isArray(value)
    ? value.map(ordered)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, ordered(value[key])])
        )
      : value;
}
export async function supportDigest(value) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(supportCanonical(value)))
    ),
    (byte) => byte.toString(16).padStart(2, "0")
  ).join("");
}
export function supportUtc(value) {
  const us = observationTime(value).microseconds;
  let fraction = us % 1000000n;
  if (fraction < 0n) fraction += 1000000n;
  const stamp = new Date(Number((us - fraction) / 1000n)).toISOString().replace(/\.\d{3}Z$/, "");
  if (!/^[1-9]\d{3}-/.test(stamp)) throw new Error("原UTC时间须为1000至9999年");
  return `${stamp}.${String(fraction).padStart(6, "0")}Z`;
}
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const keys = (value, names) =>
  object(value) && Object.keys(value).sort().join(",") === names.split(",").sort().join(",");
const text = (value, min = 0, max = 1000) =>
  typeof value === "string" && value.length <= max && value.trim().length >= min;
const positive = (value) => Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
const clock = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value) &&
  supportUtc(value) === value;
const micros = (value) => observationTime(value).microseconds;
export const supportQuantityValid = (value, units) =>
  keys(value, "value,unit,absent_reason") &&
  units.includes(value.unit) &&
  (value.value === null
    ? ["unknown", "not_performed", "measurement_error"].includes(value.absent_reason)
    : typeof value.value === "string" &&
      /^-?(?:0|[1-9]\d{0,15})(?:\.\d{1,8})?$/.test(value.value) &&
      (!value.value.startsWith("-") || /^-0(?:\.0+)?$/.test(value.value)) &&
      value.absent_reason === null);
const reference = (value, key) =>
  keys(value, `${key},expected_content_hash`) &&
  supportId(value[key]) &&
  supportHash(value.expected_content_hash);
function interval(value) {
  return (
    clock(value.start_at) &&
    clock(value.verified_until_at) &&
    micros(value.start_at) < micros(value.verified_until_at) &&
    (value.ended_at === null ||
      (clock(value.ended_at) && value.ended_at === value.verified_until_at)) &&
    typeof value.continuity_confirmed === "boolean" &&
    (value.continuity_confirmed
      ? text(value.continuity_basis_note, 20)
      : value.continuity_basis_note === null)
  );
}
export function supportPayloadValid(kind, value) {
  try {
    if (!object(value) || !text(value.note)) return false;
    if (kind === "map")
      return (
        keys(value, "observed_at,map,measurement_method,measurement_basis_note,note") &&
        clock(value.observed_at) &&
        supportQuantityValid(value.map, ["mm[Hg]"]) &&
        ["invasive_arterial", "oscillometric_device", "unknown"].includes(
          value.measurement_method
        ) &&
        text(value.measurement_basis_note, 20)
      );
    if (kind === "respiratory_support")
      return (
        keys(
          value,
          "start_at,verified_until_at,ended_at,delivery_mode,continuity_confirmed,continuity_basis_note,device_description,note"
        ) &&
        interval(value) &&
        [
          "none",
          "invasive_mechanical",
          "noninvasive_positive_pressure",
          "high_flow_nasal",
          "low_flow_oxygen",
          "other",
          "unknown",
        ].includes(value.delivery_mode) &&
        (value.device_description === null || text(value.device_description, 1, 200))
      );
    if (kind === "arterial_pair")
      return (
        keys(
          value,
          "pao2,fio2,support,arterial_sample_confirmed,same_sampling_state_confirmed,fio2_applicability_confirmed,review_note,note"
        ) &&
        reference(value.pao2, "lab_source_id") &&
        reference(value.fio2, "observation_id") &&
        reference(value.support, "support_source_id") &&
        [
          "arterial_sample_confirmed",
          "same_sampling_state_confirmed",
          "fio2_applicability_confirmed",
        ].every((key) => typeof value[key] === "boolean") &&
        text(value.review_note, 20)
      );
    if (kind === "vasoactive") {
      if (
        !keys(
          value,
          "start_at,verified_until_at,ended_at,drug_mapping,stream_identity,origin,continuity_confirmed,continuity_basis_note,dose_input,note"
        ) ||
        !interval(value) ||
        !reference(value.drug_mapping, "mapping_id") ||
        !(value.origin === null || reference(value.origin, "administration_id")) ||
        !keys(value.stream_identity, "source_namespace,external_stream_id,identity_basis_note") ||
        !text(value.stream_identity.source_namespace, 2, 120) ||
        !text(value.stream_identity.external_stream_id, 1, 120) ||
        !text(value.stream_identity.identity_basis_note, 20)
      )
        return false;
      const d = value.dose_input,
        shared = "mode,weight_ref,weight_applicability_confirmed,weight_basis_note";
      if (
        !object(d) ||
        !(d.weight_ref === null || reference(d.weight_ref, "observation_id")) ||
        typeof d.weight_applicability_confirmed !== "boolean" ||
        (d.weight_applicability_confirmed
          ? d.weight_ref === null || !text(d.weight_basis_note, 20)
          : d.weight_basis_note !== null)
      )
        return false;
      return d.mode === "weight_normalized"
        ? keys(d, `${shared},rate`) && supportQuantityValid(d.rate, ["ug/kg/min"])
        : d.mode === "absolute"
          ? keys(d, `${shared},rate`) && supportQuantityValid(d.rate, ["ug/min", "mg/h"])
          : d.mode === "pump" &&
            keys(d, `${shared},concentration,pump_rate`) &&
            supportQuantityValid(d.concentration, ["ug/mL", "mg/mL"]) &&
            supportQuantityValid(d.pump_rate, ["mL/h"]);
    }
    if (kind === "infection_episode")
      return (
        keys(
          value,
          "infection_status,clinical_scope_start_at,clinical_scope_end_at,first_suspected_at,onset_at,onset_time_basis,onset_basis_note,infection_basis_note,evidence_refs,note"
        ) &&
        ["suspected", "documented", "not_suspected", "unknown"].includes(value.infection_status) &&
        clock(value.clinical_scope_start_at) &&
        (value.clinical_scope_end_at === null ||
          (clock(value.clinical_scope_end_at) &&
            micros(value.clinical_scope_end_at) > micros(value.clinical_scope_start_at))) &&
        [value.first_suspected_at, value.onset_at].every((t) => t === null || clock(t)) &&
        ["explicit_clinician_verified_utc", "unknown"].includes(value.onset_time_basis) &&
        (value.onset_at === null
          ? value.onset_time_basis === "unknown"
          : value.onset_time_basis === "explicit_clinician_verified_utc") &&
        text(value.onset_basis_note, 20) &&
        text(value.infection_basis_note, 20) &&
        Array.isArray(value.evidence_refs) &&
        value.evidence_refs.length <= 16 &&
        value.evidence_refs.every(
          (r) =>
            keys(r, "kind,source_id,expected_content_hash") &&
            ["lab_source", "diagnosis_review"].includes(r.kind) &&
            supportId(r.source_id) &&
            supportHash(r.expected_content_hash)
        ) &&
        new Set(value.evidence_refs.map((r) => `${r.kind}:${r.source_id}`)).size ===
          value.evidence_refs.length
      );
    return false;
  } catch {
    return false;
  }
}
function parentBound(source, ref, idKey, patientId, admissionId, recordedAt) {
  return (
    object(source) &&
    source.patient_id === patientId &&
    source.admission_id === admissionId &&
    source[idKey] === ref[idKey] &&
    source.content_hash === ref.expected_content_hash &&
    supportHash(source.content_hash) &&
    (source.recorded_at == null ||
      (clock(source.recorded_at) && micros(source.recorded_at) <= micros(recordedAt)))
  );
}
export function supportSourceMatches(
  row,
  kind,
  patientId = row?.patient_id,
  admissionId = row?.admission_id,
  frozenParent = false
) {
  try {
    const spec = supportKinds[kind];
    if (
      !spec ||
      !object(row) ||
      row.kind !== kind ||
      !supportId(row.support_source_id) ||
      !positive(row.patient_id) ||
      !supportId(row.admission_id) ||
      row.patient_id !== patientId ||
      row.admission_id !== admissionId ||
      !positive(row.created_by) ||
      row.schema_version !== spec.schema ||
      !supportHash(row.content_hash) ||
      !supportHash(row.governance_hash) ||
      row.source_id !==
        `${spec.prefix}:${row.support_source_id}:${row.content_hash.slice(0, 12)}` ||
      !clock(row.recorded_at) ||
      !(
        row.event_at === null ||
        (clock(row.event_at) && micros(row.event_at) <= micros(row.recorded_at))
      ) ||
      !supportPayloadValid(kind, row.payload) ||
      !object(row.reference_snapshots) ||
      typeof row.eligible !== "boolean" ||
      !Array.isArray(row.exclusion_reasons) ||
      row.exclusion_reasons.some((r) => typeof r !== "string") ||
      row.eligible !== (row.exclusion_reasons.length === 0) ||
      typeof row.original_admission_current !== "boolean" ||
      [row.can_record, row.can_revoke].some(
        (value) => typeof value !== "boolean" && !(frozenParent && value === undefined)
      )
    )
      return false;
    if (
      row.status === "active"
        ? row.revision !== 1 ||
          row.revoked_at !== null ||
          row.revoked_by !== null ||
          row.revoke_reason !== ""
        : row.status !== "revoked" ||
          row.revision !== 2 ||
          !clock(row.revoked_at) ||
          micros(row.revoked_at) < micros(row.recorded_at) ||
          !positive(row.revoked_by) ||
          !text(row.revoke_reason, 1) ||
          row.eligible
    )
      return false;
    const p = row.payload,
      q = row.author_qualification,
      clinical =
        kind === "arterial_pair" ||
        kind === "infection_episode" ||
        q?.role_at_creation === "super_admin",
      fields = "actor_id,role_at_creation,care_authorization,authorized_at";
    if (
      !keys(q, clinical ? `${fields},doctor_id,doctor_user_id,clinical_review_signed` : fields) ||
      q.actor_id !== row.created_by ||
      !["nurse", "doctor", "director", "super_admin"].includes(q.role_at_creation) ||
      q.care_authorization !== "authorized_original_admission_at_creation" ||
      q.authorized_at !== row.recorded_at ||
      (clinical &&
        (!["doctor", "director", "super_admin"].includes(q.role_at_creation) ||
          !positive(q.doctor_id) ||
          q.doctor_user_id !== row.created_by ||
          q.clinical_review_signed !== true))
    )
      return false;
    const clocks =
      kind === "map"
        ? [p.observed_at]
        : ["respiratory_support", "vasoactive"].includes(kind)
          ? [p.start_at, p.verified_until_at]
          : kind === "infection_episode"
            ? [
                p.clinical_scope_start_at,
                p.clinical_scope_end_at,
                p.first_suspected_at,
                p.onset_at,
              ].filter((t) => t !== null)
            : [];
    if (clocks.some((t) => micros(t) > micros(row.recorded_at))) return false;
    const refs = row.reference_snapshots;
    if (kind === "map" || kind === "respiratory_support")
      return keys(refs, "") && row.event_at === (kind === "map" ? p.observed_at : p.start_at);
    if (kind === "arterial_pair") {
      if (
        !keys(refs, "pao2,fio2,support") ||
        !parentBound(refs.pao2, p.pao2, "lab_source_id", patientId, admissionId, row.recorded_at) ||
        !parentBound(
          refs.fio2,
          p.fio2,
          "observation_id",
          patientId,
          admissionId,
          row.recorded_at
        ) ||
        !parentBound(
          refs.support,
          p.support,
          "support_source_id",
          patientId,
          admissionId,
          row.recorded_at
        ) ||
        !supportSourceMatches(refs.support, "respiratory_support", patientId, admissionId, true) ||
        !supportQuantityValid(refs.fio2.payload?.measurements?.fio2, ["%"]) ||
        refs.pao2.snapshot?.mapping?.analyte_key !== "arterial_oxygen_partial_pressure" ||
        !clock(refs.pao2.collected_at_utc) ||
        ![refs.pao2.registered_at, refs.pao2.available_at].every(
          (t) => clock(t) && micros(t) <= micros(row.recorded_at)
        ) ||
        row.event_at !== refs.pao2.collected_at_utc ||
        !clock(refs.fio2.observed_at)
      )
        return false;
      const at = micros(row.event_at),
        interval = refs.support.payload;
      return (
        at >= micros(interval.start_at) &&
        (interval.ended_at === null
          ? at <= micros(interval.verified_until_at)
          : at < micros(interval.ended_at))
      );
    }
    if (kind === "vasoactive")
      return (
        keys(refs, "drug_mapping,weight,origin") &&
        row.event_at === p.start_at &&
        refs.drug_mapping?.mapping_id === p.drug_mapping.mapping_id &&
        refs.drug_mapping?.content_hash === p.drug_mapping.expected_content_hash &&
        refs.drug_mapping.status === "published" &&
        clock(refs.drug_mapping.published_at) &&
        micros(refs.drug_mapping.published_at) <= micros(row.recorded_at) &&
        refs.drug_mapping.allowed_rate_units?.includes(
          p.dose_input.mode === "pump" ? p.dose_input.pump_rate.unit : p.dose_input.rate.unit
        ) &&
        (p.dose_input.weight_ref === null
          ? refs.weight === null
          : parentBound(
              refs.weight,
              p.dose_input.weight_ref,
              "observation_id",
              patientId,
              admissionId,
              row.recorded_at
            ) &&
            supportQuantityValid(refs.weight.payload?.measurements?.body_weight, ["kg"]) &&
            clock(refs.weight.observed_at) &&
            micros(refs.weight.observed_at) <= micros(p.start_at)) &&
        (p.origin === null
          ? refs.origin === null
          : refs.origin?.schema_version === "vasoactive_origin_v1" &&
            refs.origin?.administration?.administration_id === p.origin.administration_id &&
            refs.origin?.content_hash === p.origin.expected_content_hash &&
            refs.origin.patient_id === patientId &&
            refs.origin.admission_id === admissionId &&
            refs.origin.administration.status === 2 &&
            refs.origin.order?.patient_id === patientId &&
            refs.origin.order?.admission_id === admissionId &&
            refs.origin.time_basis === "legacy_naive_unknown_not_continuous_utc_evidence")
      );
    return (
      row.event_at === p.onset_at &&
      keys(refs, "evidence") &&
      Array.isArray(refs.evidence) &&
      refs.evidence.length === p.evidence_refs.length &&
      refs.evidence.every((source, index) => {
        const ref = p.evidence_refs[index];
        return (
          source?.patient_id === patientId &&
          source.admission_id === admissionId &&
          source.content_hash === ref.expected_content_hash &&
          (ref.kind === "lab_source" ? source.lab_source_id : source.review_id) === ref.source_id
        );
      })
    );
  } catch {
    return false;
  }
}
export async function verifySupportPoint(source, patientId, admissionId) {
  if (
    !source ||
    source.patient_id !== patientId ||
    source.admission_id !== admissionId ||
    !supportId(source.observation_id) ||
    source.schema_version !== "inpatient_observation_v1" ||
    source.source_id !==
      `inpatient_observation:${source.observation_id}:${source.content_hash?.slice(0, 12)}` ||
    !clock(source.observed_at) ||
    !clock(source.recorded_at) ||
    micros(source.observed_at) > micros(source.recorded_at)
  )
    return false;
  const frozen = Object.fromEntries(
    [
      "observation_id",
      "patient_id",
      "admission_id",
      "recorded_at",
      "created_by",
      "schema_version",
      "payload",
      "observed_at",
    ].map((key) => [key, source[key]])
  );
  return (await supportDigest(frozen)) === source.content_hash;
}
export async function verifySupportLab(source, patientId, admissionId) {
  const snap = source?.snapshot;
  if (
    !snap ||
    source.patient_id !== patientId ||
    source.admission_id !== admissionId ||
    !supportId(source.lab_source_id) ||
    source.source_id !==
      `inpatient_lab:${source.lab_source_id}:${source.content_hash?.slice(0, 12)}` ||
    [
      "lab_source_id",
      "patient_id",
      "admission_id",
      "observation_id",
      "mapping_id",
      "schema_version",
      "raw_original_hash",
      "mapping_content_hash",
      "collected_at_utc",
      "registered_at",
      "available_at",
      "created_by",
    ].some((key) => snap[key] !== source[key]) ||
    snap.original?.order?.patient_id !== patientId ||
    snap.original?.observation?.observation_id !== source.observation_id ||
    snap.original?.observation?.lab_result_id !== snap.original?.report?.lab_result_id ||
    snap.original?.report?.lab_order_id !== snap.original?.order?.lab_order_id ||
    snap.mapping?.mapping_id !== source.mapping_id ||
    snap.mapping?.content_hash !== source.mapping_content_hash
  )
    return false;
  return (
    (await supportDigest(snap)) === source.content_hash &&
    (await supportDigest(snap.original)) === source.raw_original_hash
  );
}
export async function verifySupportSource(row, kind, patientId, admissionId, frozenParent = false) {
  if (!supportSourceMatches(row, kind, patientId, admissionId, frozenParent)) return false;
  const content = Object.fromEntries(
    [
      "support_source_id",
      "kind",
      "patient_id",
      "admission_id",
      "event_at",
      "recorded_at",
      "created_by",
      "schema_version",
      "payload",
      "reference_snapshots",
      "author_qualification",
    ].map((key) => [key, row[key]])
  );
  const governance = Object.fromEntries(
    ["status", "revision", "revoked_at", "revoked_by", "revoke_reason"].map((key) => [
      key,
      row[key],
    ])
  );
  if (
    new TextEncoder().encode(supportCanonical(content)).length > 262144 ||
    new TextEncoder().encode(supportCanonical(row.payload)).length > 32768
  )
    return false;
  if (
    (await supportDigest(content)) !== row.content_hash ||
    (await supportDigest(governance)) !== row.governance_hash
  )
    return false;
  if (
    kind === "arterial_pair" &&
    (!(await verifySupportSource(
      row.reference_snapshots.support,
      "respiratory_support",
      row.patient_id,
      row.admission_id,
      true
    )) ||
      !(await verifySupportPoint(row.reference_snapshots.fio2, row.patient_id, row.admission_id)) ||
      !(await verifySupportLab(row.reference_snapshots.pao2, row.patient_id, row.admission_id)))
  )
    return false;
  if (kind === "vasoactive") {
    const refs = row.reference_snapshots;
    if (
      !(await (
        await import("@/api/vasoactiveMappings")
      ).verifyVasoactiveMapping(refs.drug_mapping)) ||
      (refs.weight !== null &&
        !(await verifySupportPoint(refs.weight, row.patient_id, row.admission_id)))
    )
      return false;
    if (refs.origin !== null) {
      const origin = refs.origin,
        raw = Object.fromEntries(
          [
            "schema_version",
            "patient_id",
            "admission_id",
            "administration",
            "execution",
            "order",
            "items",
            "time_basis",
          ].map((key) => [key, origin[key]])
        );
      if (
        origin.source_id !==
          `medication_administration:${origin.administration.administration_id}:${origin.content_hash.slice(0, 12)}` ||
        (await supportDigest(raw)) !== origin.content_hash ||
        origin.administration.order_id !== origin.order.order_id ||
        origin.execution.order_id !== origin.order.order_id ||
        origin.administration.execution_id !== origin.execution.execution_id ||
        origin.execution.status !== 1 ||
        origin.execution.nurse_id !== origin.administration.nurse_id ||
        !Array.isArray(origin.items) ||
        !origin.items.some(
          (item) =>
            item.order_id === origin.order.order_id &&
            item.item_type === "drug" &&
            item.item_id_ref === refs.drug_mapping.pharmaceutical_id
        )
      )
        return false;
    }
  }
  if (kind === "infection_episode")
    for (let i = 0; i < row.payload.evidence_refs.length; i++) {
      const reference = row.payload.evidence_refs[i],
        source = row.reference_snapshots.evidence[i];
      if (
        reference.kind === "lab_source"
          ? !(await verifySupportLab(source, row.patient_id, row.admission_id))
          : (await supportDigest(
              Object.fromEntries(
                [
                  "review_id",
                  "patient_id",
                  "admission_id",
                  "schema_version",
                  "time_basis",
                  "facts",
                ].map((key) => [key, source[key]])
              )
            )) !== source.content_hash
      )
        return false;
    }
  return true;
}
