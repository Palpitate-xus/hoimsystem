import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import {
  rcaSame,
  rcaKeys,
  rcaId,
  rcaPositive,
  getRcaCase,
  verifyRcaCase,
} from "@/api/ai/rcaEvidenceSources";
export const rcaInitialReferencesValid = (v) =>
  v === null ||
  v === undefined ||
  (typeof v === "object" &&
    !Array.isArray(v) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(v)) &&
    (rcaKeys(v, []) || (rcaKeys(v, ["rca_evidence_case_id"]) && rcaId(v.rca_evidence_case_id))));
export const rcaCaseAnchors = (v) => ({
  case_id: v.immutable.case_id,
  event_id: v.immutable.event_id,
  patient_id_at_capture: v.immutable.patient_id_at_capture,
  content_hash: v.content_hash,
  governance_hash: v.governance_hash,
  collection_hash: v.immutable.capture.collection_hash,
  recorded_at: v.immutable.recorded_at,
});
export function useRcaEvidenceSourceInput(props, emit) {
  const store = useStore(),
    kept = ref(true),
    mounted = ref(false),
    selected = ref(null),
    directoryScope = ref(null),
    open = ref(false),
    busy = ref(false),
    error = ref("");
  let version = 0;
  const identity = computed(() =>
      JSON.stringify([
        store.state.user?.accessToken,
        store.state.user?.permissions,
        store.state.user?.username,
      ])
    ),
    references = computed(() => {
      try {
        return JSON.stringify(props.initialReferences);
      } catch {
        return "invalid";
      }
    }),
    valid = computed(
      () =>
        rcaInitialReferencesValid(props.initialReferences) &&
        (props.eventId === null || rcaPositive(props.eventId)) &&
        (props.expectedPatientId === undefined ||
          props.expectedPatientId === null ||
          rcaPositive(props.expectedPatientId))
    ),
    authorized = computed(
      () =>
        mounted.value &&
        kept.value &&
        props.active &&
        valid.value &&
        !!store.state.user?.accessToken &&
        (store.state.user?.permissions || []).includes("super_admin")
    );
  const preset = computed(() =>
      valid.value ? props.initialReferences?.rca_evidence_case_id || null : null
    ),
    panelEvent = computed(
      () => props.eventId ?? directoryScope.value?.eventId ?? selected.value?.event_id ?? null
    ),
    panelPatient = computed(() =>
      props.expectedPatientId === undefined
        ? directoryScope.value
          ? directoryScope.value.expectedPatientId
          : selected.value?.patient_id_at_capture
        : props.expectedPatientId
    );
  const ticket = () => ({
      version: ++version,
      identity: identity.value,
      refs: references.value,
      event: props.eventId,
      patient: props.expectedPatientId,
    }),
    current = (t) =>
      authorized.value &&
      t.version === version &&
      t.identity === identity.value &&
      t.refs === references.value &&
      t.event === props.eventId &&
      t.patient === props.expectedPatientId;
  function clear({ close = false, notify = true } = {}) {
    version++;
    selected.value = null;
    busy.value = false;
    if (close) {
      open.value = false;
      directoryScope.value = null;
    }
    emit("availability", false);
    if (notify) emit("invalidate");
  }
  async function read(id, candidate = null) {
    if (!authorized.value || !rcaId(id)) return;
    clear({ close: true });
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      const row = (await getRcaCase(id)).data;
      if (
        !(await verifyRcaCase(row, { current: () => current(t) })) ||
        !row.eligible ||
        row.immutable.case_id !== id ||
        (props.eventId !== null && row.immutable.event_id !== props.eventId) ||
        (props.expectedPatientId !== undefined &&
          row.immutable.patient_id_at_capture !== props.expectedPatientId) ||
        (candidate && !rcaSame(rcaCaseAnchors(candidate), rcaCaseAnchors(row)))
      )
        throw new Error("当前原件或范围已变");
      if (!current(t)) return;
      selected.value = rcaCaseAnchors(row);
      emit("scope-change", {
        eventId: selected.value.event_id,
        expectedPatientId: selected.value.patient_id_at_capture,
      });
      emit("selection", { rca_evidence_case_id: id });
      emit("availability", true);
    } catch (e) {
      if (current(t)) {
        clear({ close: true });
        error.value = "当前事件用途、患者用途或完整Case无法核对；旧选择未恢复。";
      }
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function select(row) {
    if (row?.eligible) return read(row.immutable.case_id, row);
  }
  function show() {
    if (!authorized.value) return;
    const next = { eventId: panelEvent.value, expectedPatientId: panelPatient.value };
    clear();
    directoryScope.value = next;
    error.value = "";
    open.value = true;
  }
  function reread() {
    const id = selected.value?.case_id || preset.value;
    if (id) return read(id);
  }
  watch(
    [
      identity,
      references,
      () => props.eventId,
      () => props.expectedPatientId,
      () => props.active,
      kept,
    ],
    () => {
      error.value = "";
      clear({ close: true });
      emit("scope-change", { eventId: props.eventId, expectedPatientId: props.expectedPatientId });
    },
    { flush: "sync" }
  );
  onMounted(() => {
    mounted.value = true;
    clear({ notify: false });
  });
  onActivated(() => {
    kept.value = true;
  });
  onDeactivated(() => {
    kept.value = false;
  });
  onBeforeUnmount(() => {
    mounted.value = false;
    clear({ close: true, notify: false });
  });
  return {
    authorized,
    valid,
    preset,
    panelEvent,
    panelPatient,
    selected,
    open,
    busy,
    error,
    read,
    select,
    show,
    reread,
    clear,
  };
}
