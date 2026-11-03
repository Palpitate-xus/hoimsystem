import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import * as api from "@/api/ai/rcaEvidenceSources";

export function useRcaEvidenceSources(props, emit) {
  const store = useStore(),
    kept = ref(true),
    blocked = ref(false),
    token = computed(() => store.state.user?.accessToken || ""),
    roles = computed(() => JSON.stringify(store.state.user?.permissions || [])),
    username = computed(() => store.state.user?.username || ""),
    sup = computed(() => (store.state.user?.permissions || []).includes("super_admin"));
  const authorized = computed(
      () => !!token.value && sup.value && props.active && kept.value && !blocked.value
    ),
    scopeValid = computed(
      () =>
        api.rcaPositive(props.eventId) &&
        (props.expectedPatientId === null || api.rcaPositive(props.expectedPatientId))
    );
  const options = ref(null),
    kind = ref("cases"),
    directory = ref([]),
    users = ref([]),
    detail = ref(null),
    detailKind = ref(null),
    detailOpen = ref(false),
    showBody = ref(false),
    publicSource = ref(null),
    loading = ref(false),
    busy = ref(false),
    error = ref(""),
    notice = ref(""),
    formError = ref("");
  const createOpen = ref(false),
    createKind = ref(null),
    form = ref({}),
    capture = ref(null),
    showCapture = ref(false),
    witness = ref(null),
    reviewForm = ref({
      decision: null,
      privacy_review: null,
      faithfulness_review: null,
      provenance_review: null,
      basis_note: "",
    }),
    revokeNote = ref("");
  let mounted = false,
    epoch = 0,
    internal = 0;
  const clone = (v) => JSON.parse(JSON.stringify(v)),
    quiet = (fn) => {
      internal++;
      try {
        return fn();
      } finally {
        internal--;
      }
    },
    fingerprint = () =>
      JSON.stringify([
        token.value,
        roles.value,
        username.value,
        props.active,
        kept.value,
        props.eventId,
        props.expectedPatientId,
      ]);
  const ticket = () => ({ epoch: ++epoch, bound: fingerprint() }),
    current = (t) =>
      mounted &&
      authorized.value &&
      scopeValid.value &&
      t.epoch === epoch &&
      t.bound === fingerprint();
  function clearDetail() {
    epoch++;
    detailOpen.value = false;
    detail.value = null;
    detailKind.value = null;
    showBody.value = false;
    publicSource.value = null;
    busy.value = false;
    quiet(() => {
      reviewForm.value = {
        decision: null,
        privacy_review: null,
        faithfulness_review: null,
        provenance_review: null,
        basis_note: "",
      };
      revokeNote.value = "";
    });
    formError.value = "";
  }
  function clearCreate() {
    epoch++;
    createOpen.value = false;
    createKind.value = null;
    capture.value = null;
    showCapture.value = false;
    witness.value = null;
    busy.value = false;
    quiet(() => {
      form.value = {};
    });
    formError.value = "";
  }
  function clearPrivate() {
    quiet(() => {
      clearDetail();
      clearCreate();
    });
    loading.value = false;
  }
  function clearAll() {
    clearPrivate();
    directory.value = [];
    users.value = [];
    options.value = null;
    notice.value = "";
  }
  function failed(cause, t) {
    if (!current(t)) return;
    clearPrivate();
    directory.value = [];
    emit("invalidate");
    if ([401, 403].includes(cause?.response?.status)) blocked.value = true;
    error.value = "当前事件用途、关联患者许可或完整原件无法核对；旧正文与表单已清除。";
  }
  async function list(t) {
    const rows = [];
    let page = 1,
      total = null;
    do {
      const v = (await api.getRcaDirectory(props.eventId, kind.value, { page, pageSize: 20 })).data;
      if (!current(t)) return;
      if (
        !api.rcaDirectoryValid(v, {
          eventId: props.eventId,
          kind: kind.value,
          page,
          pageSize: 20,
        }) ||
        (total !== null && v.total !== total)
      )
        throw new Error("目录完整范围已变");
      total = v.total;
      rows.push(...v.items);
      if (
        rows.length > 4096 ||
        rows.length > total ||
        new Set(
          rows.map(
            (x) => x[{ grants: "grant_id", originals: "original_id", cases: "case_id" }[kind.value]]
          )
        ).size !== rows.length
      )
        throw new Error("完整目录超限或重复");
      page++;
    } while (rows.length < total);
    if (current(t)) directory.value = rows;
  }
  async function refresh() {
    if (!authorized.value) return;
    clearPrivate();
    directory.value = [];
    emit("invalidate");
    if (!scopeValid.value) {
      error.value = "请从实际事件入口绑定事件与原关联患者，明确无关联患者时才可为null。";
      return;
    }
    const t = ticket();
    loading.value = true;
    error.value = "";
    try {
      const v = (await api.getRcaOptions()).data;
      if (!api.rcaOptionsValid(v)) throw new Error("实际能力不符");
      if (!current(t)) return;
      options.value = v;
      await list(t);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) loading.value = false;
    }
  }
  function retryScope() {
    if (!token.value || !sup.value || !props.active || !kept.value) return;
    blocked.value = false;
    clearAll();
    refresh();
  }
  const verify = (row, k, t) =>
    ({ grants: api.verifyRcaGrant, originals: api.verifyRcaOriginal, cases: api.verifyRcaCase })[k](
      row,
      { current: () => current(t) }
    );
  async function inspect(meta) {
    if (!authorized.value || !scopeValid.value) return;
    clearPrivate();
    emit("invalidate");
    const declared = clone(meta),
      t = ticket(),
      k = kind.value,
      id = declared[{ grants: "grant_id", originals: "original_id", cases: "case_id" }[k]];
    busy.value = true;
    error.value = "";
    try {
      if (!directory.value.includes(meta)) throw new Error("旧目录行无效");
      const row = (
        await { grants: api.getRcaGrant, originals: api.getRcaOriginal, cases: api.getRcaCase }[k](
          id
        )
      ).data;
      if (
        !(await verify(row, k, t)) ||
        !api.rcaMetadataMatches(row, declared, k) ||
        !directory.value.includes(meta) ||
        !api.rcaSame(meta, declared)
      )
        throw new Error("完整原件或目录锚已变");
      const body = k === "grants" ? row.identity : row.immutable;
      if (
        body.event_id !== props.eventId ||
        (k === "grants" ? body.patient_id_at_grant : body.patient_id_at_capture) !==
          props.expectedPatientId
      )
        throw new Error("实际关联已变");
      if (current(t)) {
        detail.value = clone(row);
        detailKind.value = k;
        detailOpen.value = true;
        showBody.value = false;
      }
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function readPublic() {
    if (detailKind.value !== "cases" || !detail.value?.eligible || !detailOpen.value) return;
    const before = clone(detail.value),
      t = ticket();
    busy.value = true;
    try {
      const source = (await api.getRcaPublicSource(before.immutable.case_id)).data;
      if (!api.rcaSame(await api.projectRcaCase(before, { current: () => current(t) }), source))
        throw new Error("公开投影与原完整Case不符");
      if (current(t) && detailOpen.value) publicSource.value = clone(source);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function openCreate(k) {
    if (
      !authorized.value ||
      !scopeValid.value ||
      !options.value ||
      !["grants", "originals", "cases"].includes(k)
    )
      return;
    clearPrivate();
    emit("invalidate");
    createKind.value = k;
    createOpen.value = true;
    quiet(() => {
      form.value =
        k === "grants" ? { purpose: "incident_rca" } : k === "originals" ? {} : { basis_note: "" };
    });
    if (k !== "grants") return;
    const t = ticket();
    busy.value = true;
    try {
      const all = [];
      let page = 1,
        total = null;
      do {
        const v = await api.getRcaSuperUsers(page);
        if (!current(t) || !createOpen.value) return;
        if (total !== null && v.total !== total) throw new Error("实际用户目录已变");
        total = v.total;
        all.push(...v.data);
        if (all.length > 4096 || new Set(all.map((u) => u.user_id)).size !== all.length)
          throw new Error("用户目录重复或超限");
        page++;
      } while (all.length < total);
      if (current(t) && createOpen.value) users.value = all;
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function captureCurrent() {
    if (
      !authorized.value ||
      !scopeValid.value ||
      !createOpen.value ||
      !["cases", "originals"].includes(createKind.value)
    )
      return;
    capture.value = null;
    showCapture.value = false;
    witness.value = null;
    const t = ticket();
    busy.value = true;
    try {
      const v = (await api.getRcaCapture(props.eventId)).data;
      if (
        !(await api.verifyRcaCapture(v, { current: () => current(t) })) ||
        v.event.event_id !== props.eventId ||
        v.event.patient_id !== props.expectedPatientId
      )
        throw new Error("完整当前事件或关联不符");
      if (current(t) && createOpen.value) capture.value = clone(v);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function readWitness() {
    const p = form.value.provenance;
    if (
      !createOpen.value ||
      createKind.value !== "originals" ||
      p?.method !== "human_declared_derivative" ||
      !api.rcaPositive(p.witness_id)
    )
      return;
    witness.value = null;
    const t = ticket();
    busy.value = true;
    try {
      const v = (await api.getRcaLegacyWitness(props.eventId, p.witness_kind, p.witness_id)).data;
      if (
        !api.rcaKeys(v, ["kind", "raw_snapshot", "raw_hash", "causal_verification"]) ||
        v.kind !== p.witness_kind ||
        v.causal_verification !== "not_provided" ||
        !api.rcaRawValid(v.kind, v.raw_snapshot) ||
        v.raw_snapshot.event_id !== props.eventId ||
        (await api.rcaDigest(v.raw_snapshot)) !== v.raw_hash
      )
        throw new Error("实际旧原件不符");
      if (current(t) && createOpen.value) {
        witness.value = clone(v);
        quiet(() => {
          form.value = { ...form.value, provenance: { ...p, expected_raw_hash: v.raw_hash } };
        });
      }
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function readTextFile(file) {
    if (!authorized.value || !createOpen.value || createKind.value !== "originals" || !file) return;
    const t = ticket();
    busy.value = true;
    formError.value = "";
    try {
      if (
        !/\.(txt|md)$/iu.test(file.name) ||
        !Number.isSafeInteger(file.size) ||
        file.size < 1 ||
        file.size > api.RCA_ORIGINAL
      )
        throw new Error("需要完整UTF8原文件");
      const raw = new Uint8Array(await file.arrayBuffer());
      if (raw.length !== file.size) throw new Error("原文件大小已变");
      const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
      if (api.rcaBytes(text) !== raw.length) throw new Error("原文件UTF8不完整");
      if (current(t) && createOpen.value) {
        quiet(() => {
          form.value = { ...form.value, text };
        });
        witness.value = null;
      }
    } catch (e) {
      if (current(t))
        formError.value = "仅可载入不超过4MiB的完整UTF8 .txt/.md原文件；未裁剪或登记。";
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  const createBody = computed(() => {
      const value = {
        ...form.value,
        event_id: props.eventId,
        expected_event_patient_id: props.expectedPatientId,
      };
      if (createKind.value === "cases")
        value.expected_collection_hash = capture.value?.collection_hash;
      return value;
    }),
    createModel = computed(
      () =>
        ({ grants: "GrantCreate", originals: "OriginalCreate", cases: "CaseCreate" })[
          createKind.value
        ]
    ),
    createValid = computed(
      () =>
        scopeValid.value &&
        api.rcaRequestValid(createModel.value, createBody.value) &&
        (createKind.value !== "cases" || !!capture.value) &&
        (createKind.value !== "grants" ||
          users.value.some((u) => u.user_id === form.value.grantee_id)) &&
        (createKind.value !== "originals" ||
          form.value.provenance?.method !== "human_declared_derivative" ||
          (witness.value !== null &&
            witness.value.raw_hash === form.value.provenance.expected_raw_hash))
    );
  async function create() {
    if (!authorized.value || !createOpen.value || !createValid.value || busy.value) return;
    const k = createKind.value,
      body = clone(createBody.value),
      t = ticket();
    busy.value = true;
    formError.value = "";
    try {
      const row = (
        await {
          grants: api.createRcaGrant,
          originals: api.createRcaOriginal,
          cases: api.createRcaCase,
        }[k](body)
      ).data;
      if (!(await api.verifyRcaCreated(row, body, k, { current: () => current(t) })))
        throw new Error("完整登记回执不符");
      if (!current(t) || !createOpen.value || !api.rcaSame(body, createBody.value)) return;
      quiet(() => {
        createOpen.value = false;
        form.value = {};
        capture.value = null;
        witness.value = null;
      });
      detail.value = clone(row);
      detailKind.value = k;
      detailOpen.value = true;
      showBody.value = false;
      notice.value = "已登记本件，未自动发布或调用模型。";
      emit("source-changed", {
        kind: k,
        id: (k === "grants" ? row.identity : row.immutable)[
          { grants: "grant_id", originals: "original_id", cases: "case_id" }[k]
        ],
        eventId: props.eventId,
      });
      if (kind.value === k) await list(t);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  async function mutate(action) {
    const before = detail.value;
    if (
      !authorized.value ||
      !detailOpen.value ||
      !before ||
      busy.value ||
      before.governance.status === "revoked" ||
      (action === "review" &&
        (detailKind.value === "grants" || before.governance.status !== "draft"))
    )
      return;
    const k = detailKind.value,
      body = {
        ...api.rcaCAS(before),
        ...(action === "review" ? clone(reviewForm.value) : { basis_note: revokeNote.value }),
      };
    if (!api.rcaRequestValid(action === "review" ? "SourceReview" : "Revoke", body)) {
      formError.value = "请逐项明确复核结论和本次原始依据；不会默认确认。";
      return;
    }
    const previous = clone(before),
      t = ticket();
    busy.value = true;
    try {
      const s = k === "grants" ? before.identity : before.immutable,
        id = s[{ grants: "grant_id", originals: "original_id", cases: "case_id" }[k]],
        fn =
          action === "review"
            ? { originals: api.reviewRcaOriginal, cases: api.reviewRcaCase }[k]
            : {
                grants: api.revokeRcaGrant,
                originals: api.revokeRcaOriginal,
                cases: api.revokeRcaCase,
              }[k],
        row = (await fn(id, body)).data;
      if (
        !(await api.verifyRcaTransition(row, previous, body, k, action, {
          current: () => current(t),
        }))
      )
        throw new Error("本次治理回执不符");
      if (!current(t) || !detailOpen.value) return;
      emit("source-changed", { kind: k, id, eventId: props.eventId });
      notice.value = "本次明确治理已登记；未改变旧事件、RCA或PDCA。";
      clearPrivate();
      emit("invalidate");
      const next = ticket();
      await list(next);
    } catch (e) {
      failed(e, t);
    } finally {
      if (current(t)) busy.value = false;
    }
  }
  function selectCase() {
    if (
      !authorized.value ||
      !props.selectable ||
      !detailOpen.value ||
      detailKind.value !== "cases" ||
      !detail.value?.eligible ||
      busy.value
    )
      return;
    const row = clone(detail.value);
    quiet(() => clearDetail());
    emit("select", row);
  }
  watch(
    kind,
    () => {
      clearPrivate();
      directory.value = [];
      if (mounted && authorized.value) refresh();
    },
    { flush: "sync" }
  );
  watch(
    [form, reviewForm, revokeNote],
    () => {
      if (internal) return;
      epoch++;
      busy.value = false;
      formError.value = "";
      witness.value = null;
    },
    { deep: true, flush: "sync" }
  );
  watch(
    detailOpen,
    (v, old) => {
      if (old && !v && !internal) {
        quiet(() => clearDetail());
        emit("invalidate");
      }
    },
    { flush: "sync" }
  );
  watch(
    createOpen,
    (v, old) => {
      if (old && !v && !internal) {
        quiet(() => clearCreate());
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
      () => props.eventId,
      () => props.expectedPatientId,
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
    options,
    kind,
    directory,
    users,
    detail,
    detailKind,
    detailOpen,
    showBody,
    publicSource,
    loading,
    busy,
    error,
    notice,
    formError,
    createOpen,
    createKind,
    form,
    capture,
    showCapture,
    witness,
    reviewForm,
    revokeNote,
    createBody,
    createModel,
    createValid,
    refresh,
    retryScope,
    inspect,
    openCreate,
    captureCurrent,
    readWitness,
    readTextFile,
    create,
    mutate,
    readPublic,
    selectCase,
  };
}
