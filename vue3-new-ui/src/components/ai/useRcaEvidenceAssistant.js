import fixed from "@/api/ai/rcaEvidenceFixed.json";
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import {
  rcaKeys,
  rcaSame,
  rcaPositive,
  rcaDigest,
  rcaBytes,
  rcaId,
  getRcaCase,
  verifyRcaCase,
  projectRcaCase,
} from "@/api/ai/rcaEvidenceSources";
import {
  rcaTaskInputValid,
  createRcaTask,
  getRcaPreview,
  readVerifiedRcaTask,
  getRcaTaskHistory,
  cancelRcaTask,
} from "@/api/ai/rcaEvidenceTasks";
import { verifyRcaPreview, verifyRcaCancelAck, rcaHistoryValid } from "@/api/ai/rcaEvidenceResults";
import { rcaCaseAnchors, rcaInitialReferencesValid } from "./useRcaEvidenceSourceInput";
const clone = (v) => JSON.parse(JSON.stringify(v)),
  own = (v, k) => Object.prototype.hasOwnProperty.call(v, k),
  KEY = "incident_rca";
export function useRcaEvidenceAssistant(props, emit) {
  const store = useStore(),
    mounted = ref(false),
    kept = ref(true),
    closed = ref(false),
    inputKey = ref(0),
    selection = ref(null),
    question = ref(""),
    preview = ref(false),
    wantTrace = ref(false),
    busy = ref(false),
    error = ref(""),
    notice = ref(""),
    run = ref(null),
    parts = ref(null),
    trace = ref(null),
    lastRun = ref(null),
    history = ref([]),
    previewOpen = ref(false),
    previewData = ref(null),
    previewRaw = ref(false),
    readAudit = ref(false),
    cancelTarget = ref(null);
  let version = 0,
    previewVersion = 0,
    quiet = 0,
    questionExplicit = false,
    questionNull = false,
    lastInput = null,
    lastAck = null;
  const identity = computed(() =>
      JSON.stringify([
        store.state.user?.accessToken,
        store.state.user?.permissions,
        store.state.user?.username,
      ])
    ),
    sessionAllowed = computed(
      () =>
        !!store.state.user?.accessToken &&
        (store.state.user?.permissions || []).includes("super_admin")
    );
  const mode = computed(
      () =>
        props.featureKey === KEY &&
        props.feature?.key === KEY &&
        props.feature.input_mode === "rca_evidence" &&
        props.feature.engine === "llm" &&
        props.feature.scope === "input" &&
        props.feature.requires_knowledge === false &&
        props.feature.requires_patient_data_permission === true &&
        rcaSame(props.feature.source_reference_keys, ["rca_evidence_case_id"])
    ),
    scopeValid = computed(
      () =>
        props.patientId === null &&
        [null, ""].includes(props.encounterRef) &&
        (props.eventId === null || rcaPositive(props.eventId)) &&
        (props.expectedPatientId === undefined ||
          props.expectedPatientId === null ||
          rcaPositive(props.expectedPatientId))
    );
  const initialValid = computed(() => {
    const v = props.initialInput;
    return (
      (v === null ||
        (typeof v === "object" &&
          v !== null &&
          !Array.isArray(v) &&
          [Object.prototype, null].includes(Object.getPrototypeOf(v)) &&
          (rcaKeys(v, []) || rcaTaskInputValid(v)))) &&
      rcaInitialReferencesValid(props.initialReferences) &&
      (!v?.rca_evidence_case_id ||
        !props.initialReferences?.rca_evidence_case_id ||
        v.rca_evidence_case_id === props.initialReferences.rca_evidence_case_id)
    );
  });
  const initialReferences = computed(() =>
      initialValid.value
        ? props.initialReferences?.rca_evidence_case_id
          ? props.initialReferences
          : props.initialInput?.rca_evidence_case_id
            ? { rca_evidence_case_id: props.initialInput.rca_evidence_case_id }
            : null
        : null
    ),
    entryContext = computed(() => [
      identity.value,
      props.initialInput,
      props.initialReferences,
      props.patientId,
      props.encounterRef,
      props.eventId,
      props.expectedPatientId,
      props.active,
      kept.value,
    ]),
    fingerprint = computed(() => {
      try {
        return JSON.stringify([...entryContext.value, props.featureKey, props.feature]);
      } catch {
        return "invalid";
      }
    }),
    active = computed(
      () =>
        mounted.value &&
        kept.value &&
        props.active &&
        !closed.value &&
        sessionAllowed.value &&
        mode.value &&
        scopeValid.value &&
        initialValid.value
    );
  const configured = computed(
    () =>
      props.feature?.provider_configured === true &&
      Array.isArray(props.feature.allowed_roles) &&
      props.feature.allowed_roles.length <= 64 &&
      props.feature.allowed_roles.every((v) => fixed.platform_roles.includes(v)) &&
      new Set(props.feature.allowed_roles).size === props.feature.allowed_roles.length &&
      typeof props.feature.enabled === "boolean" &&
      ["unreviewed", "pilot", "validated", "suspended"].includes(props.feature.validation_status) &&
      Number.isSafeInteger(props.feature.revision) &&
      props.feature.revision > 0
  );
  // Backend retains its explicit Super configuration-role exception. Purpose grants
  // and current Source authorization remain mandatory for every read and dispatch.
  const taskInput = computed(() => {
      if (!selection.value) return null;
      const v = { ...selection.value.references };
      if (questionExplicit || question.value !== "")
        v.question = questionNull ? null : question.value;
      return rcaTaskInputValid(v) ? v : null;
    }),
    canGenerate = computed(
      () =>
        active.value &&
        configured.value &&
        taskInput.value !== null &&
        (preview.value || props.feature.enabled)
    );
  const ticket = () => ({ version: ++version, fingerprint: fingerprint.value }),
    current = (t) => active.value && t.version === version && t.fingerprint === fingerprint.value;
  function clearDerived({ keepHistory = false, keepLast = false } = {}) {
    version++;
    previewVersion++;
    run.value = parts.value = trace.value = null;
    readAudit.value = false;
    previewOpen.value = false;
    previewData.value = null;
    previewRaw.value = false;
    busy.value = false;
    notice.value = "";
    lastInput = lastAck = null;
    if (!keepLast) lastRun.value = null;
    if (!keepHistory) history.value = [];
  }
  function clear() {
    clearDerived();
    cancelTarget.value = null;
    selection.value = null;
    quiet++;
    try {
      question.value = "";
      preview.value = false;
      wantTrace.value = false;
      questionExplicit = questionNull = false;
    } finally {
      quiet--;
    }
    inputKey.value++;
    emit("availability", false);
  }
  function close() {
    closed.value = true;
    clear();
    error.value = "";
  }
  function reopen() {
    closed.value = false;
    clear();
  }
  function failed(cause, t) {
    if (!current(t)) return;
    const safe =
      cancelTarget.value && [403, 409].includes(cause?.response?.status)
        ? clone(cancelTarget.value)
        : null;
    clear();
    if (safe) cancelTarget.value = safe;
    error.value = [401, 403].includes(cause?.response?.status)
      ? "当前会话或独立用途已失效，完整正文与任务选择已清除。"
      : "原件、完整Task、模型回执或配置无法核对；旧正文未恢复，请显式重读。";
  }
  async function currentCase(id, t, anchors = null) {
    const row = (await getRcaCase(id)).data;
    if (
      !(await verifyRcaCase(row, { current: () => current(t) })) ||
      !row.eligible ||
      row.immutable.case_id !== id ||
      (props.eventId !== null && row.immutable.event_id !== props.eventId) ||
      (props.expectedPatientId !== undefined &&
        row.immutable.patient_id_at_capture !== props.expectedPatientId) ||
      (anchors && !rcaSame(anchors, rcaCaseAnchors(row)))
    )
      throw new Error("当前Case或用途不符");
    return row;
  }
  async function selected(refs) {
    if (!active.value) return;
    clearDerived();
    selection.value = null;
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      if (
        !rcaKeys(refs, ["rca_evidence_case_id"]) ||
        !rcaId(refs.rca_evidence_case_id) ||
        (initialReferences.value && !rcaSame(refs, initialReferences.value))
      )
        throw new Error("只能选择明确Case");
      const row = await currentCase(refs.rca_evidence_case_id, t);
      if (current(t)) {
        selection.value = { references: clone(refs), anchors: rcaCaseAnchors(row) };
        emit("availability", true);
      }
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function invalidate() {
    if (
      !selection.value &&
      !run.value &&
      !previewData.value &&
      !history.value.length &&
      !busy.value
    )
      return;
    selection.value = null;
    clearDerived();
    emit("availability", false);
  }
  function closePreview(done) {
    previewVersion++;
    previewOpen.value = false;
    previewData.value = null;
    previewRaw.value = false;
    busy.value = false;
    if (typeof done === "function") done();
  }
  async function inspect() {
    if (!canGenerate.value || busy.value) return;
    const t = ticket(),
      p = ++previewVersion,
      input = clone(taskInput.value),
      anchor = clone(selection.value.anchors);
    previewOpen.value = true;
    previewData.value = null;
    previewRaw.value = false;
    busy.value = true;
    error.value = "";
    try {
      const row = await currentCase(input.rca_evidence_case_id, t, anchor),
        v = (await getRcaPreview(input, { preview: preview.value })).data,
        live = () => current(t) && previewOpen.value && p === previewVersion;
      if (!live()) return;
      if (!(await verifyRcaPreview(v, { caseId: input.rca_evidence_case_id }, { current: live })))
        throw new Error("预览不符");
      const source = await projectRcaCase(row, { current: live }),
        b = v.context.rca_evidence_binding;
      if (
        !source ||
        (await rcaDigest(source)) !== b.source_projection_hash ||
        rcaBytes(source) !== b.source_bytes ||
        !rcaSame(anchor, rcaCaseAnchors(row))
      )
        throw new Error("预览完整Source不符");
      if (live()) previewData.value = { preview: clone(v), source: clone(source) };
    } catch (e) {
      if (p === previewVersion) failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function read(
    id,
    t,
    {
      ack = null,
      input = null,
      caseId = selection.value?.references.rca_evidence_case_id ?? null,
      continuity = () => true,
      summary = null,
    } = {}
  ) {
    const live = () => current(t) && continuity(),
      auditOnly = wantTrace.value,
      value = await readVerifiedRcaTask(id, {
        caseId,
        receipt: ack,
        input,
        summary,
        auditOnly,
        trace: wantTrace.value,
        current: live,
      });
    if (live() && value) {
      lastRun.value = id;
      run.value = value.run;
      parts.value = value.parts;
      trace.value = value.trace;
      readAudit.value = auditOnly;
      cancelTarget.value = ["queued", "running"].includes(value.run.status)
        ? { run_id: id, case_id: value.run.rca_evidence_case_id }
        : null;
      emit("run-change", id);
    }
  }
  async function submit() {
    if (!canGenerate.value || busy.value) return;
    const input = clone(taskInput.value),
      anchor = clone(selection.value.anchors),
      flag = preview.value;
    clearDerived();
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      await currentCase(input.rca_evidence_case_id, t, anchor);
      if (!current(t)) return;
      const ack = (await createRcaTask(input, { preview: flag })).data;
      if (!current(t)) return;
      lastInput = input;
      lastAck = ack;
      cancelTarget.value = { run_id: ack.run_id, case_id: input.rca_evidence_case_id };
      await read(ack.run_id, t, { ack, input });
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function refresh() {
    if (!active.value || !lastRun.value || busy.value) return;
    const id = lastRun.value,
      t = ticket();
    busy.value = true;
    error.value = "";
    try {
      await read(id, t, { ack: lastAck, input: lastInput });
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
      caseId = selection.value?.references.rca_evidence_case_id ?? null;
    busy.value = true;
    error.value = "";
    try {
      const v = await getRcaTaskHistory({ caseId, page: 1, pageSize: 30 });
      if (!rcaHistoryValid(v, { caseId, page: 1, pageSize: 30 })) throw new Error("目录范围不符");
      if (current(t)) history.value = clone(v.data);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openRun(meta) {
    if (!active.value || busy.value || !history.value.includes(meta)) return;
    const declared = clone(meta);
    clearDerived({ keepHistory: true });
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      if (!history.value.includes(meta) || !rcaSame(meta, declared)) throw new Error("目录已变");
      await read(meta.run_id, t, {
        caseId: declared.rca_evidence_case_id,
        summary: declared,
        continuity: () => history.value.includes(meta) && rcaSame(meta, declared),
      });
      if (current(t) && (!history.value.includes(meta) || !rcaSame(meta, declared)))
        throw new Error("目录已变");
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function cancel() {
    if (!active.value || !cancelTarget.value || busy.value) return;
    const id = cancelTarget.value.run_id;
    clearDerived({ keepHistory: true, keepLast: true });
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      const ack = (await cancelRcaTask(id)).data;
      if (!verifyRcaCancelAck(ack, id)) throw new Error("取消回执不符");
      if (current(t)) {
        notice.value = ack.receipt_pending
          ? "取消已登记；调用或用量仍待实际回执，未知不补零。"
          : "取消已登记；已有精确用量回执。";
        lastRun.value = id;
        cancelTarget.value = null;
      }
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  watch(
    question,
    () => {
      if (quiet) return;
      questionExplicit = true;
      questionNull = false;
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
    fingerprint,
    () => {
      clear();
      error.value = "";
      closed.value = false;
    },
    { flush: "sync" }
  );
  // The shared panel can mount before its feature arrives. Apply the original question
  // once, after the synchronous reset above, and only in the original session and case.
  const stopInitialQuestion = watch(
    active,
    (ready) => {
      if (!ready || !own(props.initialInput || {}, "question")) return;
      quiet++;
      try {
        question.value = props.initialInput.question ?? "";
        questionNull = props.initialInput.question === null;
        questionExplicit = true;
      } finally {
        quiet--;
      }
    },
    { once: true }
  );
  watch(entryContext, () => stopInitialQuestion(), { deep: true, once: true, flush: "sync" });
  onMounted(() => {
    mounted.value = true;
  });
  onActivated(() => {
    kept.value = true;
  });
  onDeactivated(() => {
    kept.value = false;
    clear();
  });
  onBeforeUnmount(() => {
    mounted.value = false;
    clear();
  });
  return {
    active,
    mode,
    scopeValid,
    initialValid,
    initialReferences,
    sessionAllowed,
    configured,
    canGenerate,
    inputKey,
    selection,
    question,
    preview,
    wantTrace,
    busy,
    error,
    notice,
    closed,
    run,
    parts,
    trace,
    readAudit,
    cancelTarget,
    lastRun,
    history,
    previewOpen,
    previewData,
    previewRaw,
    selected,
    invalidate,
    inspect,
    closePreview,
    submit,
    refresh,
    loadHistory,
    openRun,
    cancel,
    close,
    reopen,
    clearDerived,
  };
}
