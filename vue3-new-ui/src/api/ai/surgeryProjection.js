// Mechanical original-to-public mapping only. This does not choose a start,
// infer a qualification, solve the problem or establish current SQL authority.
import { supportCanonical, supportDigest } from "../inpatientSupport";
const pick = (value, names) => Object.fromEntries(names.map((name) => [name, value[name]]));
const sort = (rows) =>
  rows.sort((a, b) => {
    const x = supportCanonical(a),
      y = supportCanonical(b);
    return x < y ? -1 : x > y ? 1 : 0;
  });
export async function surgeryIdentities(secret) {
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error("Invalid private scenario identity key");
  const key = await crypto.subtle.importKey(
      "raw",
      Uint8Array.from(secret.match(/../g), (part) => parseInt(part, 16)),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    ),
    cache = new Map();
  async function digest(kind, value) {
    const text = supportCanonical([kind, value]);
    if (!cache.has(text))
      cache.set(
        text,
        crypto.subtle
          .sign("HMAC", key, new TextEncoder().encode(text))
          .then((raw) => new Uint8Array(raw))
      );
    return cache.get(text);
  }
  const hex = (bytes) => Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  async function uuid(kind, value) {
    const bytes = (await digest(kind, value)).slice(0, 16);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const h = hex(bytes);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  const prehashed = async (kind, value) => hex(await digest(kind, value));
  return {
    uuid,
    prehashed,
    technical: async (kind, id, value) => "k_" + (await prehashed(kind, [id, value])).slice(0, 40),
    hashed: async (kind, value) => prehashed(kind, await supportDigest(value)),
    basis: (value) => prehashed("original_basis", value),
  };
}
async function localResolution(snapshot, ids) {
  const result = {
    schema_version: "surgery_local_resolution_v1",
    scenario_id: snapshot.scenario_id,
    source_content_hash: await supportDigest(snapshot),
    cases: [],
    resources: [],
    facts: [],
    demands: [],
    stages: [],
    duties: [],
  };
  const records = new Map(
    snapshot.collection.source_records.map((r) => [r.metadata.source_record_id, r])
  );
  for (const item of snapshot.collection.cases)
    result.cases.push({
      case_token: await ids.uuid("case", item.application_id),
      ...pick(item, ["application_id", "patient_id", "admission_id"]),
    });
  for (const item of snapshot.collection.resources)
    result.resources.push({
      resource_token: await ids.uuid("resource", item.resource_id),
      resource_id: item.resource_id,
      resource_kind: item.resource_kind,
      label: item.original.payload.label,
    });
  for (const [key, record] of records) {
    result.facts.push({
      fact_token: await ids.uuid("fact", key),
      source_record_id: key,
      source_kind: record.metadata.source_kind,
    });
    const cap = record.capsule;
    if (cap?.eligible_for_new_use && cap.payload?.record_type === "duty")
      result.duties.push({
        duty_token: await ids.uuid("duty", key),
        source_record_id: key,
        resource_token: await ids.uuid("resource", cap.resource_id),
      });
  }
  for (const domain of snapshot.request.cases) {
    const caseToken = await ids.uuid("case", domain.application_id);
    for (const [kind, demands] of [
      ["room", [domain.room]],
      ["person", domain.roles],
      ["equipment", domain.equipment],
    ])
      for (const demand of demands)
        result.demands.push({
          case_token: caseToken,
          demand_token: await ids.technical("demand", domain.application_id, demand.slot_id),
          original_slot_id: demand.slot_id,
          resource_kind: kind,
        });
    for (const stage of records.get(domain.duration_estimate.source_record_id).original.payload
      .segments)
      result.stages.push({
        case_token: caseToken,
        stage_token: await ids.technical("stage", domain.application_id, stage.segment_id),
        original_segment_id: stage.segment_id,
      });
  }
  for (const name of ["cases", "resources", "facts", "demands", "stages", "duties"])
    sort(result[name]);
  return result;
}
export async function projectSurgerySnapshot(snapshot, governanceHash) {
  const ids = await surgeryIdentities(snapshot.identity_secret),
    request = snapshot.request,
    collection = snapshot.collection,
    members = new Map(request.members.map((m) => [m.source_record_id, m])),
    records = new Map(collection.source_records.map((r) => [r.metadata.source_record_id, r])),
    issues = [],
    manifest = [];
  const projected = {
    resources: [],
    busy_intervals: [],
    duties: [],
    transition_policies: [],
    work_policies: [],
    cases: [],
  };
  const coverage = async (value) => ({
      ...pick(value, ["start_at", "end_at", "status"]),
      basis_hash: await ids.basis(value.basis_note),
    }),
    review = async (value) => ({
      status: value.status,
      basis_hash: await ids.basis(value.basis_note),
    }),
    safeLimit = async (value) =>
      value.kind === "known"
        ? value
        : { kind: value.kind, basis_hash: await ids.prehashed("basis", value.basis_hash) },
    rawLimit = async (value) =>
      value.kind === "known"
        ? value
        : { kind: value.kind, basis_hash: await ids.basis(value.basis_note) };
  for (const [key, record] of records) {
    const m = record.metadata,
      member = members.get(key);
    manifest.push({
      fact_id: await ids.uuid("fact", key),
      kind: m.source_kind,
      content_hash: m.content_hash,
      governance_hash: m.governance_hash,
      recorded_at: m.recorded_at,
      published_at:
        m.status === "published" || (m.status === "revoked" && m.revision === 3)
          ? m.reviewed_at
          : null,
      status: m.status,
      revision: m.revision,
      review: member.selection,
      review_basis_hash: await ids.basis(member.basis_note),
    });
  }
  manifest.sort((a, b) => (a.fact_id < b.fact_id ? -1 : a.fact_id > b.fact_id ? 1 : 0));
  const declarations = new Map(request.resources.map((r) => [r.resource_id, r]));
  for (const original of collection.resources) {
    const key = original.resource_id,
      kind = original.resource_kind,
      d = declarations.get(key),
      rid = await ids.uuid("resource", key),
      capsules = [...records.values()]
        .filter((r) => r.metadata.resource_id === key)
        .map((r) => r.capsule),
      selected = [],
      identityKind = {
        room: "operating_room_identity_capability",
        person: "person_identity_qualification",
        equipment: "equipment_identity_capability",
      }[kind];
    let problem = null;
    for (const cap of capsules) {
      const member = members.get(cap.source_record_id);
      if (cap.eligible_for_new_use) {
        if (member.selection !== "confirmed") {
          problem = "current_resource_original_not_confirmed";
          break;
        }
        selected.push(cap);
      }
    }
    const identity = selected.filter((c) => c.source_kind === identityKind);
    if (!problem && !identity.length) problem = "resource_identity_original_missing";
    if (problem) {
      issues.push({ code: problem, subject_token: rid });
      continue;
    }
    const capabilities = [],
      availability = [];
    for (const cap of selected) {
      const p = cap.payload,
        ref_ids = [await ids.uuid("fact", cap.source_record_id)],
        basis_hash = await ids.prehashed("basis", p.basis_hash);
      if (
        [
          "operating_room_identity_capability",
          "person_identity_qualification",
          "equipment_identity_capability",
        ].includes(cap.source_kind)
      )
        capabilities.push({
          ref_ids,
          capability_hashes: await Promise.all(
            p.capability_hashes.map((h) => ids.prehashed("capability", h))
          ),
          status: kind === "person" ? p.qualification_status : p.capability_status,
          valid_from_at: p.valid_from_at,
          valid_until: await safeLimit(p.valid_until),
          basis_hash,
        });
      else if (cap.source_kind === "resource_availability_busy") {
        if (p.record_type === "availability")
          availability.push({ ref_ids, ...pick(p, ["start_at", "end_at", "state"]), basis_hash });
        else if (p.record_type === "duty")
          projected.duties.push({
            duty_id: await ids.uuid("duty", cap.source_record_id),
            person_id: rid,
            ...pick(p, ["start_at", "end_at", "accounting"]),
            ref_ids,
            basis_hash,
          });
        else
          projected.busy_intervals.push({
            interval_id: await ids.uuid("busy", cap.source_record_id),
            target: { kind: "resource", resource_id: rid },
            ref_ids,
            ...pick(p, [
              "start_at",
              "end_at",
              "end_absent_reason",
              "verified_until_at",
              "continuity_status",
              "busy_status",
              "transition_class_absent_reason",
              "accounting",
            ]),
            transition_class_hash:
              p.transition_class_hash === null
                ? null
                : await ids.prehashed("transition_class", p.transition_class_hash),
            basis_hash,
          });
      } else if (p.policy_type === "transition")
        projected.transition_policies.push({
          policy_id: await ids.uuid("policy", cap.source_record_id),
          ref_ids,
          resource_ids: [rid],
          effective_from_at: p.effective_from_at,
          effective_until: await safeLimit(p.effective_until),
          pairs: await Promise.all(
            p.pairs.map(async (pair) => ({
              from_class_hash: await ids.prehashed("transition_class", pair.from_class_hash),
              to_class_hash: await ids.prehashed("transition_class", pair.to_class_hash),
              minimum_gap_us: pair.minimum_gap_us,
              penalty: pair.penalty,
              basis_hash: await ids.prehashed("basis", pair.basis_hash),
            }))
          ),
          pair_coverage: p.pair_coverage,
          basis_hash,
        });
      else
        projected.work_policies.push({
          policy_id: await ids.uuid("policy", cap.source_record_id),
          ref_ids,
          person_ids: [rid],
          effective_from_at: p.effective_from_at,
          effective_until: await safeLimit(p.effective_until),
          ...pick(p, [
            "max_single_presence",
            "max_work_rolling_24h",
            "max_work_rolling_7d",
            "minimum_rest",
            "fixed_windows",
          ]),
          policy_reference_hash: await ids.prehashed("policy_reference", p.policy_reference_hash),
          basis_hash,
        });
    }
    projected.resources.push({
      resource_id: rid,
      kind,
      identity_hash: await ids.prehashed("physical_identity", original.content_hash),
      identity_status: identity.every((i) => i.payload.identity_status === "verified")
        ? "verified"
        : "unknown",
      ref_ids: (
        await Promise.all(identity.map((i) => ids.uuid("fact", i.source_record_id)))
      ).sort(),
      capability_facts: capabilities,
      availability,
      availability_coverage: await coverage(d.availability_coverage),
      all_locations_busy_coverage: await coverage(d.all_locations_busy_coverage),
      transition_class_coverage: {
        status: d.transition_class_status,
        basis_hash: await ids.basis(d.basis_note),
      },
      transition_policy_review: await review(d.transition_policy_review),
      work_policy_review: kind === "person" ? await review(d.work_policy_review) : null,
      all_locations_duty_coverage:
        kind === "person" ? await coverage(d.all_locations_duty_coverage) : null,
    });
  }
  const available = new Set(projected.resources.map((r) => r.resource_id));
  for (const domain of request.cases) {
    const id = domain.application_id,
      req = records.get(domain.requirements.source_record_id).original,
      est = records.get(domain.duration_estimate.source_record_id).original,
      caseToken = await ids.uuid("case", id),
      c = req.payload,
      t = est.payload;
    let codes =
      req.professional_status !== "confirmed" || est.professional_status !== "confirmed"
        ? ["case_professional_attestation_unknown"]
        : ["required", "procedure_group_key"]
            .filter((k) => c[k] === null)
            .map((k) => "case_" + k + "_unknown");
    const stage = (key) => ids.technical("stage", id, key);
    async function occupation(v) {
      return {
        segment_ids: await Promise.all(v.segment_ids.map(stage)),
        occupation_mode: v.occupation_mode,
        transition_class_hash:
          v.transition_class_key === null
            ? null
            : await ids.hashed("transition_class", v.transition_class_key),
        transition_class_absent_reason: v.transition_class_absent_reason,
        accounting: {
          counted_as_work: v.counted_as_work,
          absent_reason: v.counted_as_work_absent_reason,
        },
        basis_hash: await ids.basis(v.basis_note),
      };
    }
    async function demand(original, declared, person = false) {
      return {
        slot_id: await ids.technical("demand", id, original.slot_id),
        capability_hashes: await Promise.all(
          original.capability_keys.map((k) => ids.hashed("capability", k))
        ),
        occupation: await occupation(original.occupation),
        domain_status: declared.domain_status,
        choices: await Promise.all(
          declared.choices.map(async (choice) => ({
            resource_id: await ids.uuid("resource", choice.resource_id),
            penalty: choice.penalty,
            duty_binding: person
              ? {
                  duty_id:
                    choice.duty_source === null
                      ? null
                      : await ids.uuid("duty", choice.duty_source.source_record_id),
                  status: choice.duty_binding_status,
                  basis_hash: await ids.basis(choice.duty_basis_note),
                }
              : null,
          }))
        ),
        basis_hash: await ids.basis({
          requirement: original.basis_note,
          domain: declared.basis_note,
        }),
        ...(person
          ? {
              role_kind: original.role_kind,
              other_role_hash:
                original.other_role_key === null
                  ? null
                  : await ids.hashed("role", original.other_role_key),
            }
          : {}),
      };
    }
    let result = null;
    if (!codes.length) {
      result = {
        case_id: caseToken,
        patient_conflict_token: await ids.uuid("patient", req.parent_binding.case.patient_id),
        patient_identity_status: "verified",
        procedure_group_hash: await ids.hashed("procedure_group", c.procedure_group_key),
        ref_ids: [await ids.uuid("fact", req.source_record_id)],
        required: c.required,
        release: await rawLimit(c.release),
        deadline: await rawLimit(c.deadline),
        start_domain_status: domain.start_domain_status,
        starts: domain.starts,
        timing: {
          method: t.method,
          semantics: t.semantics,
          segments: await Promise.all(
            t.segments.map(async (s) => ({
              segment_id: await stage(s.segment_id),
              start_offset_us: s.start_offset_us,
              end_offset_us: s.end_offset_us,
              ref_ids: [await ids.uuid("fact", est.source_record_id)],
            }))
          ),
          basis_hash: await ids.basis(t.basis_note),
        },
        patient_presence: {
          segment_ids: await Promise.all(c.patient_segment_ids.map(stage)),
          occupation_mode: c.patient_occupation_mode,
          basis_hash: await ids.basis(c.basis_note),
        },
        room: await demand(c.room, domain.room),
        roles: await Promise.all(
          domain.roles.map((d) =>
            demand(
              c.roles.find((r) => r.slot_id === d.slot_id),
              d,
              true
            )
          )
        ),
        equipment: await Promise.all(
          domain.equipment.map((d) =>
            demand(
              c.equipment.find((r) => r.slot_id === d.slot_id),
              d
            )
          )
        ),
        penalty_if_scheduled: domain.penalty_if_scheduled,
        penalty_if_deferred: domain.penalty_if_deferred,
        other_requirements: {
          status: c.other_requirements_status,
          basis_hash: await ids.basis(c.basis_note),
        },
      };
      if (
        [result.room, ...result.roles, ...result.equipment].some((d) =>
          d.choices.some((choice) => !available.has(choice.resource_id))
        )
      ) {
        result = null;
        codes.push("case_choice_resource_not_projectable");
      }
    }
    if (result) projected.cases.push(result);
    issues.push(...codes.map((code) => ({ code, subject_token: caseToken })));
  }
  for (const gap of collection.known_gaps)
    issues.push({
      code: gap.code,
      subject_token: await ids.prehashed("known_gap", gap.commitment),
    });
  for (const values of Object.values(projected)) sort(values);
  const profile = snapshot.rule_profile,
    profileHash = await supportDigest(profile),
    contentHash = await supportDigest(snapshot),
    problem = {};
  for (const name of ["cases", "resources", "all_locations_busy", "policies"]) {
    const d = request.problem_coverage[name];
    problem[name] = {
      ...pick(d, ["start_at", "end_at"]),
      status: issues.length ? "unknown" : d.status,
      basis_hash: await ids.basis(
        issues.length ? { original: d.basis_note, known_issues: issues } : d.basis_note
      ),
    };
  }
  problem.finite_domains_status = request.problem_coverage.finite_domains_status;
  problem.basis_hash = await ids.basis(request.problem_coverage.basis_note);
  const source = {
    schema_version: "surgery_source_v1",
    scenario_id: snapshot.scenario_id,
    source_id: `surgery_scenario:${snapshot.scenario_id}:${contentHash.slice(0, 12)}`,
    content_hash: contentHash,
    governance_hash: governanceHash,
    scope_token: snapshot.scope_token,
    original_scope_hash: await supportDigest({
      pool: collection.pool,
      cases: collection.cases,
      resource_collection_digest: collection.resource_collection_digest,
    }),
    period: collection.period,
    as_of: snapshot.as_of,
    captured_at: snapshot.captured_at,
    objective_mode: request.objective_mode,
    rule_binding: {
      ...pick(profile, ["rule_id", "rule_version", "profile_token"]),
      profile_content_hash: profileHash,
      profile_governance_hash: await supportDigest({
        profile_token: profile.profile_token,
        profile_content_hash: profileHash,
        scenario_governance_hash: governanceHash,
      }),
      recipe_hash: profile.recipe_hash,
      input_policy_hash: profile.input_policy_hash,
    },
    collection: {
      ...pick(collection, [
        "collection_digest",
        "case_collection_digest",
        "resource_collection_digest",
        "busy_collection_digest",
        "fact_collection_digest",
      ]),
      manifest_digest: await supportDigest(manifest),
    },
    problem_coverage: problem,
    person_partition: {
      status: request.person_partition.status,
      basis_hash: await ids.basis(request.person_partition),
    },
    manifest,
    ...projected,
  };
  return { source, issues, local_resolution: await localResolution(snapshot, ids) };
}
