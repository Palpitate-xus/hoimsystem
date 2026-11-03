<template>
  <section aria-label="排班受控人员原来源">
    <p v-if="!allowed">当前身份不能读取此排班来源范围。</p>
    <template v-else>
      <p
        >{{
          governance ? "超级管理员全院冻结审计与来源审核" : "当前授权科室原来源登记与核对"
        }}。记录、审核和撤销均不调用优化器，不修改实际排班、共享库存或预约。</p
      >
      <p
        >来源已发布及原人员科室仍一致，只表示来源治理可纳入，不能代替人员资质本身、可用性、全部工时规则或排班可行性。</p
      >
      <el-form
        inline
        @submit.prevent="
          page = 1;
          load();
        "
        ><el-form-item label="排班原来源科室"
          ><el-select
            :model-value="department"
            @update:model-value="department = $event || null"
            aria-label="排班原来源科室"
            clearable
            filterable
            :disabled="!!departmentId || saving"
            :placeholder="governance ? '全院审计，可明确限定科室' : '请选择实际授权科室'"
            ><el-option
              v-for="row in departments"
              :key="row.department_id"
              :value="row.department_id"
              :label="`${row.name || '原科室'} · #${row.department_id}`" /><el-option
              v-if="departmentId && !departments.some((row) => row.department_id === departmentId)"
              :value="departmentId"
              :label="`原科室 #${departmentId}`" /></el-select></el-form-item
        ><el-form-item label="排班原来源类型"
          ><el-select v-model="kind" aria-label="排班原来源类型" :disabled="saving"
            ><el-option
              v-for="(spec, key) in rosterSourceKinds"
              :key="key"
              :value="key"
              :label="spec.label" /></el-select></el-form-item
        ><el-form-item label="原医生ID过滤"
          ><el-input
            v-model="doctorFilter"
            aria-label="原医生ID过滤"
            inputmode="numeric"
            clearable /></el-form-item
        ><el-form-item label="排班来源状态过滤"
          ><el-select v-model="status" aria-label="排班来源状态过滤" clearable
            ><el-option
              v-for="(label, key) in rosterSourceStates"
              :key="key"
              :value="key"
              :label="label" /></el-select></el-form-item
        ><el-button native-type="submit" :loading="loading">查询排班原来源</el-button></el-form
      >
      <p v-if="error" role="alert">{{ error }}</p
      ><p v-if="notice">{{ notice }}</p
      ><p v-if="!department && !governance">请明确选择科室后再读取来源或登记。</p>
      <el-button v-if="canRecord" :disabled="saving" @click="draftOpen = !draftOpen"
        >登记排班原来源草稿</el-button
      >
      <el-card v-if="draftOpen && canRecord" shadow="never"
        ><p
          >科室 #{{
            department
          }}；此草稿保留当前原身份与登记UTC。更正须登记新原件，不能改写已提交原文。</p
        ><el-form-item v-if="kind !== 'work_rule_policy'" label="排班原来源医生"
          ><el-select
            v-model="doctor"
            aria-label="排班原来源医生"
            filterable
            :disabled="saving"
            placeholder="明确选择当前本科室原Doctor"
            ><el-option
              v-for="row in options.doctors"
              :key="row.doctor_id"
              :value="row.doctor_id"
              :label="`${row.name || '原医生'} · #${row.doctor_id}`" /></el-select></el-form-item
        ><p v-if="noticeText(options.scope_note)">{{ noticeText(options.scope_note) }}</p
        ><source-form
          :key="editorKey"
          ref="editor"
          :kind="kind"
          :disabled="saving"
          @validity="draftValid = $event"
        /><el-button type="primary" :loading="saving" :disabled="!canCreate" @click="save"
          >仅保存排班原来源草稿</el-button
        ></el-card
      >
      <el-table :data="items" v-loading="loading" aria-label="排班原来源元数据目录"
        ><el-table-column label="原标识与归属" min-width="280"
          ><template #default="{ row }"
            >{{ row.source_record_id }}<br />原科室 #{{ row.department_id }} ·
            {{ row.doctor_id === null ? "科室规则" : `原医生 #${row.doctor_id}` }}</template
          ></el-table-column
        ><el-table-column
          prop="recorded_at"
          label="原系统登记UTC"
          min-width="230"
        /><el-table-column label="治理与资格" min-width="200"
          ><template #default="{ row }"
            >{{ rosterSourceStates[row.status] }} · v{{ row.revision }}<br />{{
              row.eligible ? "原来源当前可纳入" : "尚不可纳入新计划"
            }}<el-button @click="inspect(row)">核对排班原来源</el-button></template
          ></el-table-column
        ></el-table
      ><p>共 {{ total }} 项，选择记录核对人员和原文。</p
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
      title="排班人员原来源冻结核对"
      width="min(1050px,96vw)"
      @closed="!detailOpen && clearDetail()"
      ><p v-if="detailError" role="alert">{{ detailError }}</p
      ><template v-if="allowed && detail"
        ><p class="hash"
          >原来源 {{ detail.source_id }}<br />原科室 #{{ detail.department_id }} ·
          {{ detail.doctor_id === null ? "科室工时规则" : `原医生 #${detail.doctor_id}`
          }}<br />原登记 {{ detail.recorded_at }} · 原作者 #{{ detail.created_by }}<br />完整原文
          {{ detail.content_hash }}<br />当前治理 {{ detail.governance_hash }} ·
          {{ rosterSourceStates[detail.status] }} v{{ detail.revision }}</p
        ><p
          >原人员科室绑定 {{ detail.parent_current ? "当前一致" : "已失效" }}；{{
            detail.eligible
              ? "来源治理当前可纳入，仍非资质或可行性结论"
              : "此来源当前不能用于新计划"
          }}。{{ detail.exclusion_reasons.map(reasonLabel).join("；") }}</p
        >
        <template v-if="detail.payload"
          ><p>{{ sourceSummary(detail) }}</p
          ><p v-if="detail.audit_only && !detail.eligible"
            >以下为独立冻结审计，保留原版本；管理权不能恢复旧来源供新计划使用。</p
          ><details
            ><summary>院内核对完整原字段、证照或可用性依据</summary
            ><p>此完整原文字段仅院内核对，不发送优化器。</p
            ><pre>{{
              JSON.stringify(
                { payload: detail.payload, parent_binding: detail.parent_binding },
                null,
                2
              )
            }}</pre>
          </details></template
        ><p v-else>原正文与人员绑定当前不可访问，仅保留治理元数据；请重新登记并核对有效原件。</p>
        <p v-if="detail.reviewed_at"
          >原审核 {{ detail.reviewed_at }} · 审核人 #{{ detail.reviewed_by }}<br />{{
            detail.review_basis_note
          }}</p
        ><p v-if="detail.revoked_at"
          >原撤销 {{ detail.revoked_at }} · 撤销人 #{{ detail.revoked_by }}<br />{{
            detail.revoke_reason
          }}</p
        >
        <template v-if="canReview"
          ><el-input
            v-model="reviewBasis"
            aria-label="排班原来源审核依据"
            type="textarea"
            maxlength="4000"
            placeholder="至少20个非空白字符且总量不超过4000字节；明确审核原件及适用范围"
          /><el-button
            type="primary"
            :loading="acting"
            :disabled="acting || !rosterReviewBasisValid(reviewBasis)"
            @click="act('publish')"
            >审核并发布此原来源</el-button
          ><el-button
            type="warning"
            :loading="acting"
            :disabled="acting || !rosterReviewBasisValid(reviewBasis)"
            @click="act('reject')"
            >审核并拒绝此原来源</el-button
          ></template
        >
        <template v-if="detail.can_revoke === true"
          ><el-input
            v-model="reason"
            aria-label="排班原来源撤销依据"
            type="textarea"
            maxlength="1000"
          /><el-button
            type="danger"
            :loading="acting"
            :disabled="acting || !reason.trim()"
            @click="act('revoke')"
            >撤销此排班原来源</el-button
          ></template
        >
      </template></el-dialog
    >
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
  createRosterSource,
  getAdminRosterSource,
  getAdminRosterSources,
  getRosterSource,
  getRosterSourceOptions,
  getRosterSources,
  reviewRosterSource,
  revokeRosterSource,
  rosterMetadataValid,
  rosterPayloadValid,
  rosterPositive,
  rosterReviewBasisValid,
  rosterSourceKinds,
  rosterSourceStates,
  verifyRosterTransition,
  verifyRosterSource,
} from "@/api/rosterSources";
import { supportCanonical } from "@/api/inpatientSupport";
const SourceForm = defineAsyncComponent(() => import("./SourceForm.vue"));
const props = defineProps({
    departmentId: { type: Number, default: null },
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
  kind = ref("qualification"),
  doctorFilter = ref(""),
  status = ref(""),
  page = ref(1),
  items = ref([]),
  total = ref(0),
  options = ref(null),
  loading = ref(false),
  error = ref(""),
  notice = ref(""),
  draftOpen = ref(false),
  doctor = ref(null),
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
      props.governance,
      props.active,
      store.state.user.accessToken,
      store.state.user.username,
      roles.value,
    ]),
  capture = () => ({ epoch, scope: scope() }),
  current = (ticket) =>
    alive && !paused && allowed.value && ticket.epoch === epoch && ticket.scope === scope(),
  queryKey = () =>
    supportCanonical([department.value, kind.value, doctorFilter.value, status.value, page.value]);
