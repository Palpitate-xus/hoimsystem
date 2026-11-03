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
import * as api from "@/api/ai/drugLabelSources";
import { supportCanonical } from "@/api/inpatientSupport";
import { verifyDocumentOriginal } from "@/api/ai/documentEvidence";

export function useDrugLabelSources(props, emit) {
  const store = useStore(),
    kept = ref(true),
    blocked = ref(false),
    token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => JSON.stringify(store.state.user?.permissions || [])),
    username = computed(() => store.state.user?.username || ""),
    role = computed(() => {
      const r = store.state.user?.permissions || [];
      return r.includes("super_admin")
        ? "super_admin"
        : r.includes("pharmacist")
          ? "pharmacist"
          : null;
    }),
    authorized = computed(
      () =>
        !!token.value &&
        !!role.value &&
        props.active &&
        kept.value &&
        !blocked.value &&
        (!props.auditOnly || role.value === "super_admin")
    );
  const options = ref(null),
    catalog = ref([]),
    catalogCursor = ref(null),
    catalogComplete = ref(false),
    selectedId = ref(null),
    directory = ref([]),
    detail = ref(null),
    detailOpen = ref(false),
    showText = ref(false),
    loading = ref(false),
    busy = ref(false),
    error = ref(""),
    notice = ref(""),
    formError = ref("");
  const createOpen = ref(false),
    originals = ref([]),
    originalId = ref(null),
    original = ref(null),
    showOriginal = ref(false),
    releaseNote = ref("");
  const signForm = reactive({
      catalog_match_review: null,
      provided_text_version_review: null,
      basis_note: "",
    }),
    reviewForm = reactive({ decision: null, basis_note: "" }),
    revokeNote = ref("");
  let version = 0,
    mounted = false,
    internal = 0;
  const clone = (v) => JSON.parse(JSON.stringify(v)),
    same = (a, b) => supportCanonical(a) === supportCanonical(b),
    selectedSku = computed(
      () => catalog.value.find((v) => v.identity.pharmaceutical_id === selectedId.value) || null
    ),
    ticket = () => ({
      version: ++version,
      token: token.value,
      roles: roles.value,
      username: username.value,
    }),
    current = (t) =>
      mounted &&
      authorized.value &&
      version === t.version &&
      token.value === t.token &&
      roles.value === t.roles &&
      username.value === t.username;
  const expected = (t) => ({
    pharmaceuticalId: selectedId.value,
    auditOnly: props.auditOnly,
    role: role.value,
    actorId: options.value?.professional_signer_user_id,
    current: () => current(t),
  });
  function quiet(fn) {
    internal++;
    try {
      fn();
    } finally {
      internal--;
    }
  }
  function resetForms() {
    quiet(() => {
      Object.assign(signForm, {
        catalog_match_review: null,
        provided_text_version_review: null,
        basis_note: "",
      });
      Object.assign(reviewForm, { decision: null, basis_note: "" });
      revokeNote.value = "";
      formError.value = "";
    });
  }
  function clearDetail() {
    version++;
    busy.value = false;
    detailOpen.value = false;
    detail.value = null;
    showText.value = false;
    resetForms();
  }
  function clearCreate() {
    version++;
    busy.value = false;
    createOpen.value = false;
    originals.value = [];
    original.value = null;
    originalId.value = null;
    showOriginal.value = false;
    releaseNote.value = "";
    formError.value = "";
  }
  function clearPrivate() {
    clearDetail();
    clearCreate();
    loading.value = false;
  }
  function clearAll() {
    clearPrivate();
    options.value = null;
    catalog.value = [];
    catalogCursor.value = null;
    catalogComplete.value = false;
    directory.value = [];
    quiet(() => {
      selectedId.value = null;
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
      options.value = null;
      catalog.value = [];
      directory.value = [];
      error.value = "当前会话或角色已变化，正文和待签署表单已清除。";
    } else
      error.value =
        status === 409
          ? "来源或签署已改变，旧正文已清除，请刷新后明确重读。"
          : "完整来源、分页、身份或治理依据无法核对，正文未展示。";
  }
  async function catalogPage(t, afterId = 0, pageSize = 100) {
    const page = (await api.getDrugLabelCatalog({ after_id: afterId, page_size: pageSize })).data;
    if (!current(t)) return null;
    if (!(await api.verifyDrugLabelCatalog(page, { afterId, pageSize, current: () => current(t) })))
      throw new Error("药品目录不完整");
    return page;
  }
  async function loadDirectory(t) {
    const all = [];
    let cursor = null;
    do {
      const params = {
        page_size: 20,
        audit_only: props.auditOnly,
        ...(selectedId.value !== null ? { pharmaceutical_id: selectedId.value } : {}),
        ...(cursor !== null ? { after_id: cursor } : {}),
      };
      const page = (await api.getDrugLabelSources(params)).data;
      if (!current(t)) return;
      if (
        !api.drugLabelDirectoryValid(page, {
          pharmaceuticalId: selectedId.value,
          afterId: cursor,
          pageSize: 20,
          auditOnly: props.auditOnly,
        })
      )
        throw new Error("完整来源目录无法核对");
      all.push(...page.items);
      if (all.length > 4096 || new Set(all.map((v) => v.source_binding_id)).size !== all.length)
        throw new Error("来源集合过大或重复，未声称完整");
      cursor = page.next_cursor;
      if (page.complete) break;
    } while (cursor !== null);
    if (current(t)) directory.value = all;
  }
  async function refresh(invalidate = true) {
    if (!authorized.value) return;
    if (invalidate) emit("invalidate");
    clearPrivate();
    const t = ticket();
    loading.value = true;
    error.value = "";
    try {
      const result = (await api.getDrugLabelOptions()).data;
      if (!current(t)) return;
      if (!api.drugLabelOptionsValid(result, { role: role.value }))
        throw new Error("当前能力无法核对");
      options.value = result;
      const bound = props.pharmaceuticalId;
      if (bound !== null && (!Number.isSafeInteger(bound) || bound < 1 || bound > 2147483647))
        throw new Error("实际药品绑定无效");
      const page = await catalogPage(t, bound === null ? 0 : bound - 1, bound === null ? 100 : 1);
      if (!page || !current(t)) return;
      catalog.value = page.items;
      catalogCursor.value = page.next_cursor;
      catalogComplete.value = page.complete;
      if (bound !== null) {
        if (page.items.length !== 1 || page.items[0].identity.pharmaceutical_id !== bound)
          throw new Error("当前药品已不存在");
        quiet(() => {
          selectedId.value = bound;
        });
      } else if (
        selectedId.value !== null &&
        !catalog.value.some((v) => v.identity.pharmaceutical_id === selectedId.value)
      )
        quiet(() => {
          selectedId.value = null;
        });
      if (selectedId.value !== null || props.auditOnly) await loadDirectory(t);
      else directory.value = [];
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) loading.value = false;
    }
  }
  async function moreCatalog() {
    if (!authorized.value || catalogComplete.value || busy.value) return;
    clearPrivate();
    const t = ticket();
    loading.value = true;
    try {
      const page = await catalogPage(t, catalogCursor.value, 100);
      if (!page || !current(t)) return;
      if (
        catalog.value.some((v) =>
          page.items.some((n) => n.identity.pharmaceutical_id === v.identity.pharmaceutical_id)
        )
      )
        throw new Error("重复药品页");
      catalog.value.push(...page.items);
      catalogCursor.value = page.next_cursor;
      catalogComplete.value = page.complete;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) loading.value = false;
    }
  }
  async function changeSku() {
    if (internal) return;
    clearPrivate();
    directory.value = [];
    emit("invalidate");
    if (!authorized.value || selectedId.value === null) return;
    if (!selectedSku.value) {
      error.value = "请从真实目录明确选择药品。";
      return;
    }
    const t = ticket();
    loading.value = true;
    error.value = "";
    try {
      await loadDirectory(t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) loading.value = false;
    }
  }
  async function inspect(metadata) {
    if (!authorized.value) return;
    emit("invalidate");
    clearPrivate();
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      const row = (
        await api.getDrugLabelSource(metadata.source_binding_id, { auditOnly: props.auditOnly })
      ).data;
      if (
        !(await api.verifyDrugLabelSource(row, expected(t))) ||
        !api.drugLabelMetadataMatches(row, metadata) ||
        (!props.auditOnly &&
          (!row.identity_current ||
            !row.original_current ||
            ["rejected", "revoked"].includes(row.governance.status) ||
            (row.professional_review !== null &&
              (!row.signer_current || row.professional_review.governance.status !== "signed")) ||
            (selectedSku.value && row.snapshot.identity_hash !== selectedSku.value.identity_hash)))
      )
        throw new Error("来源完整关系不符");
      if (current(t)) {
        detail.value = clone(row);
        detailOpen.value = true;
        resetForms();
      }
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openCreate() {
    if (!authorized.value || props.auditOnly || !options.value?.can_release || !selectedSku.value)
      return;
    emit("invalidate");
    clearPrivate();
    createOpen.value = true;
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      const all = [];
      let page = 1,
        total = null;
      do {
        const value = (await api.getDrugLabelOriginals({ page, page_size: 100 })).data;
        if (!current(t) || !createOpen.value) return;
        if (
          !api.documentDirectoryValid("originals", value) ||
          value.page !== page ||
          value.page_size !== 100 ||
          (total !== null && total !== value.total)
        )
          throw new Error("完整原件目录无法核对");
        total = value.total;
        if (total > 4096) throw new Error("原件目录超过完整选择上限");
        all.push(...value.items);
        if (
          all.length > total ||
          new Set(all.map((v) => v.original_id)).size !== all.length ||
          (value.items.length === 0 && all.length < total)
        )
          throw new Error("原件分页缺失");
        page++;
      } while (all.length < total);
      if (current(t) && createOpen.value)
        originals.value = all.filter(
          (v) => v.document_kind === "drug_label" && v.status === "published"
        );
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function readOriginal() {
    if (!authorized.value || !createOpen.value || !originalId.value || !options.value?.can_release)
      return;
    original.value = null;
    showOriginal.value = false;
    const t = ticket(),
      id = originalId.value;
    busy.value = true;
    formError.value = "";
    try {
      const row = (await api.getDrugLabelOriginal(id)).data,
        meta = originals.value.find((v) => v.original_id === id);
      if (
        !meta ||
        !api.documentMetadataMatches("originals", row, meta) ||
        !(await verifyDocumentOriginal(row, { current: () => current(t) })) ||
        !row.eligible ||
        row.snapshot.metadata.document_kind !== "drug_label"
      )
        throw new Error("完整原件已改变");
      if (current(t) && createOpen.value && originalId.value === id) original.value = clone(row);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function createBinding() {
    if (
      !authorized.value ||
      !createOpen.value ||
      !options.value?.can_release ||
      !selectedSku.value ||
      !original.value
    )
      return;
    const t = ticket(),
      parent = clone(original.value),
      body = {
        pharmaceutical_id: selectedId.value,
        expected_identity_hash: selectedSku.value.identity_hash,
        original: {
          original_id: parent.snapshot.original_id,
          content_hash: parent.content_hash,
          governance_hash: parent.governance_hash,
        },
        basis_note: releaseNote.value,
      };
    formError.value = "";
    busy.value = true;
    try {
      if (!api.drugLabelRequestValid("SourceCreate", body)) {
        formError.value = "请明确阅读完整原件并填写至少10个非空白字符的释放依据。";
        return;
      }
      const row = (await api.createDrugLabelSource(body)).data;
      if (!(await api.verifyDrugLabelCreated(row, body, parent, expected(t))))
        throw new Error("登记回执无法核对");
      if (!current(t) || !createOpen.value) return;
      quiet(() => {
        createOpen.value = false;
        original.value = null;
        originals.value = [];
        originalId.value = null;
        showOriginal.value = false;
        releaseNote.value = "";
      });
      detail.value = clone(row);
      detailOpen.value = true;
      showText.value = false;
      resetForms();
      notice.value = "来源绑定已登记，尚未完成药师独立签署和技术发布。";
      emit("source-changed", {
        source_binding_id: row.snapshot.source_binding_id,
        pharmaceutical_id: row.snapshot.identity.pharmaceutical_id,
      });
      await loadDirectory(t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function selectSource() {
    if (
      !authorized.value ||
      props.auditOnly ||
      busy.value ||
      !detailOpen.value ||
      detail.value?.eligible !== true
    )
      return;
    const row = clone(detail.value);
    quiet(() => clearDetail());
    emit("select", row);
  }
  const canPublish = computed(() => {
    const v = detail.value,
      p = v?.professional_review;
    return (
      v?.signer_current === true &&
      p?.governance.status === "signed" &&
      p.snapshot.catalog_match_review === "confirmed" &&
      p.snapshot.provided_text_version_review === "confirmed"
    );
  });
  const canSign = computed(
      () =>
        !props.auditOnly && options.value?.can_professional_sign && detail.value?.can_sign === true
    ),
    canReview = computed(
      () =>
        !props.auditOnly && options.value?.can_technical_review && detail.value?.can_review === true
    ),
    canRevoke = computed(
      () =>
        !props.auditOnly && options.value?.can_technical_review && detail.value?.can_revoke === true
    ),
    canWithdraw = computed(() => {
      const p = detail.value?.professional_review;
      return (
        !props.auditOnly &&
        p?.governance.status === "signed" &&
        (options.value?.can_technical_review ||
          (options.value?.can_professional_sign &&
            p.snapshot.signed_by === options.value.professional_signer_user_id))
      );
    });
  async function mutate(action) {
    if (!authorized.value || !detailOpen.value || !detail.value || busy.value) return;
    if (action === "review" && reviewForm.decision === "approve" && !canPublish.value) return;
    if (
      action === "sign"
        ? !canSign.value
        : action === "review"
          ? !canReview.value
          : action === "revoke"
            ? !canRevoke.value
            : action === "professional_revoke"
              ? !canWithdraw.value
              : true
    )
      return;
    const before = clone(detail.value),
      t = ticket(),
      body =
        action === "sign"
          ? { ...api.drugLabelCAS(before), ...clone(signForm) }
          : action === "review"
            ? {
                ...api.drugLabelCAS(before),
                ...clone(reviewForm),
                professional:
                  before.professional_review === null
                    ? null
                    : {
                        professional_review_id:
                          before.professional_review.snapshot.professional_review_id,
                        content_hash: before.professional_review.content_hash,
                        governance_hash: before.professional_review.governance_hash,
                      },
              }
            : {
                ...api.drugLabelCAS(
                  action === "professional_revoke" ? before.professional_review : before
                ),
                basis_note: revokeNote.value,
              };
    busy.value = true;
    formError.value = "";
    try {
      if (
        !api.drugLabelRequestValid(
          action === "sign"
            ? "ProfessionalSign"
            : action === "review"
              ? "SourceReview"
              : "RevokeRequest",
          body
        )
      ) {
        formError.value = "请逐项明确决定和完整依据；未知不会自动变成确认。";
        return;
      }
      const fn = {
          sign: api.signDrugLabelSource,
          review: api.reviewDrugLabelSource,
          revoke: api.revokeDrugLabelSource,
          professional_revoke: api.revokeDrugLabelProfessional,
        }[action],
        row = (await fn(before.snapshot.source_binding_id, body)).data;
      if (!(await api.verifyDrugLabelTransition(row, before, action, body, expected(t))))
        throw new Error("治理回执与明确提交不符");
      if (!current(t) || !detailOpen.value) return;
      notice.value =
        action === "sign"
          ? "药师本人签署已登记，未自动技术发布。"
          : action === "review" && body.decision === "approve"
            ? "已完成本件技术发布；不提供临床规则或执照认证。"
            : "撤销或拒绝已登记，旧正文已清除。";
      emit("source-changed", {
        source_binding_id: row.snapshot.source_binding_id,
        pharmaceutical_id: row.snapshot.identity.pharmaceutical_id,
      });
      if (
        ["revoke", "professional_revoke"].includes(action) ||
        (action === "review" && body.decision === "reject")
      ) {
        clearDetail();
        const next = ticket();
        await loadDirectory(next);
      } else {
        detail.value = clone(row);
        showText.value = false;
        resetForms();
        await loadDirectory(t);
      }
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  watch(selectedId, changeSku, { flush: "sync" });
  watch(
    originalId,
    () => {
      if (internal) return;
      version++;
      busy.value = false;
      original.value = null;
      showOriginal.value = false;
      formError.value = "";
    },
    { flush: "sync" }
  );
  watch(
    [signForm, reviewForm, revokeNote, releaseNote],
    () => {
      if (internal) return;
      version++;
      busy.value = false;
      formError.value = "";
    },
    { deep: true, flush: "sync" }
  );
  watch(
    detailOpen,
    (value, old) => {
      if (old && !value && !internal) {
        clearDetail();
        emit("invalidate");
      }
    },
    { flush: "sync" }
  );
  watch(
    createOpen,
    (value, old) => {
      if (old && !value && !internal) {
        clearCreate();
        emit("invalidate");
      }
    },
    { flush: "sync" }
  );
  watch(
    [
      token,
      roles,
      username,
      () => props.active,
      () => props.auditOnly,
      () => props.pharmaceuticalId,
      kept,
    ],
    () => {
      blocked.value = false;
      clearAll();
      error.value = "";
      if (mounted) {
        emit("invalidate");
        if (authorized.value) refresh(false);
      }
    },
    { flush: "sync" }
  );
  onMounted(() => {
    mounted = true;
    if (authorized.value) refresh(false);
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
    options,
    catalog,
    catalogComplete,
    selectedId,
    selectedSku,
    directory,
    detail,
    detailOpen,
    showText,
    loading,
    busy,
    error,
    notice,
    formError,
    createOpen,
    originals,
    originalId,
    original,
    showOriginal,
    releaseNote,
    signForm,
    reviewForm,
    revokeNote,
    canSign,
    canPublish,
    canReview,
    canRevoke,
    canWithdraw,
    selectSource,
    refresh,
    moreCatalog,
    inspect,
    openCreate,
    readOriginal,
    createBinding,
    mutate,
  };
}
