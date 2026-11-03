<template>
  <section aria-label="完整受审库存采购候选场景">
    <el-alert
      :closable="false"
      type="info"
      title="单SKU、独立实盘或技术采集、完整未来出库情景和全部有限采购候选。共享预算与逐日约束，保留未知与全部并列项；不自动采购或改库存。"
    />
    <p v-if="error" role="alert">{{ error }}</p>
    <el-button :disabled="loading || !allowed" @click="load">重新读取库存场景目录</el-button
    ><el-button :disabled="loading || !canCreate" @click="beginCreate"
      >明确完整库存候选与共同约束</el-button
    >
    <p v-if="!canCreate"
      >新场景需要明确当前真实SKU。原计量单位、数量、费用和签署均来自完整原件及本次显式声明。</p
    >
    <el-table :data="rows" v-loading="loading" row-key="scenario_id"
      ><el-table-column prop="scenario_id" label="库存场景标识" min-width="220" /><el-table-column
        label="实际SKU"
        ><template #default="{ row }"
          >{{ row.item_kind }} #{{ row.item_id }}</template
        ></el-table-column
      ><el-table-column prop="as_of" label="原资料截止UTC" min-width="210" /><el-table-column
        label="治理"
        ><template #default="{ row }"
          >{{ states[row.status] }} · v{{ row.revision }}</template
        ></el-table-column
      ><el-table-column label="操作" width="170"
        ><template #default="{ row }"
          ><el-button @click="inspect(row)">核对完整库存场景</el-button></template
        ></el-table-column
      ></el-table
    >
    <el-pagination
      v-if="total"
      v-model:current-page="page"
      :page-size="20"
      :total="total"
      layout="prev,pager,next,total"
      @current-change="load"
    />
    <article v-if="selected" aria-label="完整库存候选场景原件"
      ><h3>{{ states[selected.status] }} · {{ selected.scenario_id }}</h3
      ><p>完整原件SHA {{ selected.content_hash }}；来源全集SHA {{ selected.collection_digest }}。</p
      ><p v-if="!selected.eligible">当前不能新执行：{{ selected.exclusion_reasons.join("；") }}。</p
      ><p v-if="selected.snapshot === null">原件、院内映射和匿名投影已隐去，仅保留技术定位。</p
      ><template v-else
        ><p
          >实际SKU {{ selected.item_kind }} #{{ selected.item_id }}；原单位
          {{ selected.local_resolution.original_unit_text }}；{{
            selected.snapshot.request.daily_constraints.length
          }}
          个完整未来日、{{ selected.snapshot.request.candidates.length }} 个不可拆分候选、{{
            selected.snapshot.request.member_reviews.length
          }}
          件原来源。Super技术审核不代替药师专业签署。</p
        ><el-button @click="showOriginal = !showOriginal"
          >{{ showOriginal ? "收起" : "展开" }}完整院内库存场景</el-button
        ><el-input
          v-if="showOriginal"
          :model-value="JSON.stringify(selected, null, 2)"
          aria-label="完整院内库存场景"
          type="textarea"
          :rows="18"
          readonly /></template
      ><p
        ><el-button v-if="!auditOnly" :disabled="!selectable" @click="choose"
          >选择此受审完整库存场景</el-button
        ><el-button v-if="auditOnly && selected.can_review" @click="beginAction('publish')"
          >独立审核发布完整库存场景</el-button
        ><el-button v-if="auditOnly && selected.can_review" @click="beginAction('reject')"
          >审核拒绝库存场景</el-button
        ><el-button v-if="selected.can_revoke" @click="beginAction('revoke')"
          >按原版本撤销库存场景</el-button
        ></p
      ></article
    >
    <el-dialog
      :model-value="creating"
      title="完整库存候选与共同约束草稿"
      width="min(1180px,97vw)"
      @update:model-value="(v) => !v && closeCreate()"
      ><template v-if="creating"
        ><p
          >实际SKU {{ itemKind }} #{{
            itemId
          }}；医院库存范围。1至31个未来完整业务日。先读取全部原件，不回推历史库存，不截断原件或默认赢家。</p
        ><el-form label-position="top"
          ><el-form-item v-for="f in periodFields" :key="f[0]" :label="f[1]"
            ><el-input v-model="period[f[0]]" :aria-label="f[1]" /></el-form-item></el-form
        ><el-button :disabled="!periodValid || loading" @click="capture"
          >读取完整库存原件全集</el-button
        ><InventoryScenarioFields
          v-if="preview && form"
          :key="preview.collection_digest"
          v-model="form"
          :preview="preview" /></template
      ><template #footer
        ><el-button @click="closeCreate">关闭</el-button
        ><el-button :disabled="!formValid || loading" @click="create"
          >保存完整库存候选场景草稿</el-button
        ></template
      ></el-dialog
    >
    <el-dialog
      :model-value="!!action"
      title="完整库存场景独立治理"
      width="min(760px,94vw)"
      @update:model-value="(v) => !v && closeAction()"
      ><p
        >原场景 {{ selected?.scenario_id }}，原版本
        {{ selected?.revision }}。本次治理不签署原件、不执行采购或更改库存。</p
      ><el-input
        v-model="basis"
        aria-label="本次完整库存场景治理依据"
        type="textarea"
        :rows="5"
      /><template #footer
        ><el-button @click="closeAction">关闭</el-button
        ><el-button :disabled="!actionValid || loading" @click="govern"
          >保存本次库存场景治理</el-button
        ></template
      ></el-dialog
    >
  </section>
