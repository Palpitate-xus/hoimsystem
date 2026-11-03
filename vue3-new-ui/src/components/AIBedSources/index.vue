<template>
  <section aria-label="病区床位受控原来源">
    <p v-if="!allowed">当前身份不能读取此病区床位来源范围。</p>
    <template v-else>
      <p
        >{{
          governance ? "超级管理员全院冻结审计与来源审核" : "当前授权原科室、原病区来源登记与核对"
        }}。此处只登记和治理原件，不调用预测服务，不修改床位、住院、预约或实时名额。</p
      >

      <el-form
        inline
        @submit.prevent="
          page = 1;
          load();
        "
      >
        <el-form-item label="床位原来源科室"
          ><el-select
            v-model="department"
            aria-label="床位原来源科室"
            clearable
            filterable
            :disabled="!!departmentId || saving"
            placeholder="明确原科室；全院审计可不限定"
            ><el-option
              v-for="row in departments"
              :key="row.department_id"
              :value="row.department_id"
              :label="`${row.name || '原科室'} · #${row.department_id}`" /></el-select
        ></el-form-item>
        <el-form-item label="床位原来源病区"
          ><el-select
            v-model="ward"
            aria-label="床位原来源病区"
            clearable
            filterable
            :disabled="!!wardId || !department || saving"
            placeholder="明确实际原病区，不默认首项"
            ><el-option
              v-for="row in options?.wards || []"
              :key="row.ward_id"
              :value="row.ward_id"
              :label="`${row.name || '原病区'} · #${row.ward_id}`" /></el-select
        ></el-form-item>
        <el-form-item label="床位原来源类型"
          ><el-select v-model="kind" aria-label="床位原来源类型" :disabled="saving"
            ><el-option
              v-for="(spec, key) in bedSourceKinds"
              :key="key"
              :value="key"
              :label="spec.label" /></el-select
        ></el-form-item>
        <el-form-item label="床位来源状态过滤"
          ><el-select v-model="status" aria-label="床位来源状态过滤" clearable
            ><el-option
              v-for="(label, key) in bedSourceStates"
              :key="key"
              :value="key"
              :label="label" /></el-select
        ></el-form-item>
        <el-button native-type="submit" :loading="loading">查询床位原来源</el-button>
      </el-form>
      <p v-if="error" role="alert">{{ error }}</p
      ><p v-if="notice">{{ notice }}</p>
      <p v-if="!governance && (!department || !ward)"
        >请明确原科室和实际原病区后读取或登记，不以今日病床状态推算历史。</p
      >
      <template v-if="canRecord"
        ><el-button :disabled="saving" @click="draftOpen = !draftOpen">登记床位原来源草稿</el-button
        ><el-card v-if="draftOpen" shadow="never"
          ><p
            >原科室 #{{ department }}；原病区 #{{
              ward
            }}。原系统登记UTC由服务器生成，更正须登记新件。</p
          ><p v-if="noticeText(options.scope_note)">{{ noticeText(options.scope_note) }}</p
          ><source-form
            :key="editorKey"
            ref="editor"
            :kind="kind"
            :disabled="saving"
            @validity="draftValid = $event"
          /><el-button
            type="primary"
            :loading="saving"
            :disabled="!draftValid || saving"
            @click="save"
            >仅保存床位原来源草稿</el-button
          ></el-card
        ></template
      >
      <el-table :data="items" v-loading="loading" aria-label="床位原来源元数据目录"
        ><el-table-column label="原标识与范围" min-width="280"
          ><template #default="{ row }"
            >{{ row.source_record_id }}<br />原科室 #{{ row.department_id }} · 原病区 #{{
              row.ward_id
            }}</template
          ></el-table-column
        ><el-table-column
          prop="recorded_at"
          label="原系统登记UTC"
          min-width="230"
        /><el-table-column label="治理与当前性" min-width="220"
          ><template #default="{ row }"
            >{{ bedSourceStates[row.status] }} v{{ row.revision }}；{{
              row.eligible ? "原来源治理当前可纳入" : "当前尚不可纳入新根件"
            }}<br /><el-button @click="inspect(row)">核对床位原来源</el-button></template
          ></el-table-column
        ></el-table
      >
      <p>共 {{ total }} 件，选择记录查看完整资料。</p
      ><el-pagination
        v-if="total > 20"
        v-model:current-page="page"
        :total="total"
        :page-size="20"
        layout="prev,pager,next"
        @current-change="load"
      />
    </template>
    <el-dialog
      v-model="detailOpen"
      title="病区床位原来源冻结核对"
      width="min(1100px,97vw)"
      @closed="!detailOpen && clearDetail()"
    >
      <p v-if="detailError" role="alert">{{ detailError }}</p>
      <template v-if="allowed && detail">
        <p class="hash"
          >原件 {{ detail.source_id }}<br />原科室 #{{ detail.department_id }} · 原病区 #{{
            detail.ward_id
          }}<br />原登记UTC {{ detail.recorded_at }} · 原作者 #{{ detail.created_by }}<br />完整原文
          {{ detail.content_hash }}<br />当前治理 {{ detail.governance_hash }} ·
          {{ bedSourceStates[detail.status] }} v{{ detail.revision }}</p
        >
        <p
          >原病区与科室归属 {{ detail.parent_current ? "当前一致" : "已失效" }}；{{
            detail.eligible ? "原来源治理当前可纳入，仍非覆盖或容量结论" : "不可用于新根件"
          }}。{{ detail.exclusion_reasons.map(reasonLabel).join("；") }}</p
        >
        <template v-if="detail.payload"
          ><p v-if="detail.audit_only && !detail.eligible"
            >以下为超级管理员独立冻结审计，不能恢复失效原件供新预测使用。</p
          ><dl
            ><template v-for="[label, value] in originalRows(detail)" :key="label"
              ><dt>{{ label }}</dt
              ><dd>{{ value }}</dd></template
            ></dl
          ><details
            ><summary>院内核对完整原量、原时刻与自由依据</summary
            ><p>完整原文、原病区身份、外部登记键和自由依据只院内保留，不发送预测服务。</p
            ><pre>{{
              JSON.stringify(
                { payload: detail.payload, parent_binding: detail.parent_binding },
                null,
                2
              )
            }}</pre>
          </details></template
        ><p v-else>原正文、原范围绑定及审核撤销备注当前已隐藏，只保留治理元数据。</p>
        <p v-if="detail.reviewed_at"
          >原审核UTC {{ detail.reviewed_at }} · 审核人 #{{ detail.reviewed_by }}<br />{{
            detail.review_basis_note
          }}</p
        ><p v-if="detail.revoked_at"
          >原撤销UTC {{ detail.revoked_at }} · 撤销人 #{{ detail.revoked_by }}<br />{{
            detail.revoke_reason
          }}</p
        >
        <template v-if="canReview"
          ><el-input
            v-model="reviewBasis"
            aria-label="床位原来源审核依据"
            type="textarea"
            :rows="3"
            placeholder="至少20个非空白字符且不超过4000 UTF8字节；明确原件、原范围及适用性，不默认通过"
          /><el-button
            :loading="acting"
            :disabled="acting || !bedReviewBasisValid(reviewBasis)"
            @click="act('publish')"
            >审核并发布此床位原来源</el-button
          ><el-button
            :loading="acting"
            :disabled="acting || !bedReviewBasisValid(reviewBasis)"
            @click="act('reject')"
            >审核并拒绝此床位原来源</el-button
          ></template
        >
        <template v-if="detail.can_revoke === true"
          ><el-input
            v-model="reason"
            aria-label="床位原来源撤销依据"
            type="textarea"
            :rows="2"
          /><el-button
            type="danger"
            :loading="acting"
            :disabled="acting || !revokeValid"
            @click="act('revoke')"
            >撤销此床位原来源</el-button
          ></template
        >
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { noticeText, noticeList } from "@/utils/noticeText.cjs";
import {
  computed,
  defineAsyncComponent,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  ref,
  watch,
} from "vue";
import { useStore } from "vuex";
import {
  bedMetadataValid,
  bedPayloadValid,
  bedPositive,
  bedReviewBasisValid,
  bedSchemaMatches,
  bedSourceKinds,
  bedSourceStates,
  createBedSource,
  getAdminBedSource,
  getAdminBedSources,
  getBedSource,
  getBedSourceOptions,
  getBedSources,
  reviewBedSource,
  revokeBedSource,
  verifyBedSource,
  verifyBedTransition,
} from "@/api/bedSources";
import { supportCanonical } from "@/api/inpatientSupport";
const SourceForm = defineAsyncComponent(() => import("./SourceForm.vue"));
const props = defineProps({
    departmentId: { type: Number, default: null },
    wardId: { type: Number, default: null },
    governance: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  }),
  emit = defineEmits(["source-changed"]),
  store = useStore();