const canRecord = computed(
    () =>
      allowed.value &&
      rosterPositive(department.value) &&
      options.value?.department_id === department.value &&
      options.value.can_record === true
  ),
  canCreate = computed(
    () =>
      canRecord.value &&
      draftValid.value &&
      !saving.value &&
      (kind.value === "work_rule_policy" ||
        options.value.doctors.some((row) => row.doctor_id === doctor.value))
  ),
  canReview = computed(
    () => allowed.value && roles.value.includes("super_admin") && detail.value?.can_review === true
  );
const roleAudit = (row) => row?.audit_only === roles.value.includes("super_admin");
const reasonLabel = (reason) =>
    ({
      source_draft: "原草稿尚未审核发布",
      source_rejected: "原来源已审核拒绝",
      source_revoked: "原来源已撤销",
      original_department_missing: "原科室已不存在",
      original_doctor_missing: "原医生已不存在",
      doctor_department_binding_changed: "原人员科室绑定已变化",
    })[reason] || reason,
  quantity = (row) => (row.value === null ? `未提供（${row.absent_reason}）` : `${row.value}分钟`);
function sourceSummary(row) {
  const p = row.payload;
  return row.source_kind === "qualification"
    ? `原在岗 ${p.employment_status}；资格 ${p.qualification_status}；原有效 ${p.valid_from_at} 至 ${p.valid_until_at ?? p.expiry_status}；岗位 ${p.authorized_job_keys.join("、") || "原声明为空"}。`
    : row.source_kind === "duty_interval"
      ? `原班次 ${p.start_at} 至 ${p.end_at}；${p.commitment_status}；${p.work_location}；休息原段 ${p.breaks.length}；完整核实 ${p.breaks_complete}；时间核算 ${p.time_accounting_status}。`
      : row.source_kind === "availability"
        ? `原可用性 ${p.availability}；${p.start_at} 至 ${p.end_at}；依据类型 ${p.basis_kind}。`
        : `规则原有效 ${p.effective_from_at} 至 ${p.effective_until_at ?? p.effective_until_absent_reason}；单次在岗最多 ${quantity(p.max_single_duty_presence_minutes)}；滚动24小时 ${quantity(p.max_work_minutes_rolling_24h)}；滚动7日 ${quantity(p.max_work_minutes_rolling_7d)}；至少休息 ${quantity(p.minimum_rest_minutes)}；固定窗口 ${p.fixed_work_windows.length} 项。`;
}
function clearDetail() {
  detailSeq++;
  detail.value = null;
  detailError.value = reviewBasis.value = reason.value = "";
  acting.value = false;
}
function clearDraft() {
  draftOpen.value = false;
  doctor.value = null;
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
}
function kindsValid(data) {
  return (
    data?.provider_required === false &&
    typeof data.can_record === "boolean" &&
    typeof data.can_review === "boolean" &&
    Array.isArray(data.source_kinds) &&
    supportCanonical(data.source_kinds) === supportCanonical(Object.keys(rosterSourceKinds))
  );
}
async function catalog() {
  const ticket = capture(),
    seq = ++catalogSeq;
  if (!current(ticket)) return;
  try {
    const response = await getRosterSourceOptions(),
      data = response.data;
    if (!current(ticket) || seq !== catalogSeq) return;
    if (
      !kindsValid(data) ||
      !Array.isArray(data.departments) ||
      data.departments.length > 2000 ||
      new Set(data.departments.map((row) => row.department_id)).size !== data.departments.length ||
      data.departments.some(
        (row) =>
          !rosterPositive(row.department_id) || (row.name !== null && typeof row.name !== "string")
      )
    )
      throw new Error("排班科室目录与当前授权不一致");
    departments.value = data.departments;
    if (props.departmentId) {
      department.value = props.departmentId;
      await departmentOptions();
    }
    await load();
  } catch (failure) {
    if (current(ticket) && seq === catalogSeq)
      error.value = failure?.message || "排班来源授权目录读取失败";
  }
}
async function departmentOptions() {
  const ticket = capture(),
    seq = ++optionsSeq,
    dep = department.value;
  options.value = null;
  if (!current(ticket) || !rosterPositive(dep)) return;
  try {
    const response = await getRosterSourceOptions({ department_id: dep }),
      data = response.data;
    if (!current(ticket) || seq !== optionsSeq || dep !== department.value) return;
    if (
      !kindsValid(data) ||
      data.department_id !== dep ||
      data.schema_version !== "roster_fact_v1" ||
      data.personnel_collection_complete_in_database !== true ||
      data.personnel_qualification_verified !== false ||
      !Array.isArray(data.doctors) ||
      data.doctors.length > 2000 ||
      new Set(data.doctors.map((row) => row.doctor_id)).size !== data.doctors.length ||
      data.doctors.some(
        (row) =>
          !rosterPositive(row.doctor_id) ||
          row.department_id !== dep ||
          (row.name !== null && typeof row.name !== "string")
      )
    )
      throw new Error("排班人员目录、真实科室或原资格声明无法核对");
    options.value = data;
  } catch (failure) {
    if (current(ticket) && seq === optionsSeq)
      error.value = failure?.message || "原科室全部人员目录读取失败";
  }
}
function query() {
  const pid = doctorFilter.value.trim();
  if (pid && (!/^[1-9]\d*$/.test(pid) || !rosterPositive(Number(pid))))
    throw new Error("原医生ID须为规范正整数");
  if (department.value !== null && !rosterPositive(department.value))
    throw new Error("原科室ID须为正整数");
  return {
    ...(department.value ? { department_id: department.value } : {}),
    ...(pid ? { doctor_id: Number(pid) } : {}),
    ...(status.value ? { status: status.value } : {}),
    page: page.value,
    page_size: 20,
  };
}
async function load() {
  const ticket = capture(),
    seq = ++listSeq,
    key = queryKey();
  items.value = [];
  total.value = 0;
  error.value = "";
  if (!current(ticket) || (!props.governance && !department.value)) return;
  loading.value = true;
  try {
    const params = query(),
      response = await (props.governance
        ? getAdminRosterSources({ ...params, kind: kind.value })
        : getRosterSources(kind.value, params)),
      data = response.data;
    if (!current(ticket) || seq !== listSeq || key !== queryKey()) return;
    if (
      !Array.isArray(data?.items) ||
      !Number.isSafeInteger(data.total) ||
      data.total < 0 ||
      data.page !== params.page ||
      data.page_size !== 20 ||
      data.items.length > 20 ||
      data.items.length > data.total ||
      new Set(data.items.map((row) => row.source_record_id)).size !== data.items.length ||
      data.items.some(
        (row) =>
          !rosterMetadataValid(
            row,
            kind.value,
            params.department_id ?? null,
            params.doctor_id ?? null
          ) ||
          (status.value && row.status !== status.value)
      )
    )
      throw new Error("排班原来源元数据目录与所选原范围不一致");
    items.value = data.items;
    total.value = data.total;
  } catch (failure) {
    if (current(ticket) && seq === listSeq)
      error.value = failure?.message || "排班原来源目录无法核对";
  } finally {
    if (current(ticket) && seq === listSeq) loading.value = false;
  }
}
async function inspect(original) {
  clearDetail();
  detailOpen.value = true;
  const ticket = capture(),
    seq = detailSeq,
    key = queryKey();
  try {
    const response = await (props.governance
        ? getAdminRosterSource(original.source_record_id)
        : getRosterSource(original.source_kind, original.source_record_id)),
      row = response.data;
    if (!current(ticket) || seq !== detailSeq || !detailOpen.value || key !== queryKey()) return;
    if (
      !roleAudit(row) ||
      !(await verifyRosterSource(
        row,
        original.source_kind,
        original.department_id,
        original.doctor_id,
        { auditOnly: props.governance }
      )) ||
      row.source_record_id !== original.source_record_id ||
      row.content_hash !== original.content_hash ||
      row.governance_hash !== original.governance_hash ||
      ["status", "revision", "reviewed_at", "reviewed_by", "revoked_at", "revoked_by"].some(
        (key) => row[key] !== original[key]
      )
    )
      throw new Error("排班原正文、原范围、完整摘要或治理版本已变化，请刷新目录");
    if (current(ticket) && seq === detailSeq && detailOpen.value && key === queryKey())
      detail.value = row;
  } catch (failure) {
    if (current(ticket) && seq === detailSeq)
      detailError.value = failure?.message || "原来源详情无法核对";
  }
}
async function save() {
  if (!canCreate.value) return;
  const ticket = capture(),
    dep = department.value,
    sourceKind = kind.value,
    subject = sourceKind === "work_rule_policy" ? null : doctor.value;
  let payload;
  try {
    payload = editor.value.build();
    if (!rosterPayloadValid(sourceKind, payload)) return;
  } catch {
    return;
  }
  saving.value = true;
  error.value = "";
  try {
    const response = await createRosterSource(sourceKind, {
        department_id: dep,
        doctor_id: subject,
        payload,
      }),
      row = response.data;
    if (!current(ticket) || dep !== department.value || sourceKind !== kind.value) return;
    if (
      !roleAudit(row) ||
      !(await verifyRosterSource(row, sourceKind, dep, subject)) ||
      row.status !== "draft" ||
      row.revision !== 1 ||
      supportCanonical(row.payload) !== supportCanonical(payload)
    )
      throw new Error("排班原草稿回执与明确原科室、人员、原值或完整摘要不一致");
    if (!current(ticket) || dep !== department.value || sourceKind !== kind.value) return;
    clearDraft();
    notice.value = "排班原来源草稿已保存，尚未审核发布、计算候选或改变业务排班。";
    emit("source-changed", row);
    await load();
  } catch (failure) {
    if (current(ticket))
      error.value = failure?.message || "排班原来源草稿登记失败，请重新核对原范围";
  } finally {
    if (current(ticket)) saving.value = false;
  }
}
async function act(action) {
  const original = detail.value;
  if (
    !original ||
    acting.value ||
    !current(capture()) ||
    !["publish", "reject", "revoke"].includes(action) ||
    (action === "revoke"
      ? !original.can_revoke || !reason.value.trim()
      : !canReview.value || !rosterReviewBasisValid(reviewBasis.value))
  )
    return;
  const ticket = capture(),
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
    const response = await (action === "revoke" ? revokeRosterSource : reviewRosterSource)(
        original.source_kind,
        original.source_record_id,
        body
      ),
      row = response.data;
    if (!current(ticket) || seq !== detailSeq || !detailOpen.value || key !== queryKey()) return;
    if (
      !roleAudit(row) ||
      !(await verifyRosterSource(
        row,
        original.source_kind,
        original.department_id,
        original.doctor_id,
        { auditOnly: props.governance }
      )) ||
      !(await verifyRosterTransition(row, original, action, body))
    )
      throw new Error("排班来源治理回执与原内容或CAS版本不一致");
    if (!current(ticket) || seq !== detailSeq || !detailOpen.value || key !== queryKey()) return;
    detail.value = row;
    reviewBasis.value = reason.value = "";
    emit("source-changed", row);
    await load();
  } catch (failure) {
    if (current(ticket) && seq === detailSeq)
      detailError.value = failure?.message || "排班原来源治理失败，请刷新当前原版本";
  } finally {
    if (current(ticket) && seq === detailSeq) acting.value = false;
  }
}
watch(
  [department, kind],
  () => {
    optionsSeq++;
    listSeq++;
    options.value = null;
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
  [doctorFilter, status],
  () => {
    listSeq++;
    detailOpen.value = false;
    clearDetail();
    items.value = [];
    total.value = 0;
    page.value = 1;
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
pre {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
pre {
  max-height: 550px;
  overflow: auto;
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
