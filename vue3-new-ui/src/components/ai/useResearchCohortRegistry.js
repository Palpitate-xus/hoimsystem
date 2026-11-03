import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";
import { useStore } from "vuex";
import * as api from "@/api/ai/researchCohortSources";
import {
  verifyResearchRegistryRecord,
  verifyResearchRegistryTransition,
  verifyResearchRegistryCreated,
} from "@/api/ai/researchCohortProofs";
import {
  researchRegistryDirectoryValid,
  researchRegistryMetadataMatches,
} from "@/api/ai/researchCohortDirectory";
import { supportCanonical as canonical, supportId as uuid } from "@/api/inpatientSupport";
const clone = (v) => JSON.parse(JSON.stringify(v)),
  same = (a, b) => canonical(a) === canonical(b),
  allowed = ["super_admin", "admin", "director", "doctor"];
const definitions = {
  scope: {
    model: "ScopeCreate",
    list: api.getResearchScopes,
    get: api.getResearchScope,
    create: api.createResearchScope,
    manual: api.authorizeResearchScope,
    review: api.reviewResearchScope,
    revoke: api.revokeResearchScope,
  },
  acl: {
    model: "ProjectACLCreate",
    list: api.getResearchProjectACLs,
    get: api.getResearchProjectACL,
    create: api.createResearchProjectACL,
    review: api.reviewResearchProjectACL,
    revoke: api.revokeResearchProjectACL,
  },
  authorization: {
    model: "PatientAuthorizationCreate",
    list: api.getResearchPatientAuthorizations,
    get: api.getResearchPatientAuthorization,
    create: api.createResearchPatientAuthorization,
    manual: api.authorizeResearchPatientAuthorization,
    review: api.reviewResearchPatientAuthorization,
    revoke: api.revokeResearchPatientAuthorization,
  },
};
export const researchRegistryDefinition = (kind) => definitions[kind] || null;
const empty = () => ({
  protocol_key: "",
  title: "",
  purpose: "",
  patient_ids_text: "",
  proposed_user_ids_text: "",
  data_families: [],
  permitted_uses: [],
  date_from: "",
  date_to: "",
  valid_from: "",
  valid_until: "",
  external_model_use: null,
  external_model_use_basis: "",
  authority_reference: "",
  authorization_basis: "",
  user_id: null,
  permission: null,
  patient_id: null,
  authorization_kind: null,
  access_basis: null,
  period_known: null,
  original_authority_text: "",
  basis_note: "",
});
export function researchRegistryFormRequest(kind, form, parent = null) {
  try {
    if (kind === "scope") {
      const ids = (text) => {
        if (typeof text !== "string" || !/^\d+(?:[\s,，]+\d+)*$/u.test(text))
          throw new Error("须明确完整ID");
        return text.split(/[\s,，]+/u).map(Number);
      };
      return {
        protocol_key: form.protocol_key,
        title: form.title,
        purpose: form.purpose,
        patient_ids: ids(form.patient_ids_text),
        proposed_user_ids: ids(form.proposed_user_ids_text),
        data_families: [...form.data_families].sort(),
        permitted_uses: [...form.permitted_uses].sort(),
        record_window: {
          date_from: form.date_from,
          date_to: form.date_to,
          time_basis: "legacy_naive_calendar_dates_timezone_unknown",
        },
        valid_from: form.valid_from,
        valid_until: form.valid_until,
        external_model_use: form.external_model_use,
        external_model_use_basis: form.external_model_use_basis,
        authority_reference: form.authority_reference === "" ? null : form.authority_reference,
        authorization_basis: form.authorization_basis,
      };
    }
    if (!parent?.original || parent.status !== "published") return null;
    const base = {
      scope_id: parent.scope_id,
      scope_content_hash: parent.content_hash,
      scope_governance_hash: parent.governance_hash,
    };
    if (kind === "acl")
      return {
        ...base,
        user_id: form.user_id,
        permission: form.permission,
        valid_from: form.valid_from,
        valid_until: form.valid_until,
        basis_note: form.basis_note,
      };
    if (kind === "authorization" && typeof form.period_known === "boolean")
      return {
        ...base,
        patient_id: form.patient_id,
        authorization_kind: form.authorization_kind,
        access_basis: form.access_basis,
        valid_from: form.period_known ? form.valid_from : null,
        valid_until: form.period_known ? form.valid_until : null,
        authority_reference: form.authority_reference === "" ? null : form.authority_reference,
        original_authority_text:
          form.original_authority_text === "" ? null : form.original_authority_text,
        basis_note: form.basis_note,
      };
    return null;
  } catch {
    return null;
  }
}
export function useResearchCohortRegistry(props, emit) {
  const store = useStore(),
    kept = ref(true),
    blocked = ref(false),
    rows = ref([]),
    total = ref(0),
    page = ref(1),
    detail = ref(null),
    detailOpen = ref(false),
    showOriginal = ref(false),
    createOpen = ref(false),
    parent = ref(null),
    readBusy = ref(false),
    writePending = ref(false),
    error = ref(""),
    notice = ref(""),
    formError = ref(""),
    form = reactive(empty()),
    decision = ref(null),
    basis = ref("");
  const token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => JSON.stringify(store.state.user?.permissions ?? null)),
    username = computed(() => store.state.user?.username || ""),
    role = computed(() => {
      const r = store.state.user?.permissions;
      if (
        !Array.isArray(r) ||
        !r.length ||
        new Set(r).size !== r.length ||
        r.some((v) => typeof v !== "string" || !allowed.includes(v))
      )
        return null;
      return r.includes("super_admin") ? "super_admin" : r[0];
    }),
    scopeValid = computed(() =>
      props.kind === "scope" ? props.scopeId === null : uuid(props.scopeId)
    ),
    authorized = computed(
      () =>
        !!definitions[props.kind] &&
        !!token.value &&
        !!role.value &&
        props.active &&
        kept.value &&
        !blocked.value &&
        scopeValid.value &&
        (!props.auditOnly || role.value === "super_admin")
    );
  const busy = computed(() => readBusy.value || writePending.value),
    canManual = computed(
      () =>
        !props.auditOnly &&
        detail.value?.original !== null &&
        detail.value?.can_authorization_review === true
    ),
    canReview = computed(
      () => !props.auditOnly && role.value === "super_admin" && detail.value?.can_review === true
    ),
    canRevoke = computed(
      () => !props.auditOnly && detail.value?.original !== null && detail.value?.can_revoke === true
    ),
    canCreate = computed(() => authorized.value && !props.auditOnly);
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
      kind: props.kind,
      scope: props.scopeId,
      audit: props.auditOnly,
    }),
    current = (t) =>
      mounted &&
      authorized.value &&
      version === t.version &&
      t.token === token.value &&
      t.roles === roles.value &&
      t.username === username.value &&
      t.kind === props.kind &&
      t.scope === props.scopeId &&
      t.audit === props.auditOnly;
  function resetGovernance() {
    quiet(() => {
      decision.value = null;
      basis.value = "";
      formError.value = "";
    });
  }
  function clearPrivate() {
    version++;
    detail.value = null;
    detailOpen.value = false;
    showOriginal.value = false;
    createOpen.value = false;
    parent.value = null;
    readBusy.value = false;
    quiet(() => Object.assign(form, empty()));
    resetGovernance();
  }
  function clearAll() {
    clearPrivate();
    rows.value = [];
    total.value = 0;
    page.value = 1;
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
      error.value = "当前会话或本项读取权限已失效，完整原件和待提交依据已清除。";
    } else
      error.value =
        status === 409
          ? "项目原件或授权已变化，旧正文已清除，请刷新后明确重读。"
          : "完整原件、回执或目录关系无法核对，未展示部分正文。";
  }
  async function list(t, target) {
    const query = {
        page: target,
        size: 100,
        ...(props.kind === "scope" ? {} : { scope_id: props.scopeId }),
      },
      value = (await definitions[props.kind].list(query)).data;
    if (!current(t)) return;
    if (
      !researchRegistryDirectoryValid(value, props.kind, {
        scopeId: props.kind === "scope" ? null : props.scopeId,
        page: target,
        size: 100,
      })
    )
      throw new Error("目录不完整");
    rows.value = clone(value.items);
    total.value = value.total;
    page.value = target;
  }
  async function refresh(target = 1) {
    if (!authorized.value || writePending.value || !Number.isSafeInteger(target) || target < 1)
      return;
    clearPrivate();
    emit("invalidate");
    error.value = "";
    const t = ticket();
    readBusy.value = true;
    try {
      await list(t, target);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  async function read(id, metadata = null) {
    if (!authorized.value || writePending.value || !uuid(id)) return;
    clearPrivate();
    emit("invalidate");
    error.value = "";
    const t = ticket();
    readBusy.value = true;
    try {
      const value = (await definitions[props.kind].get(id, { auditOnly: props.auditOnly })).data,
        verified = await verifyResearchRegistryRecord(value, {
          kind: props.kind,
          expectedId: id,
          auditOnly: props.auditOnly,
          allowRedacted: true,
          current: () => current(t),
        });
      if (
        !verified ||
        (metadata && !researchRegistryMetadataMatches(value, metadata, props.kind)) ||
        (props.kind !== "scope" && value.scope_id !== props.scopeId)
      )
        throw new Error("本件关系无法核对");
      if (current(t)) {
        detail.value = clone(value);
        detailOpen.value = true;
      }
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  function inspect(row) {
    return read(row.source_record_id, row);
  }
  async function openCreate() {
    if (!canCreate.value || writePending.value) return;
    clearPrivate();
    emit("invalidate");
    const t = ticket();
    error.value = "";
    readBusy.value = true;
    try {
      if (props.kind !== "scope") {
        const value = (await api.getResearchScope(props.scopeId, { auditOnly: false })).data;
        if (
          !(await verifyResearchRegistryRecord(value, {
            kind: "scope",
            expectedId: props.scopeId,
            auditOnly: false,
            current: () => current(t),
          })) ||
          value.original === null ||
          value.status !== "published" ||
          !value.parent_current
        )
          throw new Error("当前完整项目原件无法核对");
        if (!current(t)) return;
        parent.value = clone(value);
      }
      if (current(t)) createOpen.value = true;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) readBusy.value = false;
    }
  }
  async function reloadAfterWrite(t, ack) {
    const row = (await definitions[props.kind].get(ack.source_record_id, { auditOnly: false }))
      .data;
    if (
      !(await verifyResearchRegistryRecord(row, {
        kind: props.kind,
        expectedId: ack.source_record_id,
        auditOnly: false,
        allowRedacted: true,
        current: () => current(t),
      })) ||
      row.content_hash !== ack.content_hash ||
      row.governance_hash !== ack.governance_hash
    )
      throw new Error("提交后当前原件已经变化");
    return row;
  }
  async function create() {
    if (!canCreate.value || !createOpen.value || writePending.value) return;
    const body = researchRegistryFormRequest(props.kind, form, parent.value);
    if (!api.researchCohortRequestValid(definitions[props.kind].model, body)) {
      formError.value = "请逐项明确完整成员、用途、有效期和依据；成员ID须按升序填写且不能重复。";
      return;
    }
    const savedParent = parent.value ? clone(parent.value) : null,
      t = ticket();
    writePending.value = true;
    formError.value = "";
    try {
      const ack = (await definitions[props.kind].create(body)).data,
        audit = props.kind !== "scope" && role.value === "super_admin";
      if (
        !(await verifyResearchRegistryCreated(ack, body, {
          kind: props.kind,
          parent: savedParent,
          auditOnly: audit,
          current: () => current(t),
        }))
      )
        throw new Error("创建回执不符");
      if (!current(t)) return;
      const row = await reloadAfterWrite(t, ack);
      if (!current(t)) return;
      quiet(() => Object.assign(form, empty()));
      parent.value = null;
      createOpen.value = false;
      detail.value = clone(row);
      detailOpen.value = true;
      showOriginal.value = false;
      notice.value = "原件登记已完成；独立人工核查、技术发布和实际研究读取资格分别核对。";
      emit("source-changed", {
        kind: props.kind,
        scope_id: row.scope_id,
        source_record_id: row.source_record_id,
      });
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
      !detail.value?.original ||
      !detailOpen.value ||
      !(action === "authorization_review"
        ? canManual.value
        : action === "review"
          ? canReview.value
          : action === "revoke"
            ? canRevoke.value
            : false)
    )
      return;
    const before = clone(detail.value),
      body = {
        expected_revision: before.revision,
        basis_note: basis.value,
        ...(action === "authorization_review"
          ? {
              expected_content_hash: before.content_hash,
              decision: decision.value,
              review_scope: "documentary_authorization_review_not_irb_certification",
            }
          : action === "review"
            ? { decision: decision.value }
            : {}),
      },
      model =
        action === "authorization_review"
          ? "AuthorizationReview"
          : action === "review"
            ? "SourceReview"
            : "SourceRevoke";
    if (!api.researchCohortRequestValid(model, body)) {
      formError.value = "请明确本次决定和20字以上完整依据；未知不会自动视作确认。";
      return;
    }
    const t = ticket();
    writePending.value = true;
    formError.value = "";
    try {
      const fn = definitions[props.kind][action === "authorization_review" ? "manual" : action],
        ack = (await fn(before.source_record_id, body)).data;
      if (
        !(await verifyResearchRegistryTransition(ack, before, action, body, {
          kind: props.kind,
          beforeAuditOnly: false,
          afterAuditOnly: role.value === "super_admin",
          current: () => current(t),
        }))
      )
        throw new Error("治理回执不符");
      if (!current(t)) return;
      const row = await reloadAfterWrite(t, ack);
      if (!current(t)) return;
      detail.value = clone(row);
      showOriginal.value = false;
      resetGovernance();
      notice.value = "本次治理回执与提交依据一致，已重新读取当前状态。";
      emit("source-changed", {
        kind: props.kind,
        scope_id: row.scope_id,
        source_record_id: row.source_record_id,
      });
      await list(t, page.value);
    } catch (cause) {
      failed(cause, t);
    } finally {
      writePending.value = false;
    }
  }
  function closeDetail() {
    clearPrivate();
    emit("invalidate");
  }
  function chooseProject(row) {
    if (!authorized.value || props.kind !== "scope" || !rows.value.some((v) => same(v, row)))
      return;
    clearPrivate();
    emit("invalidate");
    emit("project", {
      scope_id: row.scope_id,
      scope_content_hash: row.content_hash,
      scope_governance_hash: row.governance_hash,
      metadata: clone(row),
    });
  }
  watch(
    [form, decision, basis],
    () => {
      if (internal) return;
      version++;
      formError.value = "";
    },
    { deep: true, flush: "sync" }
  );
  watch(
    [
      token,
      roles,
      username,
      () => props.kind,
      () => props.scopeId,
      () => props.auditOnly,
      () => props.active,
      kept,
    ],
    () => {
      blocked.value = false;
      clearAll();
      error.value = "";
      if (mounted) {
        emit("invalidate");
        if (authorized.value) refresh();
      }
    },
    { flush: "sync" }
  );
  onMounted(() => {
    mounted = true;
    if (authorized.value) refresh();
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
    scopeValid,
    role,
    rows,
    total,
    page,
    detail,
    detailOpen,
    showOriginal,
    createOpen,
    parent,
    readBusy,
    writePending,
    busy,
    error,
    notice,
    formError,
    form,
    decision,
    basis,
    canManual,
    canReview,
    canRevoke,
    canCreate,
    refresh,
    read,
    inspect,
    openCreate,
    create,
    mutate,
    closeDetail,
    chooseProject,
  };
}
