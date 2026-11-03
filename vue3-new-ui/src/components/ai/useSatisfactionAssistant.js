import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import { satisfactionReferencesValid } from "@/api/ai/satisfactionSources";
import { verifySatisfactionReceipt } from "@/api/ai/satisfactionResults";
import {
  satisfactionTaskInputValid,
  readCurrentSatisfactionCase,
  previewSatisfactionTask,
  verifySatisfactionTaskPreview,
  createSatisfactionTask,
  readVerifiedSatisfactionTask,
  getSatisfactionTaskHistory,
  cancelSatisfactionTask,
  feedbackSatisfactionTask,
} from "@/api/ai/satisfactionTasks";

const clone = (v) => JSON.parse(JSON.stringify(v)),
  KEY = "feedback_analysis";
export function useSatisfactionAssistant(props, emit) {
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
    run = ref(null),
    history = ref([]),
    busy = ref(false),
    error = ref(""),
    message = ref(""),
    feedbackOutcome = ref("accepted"),
    feedbackComment = ref(""),
    initialAllowed = ref(true);
  const roles = computed(() =>
      Array.isArray(store.getters["user/permissions"]) ? store.getters["user/permissions"] : []
    ),
    token = computed(() => store.state.user?.accessToken),
    username = computed(() => store.state.user?.username || ""),
    superUser = computed(() => roles.value.includes("super_admin"));
  const userAllowed = computed(
      () =>
        typeof token.value === "string" &&
        token.value.length > 0 &&
        roles.value.some((r) => ["super_admin", "admin", "director"].includes(r))
    ),
    mode = computed(
      () =>
        props.featureKey === KEY &&
        props.feature?.key === KEY &&
        props.feature.input_mode === "satisfaction_evidence"
    ),
    scopeValid = computed(
      () => props.patientId === null && (props.encounterRef === null || props.encounterRef === "")
    ),
    initialValid = computed(() =>
      satisfactionTaskInputValid(props.initialInput, { allowEmpty: true })
    ),
    initialReferences = computed(() =>
      initialAllowed.value &&
      initialValid.value &&
      Object.hasOwn(props.initialInput, "satisfaction_case_id")
        ? { satisfaction_case_id: props.initialInput.satisfaction_case_id }
        : null
    );
  const active = computed(
      () =>
        mounted.value &&
        keptActive.value &&
        props.active &&
        !closed.value &&
        userAllowed.value &&
        mode.value &&
        scopeValid.value &&
        initialValid.value
    ),
    taskInput = computed(() => {
      if (!selection.value) return null;
      const input = { satisfaction_case_id: selection.value.case_id, question: question.value };
      return satisfactionTaskInputValid(input) ? input : null;
    }),
    references = computed(() =>
      selection.value ? { satisfaction_case_id: selection.value.case_id } : null
    );
  const configured = computed(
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
          (run.value.status === "cancelled" && run.value.latency_ms === null))
    );
  let epoch = 0,
    previewEpoch = 0,
    selectionVersion = 0,
    timer = null,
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
      caseId: selection.value?.case_id ?? null,
      hash: selection.value?.content_hash ?? null,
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
      t.caseId === (selection.value?.case_id ?? null) &&
      t.hash === (selection.value?.content_hash ?? null) &&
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
    run.value = null;
    history.value = [];
    busy.value = false;
    error.value = "";
    message.value = "";
    feedbackComment.value = "";
    lastReceipt = lastPreview = null;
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
      ? "当前身份或评价范围授权已失效，旧来源和任务已清除。"
      : status === 409
        ? "原评价、摘录、任务或配置已变化，请重新核对。"
        : "完整安全来源、任务或冻结结果未能核对，旧内容已清除。";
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
  async function selected(value) {
    selectionVersion++;
    if (value === null && !hasDerived()) {
      emit("availability", false);
      return;
    }
    clearDerived();
    selection.value = null;
    emit("availability", false);
    if (value === null || !active.value) return;
    const version = selectionVersion,
      t = ticket();
    try {
      if (!satisfactionReferencesValid(value)) throw new Error("评价引用无效");
      const original = await readCurrentSatisfactionCase(value, {
        current: () => current(t) && version === selectionVersion,
      });
      if (!current(t) || version !== selectionVersion || !original) return;
      selection.value = clone(original);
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
    busy.value = true;
    const valid = () => current(t) && p === previewEpoch && previewOpen.value;
    try {
      const fresh = await readCurrentSatisfactionCase(
        { satisfaction_case_id: original.case_id },
        { current: valid }
      );
      if (!valid() || !fresh) return;
      if (
        fresh.content_hash !== original.content_hash ||
        fresh.governance_hash !== original.governance_hash
      )
        throw new Error("当前来源治理已改变");
      const data = (await previewSatisfactionTask(input)).data;
      if (!valid()) return;
      if (!(await verifySatisfactionTaskPreview(data, input, original, { current: valid })))
        throw new Error("完整预览无法核对");
      if (valid()) previewData.value = data;
    } catch (e) {
      if (p === previewEpoch) failed(e, t);
    } finally {
      if (current(t) && p === previewEpoch) busy.value = false;
    }
  }
  async function read(identifier, t) {
    const value = await readVerifiedSatisfactionTask(identifier, {
      references: references.value,
      receipt: lastReceipt,
      preview: lastPreview,
      current: () => current(t),
    });
    if (!current(t) || !value) return;
    run.value = value.run;
    emit("run-change", clone(value.run));
    if (pending.value) {
      stop();
      timer = setTimeout(async () => {
        if (!current(t)) return;
        try {
          await read(identifier, t);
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
      const receipt = (await createSatisfactionTask(input, flag)).data;
      if (!current(t)) return;
      if (
        receipt.status !== "queued" ||
        receipt.preview !== Number(flag) ||
        !(await verifySatisfactionReceipt(receipt))
      )
        throw new Error("短回执无法核对");
      if (!current(t)) return;
      lastReceipt = receipt;
      lastPreview = flag;
      await read(receipt.run_id, t);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function refresh() {
    if (!active.value || !run.value || busy.value) return;
    const identifier = run.value.run_id;
    stop();
    const t = ticket();
    busy.value = true;
    try {
      await read(identifier, t);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function loadHistory() {
    if (!active.value || !selection.value || busy.value) return;
    clearDerived();
    const t = ticket(),
      refs = { ...references.value };
    busy.value = true;
    try {
      if (!(await readCurrentSatisfactionCase(refs, { current: () => current(t) })) || !current(t))
        return;
      const rows = (await getSatisfactionTaskHistory(refs.satisfaction_case_id)).data;
      if (!current(t)) return;
      if (
        !Array.isArray(rows) ||
        rows.length > 30 ||
        new Set(rows.map((r) => r.run_id)).size !== rows.length ||
        !(await Promise.all(rows.map((r) => verifySatisfactionReceipt(r)))).every(Boolean)
      )
        throw new Error("本件原件任务目录无法核对");
      if (current(t)) history.value = clone(rows);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openRun(row) {
    if (!active.value || !selection.value || busy.value || !(await verifySatisfactionReceipt(row)))
      return;
    clearDerived();
    const t = ticket();
    busy.value = true;
    try {
      await read(row.run_id, t);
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
    const identifier = run.value.run_id;
    stop();
    const t = ticket();
    busy.value = true;
    try {
      await cancelSatisfactionTask(identifier);
      if (current(t)) await read(identifier, t);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function feedback() {
    if (!active.value || run.value?.status !== "succeeded" || busy.value) return;
    const identifier = run.value.run_id,
      t = ticket();
    busy.value = true;
    try {
      await feedbackSatisfactionTask(identifier, feedbackOutcome.value, feedbackComment.value);
      if (current(t))
        message.value = "人工反馈已明确保存，未修改原评价、投诉工单或任何医疗业务记录。";
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function seedQuestion() {
    if (initialQuestionPending && active.value) {
      initialQuestionPending = false;
      question.value = Object.hasOwn(props.initialInput, "question")
        ? props.initialInput.question
        : "";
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
    scopeValid,
    initialValid,
    userAllowed,
    superUser,
    active,
    closed,
    inputKey,
    selection,
    initialReferences,
    references,
    question,
    preview,
    previewOpen,
    previewData,
    run,
    history,
    busy,
    error,
    message,
    feedbackOutcome,
    feedbackComment,
    canGenerate,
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
    clearDerived,
    close,
    reopen,
  };
}
