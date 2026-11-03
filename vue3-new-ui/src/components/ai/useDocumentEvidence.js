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
import * as api from "@/api/ai/documentEvidence";
import { supportCanonical } from "@/api/inpatientSupport";

export function useDocumentEvidence(props, emit) {
  const store = useStore(),
    keptActive = ref(true),
    blocked = ref(false),
    token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => JSON.stringify(store.state.user?.permissions || [])),
    authorized = computed(
      () =>
        props.active &&
        keptActive.value &&
        !blocked.value &&
        !!token.value &&
        (store.state.user?.permissions || []).includes("super_admin")
    );
  const tab = ref("originals"),
    options = ref(null),
    directories = reactive({ originals: null, candidates: null, publications: null }),
    loading = ref(false),
    busy = ref(false),
    error = ref(""),
    notice = ref(""),
    formError = ref(""),
    originalOpen = ref(false),
    detailOpen = ref(false),
    detail = ref(null),
    inputKind = ref("direct_text"),
    fileContent = ref(null),
    editorMode = ref(""),
    revokeNote = ref("");
  const originalForm = reactive({}),
    reviewForm = reactive({}),
    candidateForm = reactive({}),
    knowledgeForm = reactive({});
  let version = 0,
    mounted = false,
    internalChange = 0;
  const clone = (value) => JSON.parse(JSON.stringify(value)),
    same = (a, b) => supportCanonical(a) === supportCanonical(b),
    ticket = () => ({ version: ++version, token: token.value, roles: roles.value }),
    current = (t) =>
      mounted &&
      authorized.value &&
      t.version === version &&
      t.token === token.value &&
      t.roles === roles.value;
  function reset(value, next = {}) {
    internalChange++;
    try {
      for (const key of Object.keys(value)) delete value[key];
      Object.assign(value, next);
    } finally {
      internalChange--;
    }
  }
  function resetOriginal() {
    reset(originalForm, {
      title: "",
      version: "",
      document_kind: null,
      declared_source_uri: "",
      declared_publisher: "",
      source_available_at: "",
      applicability_note: "",
      authorization_note: "",
      text: "",
    });
    fileContent.value = null;
    inputKind.value = "direct_text";
  }
  function resetDetail() {
    internalChange++;
    try {
      reset(reviewForm, {
        decision: null,
        privacy_review: null,
        faithfulness_review: null,
        basis_note: "",
      });
      reset(candidateForm, { proposed_heading: "", clause_kind: null, start: "", end: "" });
      reset(knowledgeForm, {
        title: "",
        version: "",
        category: null,
        feature_keys: [],
        department_id: "",
        effective_from: "",
        effective_to: "",
        basis_note: "",
      });
      revokeNote.value = "";
      editorMode.value = "";
      formError.value = "";
    } finally {
      internalChange--;
    }
  }
  function clearSensitive() {
    version++;
    busy.value = false;
    loading.value = false;
    originalOpen.value = false;
    detailOpen.value = false;
    detail.value = null;
    resetOriginal();
    resetDetail();
  }
  function resetAll() {
    clearSensitive();
    options.value = null;
    for (const key of Object.keys(directories)) directories[key] = null;
    notice.value = "";
  }
  function failed(cause, t) {
    if (!current(t)) return;
    const status = cause?.response?.status;
    clearSensitive();
    if (status === 401 || status === 403) {
      blocked.value = true;
      options.value = null;
      for (const key of Object.keys(directories)) directories[key] = null;
      error.value = "会话或权限已变化，原文与引文已清除，请重新登录核对。";
    } else
      error.value =
        status === 409
          ? "原件或治理版本已变化，请刷新重新核对；未自动重试写入。"
          : "完整原文、定位或治理链无法核对，本次资料未展示。";
  }
  const readers = {
    originals: api.getDocumentOriginals,
    candidates: api.getDocumentCandidates,
    publications: api.getDocumentPublications,
  };
  async function loadDirectories(t) {
    const entries = await Promise.all(
      Object.entries(readers).map(async ([kind, read]) => [
        kind,
        (await read({ page: directories[kind]?.page || 1, page_size: 20 })).data,
      ])
    );
    if (!current(t)) return;
    for (const [kind, value] of entries) {
      if (!api.documentDirectoryValid(kind, value)) throw new Error("目录合同不完整");
      directories[kind] = value;
    }
  }
  async function refresh() {
    if (!authorized.value) return;
    clearSensitive();
    const t = ticket();
    loading.value = true;
    error.value = "";
    try {
      const response = await api.getDocumentEvidenceOptions();
      if (!current(t)) return;
      if (!api.documentEvidenceOptionsValid(response.data)) throw new Error("能力选项不完整");
      options.value = response.data;
      await loadDirectories(t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) loading.value = false;
    }
  }
  function changeTab() {
    clearSensitive();
  }
  async function loadPage(kind, page) {
    if (!authorized.value) return;
    clearSensitive();
    const t = ticket();
    loading.value = true;
    try {
      const value = (await readers[kind]({ page, page_size: 20 })).data;
      if (!current(t)) return;
      if (!api.documentDirectoryValid(kind, value) || value.page !== page)
        throw new Error("分页版本错误");
      directories[kind] = value;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) loading.value = false;
    }
  }
  async function inspect(kind, metadata) {
    if (!authorized.value) return;
    clearSensitive();
    const t = ticket();
    busy.value = true;
    error.value = "";
    try {
      let row, original, candidate;
      if (kind === "originals") {
        row = (await api.getDocumentOriginal(metadata.original_id)).data;
        original = row;
        if (
          !api.documentMetadataMatches(kind, row, metadata) ||
          !(await api.verifyDocumentOriginal(row, { current: () => current(t) }))
        )
          throw new Error("原文完整性失败");
      } else if (kind === "candidates") {
        row = (await api.getDocumentCandidate(metadata.candidate_id)).data;
        if (
          !api.documentSchemaMatches("CandidateRecord", row) ||
          !api.documentMetadataMatches(kind, row, metadata)
        )
          throw new Error("候选身份错误");
        original = (await api.getDocumentOriginal(row.snapshot.proposal.original.original_id)).data;
        candidate = row;
        if (!(await api.verifyDocumentCandidate(row, original, { current: () => current(t) })))
          throw new Error("候选引文或原件错误");
      } else {
        row = (await api.getDocumentPublication(metadata.publication_id)).data;
        if (
          !api.documentSchemaMatches("PublicationRecord", row) ||
          !api.documentMetadataMatches(kind, row, metadata)
        )
          throw new Error("发布件身份错误");
        [original, candidate] = await Promise.all([
          api.getDocumentOriginal(row.snapshot.original.original_id),
          api.getDocumentCandidate(row.snapshot.candidate.candidate_id),
        ]).then((values) => values.map((value) => value.data));
        if (
          !(await api.verifyDocumentPublication(row, candidate, original, {
            current: () => current(t),
          }))
        )
          throw new Error("发布链或当前知识错误");
      }
      if (!current(t)) return;
      detail.value = { kind, row, original, candidate };
      resetDetail();
      detailOpen.value = true;
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function openOriginal() {
    if (!authorized.value || !options.value) return;
    clearSensitive();
    originalOpen.value = true;
  }
  function inputChanged() {
    version++;
    fileContent.value = null;
    formError.value = "";
  }
  async function selectFile(event) {
    if (!authorized.value || !originalOpen.value) return;
    const t = ticket(),
      file = event.target.files?.[0];
    fileContent.value = null;
    busy.value = true;
    try {
      const value = await api.readDocumentFile(file);
      if (current(t) && originalOpen.value && inputKind.value === "utf8_file")
        fileContent.value = value;
    } catch {
      if (current(t))
        formError.value = "原文件必须是不超过4MiB的完整有效UTF8 txt/md，未替换字符或转换格式。";
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function submitOriginal() {
    if (!authorized.value || !originalOpen.value) return;
    const t = ticket(),
      f = clone(originalForm),
      mode = inputKind.value;
    busy.value = true;
    formError.value = "";
    try {
      const content =
        mode === "direct_text"
          ? {
              kind: "direct_text",
              text: f.text,
              expected_bytes_hash: await api.documentBytesHash(f.text),
            }
          : clone(fileContent.value);
      if (!current(t)) return;
      const body = {
        metadata: {
          title: f.title,
          version: f.version,
          document_kind: f.document_kind,
          declared_source_uri: f.declared_source_uri,
          declared_publisher: f.declared_publisher || null,
          source_available_at: f.source_available_at || null,
          applicability_note: f.applicability_note,
          authorization_note: f.authorization_note,
        },
        content,
      };
      if (!(await api.documentEvidenceRequestValid("OriginalCreate", body))) {
        if (current(t))
          formError.value = "请完整填写原来源、范围和授权说明，核对UTF8字节与原时间。";
        return;
      }
      if (!current(t)) return;
      const row = (await api.createDocumentOriginal(body)).data;
      if (!(await api.verifyDocumentCreatedOriginal(row, body, { current: () => current(t) })))
        throw new Error("登记回执与原字节不符");
      if (!current(t)) return;
      originalOpen.value = false;
      const next = ticket();
      resetOriginal();
      detail.value = { kind: "originals", row, original: row, candidate: null };
      resetDetail();
      detailOpen.value = true;
      notice.value = "原文草稿已登记；隐私与原意尚待逐项审核。";
      await loadDirectories(next);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  const integer = (value) =>
    typeof value === "string" &&
    /^(0|[1-9]\d*)$/u.test(value) &&
    Number.isSafeInteger(Number(value))
      ? Number(value)
      : null;
  const candidateQuote = computed(() => {
    const s = detail.value?.original?.snapshot,
      start = integer(candidateForm.start),
      end = integer(candidateForm.end);
    return s && start !== null && end !== null && start < end && end <= s.codepoint_length
      ? api.documentCodepointSlice(s.text, start, end)
      : "";
  });
  const cas = (row) => ({
    expected_revision: row.governance.revision,
    expected_content_hash: row.content_hash,
    expected_governance_hash: row.governance_hash,
  });
  async function submitCandidate() {
    if (
      !authorized.value ||
      !detailOpen.value ||
      !detail.value?.row.eligible ||
      detail.value.kind !== "originals"
    )
      return;
    const before = clone(detail.value),
      t = ticket(),
      f = clone(candidateForm),
      body = {
        original: {
          original_id: before.original.snapshot.original_id,
          content_hash: before.original.content_hash,
          governance_hash: before.original.governance_hash,
        },
        proposed_heading: f.proposed_heading,
        clause_kind: f.clause_kind,
        start: integer(f.start),
        end: integer(f.end),
        quote: candidateQuote.value,
        provenance: "unverified_submission",
      };
    busy.value = true;
    formError.value = "";
    try {
      if (!(await api.documentEvidenceRequestValid("CandidateCreate", body))) {
        if (current(t))
          formError.value = "请明确非空codepoint区间与条款类型，完整引文不得超过65535个UTF8字节。";
        return;
      }
      if (!current(t)) return;
      const row = (await api.createDocumentCandidate(body)).data;
      if (
        !(await api.verifyDocumentCandidate(row, before.original, { current: () => current(t) })) ||
        !same(row.snapshot.proposal, body)
      )
        throw new Error("候选回执与所选原件或区间不匹配");
      if (!current(t)) return;
      detail.value = { kind: "candidates", row, original: before.original, candidate: row };
      resetDetail();
      notice.value = "候选草稿已登记，尚未发布知识。";
      await loadDirectories(t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function mutate(action) {
    if (!authorized.value || !detailOpen.value || !detail.value) return;
    const before = clone(detail.value),
      t = ticket();
    let body, fn;
    if (action === "review") {
      body = { ...cas(before.row), ...clone(reviewForm) };
      fn = before.kind === "originals" ? api.reviewDocumentOriginal : api.reviewDocumentCandidate;
    } else if (action === "revoke") {
      body = { ...cas(before.row), basis_note: revokeNote.value };
      fn = {
        originals: api.revokeDocumentOriginal,
        candidates: api.revokeDocumentCandidate,
        publications: api.revokeDocumentPublication,
      }[before.kind];
    } else {
      const f = clone(knowledgeForm);
      body = {
        ...cas(before.row),
        knowledge: {
          title: f.title,
          version: f.version,
          category: f.category,
          feature_keys: f.feature_keys,
          department_id: f.department_id === "" ? null : integer(f.department_id),
          effective_from: f.effective_from || null,
          effective_to: f.effective_to || null,
        },
        basis_note: f.basis_note,
      };
      fn = api.publishDocumentCandidate;
    }
    busy.value = true;
    formError.value = "";
    try {
      const model =
        action === "publish"
          ? "PublishRequest"
          : action === "revoke"
            ? "RevokeRequest"
            : "ReviewRequest";
      if (
        !(await api.documentEvidenceRequestValid(model, body)) ||
        (action === "publish" &&
          knowledgeForm.department_id !== "" &&
          body.knowledge.department_id === null)
      ) {
        if (current(t))
          formError.value = "请明确填写逐项审核、完整依据及本次知识版本字段；未知不会补成确认。";
        return;
      }
      if (!current(t)) return;
      const key = {
          originals: "original_id",
          candidates: "candidate_id",
          publications: "publication_id",
        }[before.kind],
        row = (await fn(before.row.snapshot[key], body)).data;
      if (
        !(await api.verifyDocumentTransition(
          before.kind,
          row,
          before.row,
          action,
          body,
          { original: before.original, candidate: before.candidate },
          { current: () => current(t) }
        ))
      )
        throw new Error("治理回执、原版本或完整发布链无法核对");
      if (!current(t)) return;
      const kind = action === "publish" ? "publications" : before.kind;
      detail.value = {
        kind,
        row,
        original: kind === "originals" ? row : before.original,
        candidate: kind === "candidates" ? row : before.candidate,
      };
      resetDetail();
      notice.value =
        action === "publish"
          ? "完整引文已显式发布为知识；未启用任何临床功能或规则。"
          : action === "review"
            ? "逐项审核已登记；候选批准不会自动发布知识。"
            : "本件已撤销，原文与原签署保留供核查。";
      if (action === "publish") emit("knowledge-published", row.snapshot.knowledge_document_id);
      await loadDirectories(t);
    } catch (cause) {
      failed(cause, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function downloadOriginal() {
    if (!authorized.value || !detailOpen.value || !detail.value?.original) return;
    const source = detail.value.original.snapshot,
      url = URL.createObjectURL(
        new Blob([api.documentUtf8(source.text)], { type: "text/plain;charset=utf-8" })
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = source.filename || `document-${source.original_id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }
  watch(
    originalForm,
    () => {
      if (!internalChange && originalOpen.value) {
        version++;
        busy.value = false;
        formError.value = "";
      }
    },
    { deep: true, flush: "sync" }
  );
  watch(
    [reviewForm, candidateForm, knowledgeForm, revokeNote],
    () => {
      if (!internalChange && detailOpen.value) {
        version++;
        busy.value = false;
        formError.value = "";
      }
    },
    { deep: true, flush: "sync" }
  );
  watch(
    originalOpen,
    (value, old) => {
      if (old && !value) {
        version++;
        busy.value = false;
        resetOriginal();
        formError.value = "";
      }
    },
    { flush: "sync" }
  );
  watch(
    detailOpen,
    (value, old) => {
      if (old && !value) {
        version++;
        busy.value = false;
        detail.value = null;
        resetDetail();
      }
    },
    { flush: "sync" }
  );
  watch(
    [token, roles, () => props.active, keptActive],
    () => {
      blocked.value = false;
      resetAll();
      error.value = "";
      if (mounted && authorized.value) refresh();
    },
    { flush: "sync" }
  );
  onMounted(() => {
    mounted = true;
    resetOriginal();
    resetDetail();
    if (authorized.value) refresh();
  });
  onDeactivated(() => {
    keptActive.value = false;
  });
  onActivated(() => {
    keptActive.value = true;
  });
  onBeforeUnmount(() => {
    mounted = false;
    resetAll();
  });
  return {
    authorized,
    tab,
    options,
    directories,
    loading,
    busy,
    error,
    notice,
    formError,
    originalOpen,
    detailOpen,
    detail,
    inputKind,
    fileContent,
    editorMode,
    revokeNote,
    originalForm,
    reviewForm,
    candidateForm,
    knowledgeForm,
    candidateQuote,
    refresh,
    changeTab,
    loadPage,
    inspect,
    openOriginal,
    inputChanged,
    selectFile,
    submitOriginal,
    submitCandidate,
    mutate,
    downloadOriginal,
    ...Object.fromEntries(
      ["documentEvidenceStates", "documentKinds", "documentClauseKinds"].map((k) => [k, api[k]])
    ),
  };
}
