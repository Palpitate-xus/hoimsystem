<template>
  <section>
    <h3>{{ auditOnly ? "全院库存原件技术治理与冻结审计" : "实际单SKU库存原件" }}</h3>
    <p
      >实盘、技术采集、未来情景与采购候选分别留存。这里只登记、审核或撤销原件，不下单、不发药、不调整真实库存。</p
    >
    <el-alert
      v-if="!allowed"
      type="info"
      :closable="false"
      title="当前账号没有该资料的访问权限。"
    />
    <template v-else>
      <el-alert v-if="error" type="error" :closable="false" :title="error" />
      <div class="toolbar"
        ><el-select
          :model-value="localKind"
          aria-label="实际SKU类型"
          placeholder="明确选择实际品种类型"
          :disabled="!!itemKind"
          @update:model-value="changeKind"
          ><el-option value="pharmaceutical" label="实际药品" /><el-option
            value="consumable"
            label="实际耗材"
        /></el-select>
        <template v-if="localKind && !localId"
          ><el-input
            v-model="keyword"
            aria-label="实际SKU检索文字"
            placeholder="原目录名称或条码" /><el-button @click="search">查询实际SKU</el-button
          ><el-select
            :model-value="undefined"
            aria-label="实际SKU选择"
            placeholder="明确选择，不自动取第一项"
            @update:model-value="selectItem"
            ><el-option
              v-for="s in catalog"
              :key="s.item_id"
              :value="s.item_id"
              :label="s.name + ' · #' + s.item_id" /></el-select
          ><el-pagination
            v-if="catalogTotal > 20"
            v-model:current-page="catalogPage"
            :page-size="20"
            :total="catalogTotal"
            layout="prev,pager,next"
            @current-change="() => search(false)"
        /></template>
        <p v-if="localId"
          >实际{{ localKind === "pharmaceutical" ? "药品" : "耗材" }}：{{
            selectedName || "#" + localId
          }}
          · hospital_inventory
          <el-button v-if="!itemId" @click="selectItem(null)">重新选择SKU</el-button></p
        >
      </div>
      <div class="toolbar"
        ><el-select
          v-model="sourceKind"
          aria-label="库存原件类型"
          placeholder="明确选择原件类型"
          clearable
          ><el-option
            v-for="(label, key) in inventorySourceKinds"
            :key="key"
            :value="key"
            :label="label" /></el-select
        ><el-button :loading="loading" @click="reload">刷新库存原件目录</el-button
        ><el-button
          v-if="localId && options?.can_record"
          :disabled="!sourceKind || loading || saving"
          @click="openCreate"
          >登记本类待审核原件</el-button
        ><el-button v-if="localId" @click="unitDialog = true">管理实际原计数单位</el-button></div
      >
      <p v-if="!auditOnly && !localId">先明确选择一个实际SKU。未选择不自动代入目录第一项。</p>
      <p>目录只展示技术身份和治理元数据；点击详情才读取并核对完整原件。</p>
      <el-table
        v-loading="loading"
        :data="rows"
        row-key="source_record_id"
        empty-text="当前范围暂无原件"
        ><el-table-column prop="item_kind" label="实际SKU类型" /><el-table-column
          prop="item_id"
          label="实际SKU标识"
        /><el-table-column label="原件类型"
          ><template #default="{ row }">{{
            inventorySourceKinds[row.source_kind]
          }}</template></el-table-column
        ><el-table-column label="治理状态"
          ><template #default="{ row }">{{
            inventorySourceStates[row.status]
          }}</template></el-table-column
        ><el-table-column prop="date_from" label="未来起日" /><el-table-column
          prop="date_to"
          label="未来末日"
        /><el-table-column prop="recorded_at" label="服务器登记UTC6" width="245" /><el-table-column
          label="操作"
          ><template #default="{ row }"
            ><el-button @click="inspect(row)">核对库存原件</el-button></template
          ></el-table-column
        ></el-table
      >
      <el-pagination
        v-if="total > 20"
        v-model:current-page="page"
        :page-size="20"
        :total="total"
        layout="prev,pager,next,total"
        @current-change="() => loadList()"
      />
    </template>
    <el-dialog
      :model-value="creating"
      title="登记库存完整原始资料"
      width="min(1100px,96vw)"
      destroy-on-close
      @update:model-value="
        (value) => {
          if (!value) closeCreate();
        }
      "
    >
      <template v-if="creating && form">
        <InventorySourceEditor
          v-model="form"
          :kind="sourceKind"
          :units="units"
          :selected-unit="selectedUnit"
          :can-confirm-professional="options?.can_confirm_professional === true"
          :professional-signer-user-id="options?.professional_signer_user_id ?? null"
          @unit-change="chooseUnit"
        />
        <template v-if="sourceKind === 'inventory_observation'"
          ><el-button :loading="rawLoading" @click="readRaw">读取本实际SKU完整原库存胶囊</el-button
          ><p>分别显示资料登记时间和实际观察时间。</p>
          <template v-if="raw"
            ><p
              >实际技术采集UTC6：{{ raw.captured_at }}；原目录库存：{{
                raw.sku.projection.stock === null ? "null · 未知" : raw.sku.projection.stock
              }}；原批次数：{{ raw.batches.length }}；原台账条数：{{
                raw.ledger_entries.length
              }}；原未终止采购条目：{{ raw.open_purchase_items.length }}</p
            ><el-table :data="raw.batches.slice((rawPage - 1) * 20, rawPage * 20)"
              ><el-table-column prop="record_id" label="实际原批次标识" /><el-table-column
                prop="projection.stock"
                label="原批次数量"
              /><el-table-column prop="projection.status" label="原批次状态" /><el-table-column
                label="原效期"
                ><template #default="{ row }">{{
                  row.projection.expiry_date ?? "null · 未知"
                }}</template></el-table-column
              ></el-table
            ><el-pagination
              v-if="raw.batches.length > 20"
              v-model:current-page="rawPage"
              :page-size="20"
              :total="raw.batches.length"
              layout="prev,pager,next,total"
            /><el-button @click="bindRaw">明确绑定我已审阅的完整原库存摘要</el-button
            ><el-button @click="showRaw = !showRaw">{{
              showRaw ? "收起安全原库存胶囊" : "展开安全原库存胶囊"
            }}</el-button
            ><pre v-if="showRaw" aria-label="完整安全原库存胶囊">{{
              JSON.stringify(raw, null, 2)
            }}</pre>
          </template>
          <p
            >本条已审阅库存摘要：{{
              form.expected_legacy_digest ?? "未绑定"
            }}。确认原库存对账前须明确绑定；单纯勾选不会代替实际核对。</p
          ><el-button @click="form = { ...form, expected_legacy_digest: null }"
            >明确不绑定已审阅原库存摘要</el-button
          >
        </template>
        <el-alert v-if="createError" type="error" :closable="false" :title="createError" />
      </template>
      <template #footer
        ><el-button @click="closeCreate">关闭库存登记</el-button
        ><el-button
          type="primary"
          :disabled="!validForm || unitLoading || rawLoading"
          :loading="saving"
          @click="save"
          >保存库存待审核原件</el-button
        ></template
      >
    </el-dialog>
    <el-dialog
      :model-value="!!detail"
      title="库存完整原件核对与治理"
      width="min(1100px,96vw)"
      destroy-on-close
      @update:model-value="
        (value) => {
          if (!value) closeDetail();
        }
      "
      ><template v-if="detail">
        <p
          >{{ inventorySourceKinds[detail.source_kind] }} ·
          {{ inventorySourceStates[detail.status] }} · {{ detail.source_record_id }}</p
        ><p
          >实际SKU：{{ detail.item_kind }} #{{ detail.item_id }}；服务器登记UTC6：{{
            detail.recorded_at
          }}；审核UTC6：{{ detail.reviewed_at ?? "尚未审核" }}</p
        ><p
          >原专业状态：{{ detail.professional_status }}；实际原签署账户：{{
            detail.signer_user_id ?? "未知"
          }}。这里不声明执照认证或运营验证。</p
        >
        <el-alert
          v-if="!detail.eligible"
          type="info"
          :closable="false"
          :title="
            detail.payload === null
              ? '失效或终止原件的普通读取已隐去正文；仅保留技术元数据。'
              : '当前资料用于草稿审核和历史审计。'
          "
        />
        <template v-if="detail.payload"
          ><p v-if="detail.source_kind === 'inventory_observation'"
            >原方法：{{ detail.payload.method }}；原独立实盘观察UTC6：{{
              detail.payload.observed_at ?? "null · 技术采集没有独立实盘时刻"
            }}；原总量：{{ amount(detail.payload.declared_total_quantity) }}；原覆盖：{{
              detail.payload.coverage
            }}</p
          ><el-table v-if="detail.payload.days" :data="detail.payload.days"
            ><el-table-column prop="date" label="原未来业务日" /><el-table-column
              label="原情景物理出库量"
              ><template #default="{ row }">{{
                amount(row.required_quantity)
              }}</template></el-table-column
            ><el-table-column
              prop="day_start_at"
              label="原日开始UTC6"
              width="245" /><el-table-column
              prop="day_end_at"
              label="原日结束UTC6"
              width="245" /></el-table
          ><p v-if="detail.payload.orders"
            >本完整候选共 {{ detail.payload.orders.length }} 份不可拆分采购单；原候选固定费用
            {{ amount(detail.payload.plan_fixed_fee) }}；原币种
            {{ detail.payload.plan_fixed_fee.currency_text ?? "未知" }}；原计价单位
            {{ detail.payload.plan_fixed_fee.original_cost_unit_text ?? "未知" }}。未知不补零。</p
          ></template
        >
        <p>完整原件SHA：{{ detail.content_hash }}</p
        ><p>当前治理SHA：{{ detail.governance_hash }}</p
        ><el-button v-if="detail.payload" @click="showOriginal = !showOriginal">{{
          showOriginal ? "收起院内完整库存原件" : "展开院内完整库存原件"
        }}</el-button
        ><pre v-if="detail.payload && showOriginal" aria-label="院内完整库存原件">{{
          JSON.stringify(detail, null, 2)
        }}</pre>
        <template v-if="detail.can_review || detail.can_revoke"
          ><el-form-item label="本次库存原件审核或撤销依据"
            ><el-input
              v-model="basis"
              type="textarea"
              aria-label="本次库存原件审核或撤销依据"
              placeholder="至少20个非空白字符；撤销最多1000个Unicode字符/4000 UTF8字节" /></el-form-item
          ><el-button
            v-if="detail.can_review"
            :disabled="!inventorySourceBasis(basis) || saving"
            @click="govern('publish')"
            >审核发布库存原件</el-button
          ><el-button
            v-if="detail.can_review"
            :disabled="!inventorySourceBasis(basis) || saving"
            @click="govern('reject')"
            >审核拒绝库存原件</el-button
          ><el-button
            v-if="detail.can_revoke"
            type="danger"
            :disabled="!inventoryRevokeBasis(basis) || saving"
            @click="govern('revoke')"
            >撤销本条库存原件</el-button
          ></template
        >
      </template></el-dialog
    >
    <el-dialog
      :model-value="unitDialog"
      title="实际SKU的原计数单位治理"
      width="min(1100px,96vw)"
      destroy-on-close
      @update:model-value="(value) => (unitDialog = value)"
      ><SupplySourcesPanel
        v-if="unitDialog && localId"
        :item-kind="localKind"
        :item-id="localId"
        :active="active && unitDialog"
        :governance="auditOnly"
        @source-changed="unitChanged"
        @invalidate="unitUnavailable"
    /></el-dialog>
  </section>