const roles = computed(() => store.getters["user/permissions"] || []),
  allowed = computed(
    () =>
      props.active &&
      !!store.state.user.accessToken &&
      (props.governance
        ? roles.value.includes("super_admin")
        : roles.value.some((role) => ["admin", "director", "super_admin"].includes(role)))
  );
const departments = ref([]),
  department = ref(props.departmentId),
  ward = ref(props.wardId),
  kind = ref("census"),
  status = ref(""),
  page = ref(1),
  items = ref([]),
  total = ref(0),
  options = ref(null),
  loading = ref(false),
  error = ref(""),
  notice = ref(""),
  draftOpen = ref(false),
  editorKey = ref(0),
  editor = ref(null),
  draftValid = ref(false),
  saving = ref(false),
  detailOpen = ref(false),
  detail = ref(null),
  detailError = ref(""),
  reviewBasis = ref(""),
  reason = ref(""),
  acting = ref(false);
let epoch = 0,
  catalogSeq = 0,
  optionsSeq = 0,
  listSeq = 0,
  detailSeq = 0,
  alive = true,
  paused = false;
const scope = () =>
    supportCanonical([
      props.departmentId,
      props.wardId,
      props.governance,
      props.active,
      store.state.user.accessToken,
      store.state.user.username,
      roles.value,
    ]),
  ticket = () => ({ epoch, key: scope() }),
  current = (t) => alive && !paused && allowed.value && t.epoch === epoch && t.key === scope(),
  queryKey = () =>
    supportCanonical([department.value, ward.value, kind.value, status.value, page.value]);
