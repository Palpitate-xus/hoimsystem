import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import { supportId } from "@/api/inpatientSupport";
import { verifyDocumentOriginal } from "@/api/ai/documentEvidence";
import {
  documentTaskInputValid,
  documentTaskReceiptValid,
  verifyDocumentTaskPreview,
  previewDocumentTask,
  createDocumentTask,
  getDocumentTaskHistory,
  readVerifiedDocumentTask,
  cancelDocumentTask,
  feedbackDocumentTask,
} from "@/api/ai/documentExtractionTasks";
const KEY = "guideline_ingestion",
  clone = (v) => JSON.parse(JSON.stringify(v)),
  own = (v, k) => Object.hasOwn(v, k);
export function useDocumentExtractionAssistant(props) {
  const store = useStore(),
    mountedState = ref(false),
    keptActive = ref(true),
    closed = ref(false),
    inputKey = ref(0),
    selection = ref(null),
    question = ref(""),
    preview = ref(false),
    previewData = ref(null),
    previewOpen = ref(false),
    evidenceOpen = ref(false),
    run = ref(null),
    trace = ref(null),
    history = ref([]),
    busy = ref(false),
    message = ref(""),
    error = ref(""),
    feedbackOutcome = ref("accepted"),
    feedbackComment = ref("");
  const token = computed(() => store.state.user?.accessToken),
    roles = computed(() => JSON.stringify(store.state.user?.permissions)),
    username = computed(() => store.state.user?.username || "");
  const superUser = computed(
    () =>
      typeof token.value === "string" &&
      token.value.length > 0 &&
      Array.isArray(store.state.user?.permissions) &&
      store.state.user.permissions.includes("super_admin")
  );
  const mode = computed(
      () =>
        props.featureKey === KEY &&
        props.feature?.key === KEY &&
        props.feature.input_mode === "document_extraction"
    ),
    scopeValid = computed(() => props.patientId === null && props.encounterRef === ""),
    initialValid = computed(() => documentTaskInputValid(props.initialInput, { allowEmpty: true })),
    initialReferences = computed(() =>
      initialValid.value && own(props.initialInput, "document_original_id")
        ? { document_original_id: props.initialInput.document_original_id }
        : {}
    );
  const active = computed(
    () =>
      mountedState.value &&
      props.active === true &&
      keptActive.value &&
      !closed.value &&
      superUser.value &&
      mode.value &&
      scopeValid.value &&
      initialValid.value
  );
  const taskInput = computed(() => {
    if (!selection.value) return null;
    const input = { document_original_id: selection.value.references.document_original_id };
    if (question.value !== "") input.question = question.value;
    return documentTaskInputValid(input) ? input : null;
  });
  const configured = computed(
    () =>
      props.feature?.provider_configured === true &&
      typeof props.feature.enabled === "boolean" &&
      ["unreviewed", "pilot", "validated", "suspended"].includes(props.feature.validation_status)
  );
  const canGenerate = computed(
    () =>
      active.value &&
      configured.value &&
      taskInput.value !== null &&
      ((props.feature.enabled === true && props.feature.validation_status === "validated") ||
        preview.value === true)
  );
  const pending = computed(
    () =>
      run.value &&
      (["queued", "running"].includes(run.value.status) ||
        (run.value.status === "cancelled" && run.value.usage_receipt_status === "pending"))
  );
  let initialQuestionPending = true,
    epoch = 0,
    previewEpoch = 0,
    timer = null,
    lastInput = null,
    lastReceipt = null,
    lastPreview = null;
  function stop() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }
  const capture = () => ({
    epoch,
    token: token.value,
    roles: roles.value,
    username: username.value,
    originalId: selection.value?.references.document_original_id,
    content: selection.value?.original.content_hash,
    governance: selection.value?.original.governance_hash,
  });
  const ticket = () => {
    epoch++;
    return capture();
  };
  const current = (t) =>
    active.value &&
    t.epoch === epoch &&
    t.token === token.value &&
    t.roles === roles.value &&
    t.username === username.value &&
    t.originalId === selection.value?.references.document_original_id &&
    t.content === selection.value?.original.content_hash &&
    t.governance === selection.value?.original.governance_hash;
  function clearDerived() {
    epoch++;
    previewEpoch++;
    stop();
    previewOpen.value = false;
    previewData.value = null;
    evidenceOpen.value = false;
    run.value = null;
    trace.value = null;
    history.value = [];
    busy.value = false;
    lastInput = lastReceipt = lastPreview = null;
    error.value = "";
    message.value = "";
    feedbackComment.value = "";
  }
  function clearAll() {
    clearDerived();
    selection.value = null;
    question.value = "";
    preview.value = false;
    inputKey.value++;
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
    error.value =
      status === 401 || status === 403
        ? "当前登录或超级管理员权限失效，任务与原文资料已清除。"
        : status === 409
          ? "当前原件、任务或配置已变化，未自动重试；请重新选择并核对。"
          : "完整原文、任务范围、冻结Prompt或结果未能核对，未展示未核实内容。";
  }
  async function selected(value) {
    clearDerived();
    selection.value = null;
    if (!value || !active.value) return;
    const t = ticket();
    try {
      const id = value.references?.document_original_id,
        row = value.original;
      if (
        value.ready !== true ||
        !supportId(id) ||
        row?.snapshot.original_id !== id ||
        (own(initialReferences.value, "document_original_id") &&
          initialReferences.value.document_original_id !== id) ||
        !(await verifyDocumentOriginal(row, { current: () => current(t) })) ||
        !row.eligible
      )
        throw new Error("明确原文选择无效");
      if (current(t)) selection.value = clone(value);
    } catch (cause) {
      failed(cause, t);
    }
  }
  function closePreview(done) {
    previewEpoch++;
    previewOpen.value = false;
    previewData.value = null;
    evidenceOpen.value = false;
    if (typeof done === "function") done();
  }
  async function inspect() {
    if (!canGenerate.value || busy.value) return;
    const t = capture(),
      p = ++previewEpoch,
      input = clone(taskInput.value),
      original = clone(selection.value.original);
    previewOpen.value = true;
    previewData.value = null;
    evidenceOpen.value = false;
    busy.value = true;
    try {
      const data = (await previewDocumentTask(input)).data;
      if (!current(t) || p !== previewEpoch || !previewOpen.value) return;
      if (
        !(await verifyDocumentTaskPreview(data, input, original, {
          current: () => current(t) && p === previewEpoch && previewOpen.value,
        }))
      )
        throw new Error("完整原文预览无效");
      if (current(t) && p === previewEpoch && previewOpen.value) previewData.value = data;
    } catch (cause) {
      if (p === previewEpoch) failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function read(id, t) {
    const result = await readVerifiedDocumentTask(id, {
      original: selection.value.original,
      receipt: lastReceipt,
      expectedInput: lastInput,
      preview: lastPreview,
      current: () => current(t),
    });
    if (!current(t) || !result) return;
    run.value = result.run;
    trace.value = result.trace;
    if (pending.value) {
      stop();
      timer = setTimeout(async () => {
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
    clearDerived();
    const t = ticket(),
      input = clone(taskInput.value),
      flag = preview.value;
    busy.value = true;
    try {
      const receipt = (await createDocumentTask(input, flag)).data;
      if (!current(t)) return;
      if (!documentTaskReceiptValid(receipt, { originalId: t.originalId, preview: flag }))
        throw new Error("原短回执不符");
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
    if (!active.value || !run.value || busy.value) return;
    stop();
    const id = run.value.run_id,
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
      const rows = (await getDocumentTaskHistory(t.originalId)).data;
      if (!current(t)) return;
      if (
        !Array.isArray(rows) ||
        rows.length > 100 ||
        new Set(rows.map((r) => r.run_id)).size !== rows.length ||
        !rows.every((row) => documentTaskReceiptValid(row, { originalId: t.originalId }))
      )
        throw new Error("原文任务历史范围不符");
      history.value = rows;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openRun(id) {
    if (!active.value || !selection.value || !supportId(id) || busy.value) return;
    clearDerived();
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
      await cancelDocumentTask(id);
      if (current(t)) await read(id, t);
    } catch (cause) {
      failed(cause, t);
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
      await feedbackDocumentTask(id, feedbackOutcome.value, feedbackComment.value);
      if (current(t)) message.value = "反馈已提交。";
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  watch([question, preview], () => clearDerived(), { flush: "sync" });
  watch(
    () => previewOpen.value,
    (value) => {
      if (!value) {
        previewEpoch++;
        previewData.value = null;
        evidenceOpen.value = false;
      }
    },
    { flush: "sync" }
  );
  function seedQuestion() {
    if (initialQuestionPending && active.value) {
      initialQuestionPending = false;
      question.value = props.initialInput?.question ?? "";
    }
  }
  watch(
    [
      token,
      roles,
      username,
      () => props.patientId,
      () => props.encounterRef,
      () => props.active,
      keptActive,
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
    ([key, feature], [oldKey, oldFeature]) => {
      const first =
        initialQuestionPending &&
        oldFeature === null &&
        (key === oldKey || (oldKey === "" && key === KEY));
      clearAll();
      closed.value = false;
      if (first) seedQuestion();
      else initialQuestionPending = false;
    },
    { deep: true, flush: "sync" }
  );
  watch(
    () => props.initialInput,
    () => {
      clearAll();
      closed.value = false;
      initialQuestionPending = true;
      seedQuestion();
      if (props.feature !== null && !active.value) initialQuestionPending = false;
    },
    { deep: true, flush: "sync" }
  );
  onMounted(() => {
    mountedState.value = true;
    seedQuestion();
  });
  onActivated(() => {
    keptActive.value = true;
  });
  onDeactivated(() => {
    keptActive.value = false;
    clearAll();
  });
  onBeforeUnmount(() => {
    mountedState.value = false;
    clearAll();
  });
  return {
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
    previewData,
    previewOpen,
    evidenceOpen,
    run,
    trace,
    history,
    busy,
    message,
    error,
    feedbackOutcome,
    feedbackComment,
    canGenerate,
    pending,
    selected,
    inspect,
    closePreview,
    submit,
    refresh,
    loadHistory,
    openRun,
    cancel,
    feedback,
    clearResult: clearDerived,
    close,
    reopen,
  };
}
