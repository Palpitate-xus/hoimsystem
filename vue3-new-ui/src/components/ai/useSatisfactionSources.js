import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from "vue";
import { useStore } from "vuex";
import { supportCanonical as canonical } from "@/api/inpatientSupport";
import * as api from "@/api/ai/satisfactionSources";

export function useSatisfactionSources(props, emit) {
  const store = useStore(),
    roles = computed(() => store.getters["user/permissions"] || []),
    superUser = computed(() => roles.value.includes("super_admin"));
  const allowed = computed(
    () =>
      props.active &&
      !!store.state.user.accessToken &&
      roles.value.some((r) => ["admin", "director", "super_admin"].includes(r)) &&
      (!props.auditOnly || superUser.value)
  );
  const options = ref(null),
    doctors = ref(null),
    doctorPage = ref(1),
    doctorCache = ref({}),
    scopeKind = ref(null),
    doctorIds = ref([]),
    dateFrom = ref(""),
    dateTo = ref("");
  const directory = ref(null),
    page = ref(1),
    loading = ref(false),
    error = ref(""),
    detail = ref(null),
    inspecting = ref(false),
    detailOpen = ref(false),
    protectedVisible = ref(false),
    manifestPage = ref(0),
    rawPage = ref(0),
    excerptPage = ref(0);
  const creating = ref(false),
    preview = ref(null),
    previewing = ref(false),
    saving = ref(false),
    selectedExcerptIds = ref([]),
    createBasis = ref(""),
    governanceBasis = ref(""),
    governing = ref(false);
  const scope = computed(() => ({
    scope_kind: scopeKind.value,
    doctor_ids: [...doctorIds.value].sort((a, b) => a - b),
    date_from: dateFrom.value,
    date_to: dateTo.value,
  }));
  const scopeReady = computed(() => api.satisfactionRequestValid("CaptureRequest", scope.value));
  const canCreate = computed(
    () =>
      allowed.value &&
      scopeReady.value &&
      options.value &&
      (scopeKind.value === "hospital_reviews"
        ? options.value.can_create_hospital
        : options.value.can_create_cohort)
  );
  const createBody = computed(() =>
    preview.value
      ? {
          request: scope.value,
          expected_collection_digest: preview.value.collection_digest,
          selected_excerpts: preview.value.excerpt_options
            .filter((o) => selectedExcerptIds.value.includes(o.excerpt_id))
            .map((o) =>
              Object.fromEntries(
                ["excerpt_id", "review_token", "content_hash", "governance_hash"].map((k) => [
                  k,
                  o[k],
                ])
              )
            ),
          basis_note: createBasis.value,
        }
      : null
  );
  const createReady = computed(
    () =>
      canCreate.value &&
      creating.value &&
      preview.value &&
      canonical(preview.value.request) === canonical(scope.value) &&
      api.satisfactionRequestValid("CaseCreate", createBody.value)
  );
  let epoch = 0,
    scopeVersion = 0,
    listVersion = 0,
    inspectVersion = 0,
    createVersion = 0,
    doctorVersion = 0,
    alive = true,
    paused = false,
    initialized = false;
  const auth = () =>
    canonical([
      props.active,
      props.auditOnly,
      store.state.user.accessToken,
      store.state.user.username,
      roles.value,
    ]);
  const ticket = () => ({ epoch, auth: auth() }),
    current = (t) => alive && !paused && allowed.value && t.epoch === epoch && t.auth === auth();
  function clearDetail() {
    inspectVersion++;
    detailOpen.value = false;
    detail.value = null;
    inspecting.value = false;
    protectedVisible.value = false;
    governanceBasis.value = "";
    governing.value = false;
    manifestPage.value = rawPage.value = 0;
  }
  function closeCreate() {
    createVersion++;
    creating.value = false;
    preview.value = null;
    previewing.value = saving.value = false;
    selectedExcerptIds.value = [];
    createBasis.value = "";
    excerptPage.value = 0;
  }
  function invalidate(notify = true) {
    scopeVersion++;
    listVersion++;
    directory.value = null;
    loading.value = false;
    clearDetail();
    closeCreate();
    if (notify) emit("invalidate");
  }
  function reset(notify = true) {
    epoch++;
    doctorVersion++;
    options.value = null;
    doctors.value = null;
    doctorCache.value = {};
    doctorPage.value = 1;
    error.value = "";
    invalidate(notify);
  }
  function fail(message) {
    invalidate();
    error.value = message || "当前来源或权限无法核对，旧正文与选择已清除。";
    emit("availability", false);
  }
  async function loadOptions() {
    const t = ticket();
    if (!current(t)) return;
    try {
      const v = (await api.getSatisfactionOptions()).data;
      if (!current(t)) return;
      if (!api.satisfactionOptionsValid(v) || v.can_review !== superUser.value)
        throw new Error("当前权限能力回执无法核对");
      options.value = v;
      if (!(await loadDoctors()) || !current(t)) return;
      if ((props.auditOnly || scopeReady.value) && !(await load({ notify: false }))) return;
      if (current(t)) emit("availability", true);
    } catch (e) {
      if (current(t)) fail(e.message);
    }
  }
  async function loadDoctors(nextPage = doctorPage.value) {
    const t = ticket(),
      version = ++doctorVersion;
    if (!current(t)) return;
    try {
      const query = { page: nextPage, page_size: 100 },
        v = (await api.getSatisfactionDoctors(query)).data;
      if (!current(t) || version !== doctorVersion) return;
      if (!api.satisfactionDoctorsValid(v, query)) throw new Error("实际医生目录无法核对");
      doctorPage.value = nextPage;
      doctors.value = v;
      doctorCache.value = {
        ...doctorCache.value,
        ...Object.fromEntries(v.items.map((r) => [r.doctor_id, r])),
      };
      return true;
    } catch (e) {
      if (current(t) && version === doctorVersion) fail(e.message);
      return false;
    }
  }
  function query() {
    return props.auditOnly && !scopeReady.value
      ? { audit_only: true, page: page.value, page_size: 20 }
      : { ...scope.value, audit_only: props.auditOnly, page: page.value, page_size: 20 };
  }
  async function load({ notify = true } = {}) {
    if (notify) emit("invalidate");
    const t = ticket(),
      version = ++listVersion,
      s = scopeVersion;
    clearDetail();
    closeCreate();
    if (!current(t) || (!props.auditOnly && !scopeReady.value)) return;
    loading.value = true;
    error.value = "";
    try {
      const q = query(),
        v = (await api.getSatisfactionCases(q)).data;
      if (!current(t) || version !== listVersion || s !== scopeVersion) return;
      if (!api.satisfactionDirectoryValid(v, q)) throw new Error("完整来源技术目录无法核对");
      directory.value = v;
      return true;
    } catch (e) {
      if (current(t) && version === listVersion && s === scopeVersion) fail(e.message);
      return false;
    } finally {
      if (current(t) && version === listVersion && s === scopeVersion) loading.value = false;
    }
  }
  function matches(row, meta) {
    return [
      "case_id",
      "content_hash",
      "collection_digest",
      "governance_hash",
      "status",
      "revision",
      "scope_kind",
      "date_from",
      "date_to",
    ].every((k) => row[k] === meta[k]);
  }
  async function inspect(meta, { protectedRead = false } = {}) {
    const t = ticket(),
      version = ++inspectVersion,
      s = scopeVersion;
    if (!current(t) || (protectedRead && (!props.auditOnly || !superUser.value))) return;
    detail.value = null;
    detailOpen.value = true;
    inspecting.value = true;
    protectedVisible.value = false;
    governanceBasis.value = "";
    try {
      const row = (await api.getSatisfactionCase(meta.case_id, { auditOnly: protectedRead })).data;
      if (!current(t) || version !== inspectVersion || s !== scopeVersion || !detailOpen.value)
        return;
      if (
        !matches(row, meta) ||
        !(await api.verifySatisfactionCase(row, { auditOnly: protectedRead }))
      )
        throw new Error("该完整安全原件、版本或原SHA无法核对");
      if (!current(t) || version !== inspectVersion || s !== scopeVersion || !detailOpen.value)
        return;
      detail.value = row;
      protectedVisible.value = protectedRead;
    } catch (e) {
      if (current(t) && version === inspectVersion) fail(e.message);
    } finally {
      if (current(t) && version === inspectVersion) inspecting.value = false;
    }
  }
  async function selectDetail() {
    const before = detail.value,
      t = ticket(),
      version = ++inspectVersion,
      s = scopeVersion;
    if (!current(t) || props.auditOnly || !before?.eligible || before.audit_only) return;
    inspecting.value = true;
    try {
      const row = (await api.getSatisfactionCase(before.case_id, { auditOnly: false })).data;
      if (!current(t) || version !== inspectVersion || s !== scopeVersion || !detailOpen.value)
        return;
      if (
        !matches(row, before) ||
        !row.eligible ||
        !(await api.verifySatisfactionCase(row, { auditOnly: false }))
      )
        throw new Error("受审来源已经变化，不能沿用旧选择");
      if (!current(t) || version !== inspectVersion || s !== scopeVersion || !detailOpen.value)
        return;
      detail.value = row;
      emit("select", { satisfaction_case_id: row.case_id });
    } catch (e) {
      if (current(t) && version === inspectVersion) fail(e.message);
    } finally {
      if (current(t) && version === inspectVersion) inspecting.value = false;
    }
  }
  function openCreate() {
    if (!canCreate.value) return;
    closeCreate();
    creating.value = true;
    error.value = "";
  }
  async function capture() {
    const t = ticket(),
      version = ++createVersion,
      s = scopeVersion,
      body = structuredClone(scope.value);
    if (!current(t) || !creating.value || !canCreate.value) return;
    preview.value = null;
    selectedExcerptIds.value = [];
    previewing.value = true;
    try {
      const v = (await api.previewSatisfactionSource(body)).data;
      if (!current(t) || version !== createVersion || s !== scopeVersion || !creating.value) return;
      if (!(await api.verifySatisfactionCapture(v, body)))
        throw new Error("完整安全集合、全部版本或SHA无法核对");
      if (
        !current(t) ||
        version !== createVersion ||
        s !== scopeVersion ||
        !creating.value ||
        canonical(body) !== canonical(scope.value)
      )
        return;
      preview.value = v;
    } catch (e) {
      if (current(t) && version === createVersion) fail(e.message);
    } finally {
      if (current(t) && version === createVersion) previewing.value = false;
    }
  }
  async function save() {
    const t = ticket(),
      version = ++createVersion,
      s = scopeVersion,
      body = structuredClone(createBody.value);
    if (!current(t) || !createReady.value) return;
    saving.value = true;
    try {
      const row = (await api.createSatisfactionCase(body)).data;
      if (!current(t) || version !== createVersion || s !== scopeVersion || !creating.value) return;
      const hashes = (x) =>
        x
          .map((r) => [
            r.content_hash ?? r.original_content_hash,
            r.governance_hash ?? r.original_governance_hash,
          ])
          .sort((a, b) => (canonical(a) < canonical(b) ? -1 : 1));
      if (
        row.status !== "draft" ||
        row.revision !== 1 ||
        row.collection_digest !== body.expected_collection_digest ||
        !(await api.verifySatisfactionCase(row, { auditOnly: false })) ||
        !sameScope(row, body.request) ||
        canonical(hashes(row.safe_snapshot.selected_excerpts)) !==
          canonical(hashes(body.selected_excerpts))
      )
        throw new Error("创建回执未绑定本次完整集合及明确选择");
      if (!current(t) || version !== createVersion || s !== scopeVersion || !creating.value) return;
      closeCreate();
      emit("source-changed");
      emit("invalidate");
      await load();
    } catch (e) {
      if (current(t) && version === createVersion) fail(e.message);
    } finally {
      if (current(t) && version === createVersion) saving.value = false;
    }
  }
  function sameScope(row, body) {
    return (
      row.scope_kind === body.scope_kind &&
      row.date_from === body.date_from &&
      row.date_to === body.date_to &&
      row.safe_snapshot.doctor_cohort_size ===
        (body.scope_kind === "hospital_reviews" ? null : body.doctor_ids.length)
    );
  }
  async function govern(action) {
    const meta = detail.value,
      t = ticket(),
      version = ++inspectVersion,
      s = scopeVersion,
      basis = governanceBasis.value;
    if (
      !current(t) ||
      !meta ||
      governing.value ||
      (action !== "revoke" && !props.auditOnly) ||
      (action !== "revoke" && !superUser.value)
    )
      return;
    const body = {
      expected_revision: meta.revision,
      ...(action === "revoke" ? {} : { decision: action }),
      basis_note: basis,
    };
    if (!api.satisfactionRequestValid(action === "revoke" ? "SourceRevoke" : "SourceReview", body))
      return;
    governing.value = true;
    try {
      const before = (await api.getSatisfactionCase(meta.case_id, { auditOnly: superUser.value }))
        .data;
      if (!current(t) || version !== inspectVersion || s !== scopeVersion || !detailOpen.value)
        return;
      if (
        !matches(before, meta) ||
        !(await api.verifySatisfactionCase(before, { auditOnly: superUser.value })) ||
        (action === "revoke" ? !before.can_revoke : !before.can_review)
      )
        throw new Error("当前完整原件或本次治理权限已变化");
      const after = (
        await (action === "revoke"
          ? api.revokeSatisfactionCase(meta.case_id, body)
          : api.reviewSatisfactionCase(meta.case_id, body))
      ).data;
      if (!current(t) || version !== inspectVersion || s !== scopeVersion || !detailOpen.value)
        return;
      const valid = after.audit_only
        ? await api.verifySatisfactionTransition(after, before, action, body)
        : action === "revoke" &&
          (await api.verifySatisfactionTerminalMetadata(after, before, body));
      if (!valid) throw new Error("本次治理回执的技术状态或可核对SHA不一致");
      if (!current(t) || version !== inspectVersion || s !== scopeVersion || !detailOpen.value)
        return;
      emit("source-changed");
      emit("invalidate");
      clearDetail();
      await load();
    } catch (e) {
      if (current(t) && version === inspectVersion) fail(e.message);
    } finally {
      if (current(t) && version === inspectVersion) governing.value = false;
    }
  }
  watch(
    auth,
    () => {
      reset(initialized);
      initialized = true;
      if (allowed.value) loadOptions();
    },
    { immediate: true, flush: "sync" }
  );
  watch(
    () => canonical(scope.value),
    () => {
      invalidate();
      page.value = 1;
      error.value = "";
      emit("scope-change", scopeReady.value ? structuredClone(scope.value) : null);
    },
    { flush: "sync" }
  );
  onDeactivated(() => {
    paused = true;
    reset();
  });
  onActivated(() => {
    if (paused) {
      paused = false;
      reset();
      loadOptions();
    }
  });
  onBeforeUnmount(() => {
    alive = false;
    reset(false);
  });
  return {
    allowed,
    superUser,
    options,
    doctors,
    doctorPage,
    doctorCache,
    scopeKind,
    doctorIds,
    dateFrom,
    dateTo,
    scope,
    scopeReady,
    canCreate,
    directory,
    page,
    loading,
    error,
    detail,
    inspecting,
    detailOpen,
    protectedVisible,
    manifestPage,
    rawPage,
    excerptPage,
    creating,
    preview,
    previewing,
    saving,
    selectedExcerptIds,
    createBasis,
    governanceBasis,
    governing,
    createReady,
    load,
    loadDoctors,
    inspect,
    clearDetail,
    openCreate,
    closeCreate,
    capture,
    save,
    govern,
    selectDetail,
  };
}