</template>
<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from "vue";
import { useStore } from "vuex";
import { supportCanonical as canonical, supportDigest as digest } from "@/api/inpatientSupport";
import {
  getInventoryScenarios,
  getInventoryScenarioRecord,
  previewInventoryScenario,
  createInventoryScenario,
  reviewInventoryScenario,
  revokeInventoryScenario,
  verifyInventoryScenarioPreview,
  verifyInventoryScenario,
  inventoryScenarioMetadataValid,
  inventoryScenarioRequestValid,
  inventoryScenarioBasis,
  inventoryScenarioRevokeBasis,
} from "@/api/ai/inventoryScenarios";
import InventoryScenarioFields from "./InventoryScenarioFields.vue";
const props = defineProps({
    itemKind: { type: String, default: null },
    itemId: { type: Number, default: null },
    active: { type: Boolean, default: true },
    auditOnly: { type: Boolean, default: false },
  }),
  emit = defineEmits(["select", "scenario-changed", "invalidate"]),
  store = useStore(),
  states = {
    draft: "待独立审核草稿",
    published: "已审核发布",
    rejected: "审核拒绝",
    revoked: "已撤销",
  },
  periodFields = [
    ["timezone", "明确库存业务IANA时区"],
    ["date_from", "首个未来完整业务日"],
    ["date_to", "最后未来完整业务日"],
    ["as_of", "原库存资料可得截止UTC"],
  ];
const rows = ref([]),
  total = ref(0),
  page = ref(1),
  selected = ref(null),
  showOriginal = ref(false),
  loading = ref(false),
  error = ref(""),
  creating = ref(false),
  period = ref({}),
  preview = ref(null),
  form = ref(null),
  action = ref(null),
  basis = ref("");
const paused = ref(false);
let epoch = 0,
  alive = true,
  observed = false;
const roles = computed(() => store.getters["user/permissions"] || []),
  allowed = computed(
    () =>
      props.active &&
      !paused.value &&
      !!store.state.user.accessToken &&
      roles.value.some((r) => ["admin", "director", "pharmacist", "super_admin"].includes(r)) &&
      (!props.auditOnly || roles.value.includes("super_admin"))
  ),
  scopeValid = computed(
    () =>
      ["pharmaceutical", "consumable"].includes(props.itemKind) &&
      Number.isSafeInteger(props.itemId) &&
      props.itemId > 0 &&
      props.itemId <= 2147483647
  ),
  canCreate = computed(() => allowed.value && scopeValid.value),
  captureBody = computed(() => ({
    item_kind: props.itemKind,
    item_id: props.itemId,
    scope: "hospital_inventory",
    ...period.value,
  })),
  periodValid = computed(
    () =>
      canCreate.value && inventoryScenarioRequestValid("ScenarioPeriodRequest", captureBody.value)
  ),
  formValid = computed(
    () =>
      creating.value &&
      preview.value &&
      form.value &&
      canCreate.value &&
      canonical(preview.value.request) === canonical(captureBody.value) &&
      inventoryScenarioRequestValid(
        "ScenarioCreate",
        { request: form.value, expected_collection_digest: preview.value.collection_digest },
        preview.value
      )
  ),
  actionValid = computed(
    () =>
      !!action.value &&
      (action.value === "revoke"
        ? inventoryScenarioRevokeBasis(basis.value)
        : inventoryScenarioBasis(basis.value))
  ),
  selectable = computed(
    () =>
      !props.auditOnly &&
      allowed.value &&
      scopeValid.value &&
      selected.value?.audit_only === false &&
      selected.value.eligible &&
      selected.value.snapshot !== null &&
      selected.value.item_kind === props.itemKind &&
      selected.value.item_id === props.itemId
  );
const boundary = () =>
  canonical([
    store.state.user.accessToken,
    store.state.user.username,
    roles.value,
    props.itemKind,
    props.itemId,
    props.active,
    props.auditOnly,
  ]);
