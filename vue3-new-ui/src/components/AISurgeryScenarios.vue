<template>
  <section aria-label="完整手术排程场景">
    <el-alert
      :closable="false"
      type="info"
      title="仅在明确病例、有限开始时刻和共享阶段资源范围内产生候选；不预订、不改变旧排台、不授予岗位资格。"
    />
    <p v-if="error" role="alert">{{ error }}</p>
    <el-button :disabled="loading" @click="load">重新读取完整场景目录</el-button
    ><el-button :disabled="!canCreate || loading" @click="beginCreate"
      >按业务明确病例捕获新场景</el-button
    >
    <p v-if="!canCreate"
      >新建须业务父页面明确资源池与原申请全集，并具备当前运营录入权限。治理目录不猜患者或全院病例队列。</p
    >
    <el-table v-loading="loading" :data="rows" row-key="scenario_id"
      ><el-table-column prop="scenario_id" label="完整场景标识" min-width="220" /><el-table-column
        prop="as_of"
        label="原资料截止UTC"
        min-width="210"
      /><el-table-column label="治理状态"
        ><template #default="{ row }"
          >{{ surgerySourceStates[row.status] }} · v{{ row.revision }}</template
        ></el-table-column
      ><el-table-column label="操作" width="145"
        ><template #default="{ row }"
          ><el-button size="small" @click="inspect(row)">核对完整场景</el-button></template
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
    <article v-if="selected" aria-label="受审完整手术场景原件">
      <h3>{{ surgerySourceStates[selected.status] }} · {{ selected.scenario_id }}</h3
      ><p>原件SHA：{{ selected.content_hash }}；完整集合SHA：{{ selected.collection_digest }}</p>
      <p v-if="!selected.eligible"
        >当前不能执行新候选任务：{{
          selected.exclusion_reasons.join("；")
        }}。冻结原件资格与临床、真实运营验证分别核对。</p
      >
      <p v-if="selected.snapshot === null"
        >当前私有原件、本地身份映射及公开投影均已隐去，不恢复旧缓存正文。</p
      >
      <template v-else
        ><p
          >原病例 {{ selected.snapshot.request.cases.length }} 件，物理资源
          {{ selected.snapshot.request.resources.length }} 件，逐件审核根
          {{ selected.snapshot.request.members.length }}
          件。完整院内原件和匿名公开投影已逐字段核对；资料未知不补零。</p
        ><el-button @click="showOriginal = !showOriginal"
          >{{ showOriginal ? "收起" : "展开" }}完整院内场景原件</el-button
        ><el-input
          v-if="showOriginal"
          :model-value="JSON.stringify(selected, null, 2)"
          aria-label="完整院内场景原件"
          type="textarea"
          :rows="18"
          readonly
      /></template>
      <p
        ><el-button v-if="!governance" :disabled="!selectable" type="primary" @click="choose"
          >选择本条受审场景</el-button
        ><el-button
          v-if="governance && selected.can_review === true"
          @click="beginAction('publish')"
          >审核发布完整场景</el-button
        ><el-button v-if="governance && selected.can_review === true" @click="beginAction('reject')"
          >审核拒绝完整场景</el-button
        ><el-button v-if="selected.can_revoke === true" type="danger" @click="beginAction('revoke')"
          >按原版本撤销完整场景</el-button
        ></p
      >
    </article>
    <el-dialog
      :model-value="creating"
      title="明确完整排程问题与全部原件用途"
      width="min(1150px,97vw)"
      @update:model-value="(v) => !v && closeCreate()"
    >
      <template v-if="creating"
        ><p
          >原申请全集由业务页面给定：{{
            cohort.join("、")
          }}。截止时刻须不早于全部相关原件登记及发布时刻；不回填历史可得性。</p
        >
        <SurgeryFields
          v-model="period"
          :schema="captureSchema.$defs.PeriodSelection"
          :root="captureSchema"
          label="明确规划时区、日期与资料截止"
        />
        <el-button :disabled="!captureValid || loading" @click="capture"
          >读取全部当前相关原件与物理资源</el-button
        >
        <template v-if="preview && form"
          ><p
            >完整捕获UTC：{{ preview.captured_at }}；全部相关来源
            {{ preview.source_records.length }} 件，物理资源
            {{ preview.resources.length }} 件，请逐项填写用途和审核依据。</p
          >
          <p>请从当前记录中选择人员职责，并核对岗位资质、成本和时长。</p>
          <SurgeryFields
            :key="preview.collection_digest"
            v-model="form"
            :schema="formSchema"
            :root="formSchema"
            :lookups="lookups"
            :fixed-keys="fixedKeys"
            :locked-arrays="['members', 'resources', 'cases']"
            label="本件完整有限域与逐件审阅"
          />
        </template> </template
      ><template #footer
        ><el-button @click="closeCreate">关闭</el-button
        ><el-button :disabled="!formValid || loading" type="primary" @click="create"
          >保存整件草稿，等待独立审核</el-button
        ></template
      >
    </el-dialog>
    <el-dialog
      :model-value="!!action"
      title="独立完整场景治理"
      width="min(760px,94vw)"
      @update:model-value="(v) => !v && closeAction()"
      ><p>当前完整场景 {{ selected?.scenario_id }}，原版本 {{ selected?.revision }}。</p
      ><el-input
        v-model="basis"
        aria-label="本次完整场景治理依据"
        type="textarea"
        :rows="5"
        placeholder="至少20非空白字符；撤销最多1000字符，审核最多4000UTF8字节"
      /><template #footer
        ><el-button @click="closeAction">关闭</el-button
        ><el-button :disabled="!actionValid || loading" type="primary" @click="govern"
          >保存本次完整场景治理</el-button
        ></template
      ></el-dialog
    >
  </section>
