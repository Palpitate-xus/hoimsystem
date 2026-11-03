import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  reactive,
  watch,
} from "vue";
import { useStore } from "vuex";
import { supportCanonical as canonical } from "@/api/inpatientSupport";
import { getResearchCase } from "@/api/ai/researchCohortSources";
import { verifyResearchCase, researchCaseAnchors } from "@/api/ai/researchCohortCases";
import {
  createResearchTask,
  getResearchTask,
  getResearchTaskPart,
  cancelResearchTask,
  researchTaskSelectionValid,
  verifyResearchTaskMetadata,
  verifyResearchTaskParts,
} from "@/api/ai/researchCohortTasks";
import { researchCohortReferencesValid } from "./useResearchCohortSourceInput";

export function useResearchCohortAssistant(props, emit) {
  const store = useStore(),
    v = reactive({
      selected: null,
      anchors: null,
      canRequestModel: false,
      question: "",
      busy: false,
      error: "",
      run: null,
      parts: null,
      viewOpen: false,
      preview: null,
      previewOpen: false,
      historyOpen: false,
      kept: true,
      blocked: false,
      audit: false,
    });
  const token = computed(() => store.state.user?.accessToken || ""),
    username = computed(() => store.state.user?.username || ""),
    roles = computed(() => canonical(store.state.user?.permissions ?? null)),
    role = computed(() => {
      const r = store.state.user?.permissions;
      return Array.isArray(r) &&
        r.length > 0 &&
        new Set(r).size === r.length &&
        r.every((x) => ["super_admin", "admin", "director"].includes(x))
        ? r.includes("super_admin")
          ? "super_admin"
          : r[0]
        : null;
    }),
    refs = computed(() => {
      try {
        return canonical(props.initialReferences ?? null);
      } catch {
        return "invalid";
      }
    }),
    authorized = computed(
      () =>
        props.active &&
        v.kept &&
        !v.blocked &&
        typeof token.value === "string" &&
        token.value.length > 0 &&
        !!role.value &&
        researchCohortReferencesValid(props.initialReferences)
    );
  let mounted = false,
    epoch = 0,
    timer = null;
  function stop() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }
  function clear({ selection = true } = {}) {
    epoch++;
    stop();
    v.busy = false;
    v.parts = null;
    v.viewOpen = false;
    v.preview = null;
    v.previewOpen = false;
    v.run = null;
    v.error = "";
    if (selection) {
      v.selected = null;
      v.anchors = null;
      v.canRequestModel = false;
    }
    emit("run-change", null);
    emit("invalidate");
  }
  const ticket = () => ({
      epoch: ++epoch,
      token: token.value,
      username: username.value,
      roles: roles.value,
      refs: refs.value,
      audit: v.audit,
    }),
    current = (t) =>
      mounted &&
      authorized.value &&
      t.epoch === epoch &&
      t.token === token.value &&
      t.username === username.value &&
      t.roles === roles.value &&
      t.refs === refs.value &&
      t.audit === v.audit;
  function fail(cause, t) {
    if (!current(t)) return;
    const status = cause?.response?.status;
    clear();
    if ([401, 403].includes(status)) v.blocked = true;
    v.error = [401, 403].includes(status)
      ? "当前会话或项目逐患者权限不足，临床来源与结果已清除。"
      : status === 409
        ? "来源、授权或任务冻结锚已变化，请明确重新核对。"
        : "完整科研任务或独立分件无法核对，未恢复旧正文。";
  }
  function closed() {
    epoch++;
    stop();
    v.parts = null;
    v.viewOpen = false;
    v.busy = false;
  }
  function closePreview() {
    epoch++;
    stop();
    v.preview = null;
    v.previewOpen = false;
    v.busy = false;
  }
  async function selectedCase(t) {
    if (!v.selected) return null;
    const row = (await getResearchCase(v.selected.research_cohort_case_id, { auditOnly: false }))
        .data,
      proof = await verifyResearchCase(row, {
        caseId: v.selected.research_cohort_case_id,
        auditOnly: false,
        execution: true,
        current: () => current(t),
      });
    if (
      !proof?.selectable ||
      !current(t) ||
      canonical(researchCaseAnchors(row)) !== canonical(v.anchors)
    )
      throw new Error("当前来源已不同于明确选件");
    return row;
  }
  async function select(value) {
    if (!authorized.value || !researchTaskSelectionValid(value)) return;
    clear();
    const t = ticket();
    v.busy = true;
    try {
      const row = (await getResearchCase(value.research_cohort_case_id, { auditOnly: false })).data,
        proof = await verifyResearchCase(row, {
          caseId: value.research_cohort_case_id,
          execution: true,
          current: () => current(t),
        });
      if (!proof?.selectable) throw new Error("当前完整来源未核对");
      if (!current(t)) return;
      v.selected = { research_cohort_case_id: row.case_id };
      v.anchors = researchCaseAnchors(row);
      v.canRequestModel = row.public_source.external_model_use === "recorded_permitted";
    } catch (cause) {
      fail(cause, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  function availability(value) {
    if (value === false) clear();
  }
  async function preview() {
    if (
      !authorized.value ||
      !v.selected ||
      !researchTaskSelectionValid({ ...v.selected, question: v.question })
    )
      return;
    clear({ selection: false });
    v.previewOpen = true;
    const t = ticket();
    v.busy = true;
    try {
      const row = await selectedCase(t);
      if (!current(t) || !v.previewOpen) return;
      v.preview = { research_source: row.public_source, question: v.question };
    } catch (cause) {
      fail(cause, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  async function accept(row, t, { runId = null, binding = null } = {}) {
    if (
      !(await verifyResearchTaskMetadata(row, { runId, current: () => current(t) })) ||
      (binding !== null && row.binding !== null && canonical(row.binding) !== canonical(binding))
    )
      throw new Error("科研任务ID或完整来源锚不一致");
    if (!current(t)) return false;
    v.parts = null;
    v.run = row;
    if (!row.clinical_parts_available) {
      v.selected = null;
      v.anchors = null;
      v.canRequestModel = false;
      v.preview = null;
      v.previewOpen = false;
    }
    emit("run-change", row);
    return true;
  }
  function poll(t, id, binding) {
    if (!current(t) || !["queued", "running"].includes(v.run?.status)) return;
    timer = setTimeout(async () => {
      timer = null;
      try {
        const row = (await getResearchTask(id, { auditOnly: v.audit })).data;
        if (await accept(row, t, { runId: id, binding })) poll(t, id, binding);
      } catch (cause) {
        fail(cause, t);
      }
    }, 1500);
  }
  async function generate() {
    if (
      !authorized.value ||
      v.audit ||
      !v.selected ||
      !v.canRequestModel ||
      !researchTaskSelectionValid({ ...v.selected, question: v.question })
    )
      return;
    clear({ selection: false });
    const t = ticket();
    v.busy = true;
    try {
      const row = await selectedCase(t);
      if (row.public_source.external_model_use !== "recorded_permitted")
        throw new Error("未明确模型处理许可");
      const receipt = (await createResearchTask({ ...v.selected, question: v.question })).data;
      if (!current(t)) return;
      if (
        !(await verifyResearchTaskMetadata(receipt, {
          caseId: v.selected.research_cohort_case_id,
          current: () => current(t),
        })) ||
        canonical(receipt.binding) !== canonical(v.anchors)
      )
        throw new Error("短回执完整来源锚不一致");
      const full = (await getResearchTask(receipt.run_id, { auditOnly: false })).data;
      if (await accept(full, t, { runId: receipt.run_id, binding: receipt.binding }))
        poll(t, receipt.run_id, receipt.binding);
    } catch (cause) {
      fail(cause, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  async function openRun(id) {
    if (!authorized.value) return;
    clear();
    const t = ticket();
    v.busy = true;
    try {
      const row = (await getResearchTask(id, { auditOnly: v.audit })).data;
      if (await accept(row, t, { runId: id })) poll(t, id, row.binding);
    } catch (cause) {
      fail(cause, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  async function openParts() {
    if (!authorized.value || !v.run?.clinical_parts_available) return;
    stop();
    v.parts = null;
    v.viewOpen = true;
    const identifier = v.run.run_id,
      t = ticket();
    v.busy = true;
    try {
      const meta = (await getResearchTask(identifier, { auditOnly: v.audit })).data;
      if (
        !(await verifyResearchTaskMetadata(meta, {
          runId: identifier,
          current: () => current(t),
        })) ||
        !meta.clinical_parts_available
      )
        throw new Error("当前研究权限不再允许正文");
      const result = {};
      for (const part of meta.status === "succeeded"
        ? ["source", "scope", "result", "task"]
        : ["source", "scope", "task"]) {
        const value = (await getResearchTaskPart(identifier, part, { auditOnly: v.audit })).data;
        if (!current(t) || !v.viewOpen) return;
        result[part] = value;
      }
      if (
        !(await verifyResearchTaskParts(meta, result, {
          auditOnly: v.audit,
          current: () => current(t) && v.viewOpen,
        }))
      )
        throw new Error("完整独立分件证明不同");
      const latest = (await getResearchTask(identifier, { auditOnly: v.audit })).data;
      if (
        !(await verifyResearchTaskMetadata(latest, {
          runId: identifier,
          current: () => current(t) && v.viewOpen,
        })) ||
        canonical(meta) !== canonical(latest)
      )
        throw new Error("任务状态在分件核对期间已改变，请刷新");
      if (!current(t) || !v.viewOpen) return;
      v.run = meta;
      v.parts = result;
    } catch (cause) {
      fail(cause, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  async function cancel() {
    if (!authorized.value || !["queued", "running"].includes(v.run?.status)) return;
    const id = v.run.run_id,
      binding = v.run.binding;
    closed();
    const t = ticket();
    v.busy = true;
    try {
      const row = (await cancelResearchTask(id)).data;
      await accept(row, t, { runId: id, binding });
    } catch (cause) {
      fail(cause, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  watch(
    [token, username, roles, refs, () => props.active, () => v.kept],
    () => {
      v.blocked = false;
      v.audit = false;
      v.historyOpen = false;
      clear();
    },
    { flush: "sync" }
  );
  watch(
    () => v.audit,
    () => {
      clear({ selection: false });
    },
    { flush: "sync" }
  );
  watch(
    () => v.question,
    () => clear({ selection: false }),
    { flush: "sync" }
  );
  onMounted(() => {
    mounted = true;
  });
  onActivated(() => {
    v.kept = true;
  });
  onDeactivated(() => {
    v.kept = false;
    clear();
  });
  onBeforeUnmount(() => {
    mounted = false;
    clear();
  });
  return {
    v,
    authorized,
    role,
    select,
    availability,
    clear,
    preview,
    closePreview,
    generate,
    openRun,
    openParts,
    closed,
    cancel,
  };
}