const canRecord = computed(
    () =>
      allowed.value &&
      bedPositive(department.value) &&
      bedPositive(ward.value) &&
      options.value?.department_id === department.value &&
      options.value.can_record === true &&
      options.value.wards.some(
        (row) => row.ward_id === ward.value && row.department_id === department.value
      )
  ),
  canReview = computed(
    () => allowed.value && roles.value.includes("super_admin") && detail.value?.can_review === true
  ),
  revokeValid = computed(
    () =>
      bedSchemaMatches("SourceRevoke", {
        expected_revision: detail.value?.revision,
        reason: reason.value,
      }) && !!reason.value.trim()
  );
const auditMatches = (row) => row?.audit_only === roles.value.includes("super_admin"),
  reasonLabel = (value) =>
    ({
      source_draft: "原草稿尚未审核发布",
      source_rejected: "原件已审核拒绝",
      source_revoked: "原件已撤销",
      original_department_missing: "原科室不存在",
      original_ward_missing: "原病区不存在",
      ward_department_binding_changed: "原病区科室归属已变化",
    })[value] || value,
  quantity = (row) => (row.value === null ? `未提供（${row.absent_reason}）` : String(row.value)),
  review = (value) =>
    ({ confirmed: "原已确认", not_confirmed: "原未确认", unknown: "原未知" })[value];