</template>
<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from "vue";
import { useStore } from "vuex";
import SurgeryFields from "./AISurgerySources/SurgeryFields.vue";
import { supportCanonical, supportDigest, supportId } from "@/api/inpatientSupport";
import {
  getSurgerySourceOptions,
  surgerySourceStates,
  surgeryBasis,
  surgeryRevokeBasis,
  surgeryRequestValid,
} from "@/api/ai/surgerySources";
import {
  getSurgeryScenarios,
  getSurgeryScenario,
  previewSurgeryScenario,
  createSurgeryScenario,
  reviewSurgeryScenario,
  revokeSurgeryScenario,
  surgeryScenarioFormSchema,
  surgeryScenarioMetadataValid,
  surgeryScenarioRequestValid,
  verifySurgeryCollection,
  verifySurgeryScenario,
} from "@/api/ai/surgeryScenarios";
const props = defineProps({
    governance: { type: Boolean, default: false },
    poolId: { type: String, default: null },
    applicationIds: { type: Array, default: null },
    active: { type: Boolean, default: true },
  }),
  emit = defineEmits(["select", "scenario-changed", "invalidate"]),
  store = useStore();
const rows = ref([]),
  page = ref(1),
  total = ref(0),
  selected = ref(null),
  showOriginal = ref(false),
  loading = ref(false),
  error = ref(""),
  options = ref(null),
  creating = ref(false),
  period = ref({}),
  preview = ref(null),
  form = ref(null),
  action = ref(null),
  basis = ref("");
let epoch = 0,
  alive = true,
  wasDeactivated = false,
  observedBoundary = false;
const captureSchema = surgeryScenarioFormSchema("CaptureRequest"),
  formSchema = surgeryScenarioFormSchema("ScenarioCreate"),
  fixedKeys = [
    "pool_id",
    "expected_capture_digest",
    "application_id",
    "source_record_id",
    "source_kind",
    "expected_content_hash",
    "expected_governance_hash",
    "expected_resource_hash",
    "expected_membership_id",
    "expected_membership_hash",
    "expected_membership_governance_hash",
    "resource_ids",
    "slot_id",
  ];
// Period belongs to the preceding explicit capture form. Its full value remains
// in the submitted object; hidden technical properties are never dropped.
delete formSchema.properties.period;
const cohort = computed(() => (Array.isArray(props.applicationIds) ? props.applicationIds : [])),
  cohortScopeValid = computed(
    () =>
      props.applicationIds === null ||
      (Array.isArray(props.applicationIds) &&
        props.applicationIds.length <= 256 &&
        new Set(props.applicationIds).size === props.applicationIds.length &&
        props.applicationIds.every(supportId))
  );
