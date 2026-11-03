<template>
  <section aria-label="受审物资完整日序列">
    <el-alert
      :closable="false"
      type="info"
      title="分别预测申请量、出库量和退回量，请先选择数据来源。"
    />
    <p v-if="error" role="alert">{{ error }}</p>
    <el-button :disabled="loading || !allowed" @click="load">重新读取受审序列目录</el-button
    ><el-button :disabled="!canCreate || loading" @click="beginCreate"
      >明确当前SKU的完整日序列</el-button
    >
    <p v-if="!canCreate"
      >新建需要业务入口明确实际SKU及医院库存范围；不按名称、药品规格或当前库存推导单位和历史数量。</p
    >
    <el-table :data="rows" v-loading="loading" row-key="series_id"
      ><el-table-column prop="series_id" label="完整序列标识" min-width="220" /><el-table-column
        label="实际SKU"
        ><template #default="{ row }"
          >{{ row.item_kind }} #{{ row.item_id }}</template
        ></el-table-column
      ><el-table-column prop="as_of" label="原资料截止UTC" min-width="210" /><el-table-column
        label="治理"
        ><template #default="{ row }"
          >{{ states[row.status] }} · v{{ row.revision }}</template
        ></el-table-column
      ><el-table-column label="操作" width="150"
        ><template #default="{ row }"
          ><el-button @click="inspect(row)">核对完整物资序列</el-button></template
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
    <article v-if="selected" aria-label="完整物资序列原件">
      <h3>{{ states[selected.status] }} · {{ selected.series_id }}</h3
      ><p
        >完整原件SHA {{ selected.content_hash }}；来源全集SHA {{ selected.collection_digest }}。</p
      >
      <p v-if="!selected.eligible"
        >当前不能用于新预测：{{ selected.exclusion_reasons.join("；") }}。</p
      >
      <p v-if="selected.snapshot === null"
        >当前完整原件、单位与匿名投影均已隐去；仅技术定位，不从摘要恢复原文。</p
      >
      <template v-else
        ><p
          >实际SKU {{ selected.item_kind }} #{{ selected.item_id }}；原单位
          {{ selected.local_resolution.original_unit_text }}。{{
            selected.snapshot.request.days.length
          }}
          完整日，全部成员
          {{ selected.snapshot.request.member_reviews.length }}
          件，三个明确有理数参数随本件审核。</p
        ><el-button @click="showOriginal = !showOriginal"
          >{{ showOriginal ? "收起" : "展开" }}完整院内物资序列</el-button
        ><el-input
          v-if="showOriginal"
          :model-value="JSON.stringify(selected, null, 2)"
          aria-label="完整院内物资序列"
          type="textarea"
          :rows="18"
          readonly
      /></template>
      <p
        ><el-button v-if="!governance" :disabled="!selectable" @click="choose"
          >选择此完整受审物资序列</el-button
        ><el-button v-if="governance && selected.can_review" @click="beginAction('publish')"
          >独立审核发布序列与参数</el-button
        ><el-button v-if="governance && selected.can_review" @click="beginAction('reject')"
          >审核拒绝物资序列</el-button
        ><el-button v-if="selected.can_revoke" @click="beginAction('revoke')"
          >按原版本撤销物资序列</el-button
        ></p
      >
    </article>
    <el-dialog
      :model-value="creating"
      title="完整物资日序列与明确参数"
      width="min(1180px,97vw)"
      @update:model-value="(v) => !v && closeCreate()"
    >
      <template v-if="creating"
        ><p
          >实际SKU {{ itemKind }} #{{
            itemId
          }}；医院库存范围。按所选业务时区的112至366个连续完整日捕获，截止UTC不能早于相关原件的登记或治理。</p
        ><el-form label-position="top"
          ><el-form-item v-for="f in periodFields" :key="f[0]" :label="f[1]"
            ><el-input v-model="period[f[0]]" :aria-label="f[1]" /></el-form-item></el-form
        ><el-button :disabled="!periodValid || loading" @click="capture"
          >读取完整候选、单位与逐日分组</el-button
        ><SupplySeriesFields
          v-if="preview && form"
          :key="preview.expected_capture_digest"
          v-model="form"
          :preview="preview"
      /></template>
      <template #footer
        ><el-button @click="closeCreate">关闭</el-button
        ><el-button :disabled="!formValid || loading" @click="create"
          >保存全部原件声明和参数草稿</el-button
        ></template
      >
    </el-dialog>
    <el-dialog
      :model-value="!!action"
      title="独立审核完整物资序列"
      width="min(760px,94vw)"
      @update:model-value="(v) => !v && closeAction()"
      ><p
        >原序列 {{ selected?.series_id }}，原版本
        {{ selected?.revision }}。技术审核不代替药师原件签署，不产生采购或库存动作。</p
      ><el-input
        v-model="basis"
        aria-label="本次完整物资序列治理依据"
        type="textarea"
        :rows="5"
      /><template #footer
        ><el-button @click="closeAction">关闭</el-button
        ><el-button :disabled="!actionValid || loading" @click="govern"
          >保存本次独立治理</el-button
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
  getSupplySeries,
  getSupplySeriesRecord,
  previewSupplySeries,
  createSupplySeries,
  reviewSupplySeries,
  revokeSupplySeries,
  verifySupplyPreview,
  verifySupplySeries,
  supplySeriesMetadataValid,
  supplySeriesRequestValid,
  supplySeriesBasis,
  supplySeriesRevokeBasis,
  supplySeriesTargets,
} from "@/api/ai/supplySeries";
import SupplySeriesFields from "./SupplySeriesFields.vue";
const props = defineProps({
    itemKind: { type: String, default: null },
    itemId: { type: Number, default: null },
    active: { type: Boolean, default: true },
    governance: { type: Boolean, default: false },
  }),
  emit = defineEmits(["select", "series-changed", "invalidate"]),
  store = useStore();
