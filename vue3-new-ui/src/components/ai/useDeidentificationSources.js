import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import * as api from "@/api/ai/deidentificationSources";
import {
  deidentificationCanonical as canonical,
  deidentificationId as uuid,
  keys,
  same,
  tupleCompare,
  pick,
} from "@/api/ai/deidentificationCore";
export function useDeidentificationSources(props, emit) {
  const store = useStore(),
    kept = ref(true),
    blocked = ref(false),
    mounted = ref(false),
    token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => store.state.user?.permissions),
    username = computed(() => store.state.user?.username || "");
  const isSuper = computed(() => Array.isArray(roles.value) && roles.value.includes("super_admin"));
  const authorized = computed(
    () =>
      props.active &&
      kept.value &&
      !blocked.value &&
      !!token.value &&
      Array.isArray(roles.value) &&
      roles.value.every((v) => typeof v === "string") &&
      roles.value.some((v) => api.deidentificationPolicy.source_roles.includes(v)) &&
      (!props.auditOnly || isSuper.value)
  );
  const scopeRequest = computed(() => {
    const s = props.scope;
    if (!keys(s, ["scope_id", "scope_content_hash", "scope_governance_hash"])) return null;
    const v = { ...s, patient_id: props.patientId };
    return api.deidentificationScopeValid(v) ? v : null;
  });
  const scopeValid = computed(() => scopeRequest.value !== null),
    rows = ref([]),
    fields = ref(null),
    loading = ref(false),
    busy = ref(false),
    error = ref(""),
    notice = ref(""),
    formError = ref(""),
    detailOpen = ref(false),
    detail = ref(null),
    showOriginal = ref(false),
    createOpen = ref(false),
    selected = ref([]),
    preview = ref(null),
    basisNote = ref(""),
    editor = ref(""),
    manualId = ref(""),
    lookupKind = ref(null),
    decision = ref(null),
    governanceBasis = ref(""),
    risks = ref(""),
    formKey = ref(0);
  let epoch = 0,
    internal = 0;
  const clone = (v) => JSON.parse(JSON.stringify(v)),
    fingerprint = () => {
      try {
        return canonical([
          props.scope,
          props.patientId,
          props.auditOnly,
          roles.value,
          token.value,
          username.value,
        ]);
      } catch {
        return "!invalid";
      }
    };
  const ticket = () => ({ epoch: ++epoch, fingerprint: fingerprint() }),
    current = (t) =>
      mounted.value &&
      authorized.value &&
      scopeValid.value &&
      t.epoch === epoch &&
      t.fingerprint === fingerprint();
  function resetForm() {
    internal++;
    try {
      decision.value = null;
      governanceBasis.value = "";
      risks.value = "";
      formError.value = "";
      editor.value = "";
      formKey.value++;
    } finally {
      internal--;
    }
  }
  function clearSensitive({ all = false, invalidate = true } = {}) {
    epoch++;
    busy.value = false;
    loading.value = false;
    detailOpen.value = false;
    detail.value = null;
    showOriginal.value = false;
    createOpen.value = false;
    fields.value = null;
    preview.value = null;
    internal++;
    try {
      selected.value = [];
      basisNote.value = "";
      resetForm();
      if (all) {
        rows.value = [];
        manualId.value = "";
        lookupKind.value = null;
        notice.value = "";
      }
    } finally {
      internal--;
    }
    if (invalidate && mounted.value) emit("invalidate");
  }
  function close() {
    clearSensitive();
  }
  function fail(cause, t) {
    if (!current(t)) return;
    const status = cause?.response?.status;
    clearSensitive({ all: status === 401 || status === 403 });
    if (status === 401 || status === 403) blocked.value = true;
    error.value =
      status === 401 || status === 403
        ? "当前会话、项目或逐患者用途已不允许读取，正文、引文和表单已清除。"
        : status === 409
          ? "来源、授权、治理版本或下载次数已变化，请显式重读；未自动重试。"
          : "完整原件、逐字输出或回执无法核对，本次未展示或下载。";
  }
  async function refresh() {
    if (!authorized.value || !scopeValid.value) return;
    clearSensitive();
    const t = ticket();
    loading.value = true;
    error.value = "";
    try {
      const v = (await api.getDeidentificationCases(clone(scopeRequest.value))).data;
      if (!current(t)) return;
      if (!api.deidentificationDirectoryValid(v, scopeRequest.value))
        throw new Error("完整目录不符");
      rows.value = clone(v.items);
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) loading.value = false;
    }
  }
  function retryAccess() {
    blocked.value = false;
    clearSensitive({ all: true });
    error.value = "";
    if (authorized.value && scopeValid.value) refresh();
  }
  async function sourceAt(id, t, { expected = null } = {}) {
    const row = (await api.getDeidentificationCase(id, { audit_only: props.auditOnly })).data;
    if (!current(t)) return null;
    if (
      !(await api.verifyDeidentificationSource(row, {
        scope: scopeRequest.value,
        auditOnly: props.auditOnly,
        current: () => current(t),
      })) ||
      (expected !== null && !same(pick(row, Object.keys(expected)), expected))
    )
      throw new Error("来源范围或完整原件不符");
    return current(t) ? clone(row) : null;
  }
  async function inspect(metadata) {
    if (
      !authorized.value ||
      !scopeValid.value ||
      !api.deidentificationMetadataValid(metadata, scopeRequest.value)
    )
      return;
    clearSensitive();
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      const source = await sourceAt(metadata.case_id, t, { expected: metadata });
      if (!current(t) || source === null) return;
      detail.value = { kind: "case", source, review: null, release: null };
      detailOpen.value = true;
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function readChild(kind, id, t) {
    if (!["review", "release"].includes(kind) || !uuid(id))
      throw new Error("明确复核或放行标识不符");
    let release = null,
      review;
    if (kind === "release") {
      release = (await api.getDeidentificationRelease(id, { audit_only: props.auditOnly })).data;
      if (!current(t)) return null;
      review = (
        await api.getDeidentificationReview(release.review_id, { audit_only: props.auditOnly })
      ).data;
    } else review = (await api.getDeidentificationReview(id, { audit_only: props.auditOnly })).data;
    if (!current(t)) return null;
    const source = await sourceAt(review.case_id, t);
    if (!current(t) || source === null) return null;
    if (
      !(await api.verifyDeidentificationReview(review, source, {
        auditOnly: props.auditOnly,
        current: () => current(t),
      })) ||
      (release !== null &&
        !(await api.verifyDeidentificationRelease(release, review, source, {
          auditOnly: props.auditOnly,
          current: () => current(t),
        })))
    )
      throw new Error("复核、放行或完整父链不符");
    return current(t) ? clone({ kind, source, review, release }) : null;
  }
  async function inspectChild() {
    if (
      !authorized.value ||
      !scopeValid.value ||
      !["review", "release"].includes(lookupKind.value) ||
      !uuid(manualId.value)
    ) {
      formError.value = "请明确选择原件类型和已有规范标识。";
      return;
    }
    const kind = lookupKind.value,
      id = manualId.value;
    clearSensitive();
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      const value = await readChild(kind, id, t);
      if (current(t) && value) {
        detail.value = value;
        detailOpen.value = true;
      }
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openCapture() {
    if (!authorized.value || !scopeValid.value || props.auditOnly) return;
    clearSensitive();
    createOpen.value = true;
    const t = ticket();
    loading.value = true;
    error.value = "";
    try {
      const value = (await api.getDeidentificationFields(clone(scopeRequest.value))).data;
      if (!current(t) || !createOpen.value) return;
      if (!api.deidentificationFieldsValid(value, scopeRequest.value))
        throw new Error("完整字段目录不符");
      fields.value = clone(value);
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) loading.value = false;
    }
  }
  const choiceKey = (v) => canonical([v.family, v.record_id, v.field]),
    captureRequest = computed(() => {
      if (!scopeValid.value || fields.value === null) return null;
      const chosen = fields.value.items
        .filter((v) => selected.value.includes(choiceKey(v)))
        .map((v) => ({
          family: v.family,
          record_id: v.record_id,
          field: v.field,
          expected_original_hash: v.original_hash,
        }));
      chosen.sort((a, b) =>
        tupleCompare([a.family, a.record_id, a.field], [b.family, b.record_id, b.field])
      );
      const r = { ...scopeRequest.value, documents: chosen };
      return api.deidentificationRequestValid("CaptureRequest", r) ? r : null;
    });
  async function previewCapture() {
    if (!authorized.value || !createOpen.value || captureRequest.value === null) return;
    const request = clone(captureRequest.value),
      t = ticket();
    busy.value = true;
    preview.value = null;
    formError.value = "";
    try {
      const value = (await api.previewDeidentificationCase(request)).data;
      if (!current(t) || !createOpen.value || !same(request, captureRequest.value)) return;
      if (!(await api.verifyDeidentificationPreview(value, request, { current: () => current(t) })))
        throw new Error("完整预览证明不符");
      if (!current(t) || !createOpen.value || !same(request, captureRequest.value)) return;
      preview.value = clone(value);
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function submitCase() {
    if (
      !authorized.value ||
      props.auditOnly ||
      !createOpen.value ||
      !preview.value ||
      captureRequest.value === null
    )
      return;
    const body = {
      request: clone(captureRequest.value),
      expected_collection_digest: preview.value.expected_collection_digest,
      basis_note: basisNote.value,
    };
    if (
      !same(preview.value.capture.request, body.request) ||
      !api.deidentificationRequestValid("CaseCreate", body)
    ) {
      formError.value = "请先核对完整预览并填写不少于20字的登记依据。";
      return;
    }
    const t = ticket();
    busy.value = true;
    try {
      const ack = (await api.createDeidentificationCase(body)).data;
      if (!current(t)) return;
      if (
        !(await api.verifyDeidentificationSource(ack, {
          scope: scopeRequest.value,
          auditOnly: ack.audit_only,
          current: () => current(t),
        })) ||
        ack.status !== "draft" ||
        ack.snapshot?.basis_note !== body.basis_note ||
        !same(ack.snapshot?.capture.request, body.request) ||
        ack.collection_digest !== body.expected_collection_digest
      )
        throw new Error("登记回执不符");
      const source = await sourceAt(ack.case_id, t);
      if (!current(t) || !createOpen.value || source === null) return;
      createOpen.value = false;
      fields.value = null;
      preview.value = null;
      detail.value = { kind: "case", source, review: null, release: null };
      detailOpen.value = true;
      resetForm();
      notice.value = "完整来源草稿已登记，尚未技术发布。";
      emit("source-changed");
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  const currentRow = computed(
    () => detail.value?.[detail.value.kind === "case" ? "source" : detail.value.kind] || null
  );
  function openEditor(kind) {
    if (!authorized.value || props.auditOnly || !detailOpen.value || !detail.value) return;
    if (
      (kind === "human" && !detail.value.source.eligible) ||
      (kind === "release" && !detail.value.review?.eligible)
    )
      return;
    resetForm();
    editor.value = kind;
    formKey.value++;
  }
  function formChanged() {
    if (internal) return;
    epoch++;
    busy.value = false;
    formError.value = "";
  }
  async function submitHuman(body) {
    if (
      !authorized.value ||
      props.auditOnly ||
      !detailOpen.value ||
      editor.value !== "human" ||
      !detail.value?.source.eligible ||
      !api.deidentificationRequestValid("ReviewCreate", body)
    )
      return;
    const old = clone(detail.value),
      t = ticket();
    busy.value = true;
    try {
      const row = (await api.createDeidentificationReview(body)).data;
      if (!current(t)) return;
      if (
        !(await api.verifyDeidentificationReview(row, old.source, {
          auditOnly: row.audit_only,
          current: () => current(t),
        })) ||
        !same(row.original?.request, body) ||
        row.status !== "draft"
      )
        throw new Error("人工编辑回执不符");
      detail.value = { kind: "review", source: old.source, review: clone(row), release: null };
      resetForm();
      notice.value = "明确人工编辑草稿已登记，残余风险尚待另一位当前授权人员独立复核。";
      emit("source-changed");
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function submitRelease(body) {
    if (
      !authorized.value ||
      props.auditOnly ||
      !detailOpen.value ||
      editor.value !== "release" ||
      !detail.value?.review?.eligible ||
      !api.deidentificationRequestValid("ReleaseCreate", body)
    )
      return;
    const old = clone(detail.value),
      t = ticket();
    busy.value = true;
    try {
      const row = (await api.createDeidentificationRelease(body)).data;
      if (!current(t)) return;
      if (
        !(await api.verifyDeidentificationRelease(row, old.review, old.source, {
          auditOnly: row.audit_only,
          current: () => current(t),
        })) ||
        !same(row.original?.request, body) ||
        row.status !== "draft"
      )
        throw new Error("放行回执不符");
      detail.value = { ...old, kind: "release", release: clone(row) };
      resetForm();
      notice.value = "单件导出草稿已登记，尚需独立依据复核和技术发布。";
      emit("source-changed");
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function mutate(action) {
    if (!authorized.value || props.auditOnly || !detailOpen.value || !currentRow.value) return;
    const before = clone(detail.value),
      row = currentRow.value,
      kind = before.kind;
    if (
      (action === "manual" && !row.can_manual_review) ||
      (action === "review" && !row.can_review) ||
      (action === "revoke" && !row.can_revoke)
    )
      return;
    const body = {
      expected_revision: row.revision,
      expected_content_hash: row.content_hash,
      basis_note: governanceBasis.value,
    };
    let model, fn;
    if (action === "manual") {
      Object.assign(body, {
        decision: decision.value,
        review_scope:
          kind === "review"
            ? "complete_selected_output_only_not_anonymity_certification"
            : "recorded_authority_recipient_period_and_selected_output_not_legal_certification",
        residual_risks: risks.value.split("\n"),
      });
      model = kind === "review" ? "ResidualReview" : "ReleaseAuthorityReview";
      fn =
        kind === "review"
          ? api.residualDeidentificationReview
          : api.authorityDeidentificationRelease;
    } else if (action === "review") {
      body.decision = decision.value;
      model = "GovernanceReview";
      fn = {
        case: api.reviewDeidentificationCase,
        review: api.publishDeidentificationReview,
        release: api.publishDeidentificationRelease,
      }[kind];
    } else {
      model = "GovernanceRevoke";
      fn = {
        case: api.revokeDeidentificationCase,
        review: api.revokeDeidentificationReview,
        release: api.revokeDeidentificationRelease,
      }[kind];
    }
    if (!api.deidentificationRequestValid(model, body)) {
      formError.value = "请明确选择本次决定并填写完整依据；人工复核还须逐行记录残余风险。";
      return;
    }
    const t = ticket();
    busy.value = true;
    try {
      const after = (await fn(row[kind + "_id"], body)).data;
      if (!current(t)) return;
      let good;
      if (kind === "case")
        good = await api.verifyDeidentificationSource(after, {
          scope: scopeRequest.value,
          auditOnly: after.audit_only,
          current: () => current(t),
        });
      else if (kind === "review")
        good = await api.verifyDeidentificationReview(after, before.source, {
          auditOnly: after.audit_only,
          current: () => current(t),
        });
      else
        good = await api.verifyDeidentificationRelease(after, before.review, before.source, {
          auditOnly: after.audit_only,
          current: () => current(t),
        });
      if (!good || !api.deidentificationTransitionValid(after, row, action, body))
        throw new Error("明确CAS回执不符");
      if (!current(t)) return;
      if (kind === "case") {
        const source = await sourceAt(after.case_id, t);
        if (!current(t) || !source) return;
        detail.value = { kind, source, review: null, release: null };
      } else {
        const value = await readChild(kind, after[kind + "_id"], t);
        if (!current(t) || !value) return;
        detail.value = value;
      }
      resetForm();
      showOriginal.value = false;
      notice.value =
        action === "manual"
          ? "独立残余风险或导出依据复核已登记，没有匿名或法律效力认证。"
          : action === "review"
            ? "技术审核已登记，没有自动执行编辑、导出或模型调用。"
            : "本件已撤销，未恢复研究资格。";
      emit("source-changed");
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function download() {
    if (
      !authorized.value ||
      props.auditOnly ||
      !detailOpen.value ||
      !detail.value?.release?.eligible
    )
      return;
    const id = detail.value.release.release_id,
      t = ticket();
    busy.value = true;
    try {
      const fresh = await readChild("release", id, t);
      if (!current(t) || !fresh?.release.eligible) return;
      const raw = await api.downloadDeidentificationRelease(id);
      if (!current(t) || !detailOpen.value) return;
      if (
        !(await api.verifyDeidentificationDownload(raw, fresh.release, fresh.review, fresh.source, {
          current: () => current(t),
        })) ||
        !current(t) ||
        !detailOpen.value
      )
        throw new Error("整件下载字节不符");
      const href = URL.createObjectURL(new Blob([raw], { type: "application/json;charset=utf-8" })),
        a = document.createElement("a");
      a.href = href;
      a.download = "deidentification-" + id + ".json";
      a.click();
      URL.revokeObjectURL(href);
      detail.value = null;
      detailOpen.value = false;
      notice.value = "明确受控单件输出已下载，仍须遵守记录的收件范围和残余风险；没有匿名保证。";
      emit("source-changed");
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function select() {
    const source = detail.value?.source;
    if (
      !authorized.value ||
      props.auditOnly ||
      !detailOpen.value ||
      !source?.eligible ||
      source.snapshot === null
    )
      return;
    const anchor = pick(source, [
      "case_id",
      "source_id",
      "scope_id",
      "content_hash",
      "governance_hash",
      "collection_digest",
      "parent_binding_hash",
      "manifest_hash",
    ]);
    clearSensitive({ invalidate: false });
    emit("select", anchor);
  }
  watch(
    selected,
    () => {
      if (!internal) {
        epoch++;
        preview.value = null;
        busy.value = false;
      }
    },
    { deep: true, flush: "sync" }
  );
  watch(
    basisNote,
    () => {
      if (!internal) {
        epoch++;
        busy.value = false;
      }
    },
    { flush: "sync" }
  );
  watch([decision, governanceBasis, risks], formChanged, { flush: "sync" });
  watch(
    [
      () => props.scope,
      () => props.patientId,
      () => props.auditOnly,
      () => props.active,
      token,
      roles,
      username,
      kept,
    ],
    () => {
      blocked.value = false;
      clearSensitive({ all: true });
      error.value = "";
    },
    { deep: true, flush: "sync" }
  );
  onMounted(() => {
    mounted.value = true;
  });
  onDeactivated(() => {
    kept.value = false;
  });
  onActivated(() => {
    kept.value = true;
  });
  onBeforeUnmount(() => {
    mounted.value = false;
    clearSensitive({ all: true, invalidate: false });
  });
  return {
    authorized,
    isSuper,
    scopeValid,
    scopeRequest,
    rows,
    fields,
    loading,
    busy,
    error,
    notice,
    formError,
    detailOpen,
    detail,
    showOriginal,
    createOpen,
    selected,
    preview,
    basisNote,
    editor,
    manualId,
    lookupKind,
    decision,
    governanceBasis,
    risks,
    formKey,
    currentRow,
    choiceKey,
    captureRequest,
    refresh,
    retryAccess,
    inspect,
    inspectChild,
    openCapture,
    previewCapture,
    submitCase,
    openEditor,
    formChanged,
    submitHuman,
    submitRelease,
    mutate,
    download,
    select,
    close,
    clear: () => clearSensitive({ all: true }),
  };
}
