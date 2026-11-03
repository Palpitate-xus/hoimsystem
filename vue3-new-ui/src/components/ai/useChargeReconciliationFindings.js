import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from "vue";
import { useStore } from "vuex";
import { supportCanonical as canonical } from "@/api/inpatientSupport";
import {
  verifyChargeContext,
  verifyChargeRun,
  verifyChargeTrace,
  verifyChargeQueuedReceipt,
} from "@/api/ai/chargeReconciliationResults";
import { chargeRecordedStateLabel } from "@/api/ai/chargeReconciliationSources";
export const chargeGroups = [
  ["charges", "收费原行"],
  ["orders", "医嘱原单"],
  ["order_items", "医嘱原项目"],
  ["executions", "原执行记录"],
  ["administrations", "eMAR原记录"],
];
const fieldNames = {
  item_name: "原项目名称",
  item_type: "原项目类型",
  unit: "原计量单位",
  "quantity.value_text": "数量驱动表示",
  unit_price: "已记单价",
  total_amount: "已记金额",
  total_price: "已记项目金额",
  days: "原天数",
  order_type: "医嘱类型",
  category: "医嘱类别",
  status: "原记录状态",
  priority: "原优先级",
  start_time: "原开始时刻",
  stop_time: "原停止时刻",
  create_time: "原登记时刻",
  planned_time: "原计划时刻",
  execution_time: "原执行时刻",
  verified_at: "原核对时刻",
  administration_time: "原给药时刻",
  charge_date: "原记账日期",
  settled_time: "原结算时刻",
  refunded_time: "原退费时刻",
  order_association: "原医嘱关联字段",
};
const questionNames = {
  association_question: "记录关联待核实",
  repeated_record_question: "相似记录待核实",
  recorded_status_question: "已记状态待核实",
  quantity_unit_question: "数量与单位待核实",
  recorded_amount_question: "已记金额待核实",
  insufficient_evidence: "现有证据不足",
};
export function useChargeReconciliationFindings(props, emit) {
  const store = useStore(),
    roles = computed(() =>
      Array.isArray(store.getters["user/permissions"]) ? store.getters["user/permissions"] : []
    ),
    superAdmin = computed(() => roles.value.includes("super_admin")),
    allowed = computed(
      () =>
        props.active &&
        !!store.state.user.accessToken &&
        (props.auditOnly
          ? superAdmin.value
          : roles.value.some((r) => ["admin", "super_admin", "cashier", "director"].includes(r)))
    );
  const accepted = shallowRef(null),
    checking = ref(false),
    error = ref(""),
    closed = ref(false),
    questionPage = ref(1),
    selectedQuestion = ref(null),
    citation = ref(null),
    group = ref("charges"),
    memberPage = ref(0),
    showPublic = ref(false),
    showPrivate = ref(false),
    showTrace = ref(false),
    blocked = new WeakSet();
  let epoch = 0,
    alive = true,
    paused = false,
    boundReferences = [];
  const auth = () =>
    JSON.stringify([
      props.active,
      props.auditOnly,
      props.expectedPatientId,
      props.expectedAdmissionId,
      props.expectedRunId,
      props.references,
      props.configurationKey,
      store.state.user.accessToken,
      store.state.user.username,
      roles.value,
    ]);
  const packet = computed(
      () =>
        accepted.value?.trace?.charge_findings ||
        accepted.value?.run?.charge_findings ||
        accepted.value?.context?.context ||
        null
    ),
    source = computed(() => packet.value?.charge_source || null),
    caseProof = computed(() => packet.value?.charge_case || null),
    run = computed(() => accepted.value?.run || null),
    result = computed(() => run.value?.result || null),
    analysis = computed(() => result.value?.charge_analysis || null),
    observations = computed(() => analysis.value?.observations || []),
    question = computed(() =>
      selectedQuestion.value === null ? null : observations.value[selectedQuestion.value] || null
    );
  const members = computed(
      () =>
        new Map(
          chargeGroups.flatMap(([key]) =>
            (source.value?.[key] || []).map((row) => [row.source_id, { group: key, row }])
          )
        )
    ),
    counts = computed(() =>
      chargeGroups.map(([key, label]) => ({ key, label, count: source.value?.[key].length ?? 0 }))
    ),
    associations = computed(() =>
      ["not_recorded", "recorded_same_admission", "unresolved_or_out_of_scope"].map((state) => ({
        state,
        count: source.value?.charges.filter((r) => r.order_association === state).length ?? 0,
      }))
    ),
    usage = computed(() => run.value?.usage_receipt || null);
  const projection = computed(() => {
    const c = citation.value;
    if (!c) return null;
    const member = members.value.get(c.source_id);
    if (!member) return null;
    let text = member.row;
    for (const field of c.field.split(".")) text = text[field];
    const points = Array.from(text);
    return {
      source_id: c.source_id,
      field: c.field,
      prefix: points.slice(0, c.start).join(""),
      quote: points.slice(c.start, c.end).join(""),
      suffix: points.slice(c.end).join(""),
      start: c.start,
      end: c.end,
    };
  });
  function reset() {
    epoch++;
    accepted.value = null;
    checking.value = false;
    error.value = "";
    questionPage.value = 1;
    selectedQuestion.value = null;
    citation.value = null;
    group.value = "charges";
    memberPage.value = 0;
    showPublic.value = false;
    showPrivate.value = false;
    showTrace.value = false;
  }
  function invalidate() {
    for (const value of boundReferences) if (value && typeof value === "object") blocked.add(value);
    reset();
  }
  function close() {
    invalidate();
    closed.value = true;
    emit("invalidate");
  }
  async function verify() {
    reset();
    closed.value = false;
    boundReferences = [props.run, props.context, props.trace].filter(Boolean);
    const ticket = epoch,
      identity = auth(),
      current = () => alive && !paused && allowed.value && ticket === epoch && identity === auth();
    if (!current() || (!props.run && !props.context && !props.trace)) return;
    if ([props.run, props.context, props.trace].some((v) => v && blocked.has(v))) {
      closed.value = true;
      error.value = "页面、身份或配置已变化，请显式重新读取完整账目结果。";
      return;
    }
    checking.value = true;
    try {
      if (
        !!props.run === !!props.context ||
        (props.trace && (!props.run || !props.auditOnly || !superAdmin.value))
      )
        throw new Error("须核对一件完整任务或资料预览；Super审计必须与同任务完整回执配对。");
      const value = JSON.parse(
          JSON.stringify({
            run: props.run,
            context: props.context,
            trace: props.trace,
            receipt: props.receipt,
          })
        ),
        expected = {
          patientId: props.expectedPatientId,
          admissionId: props.expectedAdmissionId,
          references: props.references,
          runId: props.expectedRunId,
        },
        options = { current, auditOnly: props.auditOnly, allowFrozenAudit: superAdmin.value };
      if (
        value.receipt &&
        (!value.run || !(await verifyChargeQueuedReceipt(value.receipt, value.run)))
      )
        throw new Error("短任务回执与本件完整任务不一致。");
      const valid = value.trace
        ? await verifyChargeTrace(value.trace, value.run, expected, options)
        : value.run
          ? await verifyChargeRun(value.run, expected, options)
          : await verifyChargeContext(value.context, expected, options);
      if (!current()) return;
      if (!valid) throw new Error("完整账目、任务锚点、用量或逐字引文无法核对，暂不展示。");
      accepted.value = value;
    } catch (e) {
      if (current()) error.value = e.message || "完整账目结果无法核对。";
    } finally {
      if (ticket === epoch) checking.value = false;
    }
  }
  function chooseQuestion(index) {
    selectedQuestion.value = index;
    citation.value = null;
  }
  function locate(value) {
    citation.value = value;
  }
  function changeGroup(value) {
    group.value = value;
    memberPage.value = 0;
    showPublic.value = false;
  }
  function inspect() {
    const evidence = accepted.value?.run?.evidence || accepted.value?.context?.evidence || [],
      binding = packet.value?.charge_binding,
      item = evidence.find(
        (v) =>
          v.source_id === binding?.source_id && v.content === canonical({ charge_binding: binding })
      );
    if (item) emit("inspect", JSON.parse(JSON.stringify(item)));
  }
  const fieldName = (v) => fieldNames[v] || "未知显示字段",
    questionName = (v) => questionNames[v] || "未核实问题",
    stateName = (v) =>
      ({
        queued: "排队中",
        running: "生成中",
        succeeded: "已接收部分模型问题",
        failed: "执行失败",
        cancelled: "已取消接收",
      })[v] || "资料预览",
    associationName = (v) =>
      ({
        not_recorded: "原字段未记录医嘱",
        recorded_same_admission: "指向本次住院医嘱",
        unresolved_or_out_of_scope: "本范围无法解析",
      })[v] || "未知";
  const tokenName = (v) => (v === null ? "未知" : String(v)),
    attemptName = (v) => (v === true ? "已尝试调用" : v === false ? "明确未调用" : "调用状态未知");
  watch(auth, invalidate, { flush: "sync" });
  watch(
    [() => props.run, () => props.context, () => props.trace, () => props.receipt, auth],
    verify,
    { deep: true, immediate: true, flush: "post" }
  );
  watch(questionPage, () => {
    selectedQuestion.value = null;
    citation.value = null;
  });
  onDeactivated(() => {
    paused = true;
    invalidate();
    closed.value = true;
  });
  onActivated(() => {
    if (paused) {
      paused = false;
      verify();
    }
  });
  onBeforeUnmount(() => {
    alive = false;
    invalidate();
  });
  return {
    allowed,
    superAdmin,
    accepted,
    checking,
    error,
    closed,
    packet,
    source,
    caseProof,
    run,
    result,
    analysis,
    observations,
    question,
    counts,
    associations,
    usage,
    members,
    projection,
    questionPage,
    selectedQuestion,
    citation,
    group,
    memberPage,
    showPublic,
    showPrivate,
    showTrace,
    close,
    chooseQuestion,
    locate,
    changeGroup,
    inspect,
    fieldName,
    questionName,
    stateName,
    associationName,
    tokenName,
    attemptName,
    chargeRecordedStateLabel,
  };
}