function originalRows(row) {
  const p = row.payload,
    coverage = ["原覆盖", p.coverage];
  if (row.source_kind === "census")
    return [
      ["原业务日与IANA时区", `${p.business_date} · ${p.business_timezone}`],
      ["原日界状态UTC", p.census_at],
      ["原实际观察完成UTC", p.observed_at],
      ["原日界状态确认", review(p.boundary_state_confirmed)],
      ["原物理占床数", quantity(p.occupied_beds)],
      ["原采集方法", p.method],
      coverage,
    ];
  if (row.source_kind === "flow_day")
    return [
      ["原业务日与IANA时区", `${p.business_date} · ${p.business_timezone}`],
      ["原半开事件窗口UTC", `[${p.day_start_at}, ${p.day_end_at})`],
      ["原实际核对完成UTC", p.observed_at],
      ...["admission_events", "discharge_events", "transfer_in_events", "transfer_out_events"].map(
        (key, i) => [
          ["原入病区事件", "原出院离开事件", "原转入病区事件", "原转出病区事件"][i],
          quantity(p[key]),
        ]
      ),
      ["原采集方法", p.method],
      coverage,
    ];
  return [
    [
      "原依据类型",
      p.basis_kind === "reviewed_future_scenario" ? "待审核的未来容量情景" : "已观察原可运营容量",
    ],
    ["原半开容量窗口UTC", `[${p.start_at}, ${p.end_at})`],
    ["原容量实际观察完成UTC", p.observed_at ?? "null：未来场景无实际未来观察"],
    ["原可运营物理总床数（含已占用）", quantity(p.operational_total_beds)],
    ["原即时可收治空余名额（独立原量）", quantity(p.immediate_admittable_slots)],
    ["原即时名额实际观察UTC", p.immediate_slots_observed_at ?? "null：没有该原时刻"],
    ["原人员就绪声明", review(p.staff_readiness)],
    ["原设备就绪声明", review(p.equipment_readiness)],
    ["原隔离适用声明", review(p.isolation_applicability)],
    coverage,
  ];
}
function clearDetail() {
  detailSeq++;
  detail.value = null;
  detailError.value = reviewBasis.value = reason.value = "";
  acting.value = false;
}
function clearDraft() {
  draftOpen.value = false;
  editorKey.value++;
  draftValid.value = false;
  saving.value = false;
}
function reset() {
  epoch++;
  catalogSeq++;
  optionsSeq++;
  listSeq++;
  detailOpen.value = false;
  clearDetail();
  clearDraft();
  departments.value = [];
  options.value = null;
  items.value = [];
  total.value = 0;
  page.value = 1;
  loading.value = false;
  error.value = notice.value = "";
  department.value = props.departmentId;
  ward.value = props.wardId;
}
const optionsShape = (data) =>
  data?.provider_required === false &&
  typeof data.can_record === "boolean" &&
  typeof data.can_review === "boolean" &&
  supportCanonical(data.source_kinds) === supportCanonical(Object.keys(bedSourceKinds));
