import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import * as api from "@/api/ai/researchVariableSources";
import {
  researchRegistryDirectoryValid,
  researchRegistryMetadataMatches,
  researchRegistryMetadataValid,
} from "@/api/ai/researchCohortDirectory";
import { supportCanonical as canonical } from "@/api/inpatientSupport";
const clone = (v) => JSON.parse(JSON.stringify(v)),
  same = (a, b) => canonical(a) === canonical(b),
  rolesAllowed = ["super_admin", "admin", "director", "doctor", "pharmacist"],
  scopeRef = (v) => ({
    scope_id: v.scope_id,
    scope_content_hash: v.content_hash,
    scope_governance_hash: v.governance_hash,
  });
export function useResearchVariableSources(props, emit) {
  const store = useStore(),
    kept = ref(true),
    blocked = ref(false),
    project = ref(null),
    manualScopeId = ref(""),
    projects = ref([]),
    scopePage = ref(1),
    scopeTotal = ref(0),
    kind = ref("dictionary"),
    rows = ref([]),
    page = ref(1),
    total = ref(0),
    detail = ref(null),
    detailOpen = ref(false),
    showOriginal = ref(false),
    formOpen = ref(false),
    formKind = ref(null),
    form = ref({}),
    dictionary = ref(null),
    patientIds = ref([]),
    batchBasis = ref(""),
    preview = ref(null),
    decision = ref(null),
    basis = ref(""),
    error = ref(""),
    notice = ref(""),
    readBusy = ref(false),
    writePending = ref(false);
  const scopeIdentifierValid = computed(() =>
    api.researchVariableScopeIdentifierValid(manualScopeId.value)
  );
  const token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => JSON.stringify(store.state.user?.permissions ?? null)),
    username = computed(() => store.state.user?.username || ""),
    role = computed(() => {
      const r = store.state.user?.permissions;
      return Array.isArray(r) &&
        r.length > 0 &&
        new Set(r).size === r.length &&
        r.every((v) => rolesAllowed.includes(v))
        ? r.includes("super_admin")
          ? "super_admin"
          : r[0]
        : null;
    }),
    authorized = computed(
      () =>
        !!token.value.trim() &&
        !!username.value.trim() &&
        !!role.value &&
        props.active &&
        kept.value &&
        !blocked.value &&
        (!props.auditOnly || role.value === "super_admin")
    ),
    busy = computed(() => readBusy.value || writePending.value),
    canSelect = computed(
      () =>
        authorized.value &&
        !props.auditOnly &&
        props.selectable &&
        detail.value?.metadata.record_kind === "batch" &&
        detail.value.currentValidation?.eligible === true
    ),
    canReview = computed(
      () =>
        authorized.value &&
        !props.auditOnly &&
        role.value === "super_admin" &&
        detail.value?.metadata.status === "draft"
    ),
    canManual = computed(
      () =>
        authorized.value &&
        !props.auditOnly &&
        detail.value?.metadata.record_kind === "dictionary" &&
        detail.value.metadata.status === "draft" &&
        detail.value.metadata.definition_review_status === "unknown"
    ),
    canRevoke = computed(
      () =>
        authorized.value &&
        !props.auditOnly &&
        ["draft", "published"].includes(detail.value?.metadata.status)
    );
  let epoch = 0,
    mounted = false,
    internal = 0;
  const quiet = (fn) => {
      internal++;
      try {
        fn();
      } finally {
        internal--;
      }
    },
    ticket = () => ({
      epoch: ++epoch,
      token: token.value,
      roles: roles.value,
      username: username.value,
      scope: project.value?.scope_id ?? null,
      kind: kind.value,
      audit: props.auditOnly,
    }),
    current = (t) =>
      mounted &&
      authorized.value &&
      t.epoch === epoch &&
      t.token === token.value &&
      t.roles === roles.value &&
      t.username === username.value &&
      t.scope === (project.value?.scope_id ?? null) &&
      t.kind === kind.value &&
      t.audit === props.auditOnly;
  function clearPrivate() {
    epoch++;
    readBusy.value = false;
    detail.value = null;
    detailOpen.value = false;
    showOriginal.value = false;
    formOpen.value = false;
    formKind.value = null;
    dictionary.value = null;
    preview.value = null;
    quiet(() => {
      form.value = {};
      patientIds.value = [];
      batchBasis.value = "";
      decision.value = null;
      basis.value = "";
    });
  }
  function clearAll() {
    clearPrivate();
    quiet(() => {
      manualScopeId.value = "";
    });
    project.value = null;
    projects.value = [];
    rows.value = [];
    page.value = scopePage.value = 1;
    total.value = scopeTotal.value = 0;
    notice.value = "";
  }
  function invalid() {
    clearPrivate();
    emit("invalidate");
  }
  function failed(cause, t) {
    if (!current(t)) return;
    clearPrivate();
    emit("invalidate");
    const status = cause?.response?.status;
    if ([401, 403].includes(status)) {
      blocked.value = true;
      project.value = null;
      projects.value = [];
      rows.value = [];
      error.value = "当前项目、逐患者授权或会话不足；完整来源、表单和旧选择已清除。";
    } else
      error.value =
        status === 409
          ? "来源、成员或治理状态已变化；请重新明确读取。"
          : "完整来源、分件或本次回执无法核对，未保留部分正文。";
  }
  async function refreshProjects(target = 1) {
    if (!authorized.value || busy.value || props.auditOnly || role.value === "pharmacist") return;
    invalid();
    quiet(() => {
      manualScopeId.value = "";
    });
    project.value = null;
    rows.value = [];
    const t = ticket();
    readBusy.value = true;
    error.value = "";
    try {
      const value = (await api.getResearchScopes({ page: target, size: 20 })).data;
      if (!current(t)) return;
      if (!researchRegistryDirectoryValid(value, "scope", { page: target, size: 20 }))
        throw Error("项目目录无效");
      projects.value = clone(value.items);
      scopePage.value = target;
      scopeTotal.value = value.total;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  async function chooseProject(row) {
    if (
      !authorized.value ||
      busy.value ||
      props.auditOnly ||
      !researchRegistryMetadataValid(row, "scope") ||
      !projects.value.some((v) => same(v, row))
    )
      return;
    invalid();
    quiet(() => {
      manualScopeId.value = "";
    });
    project.value = null;
    rows.value = [];
    const t = ticket();
    readBusy.value = true;
    error.value = "";
    try {
      const value = (await api.getResearchScope(row.scope_id, { auditOnly: false })).data;
      if (
        !(await api.verifyResearchVariableScope(value, { current: () => current(t) })) ||
        !researchRegistryMetadataMatches(value, row, "scope")
      )
        throw Error("项目用途或完整原件不符");
      if (current(t)) {
        project.value = clone(value);
        projects.value = [];
      }
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (t.epoch === epoch) readBusy.value = false;
    }
  }
  async function chooseScopeIdentifier() {
    if (!authorized.value || busy.value || props.auditOnly || !scopeIdentifierValid.value) return;
    const id = manualScopeId.value;
    invalid();
    project.value = null;
    projects.value = [];
    rows.value = [];
    scopeTotal.value = total.value = 0;
    const t = ticket();
    readBusy.value = true;
    error.value = "";
    try {
      const value = await api.getResearchVariableScope(id);
      if (
        !(await api.verifyResearchVariableScope(value, { current: () => current(t) })) ||
        value.scope_id !== id
      )
        throw Error("明确变量项目不符");
      if (current(t)) project.value = clone(value);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (t.epoch === epoch) readBusy.value = false;
    }
  }
  async function refresh(target = 1) {
    if (!authorized.value || busy.value || (!props.auditOnly && !project.value)) return;
    invalid();
    const t = ticket();
    readBusy.value = true;
    error.value = "";
    try {
      const params = {
          technical: props.auditOnly,
          page: target,
          size: 20,
          ...(props.auditOnly ? {} : { scopeReference: scopeRef(project.value) }),
        },
        value = await api.getResearchVariableSources(kind.value, params);
      if (!current(t)) return;
      if (!api.researchVariableSourceDirectoryValid(value, { recordKind: kind.value, ...params }))
        throw Error("完整目录页不符");
      rows.value = clone(value.items);
      page.value = target;
      total.value = value.total;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  async function inspect(row) {
    if (!authorized.value || busy.value || !rows.value.some((v) => same(v, row))) return;
    invalid();
    const t = ticket();
    readBusy.value = true;
    error.value = "";
    try {
      if (props.auditOnly) {
        const value = await api.getResearchVariableSourceMetadata(kind.value, row.record_id, {
          technical: true,
        });
        if (
          !api.researchVariableSourceMetadataValid(value, {
            recordKind: kind.value,
            technical: true,
            recordId: row.record_id,
          }) ||
          !same(value, row)
        )
          throw Error("技术目录变化");
        if (current(t)) detail.value = { metadata: clone(value), technicalOnly: true };
      } else {
        const value = await (
          kind.value === "dictionary"
            ? api.readVerifiedResearchVariableDictionary
            : api.readVerifiedResearchVariableBatch
        )(row.record_id, { current: () => current(t) });
        if (!value || !same(value.metadata, row)) throw Error("目录和本件不符");
        if (current(t)) detail.value = clone(value);
      }
      if (current(t)) detailOpen.value = true;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  function openDictionary() {
    if (!authorized.value || props.auditOnly || !project.value || busy.value) return;
    invalid();
    formKind.value = "dictionary";
    formOpen.value = true;
    form.value = { ...scopeRef(project.value), variables: [] };
    error.value = "";
  }
  function openBatch() {
    if (
      !authorized.value ||
      props.auditOnly ||
      busy.value ||
      detail.value?.metadata.record_kind !== "dictionary" ||
      detail.value.currentValidation.eligible !== true ||
      !project.value
    )
      return;
    const d = clone(detail.value);
    invalid();
    dictionary.value = d;
    formKind.value = "batch";
    formOpen.value = true;
    error.value = "";
  }
  function captureBody() {
    const d = dictionary.value;
    return d && project.value
      ? {
          ...scopeRef(project.value),
          variable_dictionary_id: d.metadata.dictionary_id,
          dictionary_content_hash: d.definition.content_hash,
          dictionary_governance_hash: d.definition.governance_hash,
          patient_ids: clone(patientIds.value),
        }
      : null;
  }
  async function readPreview() {
    if (!authorized.value || busy.value || formKind.value !== "batch" || !formOpen.value) return;
    const body = captureBody();
    if (!api.researchVariableSourceRequestValid("BatchCapture", body)) {
      error.value = "请明确选择本项目内完整有限患者集合；原顺序须升序且不重复。";
      return;
    }
    preview.value = null;
    const t = ticket();
    readBusy.value = true;
    error.value = "";
    try {
      const value = await api.previewResearchVariableBatch(body);
      if (!(await api.verifyResearchVariablePreview(value, body, { current: () => current(t) })))
        throw Error("预览不符");
      if (current(t) && formOpen.value && same(body, captureBody())) preview.value = clone(value);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  async function reread(recordKind, id, t) {
    return await (
      recordKind === "dictionary"
        ? api.readVerifiedResearchVariableDictionary
        : api.readVerifiedResearchVariableBatch
    )(id, { current: () => current(t) });
  }
  async function create() {
    if (!authorized.value || props.auditOnly || busy.value || !formOpen.value) return;
    const recordKind = formKind.value,
      body =
        recordKind === "dictionary"
          ? clone(form.value)
          : { ...captureBody(), basis_note: batchBasis.value },
      name = recordKind === "dictionary" ? "DictionaryCreate" : "BatchCreate";
    if (
      !api.researchVariableSourceRequestValid(name, body) ||
      (recordKind === "batch" && (!preview.value || !same(preview.value.request, captureBody())))
    ) {
      error.value = "请填写完整类型字段、明确依据，并重新预览当前批次。";
      return;
    }
    const t = ticket();
    writePending.value = true;
    error.value = "";
    try {
      const ack = await (
        recordKind === "dictionary"
          ? api.createResearchVariableDictionary
          : api.createResearchVariableBatch
      )(body);
      if (!api.researchVariableSourceAckValid(ack, { recordKind })) throw Error("创建短回执不符");
      const value = await reread(recordKind, ack.metadata.record_id, t);
      if (!current(t)) return;
      if (
        !value ||
        !same(value.metadata, ack.metadata) ||
        !api.researchVariableSourceCreatedValid(value, body)
      )
        throw Error("创建完整原件不符");
      clearPrivate();
      quiet(() => {
        kind.value = recordKind;
      });
      detail.value = clone(value);
      detailOpen.value = true;
      notice.value = "完整草稿已创建并重读；未自动技术发布、模型调用或导出。";
      emit("source-changed", { recordKind, recordId: value.metadata.record_id });
    } catch (cause) {
      failed(cause, t);
    } finally {
      writePending.value = false;
    }
  }
  async function mutate(action) {
    if (
      !authorized.value ||
      busy.value ||
      !detailOpen.value ||
      !(action === "definition-review"
        ? canManual.value
        : action === "review"
          ? canReview.value
          : action === "revoke" && canRevoke.value)
    )
      return;
    const before = clone(detail.value),
      m = before.metadata,
      body = {
        expected_revision: m.revision,
        basis_note: basis.value,
        ...(action === "revoke" ? {} : { decision: decision.value }),
        ...(action === "definition-review"
          ? {
              expected_content_hash: m.content_hash,
              review_scope: "recorded_variable_definition_review_not_scientific_validation",
            }
          : {}),
      },
      model =
        action === "definition-review"
          ? "DefinitionReview"
          : action === "review"
            ? "SourceReview"
            : "SourceRevoke";
    if (!api.researchVariableSourceRequestValid(model, body)) {
      error.value = "请明确选择本次决定并填写完整依据；撤销最多1000个Unicode字符。";
      return;
    }
    const t = ticket();
    writePending.value = true;
    error.value = "";
    try {
      const ack = await (action === "definition-review"
        ? api.reviewResearchVariableDefinition(m.record_id, body)
        : action === "review"
          ? api.reviewResearchVariableSource(m.record_kind, m.record_id, body)
          : api.revokeResearchVariableSource(m.record_kind, m.record_id, body));
      if (
        !api.researchVariableSourceAckValid(ack, {
          recordKind: m.record_kind,
          recordId: m.record_id,
        })
      )
        throw Error("治理短回执不符");
      const value = await reread(m.record_kind, m.record_id, t);
      if (!current(t)) return;
      if (
        !value ||
        !same(value.metadata, ack.metadata) ||
        !api.researchVariableSourceTransitionValid(value, before, action, body)
      )
        throw Error("本次完整治理不符");
      detail.value = clone(value);
      showOriginal.value = false;
      quiet(() => {
        decision.value = null;
        basis.value = "";
      });
      notice.value = "本次治理和完整分件已核对；当前患者、项目用途和模型权限仍分别由服务端核验。";
      rows.value = [];
      emit("source-changed", { recordKind: m.record_kind, recordId: m.record_id });
    } catch (cause) {
      failed(cause, t);
    } finally {
      writePending.value = false;
    }
  }
  function select() {
    if (!canSelect.value || busy.value || !detailOpen.value) return;
    const value = clone(detail.value);
    clearPrivate();
    emit("select", value);
  }
  watch(
    [form, patientIds],
    () => {
      if (internal) return;
      epoch++;
      readBusy.value = false;
      preview.value = null;
      error.value = "";
    },
    { deep: true, flush: "sync" }
  );
  watch(
    [batchBasis, decision, basis],
    () => {
      if (internal) return;
      epoch++;
      readBusy.value = false;
      error.value = "";
    },
    { flush: "sync" }
  );
  watch(
    kind,
    () => {
      if (internal) return;
      invalid();
      rows.value = [];
      page.value = 1;
      total.value = 0;
    },
    { flush: "sync" }
  );
  watch(
    manualScopeId,
    () => {
      if (internal) return;
      clearPrivate();
      project.value = null;
      projects.value = [];
      rows.value = [];
      scopePage.value = page.value = 1;
      scopeTotal.value = total.value = 0;
      notice.value = "";
      emit("invalidate");
    },
    { flush: "sync" }
  );
  watch(
    [token, roles, username, () => props.active, () => props.auditOnly, kept],
    () => {
      blocked.value = false;
      clearAll();
      error.value = "";
      if (mounted) emit("invalidate");
    },
    { flush: "sync" }
  );
  onMounted(() => {
    mounted = true;
  });
  onActivated(() => {
    kept.value = true;
  });
  onDeactivated(() => {
    kept.value = false;
  });
  onBeforeUnmount(() => {
    mounted = false;
    clearAll();
  });
  return {
    authorized,
    role,
    busy,
    manualScopeId,
    scopeIdentifierValid,
    chooseScopeIdentifier,
    writePending,
    readBusy,
    project,
    projects,
    scopePage,
    scopeTotal,
    kind,
    rows,
    page,
    total,
    detail,
    detailOpen,
    showOriginal,
    formOpen,
    formKind,
    form,
    dictionary,
    patientIds,
    batchBasis,
    preview,
    decision,
    basis,
    error,
    notice,
    canSelect,
    canReview,
    canManual,
    canRevoke,
    refreshProjects,
    chooseProject,
    refresh,
    inspect,
    openDictionary,
    openBatch,
    readPreview,
    create,
    mutate,
    select,
    close: invalid,
  };
}