</template>
<script setup>
import {
  computed,
  defineAsyncComponent,
  onActivated,
  onDeactivated,
  onUnmounted,
  ref,
  watch,
} from "vue";
import { useStore } from "vuex";
import InventorySourceEditor from "./InventorySourceEditor.vue";
import { supportCanonical } from "@/api/inpatientSupport";
import {
  getSupplySources,
  getSupplySource,
  supplySourceMetadataValid,
  verifySupplySourceWrapper,
} from "@/api/ai/supplySources";
import {
  inventorySourceKinds,
  inventorySourceStates,
  inventorySourceBasis,
  inventoryRevokeBasis,
  inventorySourcePositive,
  inventorySourceOptionsValid,
  inventorySourceMetadataValid,
  inventorySourceRequestValid,
  inventorySourceSchema,
  getInventorySourceOptions,
  getInventorySources,
  getInventorySource,
  getAdminInventorySources,
  getAdminInventorySource,
  createInventorySource,
  reviewInventorySource,
  revokeInventorySource,
  captureInventoryLegacy,
  verifyInventoryLegacyCapture,
  verifyInventorySourceWrapper,
  verifyInventorySourceTransition,
} from "@/api/ai/inventorySources";
const SupplySourcesPanel = defineAsyncComponent(() => import("./SupplySourcesPanel.vue"));
const props = defineProps({
    itemKind: { type: String, default: null },
    itemId: { type: Number, default: null },
    active: { type: Boolean, default: true },
    auditOnly: { type: Boolean, default: false },
  }),
  emit = defineEmits(["source-changed", "invalidate", "scope-change"]),
  store = useStore();
