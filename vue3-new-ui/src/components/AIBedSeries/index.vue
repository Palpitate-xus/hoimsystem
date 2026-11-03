<template>
  <section aria-label="受控病区床位序列">
    <p v-if="!allowed">当前身份或范围不能读取床位序列。</p>
    <template v-else>
      <p
        >{{
          governance ? "超级管理员全院序列审核及冻结审计" : "授权科室与实际病区的完整床位序列捕获"
        }}。历史物理占床、四类事件和未来容量场景分别保留；不从今日病床状态补造历史，也不改床位、住院或实时名额。</p
      >
      <el-form
        inline
        @submit.prevent="
          page = 1;
          load();
        "
      >
        <el-form-item label="床位序列科室"
          ><el-select
            v-model="department"
            aria-label="床位序列科室"
            clearable
            :disabled="!!departmentId || saving"
            placeholder="明确科室；全院审计可不限定"
            ><el-option
              v-for="d in departments"
              :key="d.department_id"
              :value="d.department_id"
              :label="`${d.name || '原科室'} · #${d.department_id}`" /></el-select
        ></el-form-item>
        <el-form-item label="床位序列病区"
          ><el-select
            v-model="ward"
            aria-label="床位序列病区"
            clearable
            :disabled="!!wardId || !department || saving"
            placeholder="明确实际病区，不默认首项"
            ><el-option
              v-for="w in options?.wards || []"
              :key="w.ward_id"
              :value="w.ward_id"
              :label="`${w.name || '原病区'} · #${w.ward_id}`" /></el-select
        ></el-form-item>
        <el-form-item label="床位序列治理状态"
          ><el-select v-model="status" aria-label="床位序列治理状态" clearable
            ><el-option
              v-for="(label, value) in bedSourceStates"
              :key="value"
              :value="value"
              :label="label" /></el-select
        ></el-form-item>
        <el-button native-type="submit" :loading="loading">查询受控床位序列</el-button
        ><el-button @click="sourcesOpen = true">登记或治理三类床位原来源</el-button>
      </el-form>
      <p v-if="error" role="alert">{{ error }}</p
      ><p v-if="notice" role="status">{{ notice }}</p>
      <template v-if="canRecord">
        <el-card shadow="never">
          <p
            >先明确连续 112..366 个已闭合业务日，服务器核验截止日及实际 IANA
            日界。首次只读预览不会创建序列。</p
          >
          <el-input
            v-model="timezone"
            aria-label="床位序列IANA时区"
            placeholder="明确原业务时区"
            :disabled="saving"
          /><el-input
            v-model="dateFrom"
            aria-label="床位序列开始业务日"
            placeholder="YYYY-MM-DD"
            :disabled="saving"
          /><el-input
            v-model="dateTo"
            aria-label="床位序列截止业务日"
            placeholder="YYYY-MM-DD"
            :disabled="saving"
          />
          <el-button :disabled="saving || !periodValid" :loading="previewing" @click="preview"
            >读取完整相关来源及实际日界</el-button
          >
          <template v-if="candidate"
            ><series-form
              :key="candidate.collection_digest"
              ref="editor"
              :period="period"
              :preview="candidate"
              :disabled="saving"
              @validity="formValid = $event"
              @inspect="inspectSource"
            /><el-button
              type="primary"
              :loading="saving"
              :disabled="saving || !formValid"
              @click="capture"
              >捕获全部成员并保存待审核序列</el-button
            ></template
          >
        </el-card>
      </template>
      <el-table :data="items" aria-label="受控床位序列元数据目录" v-loading="loading"
        ><el-table-column label="序列原标识与范围" min-width="280"
          ><template #default="{ row }"
            >{{ row.series_id }}<br />科室 #{{ row.department_id }} · 病区 #{{
              row.ward_id
            }}</template
          ></el-table-column
        ><el-table-column prop="created_at" label="原冻结登记UTC" min-width="230" /><el-table-column
          label="原治理及当前资格"
          min-width="230"
          ><template #default="{ row }"
            >{{ bedSourceStates[row.status] }} v{{ row.revision }}<br />{{
              row.eligible ? "当前可提交固定预测" : "当前不可新运行"
            }}<br /><el-button @click="inspect(row)">核对完整床位序列</el-button></template
          ></el-table-column
        ></el-table
      >
      <p
        >共
        {{ total }}
        件；目录仅元数据。来源变化、期间到期或算法变化均需重新核对，不恢复失效来源正文。</p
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
      title="完整床位序列冻结核对与治理"
      width="min(1150px,97vw)"
      @closed="!detailOpen && clearDetail()"
    >
      <p v-if="detailError" role="alert">{{ detailError }}</p>
      <template v-if="allowed && detail">
        <p class="hash"
          >{{ detail.source_id }}<br />原科室 #{{ detail.department_id }} · 原病区 #{{
            detail.ward_id
          }}<br />资料可用截止UTC {{ detail.as_of }}<br />原冻结登记UTC {{ detail.created_at }} ·
          原作者 #{{ detail.created_by }}<br />完整原件 {{ detail.content_hash }}<br />完整集合
          {{ detail.collection_digest }}<br />公开投影 {{ detail.projection_hash ?? "尚未发布"
          }}<br />当前治理 {{ detail.governance_hash }} · {{ bedSourceStates[detail.status] }} v{{
            detail.revision
          }}</p
        >
        <p
          >全集合当前性 {{ detail.source_current ? "一致" : "失效" }}；{{
            detail.eligible ? "当前可提交预测" : "当前不能用于新运行"
          }}。{{ detail.exclusion_reasons.join("；") }}</p
        >
        <template v-if="detail.snapshot">
          <p v-if="detail.audit_only && !detail.eligible"
            >以下仅超级管理员独立冻结审计，不能恢复旧来源作新运行。</p
          >
          <p
            >原期间 {{ detail.snapshot.request.date_from }} 至
            {{ detail.snapshot.request.date_to }} ·
            {{ detail.snapshot.request.business_timezone }}；完整
            {{ detail.snapshot.request.days.length }} 天、{{
              detail.snapshot.facts.length
            }}
            件来源。当前预测分析尚未在本面板运行。</p
          >
          <p
            >五个独立目标原声明：<span
              v-for="c in detail.snapshot.request.target_coverage"
              :key="c.target"
              >{{ bedTargets[c.target] }}（{{ c.same_scope_confirmed }}/{{
                c.same_definition_confirmed
              }}/{{ c.same_method_confirmed }}）；</span
            ></p
          >
          <el-button @click="showFrozen = !showFrozen"
            >{{ showFrozen ? "收起" : "展开" }}院内完整冻结原件</el-button
          ><pre v-if="showFrozen" aria-label="院内完整床位序列原件">{{
            JSON.stringify(detail.snapshot, null, 2)
          }}</pre>
          <el-button v-if="detail.public_source" @click="showPublic = !showPublic"
            >{{ showPublic ? "收起" : "展开" }}固定服务公开投影</el-button
          ><pre v-if="showPublic" aria-label="床位序列固定服务公开投影">{{
            JSON.stringify(detail.public_source, null, 2)
          }}</pre>
          <p>服务接收已审核的床位数量和容量情景；原文和外部登记号保存在院内。</p>
          <el-button v-if="detail.eligible" @click="emit('select', detail)"
            >选择此已发布床位序列</el-button
          > </template
        ><p v-else>原件、公开投影及自由治理备注当前已隐藏，仅保留当前治理元数据。</p>
        <p v-if="detail.reviewed_at"
          >原审核UTC {{ detail.reviewed_at }} · 原审核人 #{{ detail.reviewed_by }}<br />{{
            detail.review_basis_note
          }}</p
        ><p v-if="detail.revoked_at"
          >原撤销UTC {{ detail.revoked_at }} · 原撤销人 #{{ detail.revoked_by }}<br />{{
            detail.revoke_reason
          }}</p
        >
        <template v-if="canReview"
          ><el-input
            v-model="reviewBasis"
            aria-label="床位序列审核依据"
            type="textarea"
            placeholder="明确完整成员、逐日选择和五目标声明；至少20非空白字符且不超过4000 UTF8字节"
          /><el-button
            :disabled="acting || !bedReviewBasisValid(reviewBasis)"
            :loading="acting"
            @click="act('publish')"
            >审核并发布完整床位序列</el-button
          ><el-button
            :disabled="acting || !bedReviewBasisValid(reviewBasis)"
            :loading="acting"
            @click="act('reject')"
            >审核并拒绝完整床位序列</el-button
          ></template
        >
        <template v-if="detail.can_revoke === true"
          ><el-input
            v-model="revokeReason"
            aria-label="床位序列撤销依据"
            type="textarea"
          /><el-button
            type="danger"
            :disabled="acting || !revokeValid"
            :loading="acting"
            @click="act('revoke')"
            >撤销此完整床位序列</el-button
          ></template
        >
      </template>
    </el-dialog>
    <el-dialog
      v-model="sourceOpen"
      title="序列候选原件核对"
      width="min(1000px,96vw)"
      @closed="!sourceOpen && clearSource()"
      ><p v-if="sourceError" role="alert">{{ sourceError }}</p
      ><template v-if="sourceDetail"
        ><p class="hash"
          >{{ sourceDetail.source_id }} · {{ sourceDetail.status }} v{{ sourceDetail.revision
          }}<br />观察UTC {{ sourceDetail.payload?.observed_at ?? "未提供或未来场景"
          }}<br />原系统登记UTC {{ sourceDetail.recorded_at }} · 原审核UTC
          {{ sourceDetail.reviewed_at ?? "尚未审核" }}</p
        ><pre aria-label="完整床位候选原件">{{ JSON.stringify(sourceDetail, null, 2) }}</pre>
      </template></el-dialog
    >
    <el-dialog v-model="sourcesOpen" title="三类床位原来源登记与治理" width="97vw" destroy-on-close
      ><bed-sources
        v-if="sourcesOpen && allowed"
        :department-id="department"
        :ward-id="ward"
        :governance="governance"
        :active="sourcesOpen && active"
        @source-changed="sourceChanged"
    /></el-dialog>
  </section>