const cohortValid = computed(
    () =>
      Array.isArray(props.applicationIds) &&
      props.applicationIds.length > 0 &&
      props.applicationIds.length <= 256 &&
      new Set(props.applicationIds).size === props.applicationIds.length &&
      props.applicationIds.every(supportId)
  ),
  captureBody = computed(() => ({
    pool_id: props.poolId,
    period: period.value,
    application_ids: [...cohort.value].sort(),
  }));
const canCreate = computed(
    () =>
      props.active &&
      cohortValid.value &&
      supportId(props.poolId) &&
      options.value?.can_record_operational === true &&
      Array.isArray(options.value.pools) &&
      options.value.pools.some((p) => p.pool_id === props.poolId)
  ),
  captureValid = computed(
    () => canCreate.value && surgeryScenarioRequestValid("CaptureRequest", captureBody.value)
  ),
  formValid = computed(
    () =>
      creating.value &&
      canCreate.value &&
      !!preview.value &&
      !!form.value &&
      supportCanonical(preview.value.request) === supportCanonical(captureBody.value) &&
      supportCanonical(form.value?.period) === supportCanonical(preview.value.request.period) &&
      surgeryScenarioRequestValid("ScenarioCreate", form.value, preview.value)
  ),
  actionValid = computed(() =>
    action.value === "revoke" ? surgeryRevokeBasis(basis.value) : surgeryBasis(basis.value)
  );
