import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import { chargeCaseReferencesValid, chargeScopeValid } from "@/api/ai/chargeReconciliationSources";
import {
  chargeTaskInputValid,
  chargeTaskMetadataValid,
  readCurrentChargeCase,
  previewChargeTask,
  verifyChargeTaskPreview,
  createChargeTask,
  readVerifiedChargeTask,
  getChargeTaskHistory,
  cancelChargeTask,
  feedbackChargeTask,
} from "@/api/ai/chargeReconciliationTasks";
const clone = (v) => JSON.parse(JSON.stringify(v)),
  KEY = "charge_reconciliation";
export function useChargeReconciliationAssistant(props, emit) {
  const store = useStore(),
    mounted = ref(false),
    keptActive = ref(true),
    closed = ref(false),
    inputKey = ref(0),
    selection = ref(null),
    question = ref(""),
    preview = ref(false),
    previewOpen = ref(false),
    previewData = ref(null),
    evidenceOpen = ref(false),
    run = ref(null),
    viewReferences = ref(null),
    history = ref([]),
    busy = ref(false),
    error = ref(""),
    message = ref(""),
    feedbackOutcome = ref("accepted"),
    feedbackComment = ref(""),
    initialAllowed = ref(true);
  const roles = computed(() =>
      Array.isArray(store.state.user?.permissions) ? store.state.user.permissions : []
    ),
    token = computed(() => store.state.user?.accessToken),
    username = computed(() => store.state.user?.username || ""),
    superUser = computed(() => roles.value.includes("super_admin")),
    userAllowed = computed(
      () =>
        typeof token.value === "string" &&
        token.value.length > 0 &&
        roles.value.some((r) => ["super_admin", "admin", "cashier", "director"].includes(r))
    ),
    mode = computed(
      () =>
        props.featureKey === KEY && props.feature?.key === KEY && props.feature.input_mode === KEY
    ),
    patientScope = computed(() => ({
      patient_id: props.patientId,
      admission_id: props.encounterRef,
    })),
    scopeValid = computed(() => chargeScopeValid(patientScope.value)),
    initialValid = computed(() => chargeTaskInputValid(props.initialInput, { allowEmpty: true })),
    initialReferences = computed(() =>
      initialAllowed.value &&
      initialValid.value &&
      Object.hasOwn(props.initialInput, "charge_case_id")
        ? { charge_case_id: props.initialInput.charge_case_id }
        : {}
    ),
    active = computed(
      () =>
        mounted.value &&
        keptActive.value &&
        props.active &&
        !closed.value &&
        userAllowed.value &&
        mode.value &&
        scopeValid.value &&
        initialValid.value
    );
  const taskInput = computed(() => {
      if (!selection.value) return null;
      const value = { charge_case_id: selection.value.case_snapshot_id };
      if (question.value !== "") value.question = question.value;
      return chargeTaskInputValid(value) ? value : null;
    }),
    configured = computed(
      () =>
        props.feature?.provider_configured === true &&
        typeof props.feature.enabled === "boolean" &&
        ["unreviewed", "pilot", "validated", "suspended"].includes(props.feature.validation_status)
    ),
    canGenerate = computed(
      () =>
        active.value &&
        configured.value &&
        taskInput.value !== null &&
        ((superUser.value && preview.value) ||
          (props.feature.enabled === true &&
            props.feature.validation_status === "validated" &&
            Array.isArray(props.feature.allowed_roles) &&
            roles.value.some((r) => props.feature.allowed_roles.includes(r))))
    ),
    pending = computed(
      () =>
        run.value &&
        (["queued", "running"].includes(run.value.status) ||
          (run.value.status === "cancelled" && run.value.usage_receipt_status === "pending"))
    );
  let epoch = 0,
    previewEpoch = 0,
    selectionVersion = 0,
    timer = null,
    lastInput = null,
    lastReceipt = null,
    lastPreview = null,
    initialQuestionPending = true;
  const identity = () =>
    JSON.stringify([
      props.patientId,
      props.encounterRef,
      props.active,
      props.featureKey,
      props.feature,
      props.initialInput,
      token.value,
      username.value,
      roles.value,
    ]);
  const capture = () => ({
      epoch,
      identity: identity(),
      selectedId: selection.value?.case_snapshot_id ?? null,
      content: selection.value?.content_hash ?? null,
      governance: selection.value?.governance_hash ?? null,
    }),
    ticket = () => {
      epoch++;
      return capture();
    },
    current = (t) =>
      active.value &&
      t.epoch === epoch &&
      t.identity === identity() &&
      t.selectedId === (selection.value?.case_snapshot_id ?? null) &&
      t.content === (selection.value?.content_hash ?? null) &&
      t.governance === (selection.value?.governance_hash ?? null);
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
    previewOpen.value = false;
    previewData.value = null;
    evidenceOpen.value = false;
    run.value = null;
    viewReferences.value = null;
    history.value = [];
    busy.value = false;
    error.value = "";
    message.value = "";
    feedbackComment.value = "";
    lastInput = lastReceipt = lastPreview = null;
    emit("run-change", null);
  }
  function clearAll() {
    selectionVersion++;
    clearDerived();
    selection.value = null;
    question.value = "";
    preview.value = false;
    inputKey.value++;
    emit("availability", false);
  }
  function close() {
    initialAllowed.value = false;
    initialQuestionPending = false;
    closed.value = true;
    clearAll();
  }
  function reopen() {
    closed.value = false;
    clearAll();
  }
  function failed(cause, t) {
    if (!current(t)) return;
    const status = cause?.response?.status;
    clearAll();
    initialAllowed.value = false;
    error.value = [401, 403].includes(status)
      ? "当前身份或本次住院授权已失效，完整任务与私有原文已清除。"
      : status === 409
        ? "当前完整账目、任务或配置已变化；未自动重试，请重新核对。"
        : "完整账目、任务或冻结结果未能核对，旧正文已清除。";
  }
  function hasDerived() {
    return (
      selection.value !== null ||
      run.value !== null ||
      previewOpen.value ||
      previewData.value !== null ||
      history.value.length > 0 ||
      busy.value
    );
  }
  async function selected(refs) {
    selectionVersion++;
    if (refs === null && !hasDerived()) {
      emit("availability", false);
      return;
    }
    clearDerived();
    selection.value = null;
    emit("availability", false);
    if (refs === null || !active.value) return;
    const version = selectionVersion,
      t = ticket();
    try {
      if (!chargeCaseReferencesValid(refs)) throw new Error("明确完整账目引用无效");
      const value = await readCurrentChargeCase(refs, patientScope.value, {
        current: () => current(t) && version === selectionVersion,
      });
      if (!current(t) || version !== selectionVersion || !value) return;
      selection.value = clone(value);
      emit("availability", true);
    } catch (e) {
      failed(e, t);
    }
  }
  function unavailable() {
    selectionVersion++;
    if (hasDerived()) clearDerived();
    selection.value = null;
    emit("availability", false);
  }
  function closePreview(done) {
    previewEpoch++;
    previewOpen.value = false;
    previewData.value = null;
    evidenceOpen.value = false;
    busy.value = false;
    if (typeof done === "function") done();
  }
  async function inspect() {
    if (!canGenerate.value || busy.value) return;
    const t = capture(),
      p = ++previewEpoch,
      input = clone(taskInput.value),
      original = clone(selection.value);
    previewOpen.value = true;
    previewData.value = null;
    evidenceOpen.value = false;
    busy.value = true;
    try {
      const fresh = await readCurrentChargeCase(
        { charge_case_id: original.case_snapshot_id },
        patientScope.value,
        { current: () => current(t) && p === previewEpoch && previewOpen.value }
      );
      if (!current(t) || p !== previewEpoch || !previewOpen.value || !fresh) return;
      if (
        fresh.content_hash !== original.content_hash ||
        fresh.governance_hash !== original.governance_hash
      )
        throw new Error("本次原件治理已改变");
      const data = (await previewChargeTask(patientScope.value, input)).data;
      if (!current(t) || p !== previewEpoch || !previewOpen.value) return;
      if (
        !(await verifyChargeTaskPreview(data, patientScope.value, original, {
          current: () => current(t) && p === previewEpoch && previewOpen.value,
        }))
      )
        throw new Error("完整账目预览无效");
      if (current(t) && p === previewEpoch && previewOpen.value) previewData.value = data;
    } catch (e) {
      if (p === previewEpoch) failed(e, t);
    } finally {
      if (current(t) && p === previewEpoch) busy.value = false;
    }
  }
  async function read(id, t, caseId) {
    const value = await readVerifiedChargeTask(id, patientScope.value, {
      caseId,
      receipt: lastReceipt,
      input: lastInput,
      preview: lastPreview,
      allowFrozenAudit: superUser.value,
      current: () => current(t),
    });
    if (!current(t) || !value) return;
    run.value = value.run;
    viewReferences.value = value.references;
    emit("run-change", clone(value.run));
    if (pending.value) {
      stop();
      timer = setTimeout(async () => {
        if (!current(t)) return;
        try {
          await read(id, t, caseId);
        } catch (e) {
          failed(e, t);
        }
      }, 2000);
    } else stop();
  }
  async function submit() {
    if (!canGenerate.value || busy.value) return;
    clearDerived();
    const t = ticket(),
      input = clone(taskInput.value),
      flag = preview.value;
    busy.value = true;
    try {
      const receipt = (await createChargeTask(patientScope.value, input, flag)).data;
      if (!current(t)) return;
      if (
        receipt.status !== "queued" ||
        !chargeTaskMetadataValid(receipt, patientScope.value, {
          caseId: input.charge_case_id,
          preview: flag,
        })
      )
        throw new Error("短任务回执与本次明确提交不符");
      lastReceipt = receipt;
      lastInput = input;
      lastPreview = flag;
      await read(receipt.run_id, t, input.charge_case_id);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function refresh() {
    if (!active.value || !run.value || !viewReferences.value || busy.value) return;
    const id = run.value.run_id,
      caseId = viewReferences.value.charge_case_id;
    stop();
    const t = ticket();
    busy.value = true;
    try {
      await read(id, t, caseId);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function loadHistory() {
    if (!active.value || busy.value) return;
    clearDerived();
    const t = ticket(),
      caseId = selection.value?.case_snapshot_id ?? null;
    busy.value = true;
    try {
      const rows = (await getChargeTaskHistory(patientScope.value, caseId)).data;
      if (!current(t)) return;
      if (
        !Array.isArray(rows) ||
        rows.length > 30 ||
        new Set(rows.map((r) => r.run_id)).size !== rows.length ||
        !rows.every((r) => chargeTaskMetadataValid(r, patientScope.value, { caseId }))
      )
        throw new Error("最近任务目录或实际住院范围不一致");
      history.value = clone(rows);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openRun(row) {
    if (!active.value || busy.value || !chargeTaskMetadataValid(row, patientScope.value)) return;
    clearDerived();
    const t = ticket();
    busy.value = true;
    try {
      await read(row.run_id, t, row.charge_case_id);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function cancel() {
    if (
      !active.value ||
      !run.value ||
      !["queued", "running"].includes(run.value.status) ||
      busy.value
    )
      return;
    const id = run.value.run_id,
      caseId = viewReferences.value.charge_case_id;
    stop();
    const t = ticket();
    busy.value = true;
    try {
      await cancelChargeTask(id);
      if (current(t)) await read(id, t, caseId);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function feedback() {
    if (!active.value || run.value?.status !== "succeeded" || busy.value) return;
    const id = run.value.run_id,
      t = ticket();
    busy.value = true;
    try {
      await feedbackChargeTask(id, feedbackOutcome.value, feedbackComment.value);
      if (current(t)) message.value = "人工反馈已明确保存；不确认财务结论，不改变收费或执行退款。";
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function inspectEvidence(value) {
    if (active.value) emit("inspect", value);
  }
  function seedQuestion() {
    if (initialQuestionPending && active.value) {
      initialQuestionPending = false;
      question.value = props.initialInput.question ?? "";
    }
  }
  watch([question, preview], clearDerived, { flush: "sync" });
  watch(
    [
      token,
      () => JSON.stringify(roles.value),
      username,
      () => props.patientId,
      () => props.encounterRef,
      () => props.active,
      keptActive,
    ],
    () => {
      initialAllowed.value = false;
      initialQuestionPending = false;
      clearAll();
      closed.value = false;
    },
    { flush: "sync" }
  );
  watch(
    [() => props.featureKey, () => props.feature],
    ([key, feature], [oldKey, oldFeature]) => {
      const first =
        initialQuestionPending && oldFeature === null && (oldKey === "" || key === oldKey);
      clearAll();
      closed.value = false;
      if (first) seedQuestion();
      else {
        initialAllowed.value = false;
        initialQuestionPending = false;
      }
    },
    { deep: true, flush: "sync" }
  );
  watch(
    () => props.initialInput,
    () => {
      clearAll();
      closed.value = false;
      initialAllowed.value = true;
      initialQuestionPending = true;
      seedQuestion();
    },
    { deep: true, flush: "post" }
  );
  onMounted(() => {
    mounted.value = true;
    seedQuestion();
  });
  onActivated(() => {
    keptActive.value = true;
  });
  onDeactivated(() => {
    keptActive.value = false;
    initialAllowed.value = false;
    clearAll();
  });
  onBeforeUnmount(() => {
    mounted.value = false;
    clearAll();
  });
  return {
    mode,
    userAllowed,
    superUser,
    scopeValid,
    initialValid,
    initialReferences,
    active,
    closed,
    inputKey,
    selection,
    question,
    preview,
    previewOpen,
    previewData,
    evidenceOpen,
    run,
    viewReferences,
    history,
    busy,
    error,
    message,
    feedbackOutcome,
    feedbackComment,
    canGenerate,
    pending,
    selected,
    unavailable,
    closePreview,
    inspect,
    submit,
    refresh,
    loadHistory,
    openRun,
    cancel,
    feedback,
    inspectEvidence,
    clearDerived,
    close,
    reopen,
  };
}