</template>

<script setup>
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
  bedPositive,
  bedReviewBasisValid,
  bedSourceStates,
  getAdminBedSource,
  getBedSource,
  getBedSourceOptions,
  verifyBedSource,
} from "@/api/bedSources";
import {
  bedSeriesMetadataValid,
  bedSeriesPeriodValid,
  bedSeriesRequestValid,
  bedSeriesSchemaMatches,
  bedTargets,
  createBedSeries,
  getAdminBedSeries,
  getAdminBedSeriesDetail,
  getBedSeries,
  getBedSeriesDetail,
  previewBedSeries,
  reviewBedSeries,
  revokeBedSeries,
  verifyBedSeries,
  verifyBedSeriesPreview,
  verifyBedSeriesTransition,
} from "@/api/bedSeries";
import { supportCanonical } from "@/api/inpatientSupport";
const SeriesForm = defineAsyncComponent(() => import("./SeriesForm.vue")),
  BedSources = defineAsyncComponent(() => import("../AIBedSources/index.vue"));
const props = defineProps({
    departmentId: { type: Number, default: null },
    wardId: { type: Number, default: null },
    governance: Boolean,
    active: { type: Boolean, default: true },
  }),
  emit = defineEmits(["select", "series-changed", "invalidate"]),
  store = useStore();