const selectable = computed(
  () =>
    selected.value?.audit_only === false &&
    selected.value.eligible === true &&
    cohortScopeValid.value &&
    (props.applicationIds === null ||
      supportCanonical(
        selected.value.snapshot.request.cases.map((c) => c.application_id).sort()
      ) === supportCanonical([...cohort.value].sort()))
);
const lookups = computed(() => {
  if (!preview.value) return {};
  const all = preview.value.source_records,
    refs = (kind) =>
      all
        .filter((r) => r.metadata.source_kind === kind && r.metadata.eligible_for_new_use)
        .map((r) => ({
          value: {
            source_record_id: r.metadata.source_record_id,
            expected_content_hash: r.metadata.content_hash,
            expected_governance_hash: r.metadata.governance_hash,
          },
          label:
            kind + " · 原申请" + r.metadata.application_id + " · " + r.metadata.source_record_id,
          applicationId: r.metadata.application_id,
        }));
  return {
    requirements: refs("case_requirements"),
    duration_estimate: refs("case_duration_estimate"),
    resource_id: preview.value.resources.map((r) => ({
      value: r.resource_id,
      label: r.original.payload.label + " · " + r.resource_kind + " · " + r.resource_id,
      kind: r.resource_kind,
    })),
    duty_source: all
      .filter((r) => r.capsule?.eligible_for_new_use && r.capsule.payload?.record_type === "duty")
      .map((r) => ({
        value: {
          source_record_id: r.metadata.source_record_id,
          expected_content_hash: r.metadata.content_hash,
          expected_governance_hash: r.metadata.governance_hash,
        },
        label:
          "原职责 " +
          r.capsule.payload.start_at +
          " 至 " +
          r.capsule.payload.end_at +
          " · " +
          r.metadata.source_record_id,
        resourceId: r.metadata.resource_id,
      })),
  };
});
function boundary() {
  return JSON.stringify([
    store.state.user.accessToken,
    store.getters["user/permissions"],
    props.active,
    props.governance,
    props.poolId,
    props.applicationIds === null
      ? null
      : cohortScopeValid.value
        ? [...cohort.value].sort()
        : "invalid-explicit-cohort",
  ]);
}
function ticket() {
  return { epoch: ++epoch, boundary: boundary() };
}
function current(t) {
  return (
    alive &&
    props.active &&
    !!store.state.user.accessToken &&
    t.epoch === epoch &&
    t.boundary === boundary()
  );
}
function closeCreate() {
  epoch++;
  loading.value = false;
  creating.value = false;
  preview.value = null;
  form.value = null;
  period.value = {};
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
  error.value = "";
  closeCreate();
  closeAction();
}
function failed(t, e) {
  if (!current(t)) return;
  clear();
  error.value = e?.message || "完整场景或当前授权不可用";
  emit("invalidate");
}
async function load() {
  clear();
  options.value = null;
  if (!cohortScopeValid.value) {
    error.value = "业务原申请全集类型或标识无效，未读取场景";
    return;
  }
  if (
    !props.active ||
    !store.state.user.accessToken ||
    (!props.governance && !supportId(props.poolId))
  )
    return;
  const t = ticket();
  loading.value = true;
  try {
    const [list, opt] = await Promise.all([
      getSurgeryScenarios({
        ...(props.poolId ? { pool_id: props.poolId } : {}),
        page: page.value,
        page_size: 20,
      }),
      getSurgerySourceOptions(),
    ]);
    if (!current(t)) return;
    const d = list.data;
    if (
      !d ||
      !Array.isArray(d.items) ||
      !Number.isSafeInteger(d.total) ||
      d.total < 0 ||
      d.page !== page.value ||
      d.page_size !== 20 ||
      d.items.length > 20 ||
      !d.items.every((r) => surgeryScenarioMetadataValid(r, { poolId: props.poolId }))
    )
      throw new Error("场景元数据目录与当前完整类型、资源池或分页不一致");
    rows.value = d.items;
    total.value = d.total;
    options.value = opt.data;
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
async function inspect(row) {
  selected.value = null;
  showOriginal.value = false;
  closeAction();
  const t = ticket();
  loading.value = true;
  try {
    const value = (await getSurgeryScenario(row.scenario_id, { audit_only: props.governance }))
      .data;
    if (!current(t)) return;
    if (
      value?.scenario_id !== row.scenario_id ||
      value.content_hash !== row.content_hash ||
      !(await verifySurgeryScenario(value, { poolId: props.poolId, auditOnly: props.governance }))
    )
      throw new Error("场景完整原件、当前范围、匿名投影或本地映射与所选元数据不符");
    if (current(t)) selected.value = value;
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
function choose() {
  if (selectable.value) emit("select", JSON.parse(JSON.stringify(selected.value)));
}
function beginCreate() {
  if (!canCreate.value) return;
  closeCreate();
  selected.value = null;
  creating.value = true;
  emit("invalidate");
}
async function capture() {
  if (!captureValid.value) return;
  preview.value = null;
  form.value = null;
  const body = JSON.parse(JSON.stringify(captureBody.value)),
    t = ticket();
  loading.value = true;
  try {
    const value = (await previewSurgeryScenario(body)).data;
    if (
      !current(t) ||
      !creating.value ||
      supportCanonical(body) !== supportCanonical(captureBody.value)
    )
      return;
    if (!(await verifySurgeryCollection(value, body)))
      throw new Error("完整捕获存在截止后才可得原件、范围变化、缺漏或不一致，请按真实时刻重新读取");
    if (
      !current(t) ||
      !creating.value ||
      supportCanonical(body) !== supportCanonical(captureBody.value)
    )
      return;
    preview.value = value;
    form.value = {
      pool_id: props.poolId,
      period: body.period,
      expected_capture_digest: value.collection_digest,
      person_partition: {
        resource_ids: value.resources
          .filter((r) => r.resource_kind === "person")
          .map((r) => r.resource_id),
      },
      members: value.member_manifest.map((m) => ({
        source_record_id: m.source_record_id,
        source_kind: m.source_kind,
        expected_content_hash: m.content_hash,
        expected_governance_hash: m.governance_hash,
      })),
      cases: body.application_ids.map((application_id) => ({ application_id })),
      resources: value.resources.map((r) => ({
        resource_id: r.resource_id,
        expected_resource_hash: r.content_hash,
        expected_membership_id: r.membership.membership_id,
        expected_membership_hash: r.membership.content_hash,
        expected_membership_governance_hash: r.membership.governance_hash,
        ...(r.resource_kind === "person"
          ? {}
          : { work_policy_review: null, all_locations_duty_coverage: null }),
      })),
    };
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
function seedDemand(slot_id) {
  return { slot_id };
}
watch(
  () => form.value?.cases.map((c) => c.requirements?.source_record_id),
  (values, previous) => {
    if (!values || !preview.value) return;
    for (const [index, id] of values.entries()) {
      if (!id || previous?.[index] === id) continue;
      const c = form.value.cases[index],
        raw = preview.value.source_records.find((r) => r.metadata.source_record_id === id)?.original
          ?.payload;
      if (!raw) continue;
      c.room = seedDemand(raw.room.slot_id);
      c.roles = raw.roles.map((d) => seedDemand(d.slot_id));
      c.equipment = raw.equipment.map((d) => seedDemand(d.slot_id));
    }
  }
);
watch(
  () => supportCanonical(period.value),
  () => {
    epoch++;
    loading.value = false;
    preview.value = null;
    form.value = null;
    if (creating.value) emit("invalidate");
  },
  { flush: "sync" }
);
async function create() {
  if (!formValid.value) return;
  const body = JSON.parse(JSON.stringify(form.value)),
    t = ticket();
  loading.value = true;
  try {
    const value = (await createSurgeryScenario(body)).data;
    if (!current(t)) return;
    if (
      value?.status !== "draft" ||
      !(await verifySurgeryScenario(value, { poolId: props.poolId })) ||
      supportCanonical(value.snapshot.request) !== supportCanonical(body)
    )
      throw new Error("新完整场景草稿未绑定本次全部原件与有限候选");
    if (!current(t)) return;
    closeCreate();
    selected.value = value;
    emit("scenario-changed", { scenario_id: value.scenario_id, pool_id: value.pool_id });
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
function beginAction(value) {
  if (
    !selected.value ||
    (value === "revoke"
      ? selected.value.can_revoke !== true
      : !props.governance || selected.value.can_review !== true)
  )
    return;
  action.value = value;
  basis.value = "";
}
async function govern() {
  if (!selected.value || !actionValid.value) return;
  const original = selected.value,
    value = action.value,
    body = {
      expected_revision: original.revision,
      expected_content_hash: original.content_hash,
      basis_note: basis.value,
      ...(value === "revoke" ? {} : { decision: value }),
    };
  if (!surgeryRequestValid(value === "revoke" ? "SourceRevoke" : "SourceReview", body)) return;
  const t = ticket();
  loading.value = true;
  try {
    const row = (
      await (value === "revoke" ? revokeSurgeryScenario : reviewSurgeryScenario)(
        original.scenario_id,
        body
      )
    ).data;
    if (!current(t)) return;
    if (
      row?.scenario_id !== original.scenario_id ||
      row.content_hash !== original.content_hash ||
      row.revision !== original.revision + 1 ||
      row.status !==
        (value === "revoke" ? "revoked" : value === "publish" ? "published" : "rejected") ||
      !(await verifySurgeryScenario(row, { poolId: props.poolId }))
    )
      throw new Error("完整场景治理回执不对应本次原ID、版本或完整投影");
    if (!current(t)) return;
    const before = Object.fromEntries(
        [
          "status",
          "revision",
          "reviewed_by",
          "reviewed_at",
          "review_basis_note",
          "revoked_by",
          "revoked_at",
          "revoke_reason",
        ].map((key) => [key, original[key]])
      ),
      expected =
        value === "revoke"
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
    if ((await supportDigest(expected)) !== row.governance_hash)
      throw new Error("完整场景治理依据未绑定本次明确提交");
    if (!current(t)) return;
    closeAction();
    selected.value = row;
    showOriginal.value = false;
    emit("scenario-changed", { scenario_id: row.scenario_id, pool_id: row.pool_id });
  } catch (e) {
    failed(t, e);
  } finally {
    if (current(t)) loading.value = false;
  }
}
watch(
  [
    () => store.state.user.accessToken,
    () => JSON.stringify(store.getters["user/permissions"]),
    () => props.active,
    () => props.governance,
    () => props.poolId,
    () => JSON.stringify(props.applicationIds),
  ],
  () => {
    const invalidate = observedBoundary;
    observedBoundary = true;
    page.value = 1;
    clear();
    if (invalidate) emit("invalidate");
    load();
  },
  { flush: "sync", immediate: true }
);
onActivated(() => {
  if (wasDeactivated) {
    wasDeactivated = false;
    load();
  }
});
onDeactivated(() => {
  wasDeactivated = true;
  clear();
});
onBeforeUnmount(() => {
  alive = false;
  clear();
});
</script>
<style scoped>
p {
  line-height: 1.7;
  overflow-wrap: anywhere;
}
article {
  border: 1px solid #dcdfe6;
  padding: 16px;
  margin-top: 16px;
}
.el-pagination {
  margin: 12px 0;
}
</style>
