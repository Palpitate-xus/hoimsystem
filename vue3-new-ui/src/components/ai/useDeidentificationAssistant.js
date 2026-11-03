import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from "vue";
import { useStore } from "vuex";
import {
  deidentificationPolicy,
  deidentificationScopeValid,
  verifyDeidentificationSource,
  getDeidentificationCase,
} from "@/api/ai/deidentificationSources";
import { deidentificationCanonical as canonical, pick, same } from "@/api/ai/deidentificationCore";
import {
  deidentificationReferencesValid,
  deidentificationTaskInputValid,
  previewDeidentificationTask,
  createDeidentificationTask,
  getDeidentificationTask,
  getDeidentificationTaskSource,
  getDeidentificationTaskResult,
  getDeidentificationTaskTechnical,
  getDeidentificationTaskTrace,
  cancelDeidentificationTask,
} from "@/api/ai/deidentificationTasks";
import {
  verifyDeidentificationContext,
  verifyDeidentificationQueuedReceipt,
  verifyDeidentificationRun,
  verifyDeidentificationResultPart,
  verifyDeidentificationTrace,
  verifyDeidentificationTechnical,
} from "@/api/ai/deidentificationResults";
import { deidentificationWireValue } from "@/api/ai/deidentificationWire";
const clone = (v) => JSON.parse(JSON.stringify(v)),
  KEY = "deidentification";