const roles = computed(() => store.getters["user/permissions"] || []),
  allowed = computed(
    () =>
      props.active &&
      !!store.state.user.accessToken &&
      (props.governance
        ? roles.value.includes("super_admin")
        : roles.value.some((r) => ["admin", "director", "super_admin"].includes(r)))
  );
const department = ref(props.departmentId),
  ward = ref(props.wardId),
  departments = ref([]),
  options = ref(null),
  status = ref(""),
  page = ref(1),
  items = ref([]),
  total = ref(0),
  loading = ref(false),
  error = ref(""),
  notice = ref(""),
  timezone = ref(""),
  dateFrom = ref(""),
  dateTo = ref(""),
  candidate = ref(null),
  editor = ref(null),
  formValid = ref(false),
  previewing = ref(false),
  saving = ref(false),
  detail = ref(null),
  detailOpen = ref(false),
  detailError = ref(""),
  reviewBasis = ref(""),
  revokeReason = ref(""),
  acting = ref(false),
  showFrozen = ref(false),
  showPublic = ref(false),
  sourceDetail = ref(null),
  sourceOpen = ref(false),
  sourceError = ref(""),
  sourcesOpen = ref(false);
let epoch = 0,
  catalogSeq = 0,
  optionsSeq = 0,
  listSeq = 0,
  previewSeq = 0,
  detailSeq = 0,
  sourceSeq = 0,
  alive = true,
  paused = false;