async function catalog() {
  const t = ticket(),
    seq = ++catalogSeq;
  if (!current(t)) return;
  try {
    const response = await getBedSourceOptions(),
      data = response.data;
    if (!current(t) || seq !== catalogSeq) return;
    if (
      !optionsShape(data) ||
      !Array.isArray(data.departments) ||
      data.departments.length > 2000 ||
      new Set(data.departments.map((row) => row.department_id)).size !== data.departments.length ||
      data.departments.some(
        (row) =>
          !bedPositive(row.department_id) || (row.name !== null && typeof row.name !== "string")
      )
    )
      throw new Error("原授权科室目录无法完整核对");
    departments.value = data.departments;
    if (props.departmentId) await departmentOptions();
    await load();
  } catch (failure) {
    if (current(t) && seq === catalogSeq) {
      detailOpen.value = false;
      clearDetail();
      error.value = failure?.message || "床位来源原科室目录读取失败";
    }
  }
}
async function departmentOptions() {
  const t = ticket(),
    seq = ++optionsSeq,
    dep = department.value;
  options.value = null;
  if (!current(t) || !bedPositive(dep)) return;
  try {
    const response = await getBedSourceOptions({ department_id: dep }),
      data = response.data;
    if (!current(t) || seq !== optionsSeq || dep !== department.value) return;
    if (
      !optionsShape(data) ||
      data.department_id !== dep ||
      data.schema_version !== "bed_source_private_v1" ||
      !Array.isArray(data.wards) ||
      data.wards.length > 2000 ||
      new Set(data.wards.map((row) => row.ward_id)).size !== data.wards.length ||
      data.wards.some(
        (row) =>
          !bedPositive(row.ward_id) ||
          row.department_id !== dep ||
          (row.name !== null && typeof row.name !== "string") ||
          !Number.isSafeInteger(row.status)
      )
    )
      throw new Error("原病区科室目录无法完整核对，未截断");
    if (props.wardId && !data.wards.some((row) => row.ward_id === props.wardId))
      throw new Error("绑定原病区已不属于明确原科室，请重新核对");
    options.value = data;
  } catch (failure) {
    if (current(t) && seq === optionsSeq) {
      detailOpen.value = false;
      clearDetail();
      error.value = failure?.message || "床位来源原病区目录读取失败";
    }
  }
}
async function load() {
  const t = ticket(),
    seq = ++listSeq,
    key = queryKey();
  items.value = [];
  total.value = 0;
  error.value = "";
  if (
    !current(t) ||
    (!props.governance && (!bedPositive(department.value) || !bedPositive(ward.value)))
  )
    return;
  loading.value = true;
  try {
    const params = {
        ...(department.value ? { department_id: department.value } : {}),
        ...(ward.value ? { ward_id: ward.value } : {}),
        ...(status.value ? { status: status.value } : {}),
        page: page.value,
        page_size: 20,
      },
      response = await (props.governance
        ? getAdminBedSources({ ...params, kind: kind.value })
        : getBedSources(kind.value, params)),
      data = response.data;
    if (!current(t) || seq !== listSeq || key !== queryKey()) return;
    if (
      !Array.isArray(data?.items) ||
      !Number.isSafeInteger(data.total) ||
      data.total < 0 ||
      data.page !== page.value ||
      data.page_size !== 20 ||
      data.items.length > 20 ||
      data.items.length > data.total ||
      new Set(data.items.map((row) => row.source_record_id)).size !== data.items.length ||
      data.items.some(
        (row) =>
          !bedMetadataValid(row, kind.value, department.value || null, ward.value || null) ||
          (status.value && row.status !== status.value)
      )
    )
      throw new Error("原来源目录与明确病区、科室或治理版本不一致");
    items.value = data.items;
    total.value = data.total;
  } catch (failure) {
    if (current(t) && seq === listSeq && key === queryKey()) {
      detailOpen.value = false;
      clearDetail();
      error.value = failure?.message || "原来源当前访问无法重新核对，已清除旧正文";
    }
  } finally {
    if (current(t) && seq === listSeq) loading.value = false;
  }
}
async function inspect(original) {
  clearDetail();
  detailOpen.value = true;
  const t = ticket(),
    seq = detailSeq,
    key = queryKey();
  try {
    const response = await (props.governance
        ? getAdminBedSource(original.source_record_id)
        : getBedSource(original.source_kind, original.source_record_id)),
      row = response.data;
    if (!current(t) || seq !== detailSeq || key !== queryKey() || !detailOpen.value) return;
    if (
      !auditMatches(row) ||
      !(await verifyBedSource(row, original.source_kind, original.department_id, original.ward_id, {
        auditOnly: props.governance,
      })) ||
      row.source_record_id !== original.source_record_id ||
      row.content_hash !== original.content_hash ||
      row.governance_hash !== original.governance_hash ||
      ["status", "revision", "reviewed_at", "reviewed_by", "revoked_at", "revoked_by"].some(
        (key) => row[key] !== original[key]
      )
    )
      throw new Error("原正文、原病区科室或治理版本已变化，请刷新重新核对");
    if (current(t) && seq === detailSeq && key === queryKey() && detailOpen.value)
      detail.value = row;
  } catch (failure) {
    if (current(t) && seq === detailSeq)
      detailError.value = failure?.message || "床位完整原件无法重新核对";
  }
}
async function save() {
  if (!canRecord.value || !draftValid.value || saving.value) return;
  const t = ticket(),
    dep = department.value,
    id = ward.value,
    sourceKind = kind.value;
  let payload;
  try {
    payload = editor.value.build();
    if (!bedPayloadValid(sourceKind, payload)) return;
  } catch {
    return;
  }
  saving.value = true;
  error.value = "";
  try {
    const response = await createBedSource(sourceKind, { ward_id: id, payload }),
      row = response.data;
    if (!current(t) || dep !== department.value || id !== ward.value || sourceKind !== kind.value)
      return;
    if (
      !auditMatches(row) ||
      !(await verifyBedSource(row, sourceKind, dep, id)) ||
      row.status !== "draft" ||
      row.revision !== 1 ||
      supportCanonical(row.payload) !== supportCanonical(payload)
    )
      throw new Error("原草稿回执与原病区、科室、原量或完整摘要不一致，请查询重新核对");
    if (!current(t) || dep !== department.value || id !== ward.value || sourceKind !== kind.value)
      return;
    clearDraft();
    notice.value = "床位原来源草稿已保存，尚未审核发布或调用预测，也未改变业务床位。";
    emit("source-changed", row);
    await load();
  } catch (failure) {
    if (current(t)) error.value = failure?.message || "原草稿回执未能核对，请查询原件后重试";
  } finally {
    if (current(t)) saving.value = false;
  }
}
async function act(action) {
  const original = detail.value;
  if (
    !original ||
    acting.value ||
    !current(ticket()) ||
    !["publish", "reject", "revoke"].includes(action) ||
    (action === "revoke"
      ? !original.can_revoke || !revokeValid.value
      : !canReview.value || !bedReviewBasisValid(reviewBasis.value))
  )
    return;
  const t = ticket(),
    seq = detailSeq,
    key = queryKey(),
    body =
      action === "revoke"
        ? { expected_revision: original.revision, reason: reason.value }
        : {
            expected_revision: original.revision,
            expected_content_hash: original.content_hash,
            decision: action,
            review_basis_note: reviewBasis.value,
          };
  acting.value = true;
  try {
    const response = await (action === "revoke" ? revokeBedSource : reviewBedSource)(
        original.source_kind,
        original.source_record_id,
        body
      ),
      row = response.data;
    if (!current(t) || seq !== detailSeq || key !== queryKey() || !detailOpen.value) return;
    if (
      !auditMatches(row) ||
      !(await verifyBedSource(row, original.source_kind, original.department_id, original.ward_id, {
        auditOnly: props.governance,
      })) ||
      !(await verifyBedTransition(row, original, action, body))
    )
      throw new Error("治理回执与原件或本次CAS依据不一致，请重新核对");
    if (!current(t) || seq !== detailSeq || key !== queryKey() || !detailOpen.value) return;
    detail.value = row;
    reviewBasis.value = reason.value = "";
    emit("source-changed", row);
    await load();
  } catch (failure) {
    if (current(t) && seq === detailSeq) {
      clearDetail();
      detailError.value = failure?.message || "当前治理未能重新核对，已清除旧正文";
    }
  } finally {
    if (current(t) && seq === detailSeq) acting.value = false;
  }
}
watch(
  department,
  () => {
    optionsSeq++;
    listSeq++;
    options.value = null;
    ward.value = props.wardId;
    items.value = [];
    total.value = 0;
    page.value = 1;
    detailOpen.value = false;
    clearDetail();
    clearDraft();
    departmentOptions();
    load();
  },
  { flush: "sync" }
);
watch(
  [ward, kind, status],
  () => {
    listSeq++;
    items.value = [];
    total.value = 0;
    page.value = 1;
    detailOpen.value = false;
    clearDetail();
    clearDraft();
    load();
  },
  { flush: "sync" }
);
watch(
  scope,
  () => {
    reset();
    catalog();
  },
  { immediate: true, flush: "sync" }
);
onDeactivated(() => {
  paused = true;
  reset();
});
onActivated(() => {
  if (paused) {
    paused = false;
    reset();
    catalog();
  }
});
onBeforeUnmount(() => {
  alive = false;
  reset();
});
</script>

<style scoped>
p {
  line-height: 1.7;
}
.hash,
pre,
dd {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
pre {
  max-height: 520px;
  overflow: auto;
}
dt {
  font-weight: 600;
  margin-top: 10px;
}
dd {
  margin: 4px 0 10px;
}
.el-button {
  margin: 8px 8px 8px 0;
}
.el-select {
  min-width: 230px;
}
.el-card {
  margin: 12px 0;
}
</style>
