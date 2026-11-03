import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import { useStore } from "vuex";
import { supportId as uuid } from "@/api/inpatientSupport";
import { verifyDocumentChangeScope, verifyDocumentChangeSource } from "@/api/ai/documentChanges";
import {
  documentChangeInitialInputValid,
  documentChangeReceiptValid,
  verifyDocumentChangePreview,
  readVerifiedDocumentChangeTask,
} from "@/api/ai/documentChangeTasks";
import {
  documentChangeTaskInputValid,
  previewDocumentChange,
  submitDocumentChange,
  getDocumentChangeRunHistory,
  cancelDocumentChange,
  feedbackDocumentChange,
} from "@/api/ai/documentChangeResults";
const KEY = "guideline_change_review",
  clone = (v) => JSON.parse(JSON.stringify(v)),
  own = (v, k) => Object.hasOwn(v, k);
export function useDocumentChangeAssistant(props) {
  const store = useStore(),
    mounted = ref(false),
    kept = ref(true),
    closed = ref(false),
    inputKey = ref(0),
    selection = shallowRef(null),
    question = ref(""),
    preview = ref(false),
    bundle = shallowRef(null),
    liveScope = shallowRef(null),
    history = ref([]),
    busy = ref(false),
    error = ref(""),
    message = ref(""),
    previewOpen = ref(false),
    previewData = shallowRef(null),
    evidenceOpen = ref(false),
    feedbackOutcome = ref("accepted"),
    feedbackComment = ref(""),
    allowInitial = ref(true);
  const token = computed(() => store.state.user?.accessToken),
    roles = computed(() => store.state.user?.permissions),
    username = computed(() => store.state.user?.username || ""),
    roleKey = computed(() => JSON.stringify(roles.value));
  const superUser = computed(
    () =>
      typeof token.value === "string" &&
      token.value.trim().length > 0 &&
      Array.isArray(roles.value) &&
      roles.value.includes("super_admin")
  );
  const mode = computed(
      () =>
        props.featureKey === KEY &&
        props.feature?.key === KEY &&
        props.feature?.input_mode === "document_change_evidence"
    ),
    scopeValid = computed(() => props.patientId === null && props.encounterRef === ""),
    initialValid = computed(() => documentChangeInitialInputValid(props.initialInput));
  const active = computed(
      () =>
        mounted.value &&
        kept.value &&
        props.active === true &&
        !closed.value &&
        superUser.value &&
        mode.value &&
        scopeValid.value &&
        initialValid.value
    ),
    initialReferences = computed(() =>
      allowInitial.value &&
      initialValid.value &&
      own(props.initialInput, "document_change_scope_id")
        ? { document_change_scope_id: props.initialInput.document_change_scope_id }
        : {}
    );
  const taskInput = computed(() => {
      if (!selection.value) return null;
      const v = {
        document_change_scope_id: selection.value.references.document_change_scope_id,
        question: question.value,
      };
      return documentChangeTaskInputValid(v) ? v : null;
    }),
    configured = computed(
      () =>
        props.feature?.provider_configured === true &&
        typeof props.feature?.enabled === "boolean" &&
        ["unreviewed", "pilot", "validated", "suspended"].includes(props.feature?.validation_status)
    ),
    canGenerate = computed(
      () =>
        active.value &&
        configured.value &&
        taskInput.value !== null &&
        ((props.feature.enabled === true && props.feature.validation_status === "validated") ||
          preview.value === true)
    );
  const pending = computed(
    () =>
      bundle.value &&
      (["queued", "running"].includes(bundle.value.run.status) ||
        (bundle.value.run.status === "cancelled" &&
          bundle.value.run.usage_receipt_status === "pending"))
  );
  let epoch = 0,
    previewEpoch = 0,
    timer = null,
    initialQuestionPending = true,
    lastInput = null,
    lastReceipt = null,
    lastPreview = null;
  const capture = () => ({
      epoch,
      token: token.value,
      roles: roleKey.value,
      username: username.value,
      id: selection.value?.references.document_change_scope_id,
      content: selection.value?.scope.content_hash,
      governance: selection.value?.scope.governance_hash,
    }),
    ticket = () => {
      epoch++;
      return capture();
    };
  const current = (t) =>
    active.value &&
    t.epoch === epoch &&
    t.token === token.value &&
    t.roles === roleKey.value &&
    t.username === username.value &&
    t.id === selection.value?.references.document_change_scope_id &&
    t.content === selection.value?.scope.content_hash &&
    t.governance === selection.value?.scope.governance_hash;
  function stop() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }
  function clearResult() {
    epoch++;
    previewEpoch++;
    stop();
    bundle.value = liveScope.value = null;
    history.value = [];
    busy.value = false;
    error.value = message.value = "";
    previewOpen.value = false;
    previewData.value = null;
    evidenceOpen.value = false;
    feedbackComment.value = "";
    lastInput = lastReceipt = lastPreview = null;
  }
  function clearAll() {
    clearResult();
    selection.value = null;
    question.value = "";
    preview.value = false;
    inputKey.value++;
  }
  function close() {
    initialQuestionPending = false;
    allowInitial.value = false;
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
      allowInitial.value = false;
      clearAll();
    } else clearResult();
    error.value = [401, 403].includes(status)
      ? "当前会话或超级管理员权限失效，原件与任务已清除。"
      : status === 409
        ? "当前原文、范围或配置已变化，请重新选择；未自动重试。"
        : "完整任务、原件、冻结Prompt或逐字证明未能核对，未展示问题正文。";
  }
  async function selected(value) {
    clearResult();
    selection.value = null;
    if (!value || !active.value) return;
    const t = ticket();
    try {
      const id = value.references?.document_change_scope_id;
      if (
        value.ready !== true ||
        !uuid(id) ||
        value.scope?.snapshot.scope_id !== id ||
        (own(initialReferences.value, "document_change_scope_id") &&
          id !== initialReferences.value.document_change_scope_id) ||
        !value.scope.eligible ||
        !(await verifyDocumentChangeScope(value.scope, { current: () => current(t) })) ||
        !(await verifyDocumentChangeSource(value.publicSource, {
          scope: value.scope,
          current: () => current(t),
        }))
      )
        throw new Error("有限范围选择无效");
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
      v = ++previewEpoch,
      input = clone(taskInput.value),
      scope = selection.value.scope,
      source = selection.value.publicSource;
    previewOpen.value = true;
    previewData.value = null;
    busy.value = true;
    try {
      const value = (await previewDocumentChange(input)).data;
      if (!current(t) || v !== previewEpoch || !previewOpen.value) return;
      if (
        !(await verifyDocumentChangePreview(value, input, scope, source, {
          current: () => current(t) && v === previewEpoch && previewOpen.value,
        }))
      )
        throw new Error("预览原件不符");
      if (current(t) && v === previewEpoch && previewOpen.value)
        previewData.value = { ...value, source, question: input.question };
    } catch (cause) {
      if (v === previewEpoch) failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function read(id, t) {
    const result = await readVerifiedDocumentChangeTask(id, {
      selectedScope: selection.value.scope,
      receipt: lastReceipt,
      expectedInput: lastInput,
      preview: lastPreview,
      current: () => current(t),
    });
    if (!current(t) || !result) return;
    bundle.value = result.bundle;
    liveScope.value = result.liveScope;
    stop();
    if (pending.value)
      timer = setTimeout(async () => {
        if (!current(t)) return;
        try {
          await read(id, t);
        } catch (cause) {
          failed(cause, t);
        }
      }, 2000);
  }
  async function submit() {
    if (!canGenerate.value || busy.value) return;
    clearResult();
    const t = ticket(),
      input = clone(taskInput.value),
      flag = preview.value;
    busy.value = true;
    try {
      const receipt = (await submitDocumentChange(input, flag)).data;
      if (!current(t)) return;
      if (!documentChangeReceiptValid(receipt, { scopeId: t.id, preview: flag }))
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
    if (!active.value || !bundle.value || busy.value) return;
    const id = bundle.value.run.run_id;
    stop();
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
  async function loadHistory() {
    if (!active.value || !selection.value || busy.value) return;
    clearResult();
    const t = ticket();
    busy.value = true;
    try {
      const rows = (await getDocumentChangeRunHistory(t.id)).data;
      if (!current(t)) return;
      if (
        !Array.isArray(rows) ||
        rows.length > 100 ||
        new Set(rows.map((r) => r.run_id)).size !== rows.length ||
        !rows.every((r) => documentChangeReceiptValid(r, { scopeId: t.id }))
      )
        throw new Error("范围历史不符");
      history.value = rows;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openRun(id) {
    if (!active.value || !selection.value || !uuid(id) || busy.value) return;
    clearResult();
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
      !bundle.value ||
      !["queued", "running"].includes(bundle.value.run.status) ||
      busy.value
    )
      return;
    stop();
    const id = bundle.value.run.run_id,
      t = ticket();
    busy.value = true;
    try {
      await cancelDocumentChange(id);
      if (current(t)) await read(id, t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function feedback() {
    if (!active.value || bundle.value?.run.status !== "succeeded" || busy.value) return;
    const t = ticket(),
      id = bundle.value.run.run_id;
    busy.value = true;
    try {
      await feedbackDocumentChange(id, feedbackOutcome.value, feedbackComment.value);
      if (current(t)) message.value = "已明确保存人工反馈；未确认临床影响，也未修改或发布规则。";
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function seed() {
    if (initialQuestionPending && active.value) {
      initialQuestionPending = false;
      question.value = own(props.initialInput, "question") ? props.initialInput.question : "";
    }
  }
  watch([question, preview], clearResult, { flush: "sync" });
  watch(
    () => previewOpen.value,
    (v) => {
      if (!v) {
        previewEpoch++;
        previewData.value = null;
        evidenceOpen.value = false;
      }
    },
    { flush: "sync" }
  );
  watch(
    [
      token,
      roleKey,
      username,
      () => props.patientId,
      () => props.encounterRef,
      () => props.active,
      kept,
    ],
    () => {
      initialQuestionPending = false;
      allowInitial.value = false;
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
      if (first) seed();
      else {
        initialQuestionPending = false;
        allowInitial.value = false;
      }
    },
    { deep: true, flush: "sync" }
  );
  watch(
    () => props.initialInput,
    () => {
      clearAll();
      closed.value = false;
      initialQuestionPending = allowInitial.value = true;
      seed();
      if (props.feature !== null && !active.value) {
        initialQuestionPending = false;
        allowInitial.value = false;
      }
    },
    { deep: true, flush: "sync" }
  );
  onMounted(() => {
    mounted.value = true;
    seed();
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
    superUser,
    mode,
    scopeValid,
    initialValid,
    active,
    closed,
    inputKey,
    initialReferences,
    selection,
    question,
    preview,
    canGenerate,
    configured,
    bundle,
    liveScope,
    history,
    busy,
    error,
    message,
    previewOpen,
    previewData,
    evidenceOpen,
    feedbackOutcome,
    feedbackComment,
    selected,
    inspect,
    submit,
    refresh,
    loadHistory,
    openRun,
    cancel,
    feedback,
    close,
    reopen,
    closePreview,
    clearResult,
  };
}
