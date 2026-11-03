import { supportDigest } from "@/api/inpatientSupport";

const pick = (value, keys) => Object.fromEntries(keys.map((key) => [key, value[key]]));
const compare = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
const governance = (source) =>
  source.governance_hash ||
  supportDigest(pick(source, ["status", "revision", "revoked_at", "revoked_by", "revoke_reason"]));
const binding = async (source) => ({
  source_id: source.source_id,
  content_hash: source.content_hash,
  governance_hash: await governance(source),
});
const original = async (source) => ({
  ...(await binding(source)),
  recorded_at: source.recorded_at || source.registered_at,
});
const review = async (value) => ({
  status: value.status,
  basis_hash: await supportDigest(value.basis_note),
  exclusion_reason: value.exclusion_reason,
});
async function lab(source, value) {
  const observation = source.snapshot.original.observation,
    mapping = source.snapshot.mapping;
  return {
    ...(await original(source)),
    ...pick(source, [
      "lab_source_id",
      "collected_at_utc",
      "registered_at",
      "available_at",
      "mapping_id",
    ]),
    mapping_content_hash: mapping.content_hash,
    mapping_governance_hash: source.mapping_current.governance_hash,
    identity_hash: await supportDigest({ observation_id: source.observation_id }),
    analyte: mapping.analyte_key,
    quantity: {
      value: observation.value_num,
      unit:
        observation.unit === null
          ? "unknown"
          : ["10^9/L", "10^3/uL", "mg/dL", "umol/L", "mm[Hg]", "kPa"].includes(observation.unit)
            ? observation.unit
            : "unsupported",
      original_unit_hash: await supportDigest(observation.unit),
      absent_reason: observation.value_num === null ? "unknown" : null,
      value_kind: observation.value_num === null ? "qualitative" : "numeric",
    },
    review: await review(value),
  };
}
async function support(source, value) {
  return {
    ...(await original(source)),
    support_source_id: source.support_source_id,
    ...pick(source.payload, [
      "start_at",
      "verified_until_at",
      "ended_at",
      "delivery_mode",
      "continuity_confirmed",
    ]),
    review: await review(value),
  };
}