function ticket() {
  return { epoch: ++epoch, boundary: boundary() };
}
function current(t) {
  return alive && allowed.value && t.epoch === epoch && t.boundary === boundary();
}
function closeCreate() {
  epoch++;
  creating.value = false;
  period.value = {};
  preview.value = null;
  form.value = null;
  loading.value = false;
}
function closeAction() {
  epoch++;
  action.value = null;
  basis.value = "";
  loading.value = false;
}
function clear() {
  epoch++;
  rows.value = [];
  total.value = 0;
  selected.value = null;
  showOriginal.value = false;
  loading.value = false;
  closeAction();
  closeCreate();
}
function failed(t, e) {
  if (!current(t)) return;
  clear();
  error.value = e?.message || "完整库存原件、共同约束或治理无法核对";
  emit("invalidate");
}
async function load() {
  clear();
  error.value = "";
  if (!allowed.value || (!props.auditOnly && !scopeValid.value)) return;
  const t = ticket();
  loading.value = true;
  try {
    const data = (
      await getInventoryScenarios(
        {
          ...(scopeValid.value ? { item_kind: props.itemKind, item_id: props.itemId } : {}),
          page: page.value,
          page_size: 20,
        },
        { auditOnly: props.auditOnly }
      )
    ).data;
    if (!current(t)) return;
    if (
      !data ||
      !Array.isArray(data.items) ||
      data.page !== page.value ||
      data.page_size !== 20 ||
      !Number.isSafeInteger(data.total) ||
      data.total < 0 ||
      data.items.length > 20 ||
      data.items.length > data.total ||
      new Set(data.items.map((r) => r.scenario_id)).size !== data.items.length ||
      !data.items.every((r) =>
        inventoryScenarioMetadataValid(r, { itemKind: props.itemKind, itemId: props.itemId })
      )
    )
      throw new Error("完整库存场景技术目录与范围或分页不符");
    rows.value = data.items;
    total.value = data.total;
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
async function inspect(meta) {
  selected.value = null;
  showOriginal.value = false;
  closeAction();
  const t = ticket();
  loading.value = true;
  try {
    const row = (await getInventoryScenarioRecord(meta.scenario_id, { auditOnly: props.auditOnly }))
      .data;
    if (!current(t)) return;
    if (
      row?.scenario_id !== meta.scenario_id ||
      ["content_hash", "governance_hash", "revision", "status"].some((k) => row[k] !== meta[k]) ||
      !(await verifyInventoryScenario(row, {
        itemKind: props.itemKind,
        itemId: props.itemId,
        auditOnly: props.auditOnly,
      }))
    )
      throw new Error("完整库存场景、来源全集、原政策、匿名投影或治理版本不符");
    if (current(t)) selected.value = row;
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
function beginCreate() {
  if (!canCreate.value) return;
  closeCreate();
  creating.value = true;
  error.value = "";
}
function blank(value) {
  const r = value.request,
    days = [];
  for (let d = r.date_from; d <= r.date_to; ) {
    days.push({
      date: d,
      minimum_end_usable: { mode: "", amount: null },
      maximum_end_total: { mode: "", amount: null },
    });
    const next = new Date(d + "T00:00:00Z");
    next.setUTCDate(next.getUTCDate() + 1);
    d = next.toISOString().slice(0, 10);
  }
  return {
    ...r,
    unit_definition_id: null,
    expected_unit_content_hash: null,
    expected_unit_governance_hash: null,
    observation: null,
    future_quantity_scenario: null,
    candidates: [],
    member_reviews: [...value.unit_definitions, ...value.source_records].map((x) => ({
      source_record_id: x.source.source_record_id,
      source_kind: x.source.source_kind,
      expected_content_hash: x.source.content_hash,
      expected_governance_hash: x.source.governance_hash,
      use: "",
      basis_note: "",
    })),
    daily_constraints: days,
    shared_budget: { mode: "", amount: null },
    cost_unit: { currency_text: "", original_cost_unit_text: "", review: "", basis_note: "" },
    policy_review: "",
    policy_basis_note: "",
    assumptions: {
      opening_carry_forward: "",
      no_other_inventory_changes: "",
      frozen_quantities_unchanged: "",
      basis_note: "",
    },
    candidate_set_review: "",
    candidate_set_basis_note: "",
  };
}
async function capture() {
  if (!periodValid.value) return;
  preview.value = null;
  form.value = null;
  const body = structuredClone(captureBody.value),
    t = ticket();
  loading.value = true;
  try {
    const value = (await previewInventoryScenario(body)).data;
    if (!current(t) || !creating.value || canonical(body) !== canonical(captureBody.value)) return;
    if (!(await verifyInventoryScenarioPreview(value, body)))
      throw new Error("完整SKU库存、原单位、来源全集或当前摘要无法核对");
    if (!current(t) || !creating.value || canonical(body) !== canonical(captureBody.value)) return;
    preview.value = value;
    form.value = blank(value);
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
async function create() {
  if (!formValid.value) return;
  const body = {
      request: JSON.parse(canonical(form.value)),
      expected_collection_digest: preview.value.collection_digest,
    },
    t = ticket(),
    still = () => current(t) && creating.value && canonical(form.value) === canonical(body.request);
  loading.value = true;
  try {
    const row = (await createInventoryScenario(body)).data;
    if (!still()) return;
    if (
      row?.status !== "draft" ||
      !(await verifyInventoryScenario(row, {
        itemKind: props.itemKind,
        itemId: props.itemId,
        auditOnly: roles.value.includes("super_admin"),
      })) ||
      canonical(row.snapshot.request) !== canonical(body.request)
    )
      throw new Error("新草稿未绑定本次完整原件、候选集合和共同约束");
    if (!still()) return;
    closeCreate();
    selected.value = row;
    emit("scenario-changed", { inventory_scenario_id: row.scenario_id });
  } catch (e) {
    if (still()) failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
function beginAction(kind) {
  closeAction();
  action.value = kind;
}
async function govern() {
  if (!selected.value || !actionValid.value) return;
  const original = selected.value,
    kind = action.value,
    body = {
      expected_revision: original.revision,
      expected_content_hash: original.content_hash,
      basis_note: basis.value,
      ...(kind === "revoke" ? {} : { decision: kind }),
    },
    t = ticket(),
    still = () => current(t) && action.value === kind && basis.value === body.basis_note;
  loading.value = true;
  try {
    const row = (
      await (kind === "revoke" ? revokeInventoryScenario : reviewInventoryScenario)(
        original.scenario_id,
        body
      )
    ).data;
    if (!still()) return;
    if (
      row?.scenario_id !== original.scenario_id ||
      row.content_hash !== original.content_hash ||
      row.revision !== original.revision + 1 ||
      row.status !==
        (kind === "revoke" ? "revoked" : kind === "publish" ? "published" : "rejected") ||
      !(await verifyInventoryScenario(row, {
        itemKind: props.itemKind,
        itemId: props.itemId,
        auditOnly: roles.value.includes("super_admin"),
      }))
    )
      throw new Error("独立治理回执不对应本次原件或版本");
    if (!still()) return;
    const keys = [
        "status",
        "revision",
        "reviewed_by",
        "reviewed_at",
        "review_basis_note",
        "revoked_by",
        "revoked_at",
        "revoke_reason",
      ],
      before = Object.fromEntries(keys.map((k) => [k, original[k]])),
      expected =
        kind === "revoke"
          ? {
              ...before,
              status: "revoked",
              revision: row.revision,
              revoked_by: row.revoked_by,
              revoked_at: row.revoked_at,
              revoke_reason: body.basis_note,
            }
          : {
              status: row.status,
              revision: row.revision,
              reviewed_by: row.reviewed_by,
              reviewed_at: row.reviewed_at,
              review_basis_note: body.basis_note,
              revoked_by: null,
              revoked_at: null,
              revoke_reason: "",
            };
    if ((await digest(expected)) !== row.governance_hash)
      throw new Error("本次明确治理依据未绑定回执");
    if (!still()) return;
    closeAction();
    selected.value = row;
    emit("scenario-changed", { inventory_scenario_id: row.scenario_id });
  } catch (e) {
    if (still()) failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
function choose() {
  if (selectable.value) emit("select", { inventory_scenario_id: selected.value.scenario_id });
}
watch(
  () => canonical(period.value),
  () => {
    epoch++;
    loading.value = false;
    preview.value = null;
    form.value = null;
  },
  { flush: "sync" }
);
watch(
  [
    () => store.state.user.accessToken,
    () => store.state.user.username,
    () => canonical(roles.value),
    () => props.itemKind,
    () => props.itemId,
    () => props.active,
    () => props.auditOnly,
  ],
  () => {
    const prior = observed;
    observed = true;
    page.value = 1;
    clear();
    if (prior) emit("invalidate");
    load();
  },
  { immediate: true, flush: "sync" }
);
onActivated(() => {
  if (paused.value) {
    paused.value = false;
    load();
  }
});
onDeactivated(() => {
  paused.value = true;
  clear();
});
onBeforeUnmount(() => {
  alive = false;
  clear();
});
</script>
<style scoped>
section {
  line-height: 1.7;
  overflow-wrap: anywhere;
}
article {
  margin-top: 18px;
  border: 1px solid #ddd;
  padding: 14px;
}
h3 {
  font-size: 17px;
}
</style>
