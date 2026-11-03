import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import {
  deidentificationScopeValid,
  deidentificationPolicy,
  getDeidentificationCase,
  verifyDeidentificationSource,
} from "@/api/ai/deidentificationSources";
import { deidentificationReferencesValid } from "@/api/ai/deidentificationTasks";
import {
  deidentificationCanonical as canonical,
  keys,
  pick,
  same,
} from "@/api/ai/deidentificationCore";
export function useDeidentificationInput(props, emit) {
  const store = useStore(),
    kept = ref(true),
    mounted = ref(false),
    busy = ref(false),
    sourceOpen = ref(false),
    anchor = ref(null),
    error = ref("");
  let epoch = 0;
  const token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => store.state.user?.permissions),
    username = computed(() => store.state.user?.username || ""),
    authorized = computed(
      () =>
        props.active &&
        kept.value &&
        !!token.value &&
        Array.isArray(roles.value) &&
        roles.value.every((v) => typeof v === "string") &&
        roles.value.some((v) => deidentificationPolicy.source_roles.includes(v))
    );
  const scopeRequest = computed(() => {
      if (!keys(props.scope, ["scope_id", "scope_content_hash", "scope_governance_hash"]))
        return null;
      const r = { ...props.scope, patient_id: props.patientId };
      return deidentificationScopeValid(r) ? r : null;
    }),
    referencesValid = computed(
      () =>
        props.initialReferences === null ||
        props.initialReferences === undefined ||
        deidentificationReferencesValid(props.initialReferences)
    );
  const pending = computed(() =>
      deidentificationReferencesValid(props.initialReferences)
        ? props.initialReferences.deidentification_case_id
        : null
    ),
    available = computed(
      () =>
        authorized.value &&
        scopeRequest.value !== null &&
        referencesValid.value &&
        anchor.value !== null
    );
  const fingerprint = () => {
      try {
        return canonical([
          props.scope,
          props.patientId,
          props.initialReferences,
          props.active,
          token.value,
          roles.value,
          username.value,
        ]);
      } catch {
        return "!";
      }
    },
    current = (t) =>
      mounted.value &&
      authorized.value &&
      scopeRequest.value !== null &&
      referencesValid.value &&
      t.epoch === epoch &&
      t.fingerprint === fingerprint();
  function clear({ close = true, notify = true } = {}) {
    epoch++;
    busy.value = false;
    anchor.value = null;
    if (close) sourceOpen.value = false;
    if (notify && mounted.value) {
      emit("selection", null);
      emit("availability", false);
      emit("invalidate");
    }
  }
  async function readReference(reference, expected = null) {
    if (
      !authorized.value ||
      scopeRequest.value === null ||
      !referencesValid.value ||
      !deidentificationReferencesValid(reference)
    )
      return;
    clear({ close: false });
    const t = { epoch: ++epoch, fingerprint: fingerprint() };
    busy.value = true;
    error.value = "";
    try {
      const row = (
        await getDeidentificationCase(reference.deidentification_case_id, { audit_only: false })
      ).data;
      if (!current(t)) return;
      if (
        !(await verifyDeidentificationSource(row, {
          scope: scopeRequest.value,
          auditOnly: false,
          current: () => current(t),
        })) ||
        !row.eligible ||
        row.snapshot === null ||
        (expected !== null && !same(pick(row, Object.keys(expected)), expected))
      )
        throw new Error("来源引用或当前整件不符");
      if (!current(t)) return;
      anchor.value = pick(row, [
        "case_id",
        "source_id",
        "scope_id",
        "content_hash",
        "governance_hash",
        "collection_digest",
        "parent_binding_hash",
        "manifest_hash",
      ]);
      sourceOpen.value = false;
      emit("selection", { deidentification_case_id: row.case_id });
      emit("availability", true);
    } catch (e) {
      if (!current(t)) return;
      clear();
      error.value = [401, 403].includes(e?.response?.status)
        ? "当前项目、逐患者用途或会话不再允许本次读取，旧选择已清除。"
        : "当前完整来源、用途或明确引用无法核对，未保留旧选择。";
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function readPending() {
    if (pending.value !== null) readReference({ deidentification_case_id: pending.value });
  }
  function choose(value) {
    if (
      !value ||
      !keys(value, [
        "case_id",
        "source_id",
        "scope_id",
        "content_hash",
        "governance_hash",
        "collection_digest",
        "parent_binding_hash",
        "manifest_hash",
      ])
    )
      return;
    readReference({ deidentification_case_id: value.case_id }, value);
  }
  function openSources() {
    if (!authorized.value || scopeRequest.value === null || !referencesValid.value) return;
    clear();
    sourceOpen.value = true;
    error.value = "";
  }
  function invalidate() {
    clear({ close: false });
  }
  watch(
    [
      () => props.scope,
      () => props.patientId,
      () => props.initialReferences,
      () => props.active,
      token,
      roles,
      username,
      kept,
    ],
    () => {
      clear();
      error.value = "";
    },
    { deep: true, flush: "sync" }
  );
  onMounted(() => {
    mounted.value = true;
    emit("availability", false);
  });
  onDeactivated(() => {
    kept.value = false;
  });
  onActivated(() => {
    kept.value = true;
  });
  onBeforeUnmount(() => {
    mounted.value = false;
    clear({ notify: false });
  });
  return {
    authorized,
    scopeRequest,
    referencesValid,
    pending,
    available,
    busy,
    sourceOpen,
    anchor,
    error,
    readPending,
    openSources,
    choose,
    invalidate,
    clear: () => clear(),
  };
}