const localKind = ref(props.itemKind),
  localId = ref(props.itemId),
  sourceKind = ref(null),
  keyword = ref(""),
  catalog = ref([]),
  catalogPage = ref(1),
  catalogTotal = ref(0),
  selectedName = ref(""),
  rows = ref([]),
  page = ref(1),
  total = ref(0),
  options = ref(null),
  loading = ref(false),
  saving = ref(false),
  error = ref(""),
  creating = ref(false),
  form = ref(null),
  createError = ref(""),
  units = ref([]),
  selectedUnit = ref(null),
  unitLoading = ref(false),
  raw = ref(null),
  rawPage = ref(1),
  rawLoading = ref(false),
  showRaw = ref(false),
  detail = ref(null),
  showOriginal = ref(false),
  basis = ref(""),
  unitDialog = ref(false);
const roles = computed(() => store.state.user?.permissions || []),
  allowed = computed(
    () =>
      !!store.state.user?.accessToken &&
      (props.auditOnly
        ? roles.value.includes("super_admin")
        : roles.value.some((r) => ["admin", "director", "pharmacist", "super_admin"].includes(r)))
  ),
  session = computed(() =>
    JSON.stringify([store.state.user?.accessToken, store.state.user?.username, roles.value])
  ),
  scope = computed(() =>
    JSON.stringify([
      session.value,
      props.active,
      props.auditOnly,
      localKind.value,
      localId.value,
      sourceKind.value,
    ])
  );