// Mirrors sofa_sources._projection: private free text is represented only by
// the exact evidence hash; source facts keep their original strings and clocks.
export async function projectSofaSource(row) {
  const snapshot = row.snapshot,
    att = snapshot.attestation,
    manifest = snapshot.manifest,
    profile = snapshot.rule_profile;
  const reviews = new Map(att.member_reviews.map((value) => [value.member_key, value])),
    roots = new Map(
      manifest.members.map((member) => [`${member.kind}:${member.identifier}`, member])
    ),
    bySource = new Map(
      manifest.members.map((member) => [member.source_id, reviews.get(member.member_key)])
    );
  const labs = [],
    maps = [],
    gcs = [],
    urine = [],
    supports = [],
    respiratory = [],
    vaso = new Map(),
    pairLabs = new Set();
  for (const member of manifest.members) {
    const kind = member.kind,
      source = member.full_source,
      value = reviews.get(member.member_key),
      p = source.payload;
    if (
      kind === "laboratory" &&
      source.snapshot.mapping.analyte_key !== "arterial_oxygen_partial_pressure"
    )
      labs.push(await lab(source, value));
    else if (kind === "map")
      maps.push({
        ...(await original(source)),
        support_source_id: source.support_source_id,
        observed_at: p.observed_at,
        quantity: p.map,
        measurement_method: p.measurement_method,
        review: await review(value),
      });
    else if (kind === "gcs")
      gcs.push({
        ...(await original(source)),
        gcs_observation_id: source.gcs_observation_id,
        observed_at: source.observed_at,
        components: p.components,
        ...pick(value, [
          "interpretable",
          "sedation_confounding_status",
          "other_confounding_status",
        ]),
        confounding_basis_hash: await supportDigest(value.confounding_basis_note),
        anchor:
          source.anchor_point_snapshot === null
            ? null
            : await original(source.anchor_point_snapshot),
        anchor_current: source.anchor_point_snapshot === null ? true : source.anchor_current,
        review: await review(value),
      });
    else if (kind === "urine")
      urine.push({
        ...(await original(source)),
        ...pick(source, ["interval_id", "start_at", "end_at"]),
        ...pick(p, ["volume_ml", "absent_reason", "collection_completeness", "patient_total"]),
        review: await review(value),
      });
    else if (kind === "respiratory_support") supports.push(await support(source, value));
    else if (kind === "arterial_pair") {
      const refs = source.reference_snapshots,
        pa = refs.pao2,
        fi = refs.fio2,
        su = refs.support,
        labMember = roots.get(`laboratory:${pa.lab_source_id}`);
      pairLabs.add(pa.lab_source_id);
      respiratory.push({
        candidate_id: source.source_id,
        pao2: await lab(pa, reviews.get(labMember.member_key)),
        pair: { ...(await original(source)), support_source_id: source.support_source_id },
        fio2: {
          ...(await original(fi)),
          observation_id: fi.observation_id,
          observed_at: fi.observed_at,
          quantity: fi.payload.measurements.fio2,
        },
        support: await support(su, bySource.get(su.source_id) || value),
        ...pick(p, [
          "arterial_sample_confirmed",
          "same_sampling_state_confirmed",
          "fio2_applicability_confirmed",
        ]),
        qualifying_respiratory_support: value.qualifying_respiratory_support,
        support_qualification_basis_hash: await supportDigest(
          value.support_qualification_basis_note
        ),
        review: await review(value),
      });
    } else if (kind === "vasoactive") {
      const refs = source.reference_snapshots,
        mapping = refs.drug_mapping,
        weight = refs.weight,
        dose = p.dose_input,
        drug = mapping.drug_key;
      const projectedWeight =
        weight === null
          ? null
          : {
              ...(await original(weight)),
              observation_id: weight.observation_id,
              observed_at: weight.observed_at,
              quantity: weight.payload.measurements.body_weight,
              review: {
                status: value.weight_use_confirmed ? "confirmed" : "unknown",
                basis_hash: await supportDigest(value.weight_basis_note),
                exclusion_reason: null,
              },
            };
      const item = {
        ...(await original(source)),
        support_source_id: source.support_source_id,
        ...pick(p, ["start_at", "verified_until_at", "ended_at", "continuity_confirmed"]),
        stream_key: await supportDigest(
          pick(p.stream_identity, ["source_namespace", "external_stream_id"])
        ),
        mapping: {
          ...(await binding(mapping)),
          ...pick(mapping, ["mapping_id", "drug_key", "active_moiety_basis"]),
        },
        continuous_iv: value.continuous_iv,
        rate_scope: value.rate_scope,
        dose_input: Object.fromEntries(
          Object.entries(dose).filter(([key]) =>
            ["mode", "rate", "concentration", "pump_rate"].includes(key)
          )
        ),
        weight: projectedWeight,
        weight_applicability_confirmed: dose.weight_applicability_confirmed,
        weight_use_confirmed: value.weight_use_confirmed,
        mass_basis_compatible_confirmed: value.mass_basis_compatible_confirmed,
        review: await review(value),
      };
      if (!vaso.has(drug)) vaso.set(drug, []);
      vaso.get(drug).push(item);
    }
  }
  for (const member of manifest.members) {
    const source = member.full_source,
      value = reviews.get(member.member_key);
    if (
      member.kind === "laboratory" &&
      source.snapshot.mapping.analyte_key === "arterial_oxygen_partial_pressure" &&
      !pairLabs.has(member.identifier)
    )
      respiratory.push({
        candidate_id: source.source_id,
        pao2: await lab(source, value),
        pair: null,
        fio2: null,
        support: null,
        arterial_sample_confirmed: false,
        same_sampling_state_confirmed: false,
        fio2_applicability_confirmed: false,
        qualifying_respiratory_support: "unknown",
        support_qualification_basis_hash: await supportDigest(value.basis_note),
        review: await review(value),
      });
  }
  const groupReviews = new Map(
      att.vasoactive_group_reviews.map((value) => [value.drug_key, value])
    ),
    vasoGroups = [];
  for (const drug of [...vaso.keys()].sort()) {
    const value = groupReviews.get(drug);
    vasoGroups.push({
      drug_key: drug,
      ...pick(value, ["relation", "relation_confirmed", "dose_basis_consistency_confirmed"]),
      basis_hash: await supportDigest(value.basis_note),
      intervals: vaso.get(drug).sort((a, b) => compare(a.source_id, b.source_id)),
    });
  }
  const conflictReviews = new Map(att.conflict_reviews.map((value) => [value.group_id, value])),
    conflicts = [];
  for (const group of manifest.conflict_groups) {
    const value = conflictReviews.get(group.group_id);
    conflicts.push({
      ...pick(group, ["group_id", "axis", "group_digest", "member_source_ids"]),
      ...pick(value, ["status", "accepted_source_ids", "excluded_source_ids"]),
      basis_hash: await supportDigest(value.basis_note),
    });
  }
  const coverage = {};
  for (const [axis, value] of Object.entries(att.coverage))
    coverage[axis] = {
      source_inventory: value.source_inventory,
      clinical_protocol: value.clinical_protocol,
      basis_hash: await supportDigest(value.basis_note),
    };
  const age = att.age_at_period_years,
    cardio = att.coverage.cardiovascular;
  return {
    schema_version: "sofa1_source_v1",
    assessment_id: row.assessment_id,
    source_id: row.source_id,
    content_hash: row.content_hash,
    assessment_governance_hash: await supportDigest({
      status: "active",
      revision: 1,
      revoked_at: null,
      revoked_by: null,
      revoke_reason: "",
    }),
    start_at: row.period_start,
    end_at: row.period_end,
    as_of: row.as_of,
    evaluation_at: row.evaluation_at,
    rule_profile_id: row.rule_profile_id,
    rule_profile_source_id: profile.source_id,
    rule_profile_content_hash: row.rule_profile_content_hash,
    rule_profile_governance_hash: profile.governance_hash,
    rule_id: "sofa1_native_observed_v1",
    recipe_digest: row.recipe_digest,
    policy_digest: row.policy_digest,
    source_set_digest: row.manifest_digest,
    population: {
      age_at_period_years: age,
      adult: age === null ? "unknown" : age >= 18 ? "yes" : "no",
      care_setting: att.care_setting,
      applicability_confirmed: att.applicability_confirmed,
      basis_hash: await supportDigest(pick(att, ["age_basis_note", "care_setting_basis_note"])),
    },
    coverage,
    lab_observations: labs,
    respiratory_observations: respiratory.sort((a, b) => compare(a.candidate_id, b.candidate_id)),
    respiratory_support_observations: supports,
    map_observations: maps,
    gcs_observations: gcs,
    vasoactive_groups: vasoGroups,
    urine_intervals: urine,
    circulation_review: {
      ...pick(cardio, ["drug_exposure", "no_other_unrepresented_exposure_confirmed"]),
      basis_hash: await supportDigest(cardio.basis_note),
    },
    conflict_groups: conflicts,
    member_issues: [],
  };
}

