import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import { supportCanonical, supportId } from "@/api/inpatientSupport";
import { getDrugLabelSource, verifyDrugLabelSource } from "@/api/ai/drugLabelSources";
import { drugLabelReferencesValid, drugLabelTaskInputValid } from "@/api/ai/drugLabelResults";
import {
  drugLabelInitialInputValid,
  drugLabelTaskSourceAnchors,
  drugLabelTaskReceiptValid,
  verifyDrugLabelTaskPreview,
  previewDrugLabelTask,
  createDrugLabelTask,
  getDrugLabelTaskHistory,
  readVerifiedDrugLabelTask,
  cancelDrugLabelTask,
  feedbackDrugLabelTask,
} from "@/api/ai/drugLabelTasks";
const KEY = "drug_label_extraction",
  clone = (v) => JSON.parse(JSON.stringify(v)),
  own = (v, k) => Object.hasOwn(v, k);
export function useDrugLabelAssistant(props) {
  const store = useStore(),
    mounted = ref(false),
    kept = ref(true),
    closed = ref(false),
    inputKey = ref(0),
    selection = ref(null),
    inputAvailable = ref(false),
    question = ref(""),
    questionExplicit = ref(false),
    questionNull = ref(false),
    preview = ref(false),
    wantTrace = ref(false),
    previewData = ref(null),
    previewOpen = ref(false),
    previewRaw = ref(false),
    run = ref(null),
    trace = ref(null),
    lastRunId = ref(null),
    history = ref([]),
    busy = ref(false),
    message = ref(""),
    error = ref(""),
    feedbackOutcome = ref(null),
    feedbackComment = ref("");
  const token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => JSON.stringify(store.state.user?.permissions || [])),
    username = computed(() => store.state.user?.username || ""),
    role = computed(() => {
      const r = store.state.user?.permissions || [];
      return r.includes("super_admin")
        ? "super_admin"
        : r.includes("pharmacist")
          ? "pharmacist"
          : null;
    }),
    sessionAllowed = computed(() => !!token.value && !!role.value),
    superUser = computed(() => role.value === "super_admin");
  const mode = computed(
      () =>
        props.featureKey === KEY &&
        props.feature?.key === KEY &&
        props.feature.input_mode === "drug_label_evidence"
    ),
    scopeValid = computed(
      () =>
        props.patientId === null &&
        [null, ""].includes(props.encounterRef) &&
        (props.pharmaceuticalId === null ||
          (Number.isSafeInteger(props.pharmaceuticalId) &&
            props.pharmaceuticalId > 0 &&
            props.pharmaceuticalId <= 2147483647))
    );
  const initialValid = computed(
    () =>
      drugLabelInitialInputValid(props.initialInput) &&
      (props.initialReferences === null ||
        (typeof props.initialReferences === "object" &&
          !Array.isArray(props.initialReferences) &&
          [Object.prototype, null].includes(Object.getPrototypeOf(props.initialReferences)) &&
          (Object.keys(props.initialReferences).length === 0 ||
            drugLabelReferencesValid(props.initialReferences)))) &&
      (!props.initialReferences?.drug_label_source_binding_id ||
        !props.initialInput?.drug_label_source_binding_id ||
        props.initialReferences.drug_label_source_binding_id ===
          props.initialInput.drug_label_source_binding_id)
  );
  const initialReferences = computed(() =>
      initialValid.value
        ? props.initialReferences?.drug_label_source_binding_id
          ? props.initialReferences
          : props.initialInput?.drug_label_source_binding_id
            ? { drug_label_source_binding_id: props.initialInput.drug_label_source_binding_id }
            : {}
        : {}
    ),
    referenceKey = computed(() => {
      try {
        return supportCanonical([props.initialInput ?? null, props.initialReferences]);
      } catch {
        return "invalid";
      }
    });
  const active = computed(
      () =>
        mounted.value &&
        kept.value &&
        props.active &&
        !closed.value &&
        sessionAllowed.value &&
        mode.value &&
        scopeValid.value &&
        initialValid.value
    ),
    configured = computed(
      () =>
        props.feature?.provider_configured === true &&
        Array.isArray(props.feature.allowed_roles) &&
        props.feature.allowed_roles.length <= 64 &&
        props.feature.allowed_roles.every(
          (v) => typeof v === "string" && v.length > 0 && v.length <= 64
        ) &&
        new Set(props.feature.allowed_roles).size === props.feature.allowed_roles.length &&
        props.feature.allowed_roles.includes(role.value) &&
        typeof props.feature.enabled === "boolean" &&
        ["unreviewed", "pilot", "validated", "suspended"].includes(props.feature.validation_status)
    );
  const taskInput = computed(() => {
      if (!selection.value || !inputAvailable.value) return null;
      const value = { ...selection.value.references };
      if (questionExplicit.value || question.value !== "")
        value.question = questionNull.value ? null : question.value;
      return drugLabelTaskInputValid(value) ? value : null;
    }),
    canGenerate = computed(
      () =>
        active.value &&
        configured.value &&
        taskInput.value !== null &&
        (props.feature.enabled || (superUser.value && preview.value))
    ),
    pending = computed(
      () =>
        run.value &&
        (["queued", "running"].includes(run.value.status) ||
          (run.value.status === "cancelled" && run.value.usage_receipt_status === "pending"))
    );
  let epoch = 0,
    previewEpoch = 0,
    timer = null,
    initialQuestionPending = true,
    quiet = 0,
    lastInput = null,
    lastReceipt = null,
    lastPreview = null;
  const capture = () => ({
      epoch,
      token: token.value,
      roles: roles.value,
      username: username.value,
      refs: referenceKey.value,
      sku: props.pharmaceuticalId,
    }),
    ticket = () => {
      epoch++;
      return capture();
    },
    current = (t) =>
      active.value &&
      t.epoch === epoch &&
      t.token === token.value &&
      t.roles === roles.value &&
      t.username === username.value &&
      t.refs === referenceKey.value &&
      t.sku === props.pharmaceuticalId;
  function stop() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }
  function clearDerived({ keepHistory = false, keepLast = false, keepError = false } = {}) {
    epoch++;
    previewEpoch++;
    stop();
    previewOpen.value = false;
    previewData.value = null;
    previewRaw.value = false;
    run.value = null;
    trace.value = null;
    if (!keepLast) lastRunId.value = null;
    if (!keepHistory) history.value = [];
    busy.value = false;
    lastInput = lastReceipt = lastPreview = null;
    message.value = "";
    feedbackOutcome.value = null;
    feedbackComment.value = "";
    if (!keepError) error.value = "";
  }
  function clearAll({ keepError = false } = {}) {
    clearDerived({ keepError });
    selection.value = null;
    inputAvailable.value = false;
    quiet++;
    try {
      question.value = "";
      questionExplicit.value = false;
      questionNull.value = false;
      preview.value = false;
      wantTrace.value = false;
    } finally {
      quiet--;
    }
    inputKey.value++;
  }
  function invalidateSelection() {
    inputAvailable.value = false;
    if (
      !selection.value &&
      !run.value &&
      !trace.value &&
      !previewData.value &&
      !history.value.length &&
      !busy.value
    )
      return;
    selection.value = null;
    clearDerived({ keepError: true });
  }
  function availability(value) {
    if (value === true) inputAvailable.value = true;
    else invalidateSelection();
  }
  function close() {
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
    if ([401, 403, 409].includes(status)) {
      clearAll();
      if (status !== 409) closed.value = true;
    } else clearDerived();
    error.value = [401, 403].includes(status)
      ? "当前登录或药师/Super权限失效，任务与完整原文已清除。"
      : status === 409
        ? "当前来源、签署、任务或配置已改变，请重新明确读取；旧正文未恢复。"
        : "完整来源、任务、逐字结果或冻结摘要无法核对，未展示未核实内容。";
  }
  async function selected(value) {
    if (!active.value) return;
    clearDerived();
    selection.value = null;
    const t = ticket();
    busy.value = true;
    try {
      if (
        !drugLabelReferencesValid(value) ||
        (initialReferences.value.drug_label_source_binding_id &&
          value.drug_label_source_binding_id !==
            initialReferences.value.drug_label_source_binding_id)
      )
        throw new Error("来源选择无效");
      const row = (await getDrugLabelSource(value.drug_label_source_binding_id)).data;
      if (
        !(await verifyDrugLabelSource(row, {
          pharmaceuticalId: props.pharmaceuticalId,
          role: role.value,
          execution: true,
          current: () => current(t),
        })) ||
        row.snapshot.source_binding_id !== value.drug_label_source_binding_id
      )
        throw new Error("当前完整来源或身份不符");
      if (current(t))
        selection.value = { references: clone(value), source: drugLabelTaskSourceAnchors(row) };
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function closePreview(done) {
    previewEpoch++;
    previewOpen.value = false;
    previewData.value = null;
    previewRaw.value = false;
    if (typeof done === "function") done();
  }
  async function inspect() {
    if (!canGenerate.value || busy.value) return;
    const t = capture(),
      p = ++previewEpoch,
      input = clone(taskInput.value),
      chosen = clone(selection.value);
    previewOpen.value = true;
    previewData.value = null;
    previewRaw.value = false;
    busy.value = true;
    try {
      const value = (await previewDrugLabelTask(input)).data;
      if (!current(t) || p !== previewEpoch || !previewOpen.value) return;
      if (
        !(await verifyDrugLabelTaskPreview(value, chosen, {
          current: () => current(t) && p === previewEpoch && previewOpen.value,
        }))
      )
        throw new Error("来源预览无效");
      if (current(t) && p === previewEpoch && previewOpen.value) previewData.value = clone(value);
    } catch (cause) {
      if (p === previewEpoch) failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function read(id, t) {
    const value = await readVerifiedDrugLabelTask(id, {
      selection: selection.value,
      receipt: lastReceipt,
      expectedInput: lastInput,
      preview: lastPreview,
      trace: wantTrace.value && superUser.value,
      allowFrozenAudit: superUser.value,
      current: () => current(t),
    });
    if (!current(t) || !value) return;
    lastRunId.value = id;
    run.value = value.run;
    trace.value = value.trace;
    if (pending.value) {
      stop();
      timer = setTimeout(async () => {
        timer = null;
        if (!current(t)) return;
        try {
          await read(id, t);
        } catch (cause) {
          failed(cause, t);
        }
      }, 2000);
    } else stop();
  }
  async function submit() {
    if (!canGenerate.value || busy.value) return;
    const input = clone(taskInput.value),
      flag = preview.value;
    clearDerived();
    const t = ticket();
    busy.value = true;
    try {
      const receipt = (await createDrugLabelTask(input, flag)).data;
      if (!current(t)) return;
      if (
        !drugLabelTaskReceiptValid(receipt, {
          sourceId: selection.value.references.drug_label_source_binding_id,
          preview: flag,
        })
      )
        throw new Error("本次明确提交短回执不符");
      lastInput = input;
      lastReceipt = receipt;
      lastPreview = flag;
      await read(receipt.run_id, t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function refresh() {
    if (!active.value || !selection.value || !lastRunId.value || busy.value) return;
    stop();
    const id = lastRunId.value,
      t = ticket();
    busy.value = true;
    try {
      await read(id, t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function loadHistory() {
    if (!active.value || !selection.value || busy.value) return;
    clearDerived();
    const t = ticket();
    busy.value = true;
    try {
      const rows = (
        await getDrugLabelTaskHistory(selection.value.references.drug_label_source_binding_id)
      ).data;
      if (!current(t)) return;
      if (
        !Array.isArray(rows) ||
        rows.length > 100 ||
        new Set(rows.map((r) => r.run_id)).size !== rows.length ||
        !rows.every((row) =>
          drugLabelTaskReceiptValid(row, {
            sourceId: selection.value.references.drug_label_source_binding_id,
          })
        )
      )
        throw new Error("历史任务目录范围不符");
      history.value = clone(rows);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openRun(id) {
    if (!active.value || !selection.value || !supportId(id) || busy.value) return;
    clearDerived({ keepHistory: true });
    const t = ticket();
    busy.value = true;
    try {
      await read(id, t);
    } catch (cause) {
      failed(cause, t);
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
    stop();
    const id = run.value.run_id,
      t = ticket();
    busy.value = true;
    try {
      await cancelDrugLabelTask(id);
      if (current(t)) await read(id, t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function feedback() {
    if (!active.value || run.value?.status !== "succeeded" || busy.value) return;
    const t = ticket(),
      id = run.value.run_id;
    busy.value = true;
    try {
      await feedbackDrugLabelTask(id, feedbackOutcome.value, feedbackComment.value);
      if (current(t))
        message.value = "已明确保存人工反馈；字段仍未审核，未更新药品目录、知识或临床规则。";
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function clearResult() {
    if (run.value || trace.value || previewData.value || busy.value)
      clearDerived({ keepLast: true, keepError: true });
  }
  watch(
    question,
    () => {
      if (quiet) return;
      questionExplicit.value = true;
      questionNull.value = false;
      clearDerived();
    },
    { flush: "sync" }
  );
  watch(
    [preview, wantTrace],
    () => {
      if (!quiet) clearDerived();
    },
    { flush: "sync" }
  );
  watch(
    () => previewOpen.value,
    (value) => {
      if (!value) {
        previewEpoch++;
        previewData.value = null;
        previewRaw.value = false;
      }
    },
    { flush: "sync" }
  );
  function seedQuestion() {
    if (initialQuestionPending && active.value) {
      initialQuestionPending = false;
      quiet++;
      try {
        questionExplicit.value = own(props.initialInput || {}, "question");
        questionNull.value = props.initialInput?.question === null;
        question.value = props.initialInput?.question ?? "";
      } finally {
        quiet--;
      }
    }
  }
  watch(
    [
      token,
      roles,
      username,
      () => props.patientId,
      () => props.encounterRef,
      () => props.pharmaceuticalId,
      () => props.active,
      kept,
    ],
    () => {
      initialQuestionPending = false;
      clearAll();
      closed.value = false;
    },
    { flush: "sync" }
  );
  watch(
    [() => props.featureKey, () => props.feature],
    () => {
      clearAll();
      closed.value = false;
      seedQuestion();
    },
    { deep: true, flush: "sync" }
  );
  watch(
    referenceKey,
    () => {
      clearAll();
      closed.value = false;
      initialQuestionPending = true;
      seedQuestion();
    },
    { flush: "sync" }
  );
  onMounted(() => {
    mounted.value = true;
    seedQuestion();
  });
  onActivated(() => {
    kept.value = true;
  });
  onDeactivated(() => {
    kept.value = false;
    clearAll();
  });
  onBeforeUnmount(() => {
    mounted.value = false;
    clearAll();
  });
  return {
    role,
    sessionAllowed,
    superUser,
    mode,
    scopeValid,
    initialValid,
    initialReferences,
    active,
    closed,
    inputKey,
    selection,
    question,
    preview,
    wantTrace,
    previewData,
    previewOpen,
    previewRaw,
    run,
    trace,
    lastRunId,
    history,
    busy,
    message,
    error,
    feedbackOutcome,
    feedbackComment,
    canGenerate,
    selected,
    availability,
    invalidateSelection,
    inspect,
    closePreview,
    submit,
    refresh,
    loadHistory,
    openRun,
    cancel,
    feedback,
    clearResult,
    close,
    reopen,
  };
}