let listVersion = 0,
  epoch = 0,
  detailVersion = 0,
  formVersion = 0,
  rawVersion = 0,
  catalogVersion = 0,
  live = true,
  destroyed = false,
  initialized = false;
const current = (t) => t === epoch && live && !destroyed && props.active && allowed.value,
  clone = (v) => JSON.parse(JSON.stringify(v)),
  amount = (q) => (q?.value === null ? "null · " + q.absent_reason : (q?.value ?? "未填写"));
function closeCreate() {
  formVersion++;
  rawVersion++;
  creating.value = false;
  form.value = null;
  raw.value = null;
  rawPage.value = 1;
  showRaw.value = false;
  rawLoading.value = false;
  saving.value = false;
  createError.value = "";
  units.value = [];
  selectedUnit.value = null;
}
function closeDetail() {
  detailVersion++;
  detail.value = null;
  showOriginal.value = false;
  basis.value = "";
  saving.value = false;
}
function clear(notify = true) {
  epoch++;
  listVersion++;
  catalogVersion++;
  loading.value = saving.value = unitLoading.value = false;
  closeCreate();
  closeDetail();
  unitDialog.value = false;
  rows.value = [];
  total.value = 0;
  catalog.value = [];
  catalogTotal.value = 0;
  options.value = null;
  error.value = "";
  if (notify) emit("invalidate");
}
function unavailable(message) {
  clear();
  error.value = message;
}
function params() {
  return { item_kind: localKind.value, item_id: localId.value };
}
async function optionsFor(t = epoch) {
  const requested = localId.value ? { ...params(), page: 1, page_size: 20 } : {};
  const data = (await getInventorySourceOptions(requested)).data;
  if (!current(t)) return null;
  if (!inventorySourceOptionsValid(data, requested) || (localId.value && data.items.length !== 1))
    throw new Error("当前实际SKU目录、能力或分页无法核对");
  if (!current(t)) return null;
  options.value = clone(data);
  if (localId.value) selectedName.value = data.items[0].name;
  return data;
}
async function boot() {
  const t = epoch;
  try {
    await optionsFor(t);
    if (current(t)) await loadList(t);
  } catch (e) {
    if (current(t)) unavailable(e.message || "当前库存原件范围已不可用");
  }
}
async function search(reset = true) {
  if (!localKind.value || localId.value) return;
  if (reset) catalogPage.value = 1;
  const t = epoch,
    v = ++catalogVersion,
    requested = {
      item_kind: localKind.value,
      keyword: keyword.value,
      page: catalogPage.value,
      page_size: 20,
    };
  try {
    const data = (await getInventorySourceOptions(requested)).data;
    if (!current(t) || v !== catalogVersion) return;
    if (!inventorySourceOptionsValid(data, requested)) throw new Error("真实SKU检索分页无法核对");
    catalog.value = clone(data.items);
    catalogTotal.value = data.total;
  } catch (e) {
    if (current(t) && v === catalogVersion) unavailable(e.message || "实际SKU检索失效");
  }
}
function changeKind(kind) {
  localId.value = null;
  selectedName.value = "";
  localKind.value = kind;
  emit("scope-change", { item_kind: kind, item_id: null });
}
function selectItem(id) {
  if (id !== null && !catalog.value.some((x) => x.item_id === id)) return;
  localId.value = id;
  selectedName.value = catalog.value.find((x) => x.item_id === id)?.name || "";
  emit("scope-change", { item_kind: localKind.value, item_id: id });
}
async function loadList(t = epoch) {
  if (!current(t)) return;
  if (!props.auditOnly && (!localId.value || !sourceKind.value)) {
    rows.value = [];
    total.value = 0;
    return;
  }
  const l = ++listVersion;
  loading.value = true;
  try {
    const requested = {
      ...(localKind.value ? { item_kind: localKind.value } : {}),
      ...(localId.value ? { item_id: localId.value } : {}),
      ...(sourceKind.value ? { source_kind: sourceKind.value } : {}),
      page: page.value,
      page_size: 20,
    };
    const data = (
      await (props.auditOnly
        ? getAdminInventorySources(requested)
        : getInventorySources(sourceKind.value, requested))
    ).data;
    if (!current(t) || l !== listVersion) return;
    if (
      !data ||
      !Array.isArray(data.items) ||
      !Number.isSafeInteger(data.total) ||
      data.total < 0 ||
      data.page !== page.value ||
      data.page_size !== 20 ||
      data.items.length > 20 ||
      data.items.length > data.total ||
      data.detail_required !== true ||
      !data.items.every(
        (v) =>
          inventorySourceMetadataValid(v, {
            kind: sourceKind.value,
            itemKind: localKind.value,
            itemId: localId.value,
          }) &&
          !["payload", "parent_binding", "review_basis_note", "revoke_reason", "eligible"].some(
            (k) => Object.hasOwn(v, k)
          )
      )
    )
      throw new Error("原件技术目录、范围或完整分页无法核对");
    rows.value = clone(data.items);
    total.value = data.total;
  } catch (e) {
    if (current(t) && l === listVersion) unavailable(e.message || "原件目录已失效");
  } finally {
    if (current(t) && l === listVersion) loading.value = false;
  }
}
function reload() {
  clear();
  page.value = 1;
  if (current(epoch)) boot();
}
async function inspect(meta) {
  const t = epoch,
    v = ++detailVersion;
  closeCreate();
  detail.value = null;
  showOriginal.value = false;
  basis.value = "";
  try {
    const row = (
      await (props.auditOnly
        ? getAdminInventorySource(meta.source_record_id)
        : getInventorySource(meta.source_kind, meta.source_record_id, { audit_only: false }))
    ).data;
    if (!current(t) || v !== detailVersion) return;
    if (
      !(await verifyInventorySourceWrapper(row, {
        auditOnly: props.auditOnly,
        itemKind: meta.item_kind,
        itemId: meta.item_id,
      })) ||
      [
        "source_record_id",
        "source_kind",
        "content_hash",
        "governance_hash",
        "status",
        "revision",
      ].some((k) => row[k] !== meta[k])
    )
      throw new Error("完整原件与所选技术身份或当前治理已变化，请刷新");
    if (!current(t) || v !== detailVersion) return;
    detail.value = clone(row);
  } catch (e) {
    if (current(t) && v === detailVersion) unavailable(e.message || "当前完整原件不可读取");
  }
}
function seedPayload() {
  const schema = inventorySourceSchema("SourceCreate"),
    resolve = (v) => (v?.$ref ? schema.$defs[v.$ref.split("/").at(-1)] : v),
    model = schema.properties.payload.oneOf
      .map(resolve)
      .find((v) => v.properties.kind.const === sourceKind.value);
  return Object.fromEntries(
    Object.entries(model.properties)
      .filter(([, v]) => typeof resolve(v)?.const === "string")
      .map(([key, value]) => [key, resolve(value).const])
  );
}
async function openCreate() {
  if (!localId.value || !sourceKind.value || !options.value?.can_record) return;
  closeDetail();
  closeCreate();
  creating.value = true;
  form.value = {
    ...params(),
    scope: "hospital_inventory",
    unit_definition_id: undefined,
    expected_unit_content_hash: undefined,
    expected_unit_governance_hash: undefined,
    expected_legacy_digest: null,
    payload: seedPayload(),
  };
  const t = epoch,
    v = formVersion;
  unitLoading.value = true;
  try {
    const collected = [];
    let totalUnits = null;
    for (let p = 1; ; p++) {
      const requested = { ...params(), page: p, page_size: 100 },
        data = (await getSupplySources("unit", requested)).data;
      if (!current(t) || v !== formVersion || !creating.value) return;
      if (
        !data ||
        !Array.isArray(data.items) ||
        data.page !== p ||
        data.page_size !== 100 ||
        !Number.isSafeInteger(data.total) ||
        data.total < 0 ||
        data.total > 4096 ||
        (totalUnits !== null && data.total !== totalUnits) ||
        data.items.length > 100 ||
        !data.items.every((x) =>
          supplySourceMetadataValid(x, {
            kind: "unit",
            itemKind: localKind.value,
            itemId: localId.value,
          })
        )
      )
        throw new Error("原计数单位完整目录无法核对");
      totalUnits = data.total;
      collected.push(...data.items);
      if (collected.length >= data.total) break;
      if (!data.items.length) throw new Error("单位目录被截断");
    }
    if (
      new Set(collected.map((x) => x.source_record_id)).size !== collected.length ||
      collected.length !== totalUnits
    )
      throw new Error("单位目录重复或缺项");
    const values = [];
    for (const meta of collected.filter((x) => x.status === "published" && x.eligible)) {
      const row = (await getSupplySource("unit", meta.source_record_id, { audit_only: false }))
        .data;
      if (!current(t) || v !== formVersion || !creating.value) return;
      if (
        !(await verifySupplySourceWrapper(row, {
          kind: "unit",
          itemKind: localKind.value,
          itemId: localId.value,
        })) ||
        !row.eligible ||
        row.content_hash !== meta.content_hash ||
        row.governance_hash !== meta.governance_hash
      )
        throw new Error("所列单位完整原件已变化");
      if (!current(t) || v !== formVersion || !creating.value) return;
      values.push(row);
    }
    units.value = clone(values);
  } catch (e) {
    if (current(t) && v === formVersion) unavailable(e.message || "原单位读取已不可用");
  } finally {
    if (current(t) && v === formVersion) unitLoading.value = false;
  }
}
function chooseUnit(key) {
  const u = units.value.find((v) => v.source_record_id === key);
  if (key !== "__none__" && !u) return;
  selectedUnit.value = u || null;
  form.value = {
    ...form.value,
    unit_definition_id: u?.source_record_id ?? null,
    expected_unit_content_hash: u?.content_hash ?? null,
    expected_unit_governance_hash: u?.governance_hash ?? null,
  };
}
const validForm = computed(
  () => creating.value && form.value && inventorySourceRequestValid("SourceCreate", form.value)
);
async function readRaw() {
  if (!creating.value || sourceKind.value !== "inventory_observation") return;
  const t = epoch,
    v = ++rawVersion,
    f = formVersion;
  rawLoading.value = true;
  try {
    const value = (await captureInventoryLegacy({ ...params(), scope: "hospital_inventory" })).data;
    if (!current(t) || v !== rawVersion || f !== formVersion || !creating.value) return;
    if (
      !(await verifyInventoryLegacyCapture(value)) ||
      value.item_kind !== localKind.value ||
      value.item_id !== localId.value
    )
      throw new Error("原库存完整胶囊无法核对");
    if (!current(t) || v !== rawVersion || f !== formVersion || !creating.value) return;
    raw.value = clone(value);
    rawPage.value = 1;
    showRaw.value = false;
  } catch (e) {
    if (current(t) && v === rawVersion && f === formVersion)
      unavailable(e.message || "当前原库存读取失效");
  } finally {
    if (current(t) && v === rawVersion && f === formVersion) rawLoading.value = false;
  }
}
function bindRaw() {
  if (raw.value && creating.value)
    form.value = { ...form.value, expected_legacy_digest: raw.value.collection_digest };
}
async function save() {
  if (!validForm.value || saving.value) return;
  const t = epoch,
    v = formVersion,
    body = clone(form.value),
    submitted = supportCanonical(body);
  saving.value = true;
  try {
    const row = (await createInventorySource(sourceKind.value, body)).data;
    if (!current(t) || v !== formVersion || !creating.value) return;
    if (
      !(await verifyInventorySourceWrapper(row, {
        auditOnly: roles.value.includes("super_admin"),
        itemKind: localKind.value,
        itemId: localId.value,
      })) ||
      row.status !== "draft" ||
      row.source_kind !== body.payload.kind ||
      !same(row.payload, body.payload) ||
      row.unit_definition_id !== body.unit_definition_id ||
      (body.expected_legacy_digest !== null &&
        row.parent_binding.legacy_snapshot?.collection_digest !== body.expected_legacy_digest)
    )
      throw new Error("保存回执未绑定本次完整原文、实际SKU、单位或已审阅库存摘要");
    if (
      !current(t) ||
      v !== formVersion ||
      !creating.value ||
      supportCanonical(form.value) !== submitted
    )
      return;
    closeCreate();
    detail.value = clone(row);
    basis.value = "";
    showOriginal.value = false;
    emit("source-changed", row);
    await loadList(t);
  } catch (e) {
    if (current(t) && v === formVersion) unavailable(e.message || "本次保存未获得可核对回执");
  } finally {
    if (current(t) && v === formVersion) saving.value = false;
  }
}
const same = (a, b) => supportCanonical(a) === supportCanonical(b);
async function govern(action) {
  const before = detail.value;
  if (
    !before ||
    saving.value ||
    !(action === "revoke" ? inventoryRevokeBasis(basis.value) : inventorySourceBasis(basis.value))
  )
    return;
  const t = epoch,
    v = detailVersion,
    body = {
      expected_revision: before.revision,
      expected_content_hash: before.content_hash,
      basis_note: basis.value,
    };
  if (action !== "revoke") body.decision = action;
  saving.value = true;
  try {
    const row = (
      await (action === "revoke"
        ? revokeInventorySource(before.source_kind, before.source_record_id, body)
        : reviewInventorySource(before.source_kind, before.source_record_id, body))
    ).data;
    if (!current(t) || v !== detailVersion) return;
    if (
      !(await verifyInventorySourceTransition(row, before, action, body)) ||
      row.audit_only !== roles.value.includes("super_admin")
    )
      throw new Error("当前治理回执未绑定原件、CAS或本次明确依据");
    if (!current(t) || v !== detailVersion) return;
    detail.value = clone(row);
    basis.value = "";
    showOriginal.value = false;
    emit("source-changed", row);
    await loadList(t);
  } catch (e) {
    if (current(t) && v === detailVersion) unavailable(e.message || "当前原件无法治理");
  } finally {
    if (current(t) && v === detailVersion) saving.value = false;
  }
}
function unitChanged(value) {
  clear();
  emit("source-changed", value);
  if (current(epoch)) boot();
}
function unitUnavailable() {
  if (unitDialog.value) unavailable("当前单位来源或权限已变化，请重新读取");
}
watch(
  () => [props.itemKind, props.itemId],
  ([kind, id]) => {
    localKind.value = kind;
    localId.value = id;
  },
  { flush: "sync" }
);
watch(
  scope,
  () => {
    clear(initialized);
    initialized = true;
    page.value = catalogPage.value = 1;
    if (
      (localKind.value !== null && !["pharmaceutical", "consumable"].includes(localKind.value)) ||
      (localId.value !== null && (!localKind.value || !inventorySourcePositive(localId.value)))
    ) {
      error.value = "父级实际SKU边界无效，已清除旧资料";
      return;
    }
    if (current(epoch)) boot();
  },
  { immediate: true, flush: "sync" }
);
onDeactivated(() => {
  live = false;
  clear();
});
onActivated(() => {
  if (!live) {
    live = true;
    clear(false);
    if (current(epoch)) boot();
  }
});
onUnmounted(() => {
  destroyed = true;
  live = false;
  clear(false);
});
</script>
<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 12px 0;
}
.toolbar .el-select {
  min-width: 240px;
}
.toolbar .el-input {
  max-width: 280px;
}
p {
  line-height: 1.6;
  overflow-wrap: anywhere;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 420px;
  overflow: auto;
  background: #f5f7fa;
  padding: 12px;
}
</style>
