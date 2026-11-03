import { computed, ref, watch } from "vue";
import * as api from "@/api/ai/operationsSupportSources";
import {
  operationsCanonical as canonical,
  operationsSame as same,
  operationsId as uuid,
  operationsPick as pick,
  operationsFormSchema,
} from "@/api/ai/operationsSupportCore";
import { useOperationsSession } from "./useOperationsSession";
export function useOperationsSources(props, emit) {
  const tab = ref("cases"),
    page = ref(1),
    directory = ref(null),
    busy = ref(false),
    error = ref(""),
    detail = ref(null),
    source = ref(null),
    protectedPart = ref(null),
    selected = ref([]),
    form = ref(null),
    original = ref(null),
    originalMetadata = ref(null),
    draft = ref(null),
    releaseMetadata = ref(null),
    viewOpen = ref(false);
  function clearPrivate() {
    busy.value = false;
    detail.value = null;
    source.value = null;
    protectedPart.value = null;
    original.value = null;
    originalMetadata.value = null;
    draft.value = null;
    releaseMetadata.value = null;
    viewOpen.value = false;
    form.value = null;
  }
  const session = useOperationsSession(props, () => {
    clearPrivate();
    directory.value = null;
    selected.value = [];
    error.value = "";
    emit("invalidate");
  });
  function invalidate() {
    session.invalidate();
  }
  const current = (t) => session.current(t),
    canGovern = computed(() => session.allowed.value && session.role.value === "super_admin");
  async function run(operation) {
    if (!session.allowed.value || busy.value) return;
    const t = session.ticket();
    busy.value = true;
    error.value = "";
    try {
      await operation(t);
    } catch (e) {
      if (current(t)) {
        clearPrivate();
        directory.value = null;
        selected.value = [];
        error.value = e.message || "当前来源无法读取";
        emit("invalidate");
      }
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function refresh() {
    invalidate();
    await run(async (t) => {
      const v = (await api.getOperationsSourceDirectory(tab.value, { page: page.value, size: 20 }))
        .data;
      if (
        !current(t) ||
        !api.verifyOperationsSourceDirectory(v, tab.value, {
          page: page.value,
          size: 20,
          superAdmin: session.role.value === "super_admin",
        })
      )
        throw new Error("来源目录闭集或身份无法核对");
      directory.value = v;
    });
  }
  function changeTab(value) {
    if (
      !["cases", "releases", "originals"].includes(value) ||
      (value === "originals" && !canGovern.value)
    )
      return;
    invalidate();
    directory.value = null;
    selected.value = [];
    tab.value = value;
    page.value = 1;
  }
  const rowValid = (row, key) =>
    directory.value?.items.some((x) => x === row || (x[key] === row[key] && same(x, row)));
  async function inspectCase(row) {
    if (!rowValid(row, "case_id")) return;
    invalidate();
    await run(async (t) => {
      const m = (await api.getOperationsCase(row.case_id)).data;
      if (!api.verifyOperationsCaseMetadata(m) || m.case_id !== row.case_id || !current(t))
        throw new Error("当前材料集状态无法核对");
      detail.value = m;
      viewOpen.value = true;
      if (!m.source_accessible) return;
      const part = await api.getOperationsCasePart(m.case_id, "source");
      if (
        !current(t) ||
        !(await api.verifyOperationsCaseParts(m, { source: part }, { current: () => current(t) }))
      )
        throw new Error("完整公开材料或当前版本无法核对");
      source.value = part;
    });
  }
  async function inspectOriginal(row) {
    if (!canGovern.value || !rowValid(row, "original_id")) return;
    invalidate();
    await run(async (t) => {
      const m = (await api.getOperationsOriginal(row.original_id)).data;
      if (
        !api.verifyOperationsOriginalMetadata(m) ||
        m.original_id !== row.original_id ||
        !current(t)
      )
        throw new Error("原件元数据无法核对");
      detail.value = m;
      viewOpen.value = true;
      if (m.status !== "active") return;
      const o = await api.getOperationsOriginalBody(m.original_id);
      if (!(await api.verifyOperationsOriginal(o.value, m, { current: () => current(t) })))
        throw new Error("完整受控原件无法核对");
      originalMetadata.value = m;
      original.value = o.value;
    });
  }
  async function inspectRelease(row) {
    if (!rowValid(row, "release_id")) return;
    invalidate();
    await run(async (t) => {
      if (session.role.value !== "super_admin") {
        if (!row.source_accessible) return;
        const p = await api.getOperationsReleasedDocument(row.release_id);
        if (
          !current(t) ||
          p.value.source_id !== row.release_id ||
          !(await api.verifyOperationsReleasedDocument(p.value, { current: () => current(t) }))
        )
          throw new Error("当前发布文本无法核对");
        source.value = p;
        detail.value = row;
        viewOpen.value = true;
        return;
      }
      const m = (await api.getOperationsRelease(row.release_id)).data;
      if (!api.verifyOperationsReleaseMetadata(m) || m.release_id !== row.release_id || !current(t))
        throw new Error("审核版本元数据无法核对");
      detail.value = m;
      viewOpen.value = true;
      if (m.status === "revoked") return;
      const om = (await api.getOperationsOriginal(m.original_id)).data,
        o = await api.getOperationsOriginalBody(m.original_id),
        d = await api.getOperationsReleaseDraft(m.release_id);
      if (
        !current(t) ||
        !(await api.verifyOperationsOriginal(o.value, om, { current: () => current(t) })) ||
        !(await api.verifyOperationsReleaseDraft(d.value, m, o.value, {
          current: () => current(t),
        }))
      )
        throw new Error("完整遮盖草稿与原件无法核对");
      originalMetadata.value = om;
      original.value = o.value;
      releaseMetadata.value = m;
      draft.value = d.value;
    });
  }
  async function inspect(row) {
    return tab.value === "cases"
      ? inspectCase(row)
      : tab.value === "originals"
        ? inspectOriginal(row)
        : inspectRelease(row);
  }
  async function openProtected() {
    if (!canGovern.value || !detail.value?.case_id || !source.value) return;
    const m = detail.value;
    await run(async (t) => {
      const p = await api.getOperationsCasePart(m.case_id, "private");
      if (
        !current(t) ||
        !(await api.verifyOperationsCaseParts(
          m,
          { source: source.value, private: p },
          { current: () => current(t) }
        ))
      )
        throw new Error("受控原件和公开投影无法核对");
      protectedPart.value = p;
    });
  }
  function closeDetail() {
    invalidate();
  }
  function selectCase() {
    if (
      !session.allowed.value ||
      !detail.value?.case_id ||
      !detail.value.source_accessible ||
      !source.value ||
      busy.value
    )
      return;
    const reference = { operations_case_id: detail.value.case_id };
    closeDetail();
    emit("select", reference);
  }
  function toggle(row, value) {
    if (tab.value !== "releases" || !row.source_accessible || !rowValid(row, "release_id")) return;
    const ids = new Set(selected.value);
    value ? ids.add(row.release_id) : ids.delete(row.release_id);
    selected.value = [...ids];
    emit("invalidate");
  }
  async function assemble() {
    const ids = [...selected.value];
    if (!ids.length || ids.length > 128) return;
    invalidate();
    await run(async (t) => {
      const m = (await api.createOperationsCase({ release_ids: ids })).data;
      if (
        !current(t) ||
        !api.verifyOperationsCaseMetadata(m) ||
        !m.source_accessible ||
        m.source_count !== ids.length
      )
        throw new Error("完整材料集创建回执无法核对");
      const actual = (await api.getOperationsCase(m.case_id)).data,
        p = await api.getOperationsCasePart(m.case_id, "source");
      if (
        !current(t) ||
        !same(m, actual) ||
        !(await api.verifyOperationsCaseParts(actual, { source: p }, { current: () => current(t) }))
      )
        throw new Error("新材料集当前完整复读无法核对");
      detail.value = actual;
      source.value = p;
      viewOpen.value = true;
      emit("source-changed");
    });
  }
  function beginOriginal() {
    if (!canGovern.value) return;
    invalidate();
    form.value = {
      kind: "original",
      body: {
        kind: null,
        title: "",
        origin_note: "",
        declared_component: null,
        declared_version: null,
        content_text: "",
      },
    };
  }
  function beginRelease() {
    if (!canGovern.value || !original.value || !originalMetadata.value) return;
    const o = original.value,
      m = originalMetadata.value;
    session.invalidate();
    original.value = o;
    originalMetadata.value = m;
    form.value = {
      kind: "release",
      noRedactions: false,
      body: {
        original_id: o.original_id,
        original_full_sha256: m.content_hash,
        released_title: o.title,
        released_component: o.declared_component,
        released_version: o.declared_version,
        redactions: [],
      },
    };
  }
  function beginReview() {
    if (!canGovern.value || !releaseMetadata.value || releaseMetadata.value.status !== "draft")
      return;
    const m = releaseMetadata.value,
      d = draft.value,
      o = original.value,
      om = originalMetadata.value;
    session.invalidate();
    original.value = o;
    originalMetadata.value = om;
    draft.value = d;
    releaseMetadata.value = m;
    form.value = {
      kind: "review",
      before: m,
      body: {
        revision: 1,
        decision: null,
        privacy_reviewed: false,
        faithfulness_reviewed: false,
        applicability_reviewed: false,
        model_processing_allowed: false,
        basis: "",
      },
    };
  }
  function beginRevoke() {
    if (!canGovern.value || !detail.value) return;
    const m = detail.value,
      kind = m.case_id ? "cases" : m.release_id ? "releases" : "originals";
    if (m.status === "revoked") return;
    session.invalidate();
    form.value = {
      kind: "revoke",
      sourceKind: kind,
      before: m,
      body: { revision: m.revision, reason: "" },
    };
  }
  const proposalPreview = computed(() => {
    try {
      return form.value?.kind === "release" && original.value
        ? api.operationsRedact(original.value.content_text, form.value.body.redactions)
        : null;
    } catch {
      return null;
    }
  });
  const formValid = computed(() => {
    const f = form.value;
    if (!f || !canGovern.value || busy.value) return false;
    const model = {
      original: "OriginalCreate",
      release: "ReleaseCreate",
      review: "ReleaseReview",
      revoke: "SourceRevoke",
    }[f.kind];
    return (
      api.operationsRequestValid(model, f.body) &&
      (f.kind !== "release" ||
        (proposalPreview.value !== null && (f.body.redactions.length > 0 || f.noRedactions)))
    );
  });
  function closeForm() {
    invalidate();
  }
  async function save() {
    if (!formValid.value) return;
    const f = JSON.parse(canonical(form.value));
    await run(async (t) => {
      if (f.kind === "original") {
        const m = (await api.createOperationsOriginal(f.body)).data;
        if (!current(t) || !api.verifyOperationsOriginalMetadata(m) || m.status !== "active")
          throw new Error("原件登记回执无法核对");
        const fresh = (await api.getOperationsOriginal(m.original_id)).data,
          o = await api.getOperationsOriginalBody(m.original_id);
        if (
          !current(t) ||
          !same(m, fresh) ||
          !(await api.verifyOperationsOriginal(o.value, fresh, { current: () => current(t) })) ||
          !same(pick(o.value, Object.keys(f.body)), f.body)
        )
          throw new Error("实际登记原文与请求不一致");
        detail.value = fresh;
        originalMetadata.value = fresh;
        original.value = o.value;
      } else if (f.kind === "release") {
        const m = (await api.createOperationsRelease(f.body)).data;
        if (!current(t) || !api.verifyOperationsReleaseMetadata(m) || m.status !== "draft")
          throw new Error("遮盖草稿登记回执无法核对");
        const fresh = (await api.getOperationsRelease(m.release_id)).data,
          d = await api.getOperationsReleaseDraft(m.release_id);
        if (
          !current(t) ||
          !same(m, fresh) ||
          !same(d.value.proposal, f.body) ||
          !(await api.verifyOperationsReleaseDraft(d.value, fresh, original.value, {
            current: () => current(t),
          }))
        )
          throw new Error("完整草稿复读或明确码点变换不一致");
        detail.value = fresh;
        releaseMetadata.value = fresh;
        draft.value = d.value;
      } else if (f.kind === "review") {
        const m = (await api.reviewOperationsRelease(f.before.release_id, f.body)).data;
        if (
          !current(t) ||
          !api.verifyOperationsReleaseMetadata(m) ||
          m.release_id !== f.before.release_id ||
          m.content_hash !== f.before.content_hash ||
          m.revision !== 2 ||
          m.status !== (f.body.decision === "publish" ? "published" : "rejected") ||
          [
            "privacy_reviewed",
            "faithfulness_reviewed",
            "applicability_reviewed",
            "model_processing_allowed",
          ].some((k) => m[k] !== Number(f.body[k]))
        )
          throw new Error("独立审核回执与本次明确决定不一致");
        const fresh = (await api.getOperationsRelease(m.release_id)).data;
        if (!current(t) || !same(m, fresh)) throw new Error("审核后当前版本已变化");
        detail.value = fresh;
        releaseMetadata.value = fresh;
      } else {
        const key = { cases: "case_id", releases: "release_id", originals: "original_id" }[
            f.sourceKind
          ],
          call = {
            cases: api.revokeOperationsCase,
            releases: api.revokeOperationsRelease,
            originals: api.revokeOperationsOriginal,
          }[f.sourceKind],
          check = {
            cases: api.verifyOperationsCaseMetadata,
            releases: api.verifyOperationsReleaseMetadata,
            originals: api.verifyOperationsOriginalMetadata,
          }[f.sourceKind];
        const m = (await call(f.before[key], f.body)).data;
        if (
          !current(t) ||
          !check(m) ||
          m[key] !== f.before[key] ||
          m.status !== "revoked" ||
          m.revision !== f.before.revision + 1
        )
          throw new Error("撤回回执或实际版本不一致");
        clearPrivate();
        detail.value = m;
      }
      if (!current(t)) return;
      form.value = null;
      viewOpen.value = true;
      emit("source-changed");
      emit("invalidate");
    });
  }
  watch(
    tab,
    () => {
      directory.value = null;
      selected.value = [];
    },
    { flush: "sync" }
  );
  watch(
    form,
    () => {
      if (busy.value && form.value) {
        session.advance();
        busy.value = false;
        emit("invalidate");
      }
    },
    { deep: true, flush: "sync" }
  );
  return {
    tab,
    page,
    directory,
    busy,
    error,
    detail,
    source,
    protectedPart,
    selected,
    form,
    original,
    draft,
    releaseMetadata,
    viewOpen,
    allowed: session.allowed,
    role: session.role,
    canGovern,
    refresh,
    changeTab,
    inspect,
    openProtected,
    closeDetail,
    selectCase,
    toggle,
    assemble,
    beginOriginal,
    beginRelease,
    beginReview,
    beginRevoke,
    proposalPreview,
    formValid,
    closeForm,
    save,
    canonical,
    operationsFormSchema,
  };
}