const states = {
    draft: "待独立审核草稿",
    published: "已审核发布",
    rejected: "审核拒绝",
    revoked: "已撤销",
  },
  periodFields = [
    ["timezone", "明确IANA业务时区"],
    ["date_from", "首个完整业务日"],
    ["date_to", "最后完整业务日"],
    ["as_of", "原资料可得截止UTC"],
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
let epoch = 0,
  alive = true,
  deactivated = false,
  observed = false;
const roles = computed(() => store.getters["user/permissions"] || []),
  allowed = computed(
    () =>
      props.active &&
      !!store.state.user.accessToken &&
      roles.value.some((r) => ["admin", "director", "pharmacist", "super_admin"].includes(r)) &&
      (!props.governance || roles.value.includes("super_admin"))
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
    () => canCreate.value && supplySeriesRequestValid("SeriesPeriodRequest", captureBody.value)
  ),
  formValid = computed(
    () =>
      creating.value &&
      preview.value &&
      form.value &&
      canCreate.value &&
      canonical(preview.value.collection.request) === canonical(captureBody.value) &&
      supplySeriesRequestValid(
        "SeriesCreate",
        { request: form.value, expected_capture_digest: preview.value.expected_capture_digest },
        preview.value
      )
  ),
  actionValid = computed(() =>
    action.value === "revoke"
      ? supplySeriesRevokeBasis(basis.value)
      : supplySeriesBasis(basis.value)
  ),
  selectable = computed(
    () =>
      !props.governance &&
      scopeValid.value &&
      allowed.value &&
      selected.value?.eligible &&
      selected.value.item_kind === props.itemKind &&
      selected.value.item_id === props.itemId &&
      selected.value.snapshot !== null
  );
function boundary() {
  return canonical([
    store.state.user.accessToken,
    roles.value,
    props.itemKind,
    props.itemId,
    props.active,
    props.governance,
  ]);
}
function ticket() {
  return { epoch: ++epoch, boundary: boundary() };
}
function current(t) {
  return alive && allowed.value && t.epoch === epoch && t.boundary === boundary();
}
function closeCreate() {
  epoch++;
  creating.value = false;
  preview.value = null;
  form.value = null;
  period.value = {};
  loading.value = false;
}
function closeAction() {
  action.value = null;
  basis.value = "";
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
  error.value = e?.message || "当前完整物资原件、范围或治理不可核对";
  emit("invalidate");
}
async function load() {
  clear();
  error.value = "";
  if (!allowed.value || (!props.governance && !scopeValid.value)) return;
  const t = ticket();
  loading.value = true;
  try {
    const data = (
      await getSupplySeries(
        {
          ...(scopeValid.value ? { item_kind: props.itemKind, item_id: props.itemId } : {}),
          page: page.value,
          page_size: 20,
        },
        { auditOnly: props.governance }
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
      !data.items.every((r) =>
        supplySeriesMetadataValid(r, { itemKind: props.itemKind, itemId: props.itemId })
      )
    )
      throw new Error("完整序列技术目录与当前范围或分页不一致");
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
    const row = (await getSupplySeriesRecord(meta.series_id, { auditOnly: props.governance })).data;
    if (!current(t)) return;
    if (
      row?.series_id !== meta.series_id ||
      row.content_hash !== meta.content_hash ||
      !(await verifySupplySeries(row, {
        itemKind: props.itemKind,
        itemId: props.itemId,
        auditOnly: props.governance,
      }))
    )
      throw new Error("完整物资序列、原参数、原件全集或匿名投影不符");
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
async function capture() {
  if (!periodValid.value) return;
  preview.value = null;
  form.value = null;
  const body = structuredClone(captureBody.value),
    t = ticket();
  loading.value = true;
  try {
    const value = (await previewSupplySeries(body)).data;
    if (!current(t) || !creating.value || canonical(body) !== canonical(captureBody.value)) return;
    if (!(await verifySupplyPreview(value, body)))
      throw new Error("完整来源捕获、日界、逐日候选或摘要不一致");
    if (!current(t) || !creating.value || canonical(body) !== canonical(captureBody.value)) return;
    preview.value = value;
    const groups = new Map(value.groups.map((g) => [g.date + ":" + g.target, g]));
    form.value = {
      ...body,
      parameters: Object.fromEntries(
        ["alpha_size", "alpha_interval", "beta_occurrence"].map((k) => [
          k,
          { numerator: "", denominator: "" },
        ])
      ),
      target_coverage: supplySeriesTargets.map((target) => ({
        target,
        same_scope_confirmed: "",
        same_definition_confirmed: "",
        same_method_confirmed: "",
        basis_note: "",
      })),
      member_reviews: [
        ...value.collection.unit_definitions,
        ...value.collection.source_records,
      ].map((r) => ({
        source_record_id: r.source.source_record_id,
        source_kind: r.source.source_kind,
        expected_content_hash: r.source.content_hash,
        expected_governance_hash: r.source.governance_hash,
        selection: "",
        basis_note: "",
      })),
      days: [...new Set(value.groups.map((g) => g.date))].map((date) => ({
        date,
        selections: supplySeriesTargets.map((target) => ({
          target,
          source_record_id: null,
          absent_reason: null,
          group_digest: groups.get(date + ":" + target).group_digest,
          basis_note: "",
        })),
      })),
    };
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
      expected_capture_digest: preview.value.expected_capture_digest,
    },
    t = ticket();
  loading.value = true;
  try {
    const row = (await createSupplySeries(body)).data;
    if (!current(t)) return;
    if (
      row?.status !== "draft" ||
      !(await verifySupplySeries(row, {
        itemKind: props.itemKind,
        itemId: props.itemId,
        auditOnly: roles.value.includes("super_admin"),
      })) ||
      canonical(row.snapshot.request) !== canonical(body.request)
    )
      throw new Error("新完整草稿没有绑定本次全部原件声明与参数");
    if (!current(t)) return;
    closeCreate();
    selected.value = row;
    emit("series-changed", {
      series_id: row.series_id,
      item_kind: row.item_kind,
      item_id: row.item_id,
    });
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
function beginAction(value) {
  closeAction();
  action.value = value;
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
    };
  if (!supplySeriesRequestValid(kind === "revoke" ? "SeriesRevoke" : "SeriesReview", body)) return;
  const t = ticket();
  loading.value = true;
  try {
    const row = (
      await (kind === "revoke" ? revokeSupplySeries : reviewSupplySeries)(original.series_id, body)
    ).data;
    if (!current(t)) return;
    if (
      row?.series_id !== original.series_id ||
      row.content_hash !== original.content_hash ||
      row.revision !== original.revision + 1 ||
      row.status !==
        (kind === "revoke" ? "revoked" : kind === "publish" ? "published" : "rejected") ||
      !(await verifySupplySeries(row, {
        itemKind: props.itemKind,
        itemId: props.itemId,
        auditOnly: roles.value.includes("super_admin"),
      }))
    )
      throw new Error("治理回执不对应本次完整原件或版本");
    if (!current(t)) return;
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
      throw new Error("本次治理依据未绑定保存回执");
    if (!current(t)) return;
    closeAction();
    selected.value = row;
    emit("series-changed", {
      series_id: row.series_id,
      item_kind: row.item_kind,
      item_id: row.item_id,
    });
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
function choose() {
  if (selectable.value) emit("select", { supply_series_id: selected.value.series_id });
}
watch(
  () => canonical(period.value),
  () => {
    epoch++;
    loading.value = false;
    preview.value = null;
    form.value = null;
    if (creating.value) emit("invalidate");
  },
  { flush: "sync" }
);
watch(
  [
    () => store.state.user.accessToken,
    () => canonical(roles.value),
    () => props.itemKind,
    () => props.itemId,
    () => props.active,
    () => props.governance,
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
  if (deactivated) {
    deactivated = false;
    load();
  }
});
onDeactivated(() => {
  deactivated = true;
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