export function useDeidentificationAssistant(props, emit) {
  const store = useStore(),
    kept = ref(true),
    closed = ref(false),
    busy = ref(false),
    selection = ref(null),
    question = ref(
      props.initialInput && Object.hasOwn(props.initialInput, "question")
        ? props.initialInput.question
        : ""
    ),
    preview = ref(false),
    auditOnly = ref(false),
    previewOpen = ref(false),
    previewData = ref(null),
    previewTextOpen = ref(false),
    view = ref(null),
    safeTechnical = ref(null),
    error = ref(""),
    runId = ref(""),
    inputKey = ref(0),
    initialAllowed = ref(true);
  let alive = true,
    epoch = 0,
    previewEpoch = 0,
    timer = null,
    selectedVersion = 0,
    initializationPending = true;
  const token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => store.state.user?.permissions),
    username = computed(() => store.state.user?.username || ""),
    superUser = computed(() => Array.isArray(roles.value) && roles.value.includes("super_admin")),
    userAllowed = computed(
      () =>
        !!token.value &&
        Array.isArray(roles.value) &&
        roles.value.every((v) => typeof v === "string") &&
        roles.value.some((r) => deidentificationPolicy.source_roles.includes(r))
    ),
    mode = computed(
      () =>
        props.featureKey === KEY &&
        props.feature?.key === KEY &&
        props.feature.input_mode === "deidentification_evidence"
    );
  const scopeRequest = computed(() => {
      const r = { ...props.scope, patient_id: props.patientId };
      return deidentificationScopeValid(r) ? r : null;
    }),
    initialValid = computed(() => {
      const i = props.initialInput,
        r = props.initialReferences;
      if (r !== null && r !== undefined && !deidentificationReferencesValid(r)) return false;
      if (
        i !== null &&
        i !== undefined &&
        (!i ||
          typeof i !== "object" ||
          Array.isArray(i) ||
          (Object.keys(i).length && !deidentificationTaskInputValid(i)))
      )
        return false;
      return (
        !i?.deidentification_case_id ||
        !r ||
        i.deidentification_case_id === r.deidentification_case_id
      );
    }),
    initialReferences = computed(() =>
      initialAllowed.value && initialValid.value
        ? props.initialReferences ||
          (props.initialInput && Object.hasOwn(props.initialInput, "deidentification_case_id")
            ? { deidentification_case_id: props.initialInput.deidentification_case_id }
            : null)
        : null
    );
  const active = computed(
      () =>
        alive &&
        props.active &&
        kept.value &&
        !closed.value &&
        userAllowed.value &&
        mode.value &&
        scopeRequest.value !== null &&
        initialValid.value
    ),
    taskInput = computed(() => {
      if (!selection.value) return null;
      const input = { deidentification_case_id: selection.value.case_id, question: question.value };
      return deidentificationTaskInputValid(input) ? input : null;
    }),
    configured = computed(
      () =>
        props.feature?.provider_configured === true &&
        ["unreviewed", "pilot", "validated", "suspended"].includes(
          props.feature.validation_status
        ) &&
        Array.isArray(props.feature.allowed_roles) &&
        props.feature.allowed_roles.length > 0 &&
        new Set(props.feature.allowed_roles).size === props.feature.allowed_roles.length &&
        props.feature.allowed_roles.every((r) => deidentificationPolicy.source_roles.includes(r))
    ),
    canGenerate = computed(
      () =>
        active.value &&
        !auditOnly.value &&
        configured.value &&
        taskInput.value !== null &&
        props.feature.validation_status !== "suspended" &&
        ((superUser.value && preview.value) ||
          (props.feature.enabled === true &&
            roles.value.some((r) => props.feature.allowed_roles.includes(r))))
    ),
    pending = computed(
      () =>
        view.value &&
        (["queued", "running"].includes(view.value.run.data.status) ||
          (view.value.run.data.status === "cancelled" &&
            view.value.run.data.usage_receipt.model_call_attempted === null))
    );
  const fingerprint = () =>
      canonical([
        props.scope,
        props.patientId,
        props.feature,
        props.featureKey,
        props.initialInput,
        props.initialReferences,
        props.active,
        auditOnly.value,
        token.value,
        roles.value,
        username.value,
      ]),
    ticket = () => ({
      epoch,
      fingerprint: fingerprint(),
      caseId: selection.value?.case_id ?? null,
    }),
    current = (t) =>
      active.value &&
      t.epoch === epoch &&
      t.fingerprint === fingerprint() &&
      t.caseId === (selection.value?.case_id ?? null);
  function stop() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }
  function clearDerived() {
    epoch++;
    previewEpoch++;
    stop();
    busy.value = false;
    view.value = null;
    safeTechnical.value = null;
    previewOpen.value = false;
    previewData.value = null;
    previewTextOpen.value = false;
    error.value = "";
    emit("run-change", null);
  }
  function clearAll() {
    selectedVersion++;
    clearDerived();
    selection.value = null;
    question.value = "";
    preview.value = false;
    auditOnly.value = false;
    runId.value = "";
    inputKey.value++;
    emit("availability", false);
  }
  function fail(e, t) {
    if (!current(t)) return;
    const id = runId.value;
    clearAll();
    runId.value = id;
    initialAllowed.value = false;
    error.value = [401, 403].includes(e?.response?.status)
      ? "当前项目、逐患者用途或会话已失效，完整正文、候选和选择已清除。可单独请求安全技术用量。"
      : "当前整件来源、任务或配置无法核对；未重试模型，旧正文和候选已清除。";
  }
  async function selected(refs) {
    selectedVersion++;
    if (refs === null && selection.value === null && view.value === null && !busy.value) {
      emit("availability", false);
      return;
    }
    clearDerived();
    selection.value = null;
    runId.value = "";
    emit("availability", false);
    if (!active.value || refs === null) return;
    const version = selectedVersion,
      t = ticket();
    busy.value = true;
    try {
      if (!deidentificationReferencesValid(refs)) throw new Error("完整来源引用无效");
      const row = (
        await getDeidentificationCase(refs.deidentification_case_id, { audit_only: false })
      ).data;
      if (!current(t) || version !== selectedVersion) return;
      if (
        !(await verifyDeidentificationSource(row, {
          scope: scopeRequest.value,
          auditOnly: false,
          current: () => current(t) && version === selectedVersion,
        })) ||
        !row.eligible ||
        row.case_id !== refs.deidentification_case_id
      )
        throw new Error("当前整件来源不符");
      if (!current(t) || version !== selectedVersion) return;
      selection.value = pick(row, [
        "case_id",
        "source_id",
        "content_hash",
        "governance_hash",
        "scope_id",
        "collection_digest",
        "parent_binding_hash",
        "manifest_hash",
      ]);
      emit("availability", true);
    } catch (e) {
      fail(e, t);
    } finally {
      if (t.epoch === epoch) busy.value = false;
    }
  }
  function unavailable() {
    if (selection.value !== null || view.value !== null || busy.value) {
      clearDerived();
      selection.value = null;
      runId.value = "";
      emit("availability", false);
    }
  }
  async function freshSelection(t) {
    if (!selection.value) throw new Error("尚未明确选择");
    const original = clone(selection.value),
      row = (await getDeidentificationCase(original.case_id, { audit_only: false })).data;
    if (!current(t)) return false;
    if (
      !(await verifyDeidentificationSource(row, {
        scope: scopeRequest.value,
        auditOnly: false,
        current: () => current(t),
      })) ||
      !row.eligible ||
      !same(pick(row, Object.keys(original)), original)
    )
      throw new Error("来源已改变");
    return current(t);
  }
  function expected(id) {
    return {
      scope: props.scope,
      patientId: props.patientId,
      ...(id ? { runId: id } : {}),
      ...(selection.value
        ? { references: { deidentification_case_id: selection.value.case_id } }
        : {}),
    };
  }
  function closePreview() {
    previewEpoch++;
    previewOpen.value = false;
    previewData.value = null;
    previewTextOpen.value = false;
    busy.value = false;
  }
  async function inspect() {
    if (!canGenerate.value || busy.value) return;
    const t = ticket(),
      p = ++previewEpoch;
    previewOpen.value = true;
    previewData.value = null;
    previewTextOpen.value = false;
    busy.value = true;
    try {
      if (!(await freshSelection(t)) || p !== previewEpoch || !previewOpen.value) return;
      const value = await previewDeidentificationTask(clone(taskInput.value), {
        preview: preview.value,
      });
      const live = () => current(t) && p === previewEpoch && previewOpen.value;
      if (!live()) return;
      if (!(await verifyDeidentificationContext(value, expected(), { current: live })))
        throw new Error("本次预览不符");
      if (live()) previewData.value = value;
    } catch (e) {
      if (p === previewEpoch) fail(e, t);
    } finally {
      if (current(t) && p === previewEpoch) busy.value = false;
    }
  }
  async function read(id, t) {
    const source = await getDeidentificationTaskSource(id, { audit_only: auditOnly.value });
    if (!current(t)) return;
    const [run, technical] = await Promise.all([
      getDeidentificationTask(id, { audit_only: auditOnly.value }),
      getDeidentificationTaskTechnical(id),
    ]);
    if (!current(t)) return;
    if (
      !(await verifyDeidentificationRun(run, source, technical, expected(id), {
        current: () => current(t),
        auditOnly: auditOnly.value,
      }))
    )
      throw new Error("完整任务无法核对");
    const resultPart =
      run.data.status === "succeeded"
        ? await getDeidentificationTaskResult(id, { audit_only: auditOnly.value })
        : null;
    if (!current(t)) return;
    if (
      resultPart !== null &&
      !(await verifyDeidentificationResultPart(resultPart, run, source, technical, expected(id), {
        current: () => current(t),
        auditOnly: auditOnly.value,
      }))
    )
      throw new Error("拆分结果无法核对");
    if (!current(t)) return;
    view.value = { run, sourcePart: source, technical, resultPart, trace: null };
    safeTechnical.value = null;
    emit("run-change", clone(run.data));
    if (pending.value) {
      stop();
      timer = setTimeout(async () => {
        if (!current(t)) return;
        try {
          await read(id, t);
        } catch (e) {
          fail(e, t);
        }
      }, 2000);
    } else stop();
  }
  async function submit() {
    if (!canGenerate.value || busy.value) return;
    clearDerived();
    const t = ticket();
    busy.value = true;
    try {
      if (!(await freshSelection(t))) return;
      const ack = await createDeidentificationTask(clone(taskInput.value), {
        preview: preview.value,
      });
      if (!current(t)) return;
      if (!verifyDeidentificationQueuedReceipt(ack)) throw new Error("排队回执无效");
      runId.value = ack.data.run_id;
      await read(runId.value, t);
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function refresh() {
    if (!active.value || busy.value || !runId.value) return;
    stop();
    const t = ticket();
    busy.value = true;
    try {
      await read(runId.value, t);
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function cancel() {
    if (
      !active.value ||
      auditOnly.value ||
      busy.value ||
      !view.value ||
      !["queued", "running"].includes(view.value.run.data.status)
    )
      return;
    stop();
    const id = view.value.run.data.run_id,
      t = ticket();
    busy.value = true;
    try {
      const receipt = await cancelDeidentificationTask(id);
      if (!current(t)) return;
      if (
        !verifyDeidentificationTechnical(receipt, { runId: id }) ||
        receipt.data.status !== "cancelled"
      )
        throw new Error("取消回执无效");
      await read(id, t);
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function technical() {
    if (!active.value || busy.value || !runId.value) return;
    clearDerived();
    const t = ticket();
    busy.value = true;
    try {
      const value = await getDeidentificationTaskTechnical(runId.value);
      if (!current(t)) return;
      if (!verifyDeidentificationTechnical(value, { runId: runId.value }))
        throw new Error("技术回执无效");
      safeTechnical.value = value;
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function trace() {
    if (!active.value || !superUser.value || !view.value || busy.value) return;
    const t = ticket(),
      original = view.value;
    busy.value = true;
    try {
      const value = await getDeidentificationTaskTrace(original.run.data.run_id);
      if (!current(t)) return;
      if (
        !(await verifyDeidentificationTrace(
          value,
          original.run,
          original.sourcePart,
          original.technical,
          expected(original.run.data.run_id),
          { current: () => current(t), allowAudit: true }
        ))
      )
        throw new Error("完整审计不符");
      if (current(t)) view.value = { ...original, trace: value };
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function changeRunId(value) {
    clearDerived();
    runId.value = value;
  }
  function close() {
    initializationPending = false;
    initialAllowed.value = false;
    closed.value = true;
    clearAll();
  }
  function reopen() {
    closed.value = false;
    initialAllowed.value = false;
    clearAll();
  }
  watch(
    [question, preview, auditOnly],
    () => {
      if (view.value !== null || previewOpen.value || busy.value) clearDerived();
    },
    { flush: "sync" }
  );
  watch(
    [
      () => props.scope,
      () => props.patientId,
      () => props.featureKey,
      () => props.feature,
      () => props.active,
      token,
      roles,
      username,
      kept,
    ],
    () => {
      const first =
        initializationPending && mode.value && scopeRequest.value !== null && initialValid.value;
      clearAll();
      initialAllowed.value = first;
      if (first) {
        initializationPending = false;
        question.value =
          props.initialInput && Object.hasOwn(props.initialInput, "question")
            ? props.initialInput.question
            : "";
      }
    },
    { deep: true, flush: "sync" }
  );
  watch(
    [() => props.initialReferences, () => props.initialInput],
    () => {
      clearAll();
      initialAllowed.value = true;
      question.value =
        props.initialInput && Object.hasOwn(props.initialInput, "question")
          ? props.initialInput.question
          : "";
    },
    { deep: true, flush: "sync" }
  );
  onActivated(() => {
    kept.value = true;
  });
  onDeactivated(() => {
    kept.value = false;
    initialAllowed.value = false;
    clearAll();
  });
  onBeforeUnmount(() => {
    alive = false;
    clearAll();
  });
  return {
    mode,
    userAllowed,
    scopeRequest,
    initialValid,
    active,
    configured,
    canGenerate,
    superUser,
    initialReferences,
    closed,
    inputKey,
    selection,
    question,
    preview,
    auditOnly,
    previewOpen,
    previewData,
    previewTextOpen,
    view,
    safeTechnical,
    error,
    runId,
    busy,
    pending,
    selected,
    unavailable,
    inspect,
    closePreview,
    submit,
    refresh,
    cancel,
    technical,
    trace,
    changeRunId,
    close,
    reopen,
    deidentificationWireValue,
  };
}
