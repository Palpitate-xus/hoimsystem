import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import { verifyRcaTaskParts, verifyRcaTrace } from "@/api/ai/rcaEvidenceResults";
import { rcaSame } from "@/api/ai/rcaEvidenceSources";
const clone = (v) => JSON.parse(JSON.stringify(v));
export function useRcaEvidenceFindings(props, emit) {
  const store = useStore(),
    mounted = ref(false),
    kept = ref(true),
    closed = ref(false),
    value = ref(null),
    showSource = ref(false),
    showPrivate = ref(false),
    showTrace = ref(false),
    error = ref(""),
    busy = ref(false),
    page = ref(1);
  let version = 0,
    blockedRun = null,
    blockedParts = null,
    freshRequired = false;
  const identity = computed(() =>
      JSON.stringify([
        store.state.user?.accessToken,
        store.state.user?.permissions,
        store.state.user?.username,
      ])
    ),
    authorized = computed(
      () =>
        mounted.value &&
        kept.value &&
        props.active &&
        !closed.value &&
        !!store.state.user?.accessToken &&
        (store.state.user?.permissions || []).includes("super_admin")
    );
  function clear() {
    version++;
    value.value = null;
    showSource.value = showPrivate.value = showTrace.value = false;
    busy.value = false;
    page.value = 1;
  }
  async function verify() {
    clear();
    if (!authorized.value || !props.run || !props.parts) return;
    const t = version,
      who = identity.value,
      row = clone(props.run),
      parts = clone(props.parts),
      trace = props.trace ? clone(props.trace) : null,
      expected = {
        runId: props.expectedRunId || row.run_id,
        caseId: props.expectedCaseId || row.rca_evidence_case_id,
      },
      current = () => authorized.value && version === t && identity.value === who;
    busy.value = true;
    error.value = "";
    try {
      if (
        !(await verifyRcaTaskParts(row, parts, expected, {
          auditOnly: props.auditOnly,
          current,
        })) ||
        (trace && !(await verifyRcaTrace(trace, parts, expected, { current })))
      )
        throw new Error("完整任务不符");
      if (
        trace &&
        [
          "run_id",
          "status",
          "rca_evidence_artifact",
          "rca_evidence_findings",
          "usage_receipt",
          "result_reference",
          "context_metadata",
        ].some((k) => !rcaSame(trace[k], row[k]))
      )
        throw new Error("Trace不属于当前完整任务");
      if (current()) value.value = { run: row, parts, trace };
    } catch (e) {
      if (current()) {
        clear();
        error.value = "完整Task、分件、逐字引用或原任务审计无法核对，未展示旧正文。";
        emit("invalidate");
      }
    } finally {
      if (current()) busy.value = false;
    }
  }
  function close() {
    closed.value = true;
    clear();
    error.value = "";
    emit("close");
  }
  function reopen() {
    if (freshRequired && (props.run === blockedRun || props.parts === blockedParts)) {
      error.value = "身份、配置或窗口已变化，请调用者重新读取当前完整Task；未重用旧正文。";
      emit("reload");
      return;
    }
    freshRequired = false;
    closed.value = false;
    return verify();
  }
  const hypotheses = computed(() => value.value?.parts.result?.rca_evidence_draft.hypotheses || []),
    visible = computed(() => hypotheses.value.slice((page.value - 1) * 8, page.value * 8));
  function quote(q) {
    const item = value.value?.parts.source.items.find((v) => v.item_id === q.item_id);
    if (!item) return null;
    const points = Array.from(item.text);
    return {
      before: points.slice(0, q.start).join(""),
      quote: points.slice(q.start, q.end).join(""),
      after: points.slice(q.end).join(""),
    };
  }
  watch(
    [
      () => props.run,
      () => props.parts,
      () => props.trace,
      () => props.expectedRunId,
      () => props.expectedCaseId,
      () => props.auditOnly,
    ],
    verify,
    { deep: true, flush: "sync" }
  );
  watch(
    [identity, () => props.configRevision, () => props.active, kept],
    () => {
      blockedRun = props.run;
      blockedParts = props.parts;
      freshRequired = true;
      closed.value = true;
      clear();
      if (mounted.value) emit("invalidate");
    },
    { flush: "sync" }
  );
  onMounted(() => {
    mounted.value = true;
    verify();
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
    authorized,
    closed,
    value,
    showSource,
    showPrivate,
    showTrace,
    error,
    busy,
    page,
    hypotheses,
    visible,
    quote,
    verify,
    close,
    reopen,
  };
}