export async function projectSofaChangeSource(row) {
  const snap = row.snapshot,
    req = snap.attestation,
    current = snap.current_assessment,
    prior = snap.baseline_assessment,
    infection = snap.infection_source,
    raw = infection.payload,
    decision = req.infection_review;
  const baseline =
    req.baseline.mode === "observed"
      ? { mode: "observed", source: prior.specialist_source }
      : {
          ...Object.fromEntries(
            Object.entries(req.baseline).filter(([key]) => key !== "basis_note")
          ),
          basis_hash: await supportDigest(req.baseline.basis_note),
        };
  const infectionProjection = {
    ...(await original(infection)),
    schema_version: infection.schema_version,
    support_source_id: infection.support_source_id,
    ...pick(raw, [
      "infection_status",
      "clinical_scope_start_at",
      "clinical_scope_end_at",
      "first_suspected_at",
      "onset_at",
      "onset_time_basis",
    ]),
    ...pick(decision, ["current_presence", "onset_review"]),
    current_presence_basis_hash: await supportDigest(decision.current_presence_basis_note),
    onset_review_basis_hash: await supportDigest(decision.onset_review_basis_note),
    late_original_available_after_current_as_of: infection.recorded_at > current.as_of,
  };
  const projectedReview = pick(req.review, ["acute_change", "attribution", "temporal_relation"]);
  for (const key of ["acute_change", "attribution", "temporal_relation"])
    projectedReview[key + "_basis_hash"] = await supportDigest(req.review[key + "_basis_note"]);
  return {
    schema_version: "sofa1_change_source_v1",
    change_assessment_id: row.change_assessment_id,
    source_id: row.source_id,
    content_hash: row.content_hash,
    assessment_governance_hash: await supportDigest({
      status: "active",
      revision: 1,
      revoked_at: null,
      revoked_by: null,
      revoke_reason: "",
    }),
    evaluation_at: row.evaluation_at,
    current: current.specialist_source,
    baseline,
    infection: infectionProjection,
    review: projectedReview,
    review_mode: "current_retrospective_review",
    historical_prediction: false,
  };
}
