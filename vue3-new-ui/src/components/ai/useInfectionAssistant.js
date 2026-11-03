import { computed, onBeforeUnmount, onDeactivated, ref, watch } from "vue";
import { useStore } from "vuex";
import { getInfectionScenario, infectionReferencesValid } from "@/api/ai/infectionClusterSources";
import { canonical, fixed, keys, same, verifyScenario } from "@/api/ai/infectionClusterProofs";
import {
  cancelInfectionTask,
  createInfectionTask,
  getInfectionTask,
  getInfectionTasks,
  infectionTaskDirectoryValid,
  previewInfectionTask,
  readInfectionTaskParts,
  verifyInfectionAcknowledgement,
  verifyInfectionCancellation,
  verifyInfectionContext,
  verifyInfectionTaskMetadata,
} from "@/api/ai/infectionClusterTasks";
export function infectionFeatureValid(f) {
  return (
    !!f &&
    f.number === 78 &&
    f.key === "infection_cluster" &&
    f.engine === "prediction" &&
    f.scope === "hospital" &&
    f.input_mode === "infection_cluster_evidence" &&
    same(f.source_reference_keys, ["infection_cluster_scenario_id"]) &&
    f.implementation_status === "local_fixed_recipe" &&
    f.external_provider_required === false &&
    f.external_model_transfer === false &&
    same(f.implementation_descriptor, fixed.implementation) &&
    Number.isSafeInteger(f.revision) &&
    f.revision >= 0 &&
    typeof f.enabled === "boolean" &&
    Array.isArray(f.allowed_roles) &&
    f.allowed_roles.length > 0 &&
    new Set(f.allowed_roles).size === f.allowed_roles.length &&
    f.allowed_roles.every((r) =>
      [
        "admin",
        "super_admin",
        "director",
        "doctor",
        "nurse",
        "cashier",
        "pharmacist",
        "guide",
        "patient",
        "lab_technician",
        "registrar",
      ].includes(r)
    )
  );
}
export function useInfectionAssistant(props, emit) {
  const store = useStore(),
    references = ref({}),
    available = ref(false),
    metadata = ref(null),
    detail = ref(null),
    context = ref(null),
    error = ref(""),
    busy = ref(false),
    history = ref(null),
    page = ref(1),
    childKey = ref(0),
    previewMode = ref(false);
  let epoch = 0;
  const actorRoles = computed(
      () => store.getters["user/permissions"] ?? store.state.user?.permissions ?? []
    ),
    inputValid = computed(
      () =>
        props.initialInput === null ||
        keys(props.initialInput, []) ||
        infectionReferencesValid(props.initialInput)
    ),
    foreignScope = computed(
      () =>
        (props.patientId !== null && props.patientId !== undefined) ||
        (props.encounterRef !== null &&
          props.encounterRef !== undefined &&
          props.encounterRef !== "") ||
        (props.departmentId !== null && props.departmentId !== undefined) ||
        (props.pharmaceuticalId !== null && props.pharmaceuticalId !== undefined)
    ),
    modeValid = computed(
      () =>
        props.featureKey === "infection_cluster" &&
        infectionFeatureValid(props.feature) &&
        inputValid.value &&
        !foreignScope.value
    ),
    identity = computed(() =>
      canonical({
        active: props.active,
        input: props.initialInput,
        patient: props.patientId ?? null,
        encounter: props.encounterRef ?? null,
        department: props.departmentId ?? null,
        sku: props.pharmaceuticalId ?? null,
        feature: props.feature ?? null,
        key: props.featureKey,
        token: store.state.user?.accessToken ?? null,
        name: store.state.user?.username ?? null,
        roles: actorRoles.value,
      })
    ),
    authenticated = computed(
      () => props.active && !!store.state.user?.accessToken && modeValid.value
    ),
    executionRole = computed(
      () =>
        authenticated.value &&
        actorRoles.value.some(
          (r) =>
            ["admin", "super_admin", "director"].includes(r) &&
            props.feature.allowed_roles.includes(r)
        )
    ),
    canPreviewUnvalidated = computed(
      () => executionRole.value && actorRoles.value.includes("super_admin")
    ),
    canCreate = computed(
      () =>
        executionRole.value &&
        available.value &&
        infectionReferencesValid(references.value) &&
        props.feature.local_configuration_verified === true &&
        props.feature.configuration_governor_current === true &&
        ((previewMode.value && canPreviewUnvalidated.value) ||
          (props.feature.enabled && props.feature.validation_status === "validated"))
    );
  function clear({ all = false, notify = true } = {}) {
    ++epoch;
    metadata.value = null;
    detail.value = null;
    context.value = null;
    busy.value = false;
    error.value = "";
    if (all) {
      references.value = {};
      available.value = false;
      history.value = null;
      previewMode.value = false;
      page.value = 1;
      childKey.value++;
    }
    if (notify) emit("invalidate");
  }
  function unavailable() {
    references.value = {};
    available.value = false;
    detail.value = null;
    context.value = null;
    ++epoch;
    busy.value = false;
    emit("invalidate");
  }
  function selection(v) {
    if (!infectionReferencesValid(v)) {
      unavailable();
      return;
    }
    references.value = JSON.parse(canonical(v));
    available.value = false;
    clear();
  }
  function availability(v) {
    available.value =
      v === true && infectionReferencesValid(references.value) && executionRole.value;
    if (!available.value) {
      ++epoch;
      detail.value = null;
      context.value = null;
      busy.value = false;
    }
  }
  async function operation(fn, { retainMetadata = false } = {}) {
    if (!authenticated.value) return;
    const e = ++epoch,
      i = identity.value,
      current = () => e === epoch && i === identity.value && authenticated.value;
    busy.value = true;
    error.value = "";
    detail.value = null;
    context.value = null;
    if (!retainMetadata) metadata.value = null;
    try {
      await fn(current);
    } catch {
      if (current()) {
        detail.value = null;
        context.value = null;
        error.value = "当前来源、完整任务或统计核对失败；仅保留已核验技术状态，须显式重读。";
        emit("invalidate");
      }
    } finally {
      if (current()) busy.value = false;
    }
  }
  async function currentSelection(current) {
    const id = references.value.infection_cluster_scenario_id,
      v = (await getInfectionScenario(id)).data;
    if (
      !current() ||
      !(await verifyScenario(v, { requirePublished: true, current })) ||
      !current() ||
      v.scenario_id !== id
    )
      throw Error();
    return id;
  }
  async function preview() {
    if (!canCreate.value) return;
    return operation(async (current) => {
      const id = await currentSelection(current),
        v = (
          await previewInfectionTask({
            infection_cluster_scenario_id: id,
            preview: previewMode.value,
          })
        ).data;
      if (!(await verifyInfectionContext(v, { scenarioId: id, current })) || !current())
        throw Error();
      context.value = JSON.parse(canonical(v));
    });
  }
  async function create() {
    if (!canCreate.value) return;
    return operation(async (current) => {
      const id = await currentSelection(current),
        ack = (
          await createInfectionTask({
            infection_cluster_scenario_id: id,
            preview: previewMode.value,
          })
        ).data;
      if (!current() || !verifyInfectionAcknowledgement(ack)) throw Error();
      const v = (await getInfectionTask(ack.run_id)).data;
      if (!verifyInfectionTaskMetadata(v, { runId: ack.run_id, scenarioId: id, current }))
        throw Error();
      if (current()) {
        metadata.value = JSON.parse(canonical(v));
        emit("task-created", ack);
      }
    });
  }
  async function inspect(row, { clinical = false } = {}) {
    if (!verifyInfectionTaskMetadata(row)) return;
    const listed = history.value?.items.find((r) => r.run_id === row.run_id);
    if ((listed && !same(listed, row)) || (!listed && metadata.value !== row)) return;
    return operation(async (current) => {
      const v = (await getInfectionTask(row.run_id)).data;
      if (
        !verifyInfectionTaskMetadata(v, {
          runId: row.run_id,
          scenarioId: row.scenario_id,
          current,
        }) ||
        ![
          "snapshot_id",
          "profile_id",
          "created_at",
          "source_hash",
          "source_bytes",
          "preview",
        ].every((k) => same(v[k], row[k]))
      )
        throw Error();
      if (!current()) return;
      metadata.value = JSON.parse(canonical(v));
      if (clinical) {
        if (!executionRole.value) throw Error();
        const parts = await readInfectionTaskParts(row.run_id, { current });
        if (!current() || !same(v, parts.metadata)) throw Error();
        detail.value = parts;
      }
    });
  }
  async function refresh() {
    if (!metadata.value) return;
    return inspect(metadata.value);
  }
  async function cancel() {
    const row = metadata.value;
    if (!row || !["queued", "running"].includes(row.status)) return;
    return operation(async (current) => {
      const ack = (await cancelInfectionTask(row.run_id)).data;
      if (!current() || !verifyInfectionCancellation(ack, row.run_id)) throw Error();
      const v = (await getInfectionTask(row.run_id)).data;
      if (
        !verifyInfectionTaskMetadata(v, {
          runId: row.run_id,
          scenarioId: row.scenario_id,
          current,
        }) ||
        v.status !== "cancelled" ||
        ![
          "snapshot_id",
          "profile_id",
          "created_at",
          "source_hash",
          "source_bytes",
          "preview",
        ].every((k) => same(v[k], row[k]))
      )
        throw Error();
      if (current()) {
        metadata.value = JSON.parse(canonical(v));
        emit("task-changed", v);
      }
    });
  }
  async function loadHistory() {
    return operation(async (current) => {
      const scenarioId = infectionReferencesValid(references.value)
          ? references.value.infection_cluster_scenario_id
          : null,
        v = (await getInfectionTasks({ page: page.value, size: 20, scenarioId })).data;
      if (!infectionTaskDirectoryValid(v, { page: page.value, size: 20, scenarioId }) || !current())
        throw Error();
      history.value = JSON.parse(canonical(v));
    });
  }
  function invalidateParts() {
    detail.value = null;
  }
  watch(identity, () => clear({ all: true }), { immediate: true, flush: "sync" });
  watch(previewMode, () => clear());
  onDeactivated(() => clear({ all: true }));
  onBeforeUnmount(() => clear({ all: true, notify: false }));
  return {
    references,
    available,
    metadata,
    detail,
    context,
    error,
    busy,
    history,
    page,
    childKey,
    previewMode,
    modeValid,
    authenticated,
    executionRole,
    canPreviewUnvalidated,
    canCreate,
    clear,
    unavailable,
    selection,
    availability,
    preview,
    create,
    inspect,
    refresh,
    cancel,
    loadHistory,
    invalidateParts,
  };
}
