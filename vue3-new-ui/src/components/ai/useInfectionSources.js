import { computed, onBeforeUnmount, onDeactivated, ref, watch } from "vue";
import { useStore } from "vuex";
import * as api from "@/api/ai/infectionClusterSources";
import * as g from "@/api/ai/infectionClusterGovernance";
import {
  canonical,
  digest,
  fixed,
  same,
  schema,
  state,
  verifyProfile,
  verifyRegistryRecord,
  verifyScenario,
} from "@/api/ai/infectionClusterProofs";
const clone = (v) => JSON.parse(canonical(v));
export function useInfectionSources(props, emit) {
  const store = useStore(),
    kind = ref("snapshot"),
    page = ref(1),
    directory = ref(null),
    record = ref(null),
    piece = ref(null),
    preview = ref(null),
    full = ref(false),
    busy = ref(false),
    error = ref(""),
    form = ref(null),
    formName = ref(null),
    formPurpose = ref(null),
    locked = ref([]),
    lookups = ref({}),
    departments = ref([]),
    mutation = ref(null),
    configuration = ref(null),
    snapshotFilter = ref(null);
  let epoch = 0;
  const identity = computed(() =>
      canonical({
        active: props.active,
        governance: props.governance,
        token: store.state.user?.accessToken ?? null,
        name: store.state.user?.username ?? null,
        roles: store.getters["user/permissions"] ?? store.state.user?.permissions ?? [],
      })
    ),
    roles = computed(
      () => store.getters["user/permissions"] ?? store.state.user?.permissions ?? []
    ),
    superRole = computed(() => props.active && roles.value.includes("super_admin")),
    allowed = computed(
      () =>
        props.active &&
        !!store.state.user?.accessToken &&
        roles.value.some((v) => ["super_admin", "admin", "director"].includes(v))
    ),
    manage = computed(() => allowed.value && props.governance && superRole.value),
    options = computed(() =>
      manage.value
        ? ["snapshot", "grant", "definition", "review", "scenario", "profile", "configuration"]
        : ["snapshot", "scenario"]
    ),
    rows = computed(() => directory.value?.items ?? []),
    total = computed(() => directory.value?.total ?? 0),
    currentSchema = computed(() => (formName.value ? schema(formName.value) : null)),
    formValid = computed(
      () =>
        form.value !== null &&
        formName.value !== null &&
        api.infectionRequestValid(formName.value, form.value)
    );
  function clear({ all = false, notify = true } = {}) {
    ++epoch;
    record.value = null;
    piece.value = null;
    preview.value = null;
    full.value = false;
    busy.value = false;
    form.value = null;
    formName.value = null;
    formPurpose.value = null;
    locked.value = [];
    lookups.value = {};
    mutation.value = null;
    error.value = "";
    configuration.value = null;
    if (all) {
      directory.value = null;
      departments.value = [];
      page.value = 1;
    }
    if (notify) emit("invalidate");
  }
  const ticket = () => ({ id: ++epoch, identity: identity.value }),
    current = (t) => t.id === epoch && t.identity === identity.value && allowed.value;
  async function operation(fn, { clearBody = true } = {}) {
    if (!allowed.value) return;
    if (clearBody) {
      record.value = null;
      piece.value = null;
      preview.value = null;
      full.value = false;
      emit("invalidate");
    }
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      await fn(t);
    } catch (e) {
      if (current(t)) {
        record.value = null;
        piece.value = null;
        preview.value = null;
        form.value = null;
        formName.value = null;
        full.value = false;
        error.value = "当前完整原件、治理回执或授权无法核对，请显式重新读取。";
        emit("invalidate");
      }
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function refresh() {
    clear({ all: false });
    return operation(async (t) => {
      if (!options.value.includes(kind.value)) throw Error();
      const query = { page: page.value, size: 20 };
      let v;
      if (kind.value === "configuration") {
        v = (await api.getInfectionConfiguration({ management: manage.value })).data;
        if (!(await g.verifyInfectionConfiguration(v, { current: () => current(t) })))
          throw Error();
        if (current(t)) configuration.value = v;
        return;
      }
      if (["grant", "definition", "review"].includes(kind.value)) {
        v = (await api.getInfectionRegistry(kind.value, query)).data;
        if (!api.infectionRegistryDirectoryValid(v, { kind: kind.value, ...query })) throw Error();
      } else if (kind.value === "snapshot") {
        v = (await api.getInfectionSnapshots(query)).data;
        if (!g.infectionSnapshotDirectoryValid(v, query)) throw Error();
      } else {
        if (kind.value === "scenario" && !manage.value && snapshotFilter.value === null)
          throw Error();
        v = (
          await (kind.value === "scenario"
            ? api.getInfectionScenarios({ ...query, snapshotId: snapshotFilter.value })
            : api.getInfectionProfiles(query))
        ).data;
        if (
          !g.infectionDirectoryValid(kind.value, v, query) ||
          (kind.value === "scenario" &&
            snapshotFilter.value !== null &&
            v.items.some((r) => r.snapshot_id !== snapshotFilter.value))
        )
          throw Error();
      }
      if (current(t)) directory.value = clone(v);
    });
  }
  async function read(row, part = "public") {
    const listed = canonical(row),
      list = directory.value;
    if (!list?.items.some((r) => canonical(r) === listed)) return;
    form.value = null;
    formName.value = null;
    return operation(async (t) => {
      const id =
        row[
          { snapshot: "snapshot_id", scenario: "scenario_id", profile: "profile_id" }[kind.value] ??
            "record_id"
        ];
      let v;
      if (kind.value === "snapshot") {
        v = (await api.getInfectionSnapshotPart(id, part)).data;
        if (
          !(await api.verifyInfectionSnapshotPart(v, {
            snapshotId: id,
            part,
            current: () => current(t),
          })) ||
          !same(v.metadata, row)
        )
          throw Error();
        if (current(t)) {
          record.value = v.metadata;
          piece.value = v;
        }
        return;
      }
      v = (
        await (["grant", "definition", "review"].includes(kind.value)
          ? api.getInfectionRegistryRecord(kind.value, id)
          : kind.value === "scenario"
            ? api.getInfectionScenario(id)
            : api.getInfectionProfile(id))
      ).data;
      if (
        !(await verify(v, t)) ||
        v.content_hash !== row.content_hash ||
        v.governance.status !== row.status ||
        v.governance.revision !== row.revision
      )
        throw Error();
      if (current(t) && directory.value === list && list.items.some((r) => canonical(r) === listed))
        record.value = clone(v);
    });
  }
  async function verify(v, t) {
    return kind.value === "profile"
      ? verifyProfile(v, { current: () => current(t) })
      : kind.value === "scenario"
        ? verifyScenario(v, { current: () => current(t) })
        : verifyRegistryRecord(v, { kind: kind.value, current: () => current(t) });
  }
  async function loadDepartments(t) {
    const all = [];
    let p = 1,
      total = null;
    do {
      const v = (await g.getInfectionDepartments({ page: p, size: 100 })).data;
      if (
        !(await g.verifyInfectionDepartmentDirectory(v, {
          page: p,
          size: 100,
          current: () => current(t),
        })) ||
        (total !== null && total !== v.total)
      )
        throw Error();
      total = v.total;
      all.push(...v.items);
      p++;
    } while (all.length < total && current(t));
    if (
      !current(t) ||
      all.length !== total ||
      new Set(all.map((r) => r.department_id)).size !== total
    )
      throw Error();
    departments.value = all;
    return all;
  }
  function openForm(name, purpose, value = {}, fields = []) {
    ++epoch;
    busy.value = false;
    formName.value = name;
    formPurpose.value = purpose;
    form.value = clone(value);
    locked.value = fields;
    mutation.value = null;
    error.value = "";
    full.value = false;
    emit("invalidate");
  }
  function create() {
    if (!manage.value) return;
    record.value = null;
    piece.value = null;
    preview.value = null;
    if (kind.value === "grant") openForm("GrantCreate", "create");
    else if (kind.value === "definition") openForm("DefinitionCreate", "create");
    else if (kind.value === "review") openForm("SnapshotCreate", "preview");
    else if (kind.value === "snapshot") openForm("SnapshotCreate", "snapshot");
  }
  async function previewRoots() {
    const request = clone(form.value);
    if (!api.infectionRequestValid("SnapshotCreate", request)) return;
    return operation(
      async (t) => {
        const v = (await api.previewInfectionRoots(request)).data;
        if (
          !(await g.verifyInfectionRootPreview(v, request, { current: () => current(t) })) ||
          !same(form.value, request)
        )
          throw Error();
        if (current(t)) {
          preview.value = v;
          form.value = null;
          formName.value = null;
          formPurpose.value = null;
        }
      },
      { clearBody: false }
    );
  }
  async function prepareReview(proof) {
    const p = preview.value;
    if (!manage.value || !p?.originals.some((r) => same(r, proof))) return;
    const t = ticket(),
      d = p.definition,
      value = {
        case_id: proof.original.case_id,
        original_content_hash: proof.content_hash,
        definition_id: d.payload.definition_id,
        definition_content_hash: d.content_hash,
        definition_governance_hash: d.governance_hash,
      };
    for (const f of ["infection_type", "pathogen"])
      value[f] = {
        original_state: state(proof.original[f]),
        original_value_hash: await digest(proof.original[f]),
      };
    if (!current(t) || preview.value !== p) return;
    openForm("CaseReviewCreate", "create", value, [
      "case_id",
      "original_content_hash",
      "definition_id",
      "definition_content_hash",
      "definition_governance_hash",
      "infection_type.original_state",
      "infection_type.original_value_hash",
      "pathogen.original_state",
      "pathogen.original_value_hash",
    ]);
    lookups.value = {
      "infection_type.reviewed_code": d.payload.infection_type_codes.map((value) => ({
        value,
        label: value,
      })),
      "pathogen.reviewed_code": d.payload.pathogen_codes.map((value) => ({ value, label: value })),
    };
  }
  async function prepareScenario() {
    const p = piece.value;
    if (!manage.value || p?.part !== "public") return;
    return operation(
      async (t) => {
        const items = await loadDepartments(t);
        if (!current(t) || piece.value !== p) return;
        const b = {
          snapshot_id: p.metadata.snapshot_id,
          source_id: p.value.source_id,
          private_collection_hash: p.metadata.private_hash,
          public_source_hash: p.metadata.public_hash,
          witness_hash: p.metadata.witness_hash,
        };
        openForm("ScenarioCreate", "scenario", { source_binding: b }, ["source_binding"]);
        lookups.value = {
          "department_ids.*": items.map((r) => ({
            value: r.department_id,
            label: (r.recorded_name ?? "原科室名称null") + " · " + r.department_id,
          })),
        };
      },
      { clearBody: false }
    );
  }
  async function prepareProfile() {
    const r = record.value;
    if (!manage.value || kind.value !== "definition" || !r?.eligible) return;
    return operation(
      async (t) => {
        const impl = (await g.getInfectionImplementation()).data;
        if (!same(impl, fixed.implementation)) throw Error();
        const ds = await loadDepartments(t);
        if (!current(t) || record.value !== r) return;
        const implementationHash = await digest(impl);
        if (!current(t) || record.value !== r) return;
        openForm(
          "ProfileCreate",
          "profile",
          {
            expected_implementation_hash: implementationHash,
            scope: {
              definition_id: r.record_id,
              definition_content_hash: r.content_hash,
              definition_governance_hash: r.governance_hash,
            },
          },
          [
            "expected_implementation_hash",
            "scope.definition_id",
            "scope.definition_content_hash",
            "scope.definition_governance_hash",
          ]
        );
        lookups.value = {
          "scope.department_ids.*": ds.map((d) => ({
            value: d.department_id,
            label: (d.recorded_name ?? "原名称null") + " · " + d.department_id,
          })),
        };
      },
      { clearBody: false }
    );
  }
  function govern(revoke = false) {
    const r = record.value;
    if (!manage.value || !r?.governance) return;
    const value = g.reviewForm(r);
    openForm(
      revoke
        ? "CAS"
        : ["scenario", "profile"].includes(kind.value)
          ? "ScenarioReview"
          : "GovernReview",
      revoke ? "revoke" : "review",
      value,
      ["expected_revision", "expected_content_hash", "expected_governance_hash"]
    );
    mutation.value = { record: clone(r), kind: kind.value };
  }
  async function prepareConfiguration() {
    const r = record.value;
    if (!manage.value || kind.value !== "profile" || !r?.eligible) return;
    return operation(
      async (t) => {
        const v = (await api.getInfectionConfiguration({ management: true })).data;
        if (
          !(await g.verifyInfectionConfiguration(v, { current: () => current(t) })) ||
          !current(t)
        )
          throw Error();
        openForm(
          "LocalConfigWrite",
          "configuration",
          {
            expected_feature_revision: v.feature_revision,
            expected_selection_revision: v.selection_revision,
            profile_id: r.profile_id,
          },
          ["expected_feature_revision", "expected_selection_revision", "profile_id"]
        );
      },
      { clearBody: false }
    );
  }
  async function submit() {
    if (!manage.value || !formValid.value) return;
    const request = clone(form.value),
      name = formName.value,
      purpose = formPurpose.value,
      target = mutation.value;
    return operation(
      async (t) => {
        let v;
        if (purpose === "review" || purpose === "revoke") {
          const r = target.record,
            id = r.record_id ?? r.scenario_id ?? r.profile_id,
            functions =
              target.kind === "scenario"
                ? [api.reviewInfectionScenario, api.revokeInfectionScenario]
                : target.kind === "profile"
                  ? [api.reviewInfectionProfile, api.revokeInfectionProfile]
                  : [
                      (id, body) => api.reviewInfectionRegistry(target.kind, id, body),
                      (id, body) => api.revokeInfectionRegistry(target.kind, id, body),
                    ];
          v = (await functions[purpose === "revoke" ? 1 : 0](id, request)).data;
          if (purpose === "revoke" && target.kind === "scenario") {
            if (
              !g.infectionDirectoryValid("scenario", {
                items: [v],
                total: 1,
                page: 1,
                size: 20,
                clinical_body_included: false,
              }) ||
              v.status !== "revoked" ||
              v.revision !== r.governance.revision + 1 ||
              v.scenario_id !== r.scenario_id ||
              v.snapshot_id !== r.payload.source_binding.snapshot_id ||
              v.content_hash !== r.content_hash ||
              v.plan_hash !== r.payload.plan_hash ||
              v.recipe_hash !== r.payload.recipe_hash ||
              v.implementation_hash !== r.payload.implementation_hash ||
              v.recorded_at !== r.payload.recorded_at
            )
              throw Error();
          } else if (
            !(await verify(v, t)) ||
            !g.infectionMutationMatches(r, v, request, { revoke: purpose === "revoke" })
          )
            throw Error();
        } else if (purpose === "configuration") {
          v = (await api.configureInfectionLocal(request)).data;
          if (
            !(await g.verifyInfectionConfiguration(v, { current: () => current(t) })) ||
            v.feature_revision !== request.expected_feature_revision + 1 ||
            v.selection_revision !== request.expected_selection_revision + 1 ||
            ![
              "profile_id",
              "enabled",
              "allowed_roles",
              "validation_status",
              "validation_note",
              "daily_limit",
            ].every((k) =>
              same(v[k], k === "validation_note" && request[k] === null ? "" : request[k])
            )
          )
            throw Error();
        } else if (purpose === "scenario") {
          v = (await api.createInfectionScenario(request)).data;
          if (
            !(await verifyScenario(v, { current: () => current(t) })) ||
            !["source_binding", "basis_note"].every((k) => same(v.payload[k], request[k])) ||
            !same(
              v.payload.departments.map((d) => d.department_id),
              request.department_ids
            ) ||
            !["windows", "pathogen_code", "alpha_decimal"].every((k) =>
              same(v.payload.plan[k], request[k])
            )
          )
            throw Error();
        } else if (purpose === "profile") {
          v = (await api.createInfectionProfile(request)).data;
          if (
            !(await verifyProfile(v, { current: () => current(t) })) ||
            !Object.keys(request).every((k) => same(v.payload[k], request[k]))
          )
            throw Error();
        } else if (purpose === "snapshot") {
          v = (await api.createInfectionSnapshot(request)).data;
          if (!api.infectionSnapshotMetadataValid(v)) throw Error();
        } else {
          v = (
            await api.createInfectionRegistry(
              name === "GrantCreate"
                ? "grant"
                : name === "DefinitionCreate"
                  ? "definition"
                  : "review",
              request
            )
          ).data;
          if (
            !(await verifyRegistryRecord(v, { current: () => current(t) })) ||
            !Object.keys(request).every((k) => same(v.payload[k], request[k]))
          )
            throw Error();
        }
        if (!current(t) || !same(form.value, request)) return;
        if (["scenario", "profile"].includes(purpose)) kind.value = purpose;
        form.value = null;
        formName.value = null;
        mutation.value = null;
        directory.value = null;
        preview.value = null;
        full.value = false;
        if (purpose === "configuration") configuration.value = v;
        else record.value = v;
        piece.value = null;
        emit("source-changed");
        emit("invalidate");
      },
      { clearBody: false }
    );
  }
  function select() {
    const r = record.value;
    if (!r || kind.value !== "scenario" || !r.eligible || r.governance.status !== "published")
      return;
    const value = clone(r);
    clear({ notify: false });
    emit("select", value);
  }
  function browseScenarios() {
    const id = piece.value?.metadata.snapshot_id;
    if (!id) return;
    kind.value = "scenario";
    snapshotFilter.value = id;
    refresh();
  }
  watch(
    identity,
    () => {
      snapshotFilter.value = null;
      clear({ all: true });
    },
    { immediate: true, flush: "sync" }
  );
  watch(
    kind,
    () => {
      snapshotFilter.value = null;
      clear({ all: true });
    },
    { flush: "sync" }
  );
  onDeactivated(() => clear({ all: true }));
  onBeforeUnmount(() => clear({ all: true, notify: false }));
  return {
    kind,
    page,
    directory,
    record,
    piece,
    preview,
    full,
    busy,
    error,
    form,
    formName,
    formPurpose,
    currentSchema,
    locked,
    lookups,
    configuration,
    allowed,
    manage,
    options,
    rows,
    total,
    formValid,
    refresh,
    read,
    clear,
    create,
    previewRoots,
    prepareReview,
    prepareScenario,
    prepareProfile,
    govern,
    prepareConfiguration,
    submit,
    select,
    browseScenarios,
  };
}