const auth = () =>
    supportCanonical([
      props.departmentId,
      props.wardId,
      props.governance,
      props.active,
      store.state.user.accessToken,
      store.state.user.username,
      roles.value,
    ]),
  query = () => supportCanonical([department.value, ward.value, status.value, page.value]),
  ticket = () => ({ epoch, auth: auth() }),
  current = (t) => alive && !paused && allowed.value && t.epoch === epoch && t.auth === auth();
const period = computed(() => ({
    ward_id: ward.value,
    business_timezone: timezone.value,
    date_from: dateFrom.value,
    date_to: dateTo.value,
  })),
  periodValid = computed(() => bedSeriesPeriodValid(period.value)),
  canRecord = computed(
    () =>
      allowed.value &&
      bedPositive(department.value) &&
      bedPositive(ward.value) &&
      options.value?.department_id === department.value &&
      options.value.can_record === true &&
      options.value.wards.some(
        (w) => w.ward_id === ward.value && w.department_id === department.value
      )
  ),
  canReview = computed(
    () => allowed.value && roles.value.includes("super_admin") && detail.value?.can_review === true
  ),
  revokeValid = computed(
    () =>
      !!revokeReason.value.trim() &&
      bedSeriesSchemaMatches("SeriesRevoke", {
        expected_revision: detail.value?.revision,
        reason: revokeReason.value,
      })
  );
