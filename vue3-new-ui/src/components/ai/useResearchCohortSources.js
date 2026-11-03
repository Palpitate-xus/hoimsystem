import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import * as api from "@/api/ai/researchCohortSources";
import { researchRegistryMetadataValid } from "@/api/ai/researchCohortDirectory";
import {
  verifyResearchCase,
  verifyResearchPreview,
  verifyResearchCaseCreated,
  verifyResearchCaseTransition,
  researchCaseAnchors,
  researchCaseDirectoryValid,
  researchCaseMetadataMatches,
} from "@/api/ai/researchCohortCases";
import { supportCanonical as canonical } from "@/api/inpatientSupport";
const clone = (v) => JSON.parse(JSON.stringify(v)),
  same = (a, b) => canonical(a) === canonical(b),
  rolesAllowed = ["super_admin", "admin", "director", "doctor"];
export function useResearchCohortSources(props, emit) {
  const store = useStore(),
    kept = ref(true),
    blocked = ref(false),
    tab = ref("projects"),
    project = ref(null),
    rows = ref([]),
    page = ref(1),
    total = ref(0),
    detail = ref(null),
    detailProof = ref(null),
    detailOpen = ref(false),
    detailAudit = ref(false),
    technicalRead = ref(false),
    showOriginal = ref(false),
    captureOpen = ref(false),
    criteria = ref(null),
    preview = ref(null),
    captureBasis = ref(""),
    decision = ref(null),
    basis = ref(""),
    readBusy = ref(false),
    writePending = ref(false),
    error = ref(""),
    notice = ref(""),
    formError = ref("");
  const token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => JSON.stringify(store.state.user?.permissions ?? null)),
    username = computed(() => store.state.user?.username || ""),
    role = computed(() => {
      const r = store.state.user?.permissions;
      if (
        !Array.isArray(r) ||
        !r.length ||
        new Set(r).size !== r.length ||
        r.some((v) => typeof v !== "string" || !rolesAllowed.includes(v))
      )
        return null;
      return r.includes("super_admin") ? "super_admin" : r[0];
    }),
    authorized = computed(
      () =>
        !!token.value &&
        !!role.value &&
        props.active &&
        kept.value &&
        !blocked.value &&
        (!props.auditOnly || role.value === "super_admin")
    ),
    busy = computed(() => readBusy.value || writePending.value),
    canCapture = computed(
      () => authorized.value && !props.auditOnly && project.value?.metadata.status === "published"
    ),
    canSelect = computed(
      () =>
        authorized.value &&
        !props.auditOnly &&
        !detailAudit.value &&
        detailProof.value?.selectable === true
    ),
    canReview = computed(
      () =>
        authorized.value &&
        !props.auditOnly &&
        role.value === "super_admin" &&
        detail.value?.can_review === true
    ),
    canRevoke = computed(
      () =>
        authorized.value &&
        !props.auditOnly &&
        role.value === "super_admin" &&
        detail.value?.can_revoke === true
    ),
    criteriaValue = computed(() => ({
      schema_version: "research_recorded_criteria_v1",
      root: criteria.value,
    })),
    criteriaValid = computed(() => api.researchCohortCriteriaValid(criteriaValue.value));
  let version = 0,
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
      version: ++version,
      token: token.value,
      roles: roles.value,
      username: username.value,
      project: project.value?.scope_id ?? null,
      audit: props.auditOnly,
    }),
    current = (t) =>
      mounted &&
      authorized.value &&
      t.version === version &&
      t.token === token.value &&
      t.roles === roles.value &&
      t.username === username.value &&
      t.project === (project.value?.scope_id ?? null) &&
      t.audit === props.auditOnly;
  function clearPrivate() {
    version++;
    detail.value = null;
    detailProof.value = null;
    detailOpen.value = false;
    detailAudit.value = false;
    technicalRead.value = false;
    showOriginal.value = false;
    captureOpen.value = false;
    preview.value = null;
    readBusy.value = false;
    quiet(() => {
      criteria.value = null;
      captureBasis.value = "";
      decision.value = null;
      basis.value = "";
    });
    formError.value = "";
  }
  function clearAll() {
    clearPrivate();
    project.value = null;
    rows.value = [];
    page.value = 1;
    total.value = 0;
    quiet(() => {
      tab.value = "projects";
    });
    notice.value = "";
  }
  function failed(cause, t) {
    if (!current(t)) return;
    const status = cause?.response?.status;
    clearPrivate();
    emit("invalidate");
    if ([401, 403].includes(status)) {
      blocked.value = true;
      rows.value = [];
      error.value = "当前会话或项目逐患者授权不足，完整正文和待提交条件已清除。";
    } else
      error.value =
        status === 409
          ? "来源、成员或授权已改变，旧正文已清除；请重新明确选择和捕获。"
          : "完整来源、确定性结果或治理回执无法核对，未展示部分原件。";
  }
  async function list(t, target = 1) {
    if (!project.value) return;
    const value = (
      await api.getResearchCases({ scope_id: project.value.scope_id, page: target, size: 20 })
    ).data;
    if (!current(t)) return;
    if (
      !researchCaseDirectoryValid(value, {
        scopeId: project.value.scope_id,
        page: target,
        size: 20,
      })
    )
      throw new Error("病例目录不完整");
    rows.value = clone(value.items);
    page.value = target;
    total.value = value.total;
  }
  async function refresh(target = 1) {
    if (
      !authorized.value ||
      !project.value ||
      writePending.value ||
      !Number.isSafeInteger(target) ||
      target < 1
    )
      return;
    clearPrivate();
    emit("invalidate");
    const t = ticket();
    readBusy.value = true;
    error.value = "";
    try {
      await list(t, target);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  function chooseProject(value) {
    if (
      !authorized.value ||
      !value ||
      !researchRegistryMetadataValid(value.metadata, "scope") ||
      !same(
        {
          scope_id: value.scope_id,
          scope_content_hash: value.scope_content_hash,
          scope_governance_hash: value.scope_governance_hash,
        },
        {
          scope_id: value.metadata.scope_id,
          scope_content_hash: value.metadata.content_hash,
          scope_governance_hash: value.metadata.governance_hash,
        }
      )
    )
      return;
    clearPrivate();
    project.value = clone(value);
    rows.value = [];
    page.value = 1;
    total.value = 0;
    quiet(() => {
      tab.value = "cases";
    });
    emit("invalidate");
    refresh();
  }
  function registryChanged(value) {
    clearPrivate();
    rows.value = [];
    if (value?.kind === "scope" && value.scope_id === project.value?.scope_id) project.value = null;
    emit("invalidate");
  }
  function registryInvalidate() {
    clearPrivate();
    emit("invalidate");
  }
  async function inspect(metadata, { technical = false } = {}) {
    if (
      !authorized.value ||
      writePending.value ||
      !project.value ||
      (technical && role.value !== "super_admin")
    )
      return;
    clearPrivate();
    emit("invalidate");
    const t = ticket(),
      audit = props.auditOnly || technical;
    readBusy.value = true;
    error.value = "";
    try {
      const value = (await api.getResearchCase(metadata.case_id, { auditOnly: audit })).data,
        proof = await verifyResearchCase(value, {
          caseId: metadata.case_id,
          scopeId: project.value.scope_id,
          auditOnly: audit,
          allowMetadata: true,
          current: () => current(t),
        });
      if (!proof || !researchCaseMetadataMatches(value, metadata))
        throw new Error("目录与完整本件不一致");
      if (current(t)) {
        detail.value = clone(value);
        detailProof.value = proof;
        detailAudit.value = audit;
        technicalRead.value = technical;
        detailOpen.value = true;
      }
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  function openCapture() {
    if (!canCapture.value || writePending.value) return;
    clearPrivate();
    emit("invalidate");
    captureOpen.value = true;
    error.value = "";
  }
  function captureRequest() {
    if (!project.value || !criteriaValid.value) return null;
    return {
      scope_id: project.value.scope_id,
      scope_content_hash: project.value.scope_content_hash,
      scope_governance_hash: project.value.scope_governance_hash,
      criteria: clone(criteriaValue.value),
    };
  }
  async function readPreview() {
    if (!canCapture.value || !captureOpen.value || writePending.value) return;
    const body = captureRequest();
    if (!body || !api.researchCohortRequestValid("CaptureRequest", body)) {
      formError.value = "请明确填写完整条件；最多64个节点、8层，不会自动选择字段或将未知补齐。";
      return;
    }
    preview.value = null;
    const t = ticket();
    readBusy.value = true;
    formError.value = "";
    try {
      const value = (await api.previewResearchCase(body)).data;
      if (!(await verifyResearchPreview(value, body, { current: () => current(t) })))
        throw new Error("完整本地条件重算不符");
      if (current(t) && captureOpen.value) preview.value = clone(value);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  async function create() {
    if (!canCapture.value || !captureOpen.value || !preview.value || writePending.value) return;
    const request = captureRequest(),
      body = {
        request,
        expected_collection_digest: preview.value.expected_collection_digest,
        basis_note: captureBasis.value,
      };
    if (
      !api.researchCohortRequestValid("CaseCreate", body) ||
      !same(request, preview.value.request)
    ) {
      formError.value = "请重新预览当前完整条件，并填写20字以上本次捕获依据。";
      return;
    }
    const t = ticket();
    writePending.value = true;
    formError.value = "";
    try {
      const ack = (await api.createResearchCase(body)).data,
        audit = role.value === "super_admin";
      if (
        !(await verifyResearchCaseCreated(ack, body, {
          auditOnly: audit,
          current: () => current(t),
        }))
      )
        throw new Error("完整捕获创建回执不符");
      if (!current(t)) return;
      const value = (await api.getResearchCase(ack.case_id, { auditOnly: false })).data,
        proof = await verifyResearchCase(value, {
          caseId: ack.case_id,
          scopeId: project.value.scope_id,
          auditOnly: false,
          current: () => current(t),
        });
      if (
        !proof ||
        value.content_hash !== ack.content_hash ||
        value.governance_hash !== ack.governance_hash
      )
        throw new Error("创建后当前来源已变化");
      if (!current(t)) return;
      captureOpen.value = false;
      preview.value = null;
      quiet(() => {
        criteria.value = null;
        captureBasis.value = "";
      });
      detail.value = clone(value);
      detailProof.value = proof;
      detailAudit.value = false;
      detailOpen.value = true;
      showOriginal.value = false;
      notice.value = "完整病例来源已捕获为草稿；尚未技术发布，不会自动调用模型或导出。";
      emit("source-changed", { case_id: value.case_id, scope_id: value.scope_id });
      await list(t, page.value);
    } catch (cause) {
      failed(cause, t);
    } finally {
      writePending.value = false;
    }
  }
  async function mutate(action) {
    if (
      !authorized.value ||
      writePending.value ||
      !detail.value ||
      !detailOpen.value ||
      !(action === "review" ? canReview.value : action === "revoke" ? canRevoke.value : false)
    )
      return;
    const before = clone(detail.value),
      body = {
        expected_revision: before.revision,
        basis_note: basis.value,
        ...(action === "review" ? { decision: decision.value } : {}),
      };
    if (
      !api.researchCohortRequestValid(action === "review" ? "SourceReview" : "SourceRevoke", body)
    ) {
      formError.value = "请明确本次决定与20字以上完整依据。";
      return;
    }
    const t = ticket(),
      readAudit = detailAudit.value;
    writePending.value = true;
    formError.value = "";
    try {
      const ack = (
          await (action === "review" ? api.reviewResearchCase : api.revokeResearchCase)(
            before.case_id,
            body
          )
        ).data,
        transition = await verifyResearchCaseTransition(ack, before, action, body, {
          beforeAuditOnly: readAudit,
          afterAuditOnly: true,
          current: () => current(t),
        });
      if (!transition) throw new Error("技术治理回执不符");
      if (!current(t)) return;
      const value = (await api.getResearchCase(before.case_id, { auditOnly: readAudit })).data,
        proof = await verifyResearchCase(value, {
          caseId: before.case_id,
          scopeId: project.value.scope_id,
          auditOnly: readAudit,
          allowMetadata: true,
          current: () => current(t),
        });
      if (
        !proof ||
        value.content_hash !== ack.content_hash ||
        value.governance_hash !== ack.governance_hash
      )
        throw new Error("治理后当前状态已变化");
      if (!current(t)) return;
      detail.value = clone(value);
      detailProof.value = proof;
      showOriginal.value = false;
      quiet(() => {
        decision.value = null;
        basis.value = "";
      });
      notice.value = transition.fullOriginalVerified
        ? "完整治理回执已核对，当前状态已重读。"
        : "技术状态与本次依据回执已核对；未恢复临床正文读取或模型执行权限。";
      emit("source-changed", { case_id: value.case_id, scope_id: value.scope_id });
      await list(t, page.value);
    } catch (cause) {
      failed(cause, t);
    } finally {
      writePending.value = false;
    }
  }
  function selectSource() {
    if (!canSelect.value || busy.value || !detailOpen.value) return;
    const anchors = researchCaseAnchors(detail.value);
    clearPrivate();
    emit("select", anchors);
  }
  function closePrivate() {
    clearPrivate();
    emit("invalidate");
  }
  watch(
    criteria,
    () => {
      if (internal) return;
      version++;
      readBusy.value = false;
      preview.value = null;
      formError.value = "";
    },
    { deep: true, flush: "sync" }
  );
  watch(
    [captureBasis, decision, basis],
    () => {
      if (internal) return;
      version++;
      readBusy.value = false;
      formError.value = "";
    },
    { flush: "sync" }
  );
  watch(
    tab,
    (value, old) => {
      if (internal || value === old) return;
      clearPrivate();
      emit("invalidate");
      if (value === "cases" && project.value) refresh();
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
    tab,
    project,
    rows,
    page,
    total,
    detail,
    detailProof,
    detailOpen,
    detailAudit,
    technicalRead,
    showOriginal,
    captureOpen,
    criteria,
    criteriaValid,
    preview,
    captureBasis,
    decision,
    basis,
    readBusy,
    writePending,
    busy,
    error,
    notice,
    formError,
    canCapture,
    canSelect,
    canReview,
    canRevoke,
    refresh,
    chooseProject,
    registryChanged,
    registryInvalidate,
    inspect,
    openCapture,
    readPreview,
    create,
    mutate,
    selectSource,
    closePrivate,
  };
}