const auditMatches = (r) => r?.audit_only === roles.value.includes("super_admin");
function clearSource() {
  sourceSeq++;
  sourceDetail.value = null;
  sourceError.value = "";
}
function clearDetail() {
  detailSeq++;
  detail.value = null;
  detailError.value = reviewBasis.value = revokeReason.value = "";
  showFrozen.value = showPublic.value = acting.value = false;
}
function clearPreview() {
  previewSeq++;
  candidate.value = null;
  formValid.value = false;
  previewing.value = saving.value = false;
  sourceOpen.value = false;
  clearSource();
}
function reset() {
  epoch++;
  catalogSeq++;
  optionsSeq++;
  listSeq++;
  clearPreview();
  clearDetail();
  detailOpen.value = sourcesOpen.value = false;
  department.value = props.departmentId;
  ward.value = props.wardId;
  departments.value = [];
  options.value = null;
  items.value = [];
  total.value = 0;
  page.value = 1;
  loading.value = false;
  timezone.value = dateFrom.value = dateTo.value = error.value = notice.value = "";
}
function unavailable(message) {
  emit("invalidate");
  items.value = [];
  total.value = 0;
  detailOpen.value = false;
  clearDetail();
  clearPreview();
  error.value = message || "当前病区访问或完整集合无法重新核对，已清除旧正文。";
}
async function catalog() {
  const t = ticket(),
    seq = ++catalogSeq;
  if (!current(t)) return;
  try {
    const data = (await getBedSourceOptions()).data;
    if (!current(t) || seq !== catalogSeq) return;
    if (
      !Array.isArray(data?.departments) ||
      data.provider_required !== false ||
      new Set(data.departments.map((x) => x.department_id)).size !== data.departments.length ||
      data.departments.some((d) => !bedPositive(d.department_id))
    )
      throw new Error("实际授权科室目录无法核对");
    departments.value = data.departments;
    if (props.departmentId) await departmentOptions();
    await load();
  } catch (f) {
    if (current(t) && seq === catalogSeq) unavailable(f.message);
  }
}
async function departmentOptions() {
  const t = ticket(),
    seq = ++optionsSeq,
    dep = department.value;
  options.value = null;
  if (!current(t) || !bedPositive(dep)) return;
  try {
    const d = (await getBedSourceOptions({ department_id: dep })).data;
    if (!current(t) || seq !== optionsSeq || dep !== department.value) return;
    if (
      d.department_id !== dep ||
      d.schema_version !== "bed_source_private_v1" ||
      typeof d.can_record !== "boolean" ||
      !Array.isArray(d.wards) ||
      new Set(d.wards.map((w) => w.ward_id)).size !== d.wards.length ||
      d.wards.some((w) => !bedPositive(w.ward_id) || w.department_id !== dep) ||
      (props.wardId && !d.wards.some((w) => w.ward_id === props.wardId))
    )
      throw new Error("当前病区归属与原科室目录无法核对");
    options.value = d;
  } catch (f) {
    if (current(t) && seq === optionsSeq) unavailable(f.message);
  }
}
async function load() {
  const t = ticket(),
    seq = ++listSeq,
    key = query();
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
      d = (await (props.governance ? getAdminBedSeries(params) : getBedSeries(params))).data;
    if (!current(t) || seq !== listSeq || key !== query()) return;
    if (
      !Array.isArray(d?.items) ||
      !Number.isSafeInteger(d.total) ||
      d.total < 0 ||
      d.page !== page.value ||
      d.page_size !== 20 ||
      d.items.length > 20 ||
      d.items.length > d.total ||
      new Set(d.items.map((r) => r.series_id)).size !== d.items.length ||
      d.items.some(
        (r) =>
          !bedSeriesMetadataValid(r, department.value || null, ward.value || null) ||
          (status.value && r.status !== status.value)
      )
    )
      throw new Error("完整序列目录与原科室病区或治理状态不一致");
    items.value = d.items;
    total.value = d.total;
  } catch (f) {
    if (current(t) && seq === listSeq && key === query()) unavailable(f.message);
  } finally {
    if (current(t) && seq === listSeq) loading.value = false;
  }
}
async function preview() {
  if (!canRecord.value || !periodValid.value || saving.value) return;
  clearPreview();
  const t = ticket(),
    seq = previewSeq,
    input = JSON.parse(JSON.stringify(period.value)),
    dep = department.value;
  previewing.value = true;
  error.value = "";
  try {
    const d = (await previewBedSeries(input)).data;
    if (
      !current(t) ||
      seq !== previewSeq ||
      supportCanonical(input) !== supportCanonical(period.value) ||
      dep !== department.value
    )
      return;
    if (!(await verifyBedSeriesPreview(d, input, dep)))
      throw new Error("完整来源、床位身份、日界或集合摘要不能核对，未截断或预选");
    if (
      current(t) &&
      seq === previewSeq &&
      supportCanonical(input) === supportCanonical(period.value)
    )
      candidate.value = d;
  } catch (f) {
    if (current(t) && seq === previewSeq) {
      clearPreview();
      error.value = f.message || "完整来源预览失败";
    }
  } finally {
    if (current(t) && seq === previewSeq) previewing.value = false;
  }
}
async function capture() {
  if (!canRecord.value || !formValid.value || saving.value || !candidate.value) return;
  let body;
  try {
    const req = editor.value.build();
    if (!bedSeriesRequestValid(req, candidate.value)) return;
    body = { request: req, expected_collection_digest: candidate.value.collection_digest };
  } catch {
    return;
  }
  const t = ticket(),
    seq = previewSeq,
    dep = department.value,
    id = ward.value;
  saving.value = true;
  try {
    const row = (await createBedSeries(body)).data;
    if (!current(t) || seq !== previewSeq || dep !== department.value || id !== ward.value) return;
    if (
      !auditMatches(row) ||
      !(await verifyBedSeries(row, dep, id)) ||
      row.status !== "draft" ||
      row.revision !== 1 ||
      row.collection_digest !== body.expected_collection_digest ||
      supportCanonical(row.snapshot?.request) !== supportCanonical(body.request)
    )
      throw new Error("捕获回执与完整请求、原病区或全部成员不一致");
    if (!current(t) || seq !== previewSeq) return;
    clearPreview();
    notice.value = "已捕获全部来源并保存草稿，尚未发布或运行预测。";
    emit("series-changed", row);
    await load();
  } catch (f) {
    if (current(t) && seq === previewSeq) {
      clearPreview();
      error.value = f.message || "当前集合已变化，须重新读取并逐件核实";
    }
  } finally {
    if (current(t) && seq === previewSeq) saving.value = false;
  }
}
async function inspect(original) {
  clearDetail();
  detailOpen.value = true;
  const t = ticket(),
    seq = detailSeq,
    key = query();
  try {
    const row = (
      await (props.governance
        ? getAdminBedSeriesDetail(original.series_id)
        : getBedSeriesDetail(original.series_id))
    ).data;
    if (!current(t) || seq !== detailSeq || key !== query() || !detailOpen.value) return;
    if (
      !auditMatches(row) ||
      !(await verifyBedSeries(row, original.department_id, original.ward_id, {
        auditOnly: props.governance,
      })) ||
      [
        "series_id",
        "content_hash",
        "governance_hash",
        "status",
        "revision",
        "projection_hash",
        "collection_digest",
      ].some((k) => row[k] !== original[k])
    )
      throw new Error("完整序列原件、公开投影或治理已变化，请重新查询");
    if (current(t) && seq === detailSeq && key === query() && detailOpen.value) detail.value = row;
  } catch (f) {
    if (current(t) && seq === detailSeq) {
      emit("invalidate");
      detailError.value = f.message || "冻结原件不能核对";
    }
  }
}
async function inspectSource(original) {
  clearSource();
  sourceOpen.value = true;
  const t = ticket(),
    seq = sourceSeq,
    pSeq = previewSeq;
  try {
    const row = (
      await (props.governance
        ? getAdminBedSource(original.source_record_id)
        : getBedSource(original.kind, original.source_record_id))
    ).data;
    if (!current(t) || seq !== sourceSeq || pSeq !== previewSeq || !sourceOpen.value) return;
    if (
      !auditMatches(row) ||
      !(await verifyBedSource(row, original.kind, original.department_id, original.ward_id, {
        auditOnly: props.governance,
      })) ||
      ["source_record_id", "content_hash", "governance_hash"].some((k) => row[k] !== original[k])
    )
      throw new Error("候选原件当前状态或范围已变化，请重新预览");
    if (current(t) && seq === sourceSeq && pSeq === previewSeq && sourceOpen.value)
      sourceDetail.value = row;
  } catch (f) {
    if (current(t) && seq === sourceSeq) {
      sourceDetail.value = null;
      sourceError.value = f.message || "原件当前授权不可用";
    }
  }
}
async function act(action) {
  const original = detail.value;
  if (
    !original ||
    acting.value ||
    !current(ticket()) ||
    (action === "revoke"
      ? !original.can_revoke || !revokeValid.value
      : !canReview.value || !bedReviewBasisValid(reviewBasis.value))
  )
    return;
  const t = ticket(),
    seq = detailSeq,
    key = query(),
    body =
      action === "revoke"
        ? { expected_revision: original.revision, reason: revokeReason.value }
        : {
            expected_revision: original.revision,
            expected_content_hash: original.content_hash,
            decision: action,
            review_basis_note: reviewBasis.value,
          };
  acting.value = true;
  try {
    const row = (
      await (action === "revoke" ? revokeBedSeries : reviewBedSeries)(original.series_id, body)
    ).data;
    if (!current(t) || seq !== detailSeq || key !== query() || !detailOpen.value) return;
    if (
      !auditMatches(row) ||
      !(await verifyBedSeries(row, original.department_id, original.ward_id, {
        auditOnly: props.governance,
      })) ||
      !(await verifyBedSeriesTransition(row, original, action, body))
    )
      throw new Error("本次治理CAS回执与完整原件或审核依据不一致");
    if (!current(t) || seq !== detailSeq || key !== query() || !detailOpen.value) return;
    detail.value = row;
    reviewBasis.value = revokeReason.value = "";
    emit("series-changed", row);
    await load();
  } catch (f) {
    if (current(t) && seq === detailSeq) {
      clearDetail();
      clearPreview();
      emit("invalidate");
      detailError.value = f.message || "当前治理授权无法核对，旧原文已清除";
    }
  } finally {
    if (current(t) && seq === detailSeq) acting.value = false;
  }
}
function sourceChanged() {
  emit("series-changed");
  clearPreview();
  detailOpen.value = false;
  clearDetail();
  notice.value = "相关原来源已变化，旧预览和选择已清除，须重读完整集合。";
  load();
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
    clearPreview();
    detailOpen.value = false;
    clearDetail();
    departmentOptions();
    load();
  },
  { flush: "sync" }
);
watch(
  [ward, status],
  () => {
    listSeq++;
    items.value = [];
    total.value = 0;
    page.value = 1;
    clearPreview();
    detailOpen.value = false;
    clearDetail();
    load();
  },
  { flush: "sync" }
);
watch([timezone, dateFrom, dateTo], clearPreview, { flush: "sync" });
watch(
  auth,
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
  max-height: 600px;
  overflow: auto;
}
.el-input {
  max-width: 350px;
  margin: 5px;
}
.el-select {
  min-width: 230px;
}
.el-button {
  margin: 6px 8px 6px 0;
}
.el-card {
  margin: 12px 0;
}
</style>
