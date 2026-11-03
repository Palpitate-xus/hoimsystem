<template>
  <section aria-label="成人AKI评估来源登记与选择">
    <p v-if="!allowed">请先选择有权限的患者、原住院和冻结观测窗。</p>
    <template v-else>
      <p
        >患者 #{{ patientId }} · 原住院 {{ admissionId }} · 原窗
        {{ windowId }}。只登记明确原来源及人工声明，不自动选基线、补体重、推断RRT或发起计算。</p
      >
      <el-select
        v-model="selectedId"
        clearable
        :disabled="loading || checking || creating || revoking"
        aria-label="待计算成人AKI评估来源"
        placeholder="明确选择已登记原评估"
        ><el-option
          v-for="row in sources"
          :key="row.assessment_id"
          :value="row.assessment_id"
          :disabled="row.status !== 'active' || row.eligible !== true"
          :label="`${row.evaluation_at} · ${row.assessment_id} · ${row.status === 'active' ? '活动来源' : '已撤销'}`"
      /></el-select>
      <el-button :loading="loading" :disabled="creating || revoking" @click="loadSources"
        >刷新成人AKI评估目录</el-button
      ><p>当前原窗目录共 {{ total ?? "未知" }} 项。</p
      ><el-pagination
        v-if="total > 50"
        v-model:current-page="page"
        :page-size="50"
        :total="total"
        layout="prev,pager,next"
        @current-change="loadSources"
      />
      <p v-if="error" role="alert">{{ error }}</p
      ><p v-if="notice">{{ notice }}</p>
      <template v-if="selected"
        ><p
          >已核对 {{ selected.assessment_id }} · {{ selected.content_hash }}；评估时刻
          {{ selected.evaluation_at }}，生成时仍复核原资料。</p
        ><el-button @click="detailOpen = true">核对所选成人AKI原来源</el-button
        ><template v-if="selected.can_revoke === true"
          ><el-input
            v-model="revokeReason"
            aria-label="成人AKI评估撤销依据"
            placeholder="明确填写撤销原因"
            maxlength="1000"
          /><el-button
            type="danger"
            :loading="revoking"
            :disabled="!revokeReason.trim()"
            @click="revoke"
            >撤销所选成人AKI评估</el-button
          ></template
        ></template
      >
      <el-collapse
        ><el-collapse-item title="登记明确原资料的成人AKI评估来源">
          <el-button :loading="candidateLoading" :disabled="creating" @click="loadCandidates"
            >读取本窗AKI原来源与审核规则</el-button
          >
          <p>请确认各SCr检验的项目及血清/血浆标本类型。尿量按完整记录区间计算平均值。</p>
          <el-form label-position="top" :disabled="creating" @submit.prevent>
            <el-form-item label="固定审核规则"
              ><el-select
                v-model="form.profileId"
                clearable
                aria-label="成人AKI审核规则版本"
                placeholder="明确选择已发布KDIGO 2012版本"
                ><el-option
                  v-for="row in profiles"
                  :key="row.rule_profile_id"
                  :value="row.rule_profile_id"
                  :label="`${row.name} · ${row.rule_id} · v${row.revision}`" /></el-select
            ></el-form-item>
            <el-form-item label="本次评估时刻（UTC）"
              ><el-input
                v-model="form.evaluation_at"
                aria-label="成人AKI评估时刻UTC"
                placeholder="明确填写，例如2026-10-20T08:30:00.123456Z；不自动使用当前时刻"
            /></el-form-item>
            <el-form-item label="评估时年龄（整岁）"
              ><el-input
                v-model="form.age"
                aria-label="成人AKI评估时年龄"
                inputmode="numeric"
                placeholder="明确填写0至130；未满18岁只保留超出范围事实" /></el-form-item
            ><el-input
              v-model="form.age_basis_note"
              type="textarea"
              aria-label="成人AKI原年龄核实依据"
              maxlength="1000"
              placeholder="至少20字，记录评估时年龄原依据"
            />
            <p v-if="!canSign"
              >当前服务回执未授予临床签署能力；可登记尿量资料并保留RRT未知，或选择已有临床人员核实的评估。不由管理角色自行取得资格。</p
            >
            <div aria-label="成人AKI明确肌酐来源">
              <el-form-item label="明确index肌酐"
                ><el-select
                  v-model="form.indexId"
                  clearable
                  :disabled="!canSign"
                  aria-label="成人AKI index肌酐"
                  placeholder="不自动选择最近值"
                  ><el-option
                    v-for="row in creatinines"
                    :key="row.lab_source_id"
                    :value="row.lab_source_id"
                    :label="labLabel(row)" /></el-select
              ></el-form-item>
              <el-form-item label="明确48小时比较肌酐"
                ><el-select
                  v-model="form.comparisonId"
                  clearable
                  :disabled="!canSign"
                  aria-label="成人AKI 48小时比较肌酐"
                  placeholder="明确选择原比较值或留空保留未知"
                  ><el-option
                    v-for="row in creatinines"
                    :key="row.lab_source_id"
                    :value="row.lab_source_id"
                    :label="labLabel(row)" /></el-select
              ></el-form-item>
              <el-form-item label="基线策略"
                ><el-select
                  v-model="form.baseline_mode"
                  aria-label="成人AKI基线策略"
                  placeholder="明确选择，不默认已知基线"
                  ><el-option label="未知基线" value="unknown" /><template v-if="canSign"
                    ><el-option label="已观测7日内基线" value="observed_within_7d" /><el-option
                      label="较早原基线及临床确认7日内急性升高"
                      value="presumed_within_7d" /></template></el-select
              ></el-form-item>
              <el-form-item label="基线原住院目录"
                ><el-select
                  v-model="baselineAdmission"
                  clearable
                  :disabled="!canSign || candidateLoading"
                  aria-label="成人AKI基线原住院"
                  placeholder="当前原住院目录；较早原住院须明确选择再读取"
                  ><el-option
                    v-for="row in baselineAdmissions"
                    :key="row.admission_id"
                    :value="row.admission_id"
                    :label="`${row.admission_no || row.admission_id} · ${row.admission_id}`" /></el-select
                ><el-button
                  :loading="baselineLoading"
                  :disabled="!canSign || !candidatesWindowHash"
                  @click="loadBaseline"
                  >读取明确原住院基线目录</el-button
                ></el-form-item
              >
              <p
                >基线候选只说明原患者及原住院已获读取授权；不能自动证明基线适用，也不会把另一住院来源改挂当前住院。</p
              >
              <el-form-item label="明确原基线肌酐"
                ><el-select
                  v-model="form.baselineId"
                  clearable
                  :disabled="!canSign || baselineLoading"
                  aria-label="成人AKI明确基线肌酐"
                  placeholder="明确选择，不用最低、正常上限或估计值"
                  ><el-option
                    v-for="row in baselines"
                    :key="row.lab_source_id"
                    :value="row.lab_source_id"
                    :label="`${labLabel(row)} · 原住院 ${row.admission_id}`" /></el-select></el-form-item
              ><p>基线目录共 {{ baselineTotal ?? "未知" }} 项，当前页 {{ baselinePage }}。</p
              ><el-pagination
                v-if="baselineTotal > 50"
                v-model:current-page="baselinePage"
                :page-size="50"
                :total="baselineTotal"
                layout="prev,pager,next"
                @current-change="loadBaseline"
              />
              <el-table :data="chosenCreatinines" aria-label="成人AKI待登记原肌酐"
                ><el-table-column prop="label" label="明确用途" /><el-table-column
                  label="原数据库值"
                  ><template #default="{ row }"
                    >{{ rawLab(row.item).value_num ?? rawLab(row.item).value_text ?? "未提供" }}
                    {{ rawLab(row.item).unit ?? "" }}</template
                  ></el-table-column
                ><el-table-column
                  prop="item.collected_at_utc"
                  label="人工核实原采样UTC"
                  min-width="220" /><el-table-column
                  prop="item.admission_id"
                  label="原住院"
                  min-width="250"
              /></el-table>
              <template v-if="canSign"
                ><el-checkbox v-model="form.serum_creatinine_confirmed"
                  >我已逐项核实所选index、比较值和基线均为实际血清或血浆肌酐，且原标本与项目身份适合比较</el-checkbox
                ><el-input
                  v-model="form.creatinine_review_note"
                  type="textarea"
                  aria-label="成人AKI肌酐用途临床依据"
                  maxlength="1000"
                  placeholder="选择肌酐时至少20字，记录每项原用途和比较身份核实依据" /><template
                  v-if="form.baseline_mode === 'presumed_within_7d'"
                  ><el-checkbox v-model="form.baseline_rise_within_7d_confirmed"
                    >我已核实较早原来源适合作为基线，并有7日内急性升高的独立临床依据</el-checkbox
                  ><el-input
                    v-model="form.baseline_review_note"
                    type="textarea"
                    aria-label="成人AKI近期升高与较早基线临床依据"
                    maxlength="1000"
                    placeholder="至少20字，说明近期肌酐升高的核实依据" /></template
              ></template>
            </div>
            <el-form-item label="明确原体重点"
              ><el-select
                v-model="form.weightId"
                clearable
                aria-label="成人AKI原体重点"
                placeholder="不补最近、历史默认或理想体重"
                ><el-option
                  v-for="row in weights"
                  :key="row.observation_id"
                  :value="row.observation_id"
                  :label="weightLabel(row)" /></el-select></el-form-item
            ><el-checkbox v-model="form.weight_applicability_confirmed"
              >我已核实该实际测量体重适用于整个所选尿量区间</el-checkbox
            ><el-input
              v-model="form.weight_basis_note"
              type="textarea"
              aria-label="成人AKI整段体重适用依据"
              maxlength="1000"
              placeholder="确认整段适用时至少20字；0原值不能作为分母"
            />
            <el-form-item label="明确原尿量区间"
              ><el-select
                v-model="form.urineIds"
                multiple
                :multiple-limit="64"
                aria-label="成人AKI原尿量区间"
                placeholder="逐项选择原完整区间，不自动全选、裁剪或分摊"
                ><el-option
                  v-for="row in urine"
                  :key="row.interval_id"
                  :value="row.interval_id"
                  :label="urineLabel(row)" /></el-select></el-form-item
            ><p>每次最多选择64个区间。区间重叠、间隙或收集不完整时，尿量分期显示为未知。</p>
            <el-form-item label="RRT原临床状态"
              ><el-select
                v-model="form.rrt_status"
                aria-label="成人AKI RRT临床声明"
                placeholder="明确选择，不默认未启动"
                ><el-option label="未知，不作临床阴性声明" value="unknown" /><template
                  v-if="canSign"
                  ><el-option label="临床核实未启动" value="not_initiated" /><el-option
                    label="临床核实因AKI新启动急性RRT"
                    value="acute_initiated_for_aki" /><el-option
                    label="维持性RRT（超出新发AKI范围）"
                    value="maintenance" /></template></el-select
            ></el-form-item>
            <template v-if="canSign && form.rrt_status && form.rrt_status !== 'unknown'"
              ><el-input
                v-if="form.rrt_status !== 'not_initiated'"
                v-model="form.rrt_started_at"
                aria-label="成人AKI RRT原启动UTC"
                placeholder="新启动时须明确原UTC，不从医嘱推定；未启动留空" /><el-checkbox
                v-if="form.rrt_status === 'acute_initiated_for_aki'"
                v-model="form.rrt_acute_aki_confirmed"
                >我已核实为因AKI新启动急性RRT，非维持性治疗或仅有医嘱</el-checkbox
              ><el-input
                v-model="form.rrt_basis_note"
                type="textarea"
                aria-label="成人AKI RRT原临床依据"
                maxlength="1000"
                placeholder="至少20字，记录明确原临床事实依据"
            /></template>
            <p v-if="formError" role="alert">{{ formError }}</p
            ><el-button type="primary" :loading="creating" :disabled="!canCreate" @click="create"
              >仅登记成人AKI评估来源</el-button
            >
          </el-form>
        </el-collapse-item></el-collapse
      >
    </template>
    <el-dialog v-model="detailOpen" title="成人AKI原评估来源复核" width="min(1150px,96vw)"
      ><ai-aki-findings
        v-if="allowed && selected"
        :source="selected.specialist_source"
        :scope="selected"
        :expected-patient-id="patientId"
        :expected-admission-id="admissionId"
        @inspect="$emit('inspect', $event)"
    /></el-dialog>
  </section>
</template>
<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from "vue";
import { useStore } from "vuex";
import AiAkiFindings from "@/components/AIAkiFindings/index.vue";
import {
  akiAssessmentMatches,
  akiCanonical,
  createAkiAssessment,
  getAkiAssessment,
  getAkiAssessments,
  getAkiCandidates,
  revokeAkiAssessment,
} from "@/api/aiAki";
import { labSourceMatches } from "@/api/inpatientLaboratory";
import { observationTime } from "@/api/inpatientObservations";
const props = defineProps({
  patientId: { type: Number, required: true },
  admissionId: { type: String, required: true },
  windowId: { type: String, required: true },
  active: { type: Boolean, default: true },
});
const emit = defineEmits(["selection", "availability", "inspect"]),
  store = useStore();
const roles = computed(() => store.getters["user/permissions"] || []),
  allowed = computed(
    () =>
      props.active &&
      !!store.state.user.accessToken &&
      Number.isSafeInteger(props.patientId) &&
      props.patientId > 0 &&
      !!props.admissionId &&
      !!props.windowId &&
      roles.value.some((role) =>
        ["nurse", "doctor", "director", "admin", "super_admin"].includes(role)
      )
  );
const blank = () => ({
  profileId: "",
  evaluation_at: "",
  age: "",
  age_basis_note: "",
  indexId: "",
  comparisonId: "",
  baselineId: "",
  baseline_mode: "",
  serum_creatinine_confirmed: false,
  creatinine_review_note: "",
  baseline_rise_within_7d_confirmed: false,
  baseline_review_note: "",
  weightId: "",
  weight_applicability_confirmed: false,
  weight_basis_note: "",
  urineIds: [],
  rrt_status: "",
  rrt_started_at: "",
  rrt_acute_aki_confirmed: false,
  rrt_basis_note: "",
});
const form = ref(blank()),
  sources = ref([]),
  page = ref(1),
  total = ref(null),
  selectedId = ref(""),
  selected = ref(null),
  detailOpen = ref(false),
  revokeReason = ref(""),
  error = ref(""),
  notice = ref(""),
  loading = ref(false),
  checking = ref(false),
  creating = ref(false),
  revoking = ref(false),
  candidateLoading = ref(false),
  baselineLoading = ref(false);
const creatinines = ref([]),
  baselines = ref([]),
  weights = ref([]),
  urine = ref([]),
  profiles = ref([]),
  baselineAdmissions = ref([]),
  baselineAdmission = ref(""),
  baselinePage = ref(1),
  baselineTotal = ref(null),
  candidatesWindowHash = ref(""),
  canSignResponse = ref(false);
let epoch = 0,
  listSequence = 0,
  detailSequence = 0,
  candidateSequence = 0,
  baselineSequence = 0,
  inactive = false;
const scopeKey = () =>
  JSON.stringify([
    props.patientId,
    props.admissionId,
    props.windowId,
    props.active,
    store.state.user.accessToken,
    roles.value,
  ]);
const capture = () => ({
    epoch,
    key: scopeKey(),
    patientId: props.patientId,
    admissionId: props.admissionId,
    windowId: props.windowId,
  }),
  current = (ticket) =>
    ticket.epoch === epoch && ticket.key === scopeKey() && allowed.value && !inactive;
const query = (ticket) => ({
  patient_id: ticket.patientId,
  admission_id: ticket.admissionId,
  window_id: ticket.windowId,
});
const canSign = computed(
  () =>
    canSignResponse.value &&
    roles.value.some((role) => ["doctor", "director", "super_admin"].includes(role))
);
const rawLab = (row) => row?.snapshot?.original?.observation || {};
const labLabel = (row) =>
  `${row.collected_at_utc} · ${rawLab(row).value_num ?? rawLab(row).value_text ?? "未提供"} ${rawLab(row).unit ?? ""} · ${row.lab_source_id}`;
const weightLabel = (row) =>
  `${row.observed_at} · ${row.payload.measurements.body_weight.value ?? `未测（${row.payload.measurements.body_weight.absent_reason}）`} kg · ${row.observation_id}`;
const urineLabel = (row) =>
  `${row.start_at} 至 ${row.end_at} · ${row.payload.volume_ml ?? `未测（${row.payload.absent_reason}）`} mL · ${row.payload.collection_completeness} · ${row.interval_id}`;
const chosenCreatinines = computed(() =>
  [
    ["index", creatinines.value.find((row) => row.lab_source_id === form.value.indexId)],
    ["48小时比较", creatinines.value.find((row) => row.lab_source_id === form.value.comparisonId)],
    ["基线", baselines.value.find((row) => row.lab_source_id === form.value.baselineId)],
  ]
    .filter(([, row]) => row)
    .map(([label, item]) => ({ label, item }))
);
function clearSelection() {
  detailSequence++;
  selectedId.value = "";
  selected.value = null;
  checking.value = false;
  detailOpen.value = false;
  revokeReason.value = "";
  emit("selection", null);
  emit("availability", false);
}
function reset() {
  epoch++;
  listSequence++;
  candidateSequence++;
  baselineSequence++;
  clearSelection();
  form.value = blank();
  sources.value = [];
  creatinines.value = [];
  baselines.value = [];
  weights.value = [];
  urine.value = [];
  profiles.value = [];
  baselineAdmissions.value = [];
  baselineAdmission.value = "";
  baselinePage.value = page.value = 1;
  baselineTotal.value = total.value = null;
  candidatesWindowHash.value = "";
  canSignResponse.value = false;
  loading.value =
    checking.value =
    candidateLoading.value =
    baselineLoading.value =
    creating.value =
    revoking.value =
      false;
  error.value = notice.value = "";
}
const explicitUtc = (value) => {
  const time = observationTime(value);
  if (!/(?:Z|\+00:00)$/.test(time.text))
    throw new Error("本次评估和RRT启动时刻须明确填写UTC，不自动改写原输入");
  return time.text;
};
function payload() {
  const draft = form.value,
    ticket = capture();
  if (
    !candidatesWindowHash.value ||
    !profiles.value.some((row) => row.rule_profile_id === draft.profileId)
  )
    throw new Error("先读取原窗口资料并明确选择已发布规则");
  const evaluation = explicitUtc(draft.evaluation_at);
  if (
    !/^(?:0|[1-9]\d{0,2})$/.test(draft.age) ||
    Number(draft.age) > 130 ||
    draft.age_basis_note.trim().length < 20
  )
    throw new Error("明确填写原评估时整岁年龄及至少20字依据，不按今天或空值补0");
  if (!draft.rrt_status || !draft.baseline_mode)
    throw new Error("基线与RRT状态须明确选择，未知不能默认成未启动或已知基线");
  const refLab = (id, directory) => {
    if (!id) return null;
    const row = directory.find((item) => item.lab_source_id === id);
    if (!row) throw new Error("所选原肌酐已不在当前核对目录");
    return { lab_source_id: id, expected_content_hash: row.content_hash };
  };
  const index = refLab(draft.indexId, creatinines.value),
    comparison = refLab(draft.comparisonId, creatinines.value),
    baseline = refLab(draft.baselineId, baselines.value),
    anyLab = !!(index || comparison || baseline);
  if (
    baseline &&
    draft.baseline_mode !== "presumed_within_7d" &&
    baselines.value.find((row) => row.lab_source_id === draft.baselineId).admission_id !==
      ticket.admissionId
  )
    throw new Error(
      "仅明确较早基线及临床近期升高策略可引用另一原住院；观察基线须来自本次原住院窗口"
    );
  if (
    anyLab &&
    (!canSign.value ||
      !draft.serum_creatinine_confirmed ||
      draft.creatinine_review_note.trim().length < 20)
  )
    throw new Error("所选肌酐用途须由有实际资格的临床人员逐项确认，并填写至少20字依据");
  if (
    draft.baseline_mode === "presumed_within_7d" &&
    (!canSign.value ||
      !baseline ||
      !draft.baseline_rise_within_7d_confirmed ||
      draft.baseline_review_note.trim().length < 20)
  )
    throw new Error("较早原基线须明确选择并有近期急性升高的独立临床确认和依据");
  const weight = draft.weightId
    ? weights.value.find((row) => row.observation_id === draft.weightId)
    : null;
  if (draft.weightId && !weight) throw new Error("原体重已不在当前核对目录");
  if (
    draft.weight_applicability_confirmed &&
    (!weight || draft.weight_basis_note.trim().length < 20)
  )
    throw new Error("整段体重适用声明须有实际原体重点和至少20字依据");
  const intervals = draft.urineIds.map((id) => {
    const row = urine.value.find((item) => item.interval_id === id);
    if (!row) throw new Error("原尿量区间已不在当前核对目录");
    return { interval_id: id, expected_content_hash: row.content_hash };
  });
  if (intervals.length > 64) throw new Error("本软件一次最多登记64个原区间，不截断所选来源");
  const clinicalRrt = draft.rrt_status !== "unknown",
    acute = draft.rrt_status === "acute_initiated_for_aki";
  if (
    clinicalRrt &&
    (!canSign.value ||
      draft.rrt_basis_note.trim().length < 20 ||
      (acute && (!draft.rrt_acute_aki_confirmed || !draft.rrt_started_at)))
  )
    throw new Error("RRT事实须有实际临床资格、明确原依据；新急性启动另须原启动UTC与AKI用途确认");
  return {
    ...query(ticket),
    expected_window_hash: candidatesWindowHash.value,
    rule_profile_id: draft.profileId,
    expected_rule_profile_hash: profiles.value.find(
      (row) => row.rule_profile_id === draft.profileId
    ).content_hash,
    evaluation_at: evaluation,
    age_at_evaluation_years: Number(draft.age),
    age_basis_note: draft.age_basis_note.trim(),
    index_creatinine: index,
    comparison_48h: comparison,
    baseline_creatinine: baseline,
    baseline_mode: draft.baseline_mode,
    serum_creatinine_confirmed: anyLab && draft.serum_creatinine_confirmed,
    creatinine_review_note: anyLab ? draft.creatinine_review_note.trim() : null,
    baseline_rise_within_7d_confirmed:
      draft.baseline_mode === "presumed_within_7d" ? draft.baseline_rise_within_7d_confirmed : null,
    baseline_review_note:
      draft.baseline_mode === "presumed_within_7d" ? draft.baseline_review_note.trim() : null,
    weight_point: weight
      ? { observation_id: weight.observation_id, expected_content_hash: weight.content_hash }
      : null,
    weight_applicability_confirmed: draft.weight_applicability_confirmed,
    weight_basis_note: draft.weight_applicability_confirmed ? draft.weight_basis_note.trim() : null,
    urine_intervals: intervals,
    rrt_status: draft.rrt_status,
    rrt_started_at:
      clinicalRrt && draft.rrt_status !== "not_initiated" && draft.rrt_started_at
        ? explicitUtc(draft.rrt_started_at)
        : null,
    rrt_acute_aki_confirmed: acute ? draft.rrt_acute_aki_confirmed : null,
    rrt_basis_note: clinicalRrt ? draft.rrt_basis_note.trim() : null,
  };
}
const formError = computed(() => {
    try {
      payload();
      return "";
    } catch (failure) {
      return failure.message;
    }
  }),
  canCreate = computed(
    () =>
      allowed.value &&
      !inactive &&
      !creating.value &&
      !candidateLoading.value &&
      !baselineLoading.value &&
      !formError.value
  );
async function loadSources() {
  clearSelection();
  if (!allowed.value || inactive) return;
  const ticket = capture(),
    seq = ++listSequence;
  loading.value = true;
  sources.value = [];
  error.value = "";
  try {
    const res = await getAkiAssessments({ ...query(ticket), page: page.value, page_size: 50 });
    if (!current(ticket) || seq !== listSequence) return;
    if (
      !Array.isArray(res.data?.items) ||
      res.data.items.some(
        (row) => !akiAssessmentMatches(row, ticket.patientId, ticket.admissionId, ticket.windowId)
      )
    )
      throw new Error("成人AKI目录与原患者、住院或窗口不一致");
    sources.value = res.data.items;
    total.value = res.data.total;
  } catch (failure) {
    if (current(ticket) && seq === listSequence)
      error.value = failure?.message || "成人AKI目录未能读取";
  } finally {
    if (current(ticket) && seq === listSequence) loading.value = false;
  }
}
function validateCandidates(data, ticket, originalAdmission) {
  const window = data?.window;
  if (
    window?.patient_id !== ticket.patientId ||
    window.admission_id !== ticket.admissionId ||
    window.window_id !== ticket.windowId ||
    !/^[a-f0-9]{64}$/.test(window.content_hash || "") ||
    !Array.isArray(data.creatinine_sources) ||
    data.creatinine_sources.some(
      (row) => !row.snapshot || !labSourceMatches(row, ticket.patientId, ticket.admissionId)
    ) ||
    !Array.isArray(data.baseline_sources) ||
    data.baseline_sources.some(
      (row) => !row.snapshot || !labSourceMatches(row, ticket.patientId, originalAdmission)
    ) ||
    !Array.isArray(data.baseline_admissions) ||
    !Array.isArray(data.weight_points) ||
    data.weight_points.some(
      (row) =>
        row.patient_id !== ticket.patientId ||
        row.admission_id !== ticket.admissionId ||
        !row.payload?.measurements?.body_weight
    ) ||
    !Array.isArray(data.urine_intervals) ||
    data.urine_intervals.some(
      (row) =>
        row.patient_id !== ticket.patientId ||
        row.admission_id !== ticket.admissionId ||
        !row.payload
    ) ||
    !Array.isArray(data.rule_profiles)
  )
    throw new Error("AKI原来源、原住院或规则回执不一致");
}
async function loadCandidates() {
  if (!allowed.value || inactive || creating.value) return;
  baselineSequence++;
  baselineLoading.value = false;
  form.value = blank();
  baselineAdmission.value = "";
  baselinePage.value = 1;
  creatinines.value = [];
  baselines.value = [];
  weights.value = [];
  urine.value = [];
  profiles.value = [];
  canSignResponse.value = false;
  const ticket = capture(),
    seq = ++candidateSequence;
  candidateLoading.value = true;
  error.value = "";
  try {
    const res = await getAkiCandidates(query(ticket));
    if (!current(ticket) || seq !== candidateSequence) return;
    const data = res.data;
    validateCandidates(data, ticket, ticket.admissionId);
    creatinines.value = data.creatinine_sources;
    baselines.value = data.baseline_sources;
    weights.value = data.weight_points;
    urine.value = data.urine_intervals;
    baselineAdmissions.value = data.baseline_admissions;
    baselineTotal.value = data.baseline_total;
    profiles.value = data.rule_profiles.filter(
      (row) => row.rule_id === "kdigo_aki_2012" && row.status === "published" && row.revision === 2
    );
    candidatesWindowHash.value = data.window.content_hash;
    canSignResponse.value = data.can_sign_clinical === true;
  } catch (failure) {
    if (current(ticket) && seq === candidateSequence)
      error.value = failure?.message || "AKI原来源目录未能核对";
  } finally {
    if (current(ticket) && seq === candidateSequence) candidateLoading.value = false;
  }
}
async function loadBaseline() {
  if (!allowed.value || inactive || creating.value || !canSign.value || !candidatesWindowHash.value)
    return;
  form.value.baselineId = "";
  const ticket = capture(),
    seq = ++baselineSequence,
    originalAdmission = baselineAdmission.value || ticket.admissionId,
    originalPage = baselinePage.value;
  baselines.value = [];
  baselineLoading.value = true;
  error.value = "";
  try {
    const res = await getAkiCandidates({
      ...query(ticket),
      ...(baselineAdmission.value ? { baseline_admission_id: baselineAdmission.value } : {}),
      baseline_page: originalPage,
      baseline_page_size: 50,
    });
    if (
      !current(ticket) ||
      seq !== baselineSequence ||
      originalAdmission !== (baselineAdmission.value || ticket.admissionId) ||
      originalPage !== baselinePage.value
    )
      return;
    validateCandidates(res.data, ticket, originalAdmission);
    if (
      res.data.window.content_hash !== candidatesWindowHash.value ||
      res.data.baseline_admission_id !== originalAdmission
    )
      throw new Error("原窗口或明确基线原住院已变化");
    baselines.value = res.data.baseline_sources;
    baselineTotal.value = res.data.baseline_total;
  } catch (failure) {
    if (current(ticket) && seq === baselineSequence)
      error.value = failure?.message || "原住院基线目录未能核对";
  } finally {
    if (current(ticket) && seq === baselineSequence) baselineLoading.value = false;
  }
}
function requestMatches(actual, expected) {
  if (!actual || typeof actual !== "object") return false;
  const copy = { ...actual };
  for (const key of ["evaluation_at", "rrt_started_at"]) {
    if (actual[key] === null || expected[key] === null) {
      if (actual[key] !== expected[key]) return false;
    } else {
      try {
        if (
          observationTime(actual[key]).microseconds !== observationTime(expected[key]).microseconds
        )
          return false;
        copy[key] = expected[key];
      } catch {
        return false;
      }
    }
  }
  return akiCanonical(copy) === akiCanonical(expected);
}
async function create() {
  if (!canCreate.value || inactive) return;
  const body = payload(),
    ticket = capture();
  clearSelection();
  creating.value = true;
  error.value = "";
  try {
    const res = await createAkiAssessment(body);
    if (!current(ticket)) return;
    const row = res.data;
    if (
      !akiAssessmentMatches(row, ticket.patientId, ticket.admissionId, ticket.windowId) ||
      row.window_content_hash !== body.expected_window_hash ||
      row.rule_profile_id !== body.rule_profile_id ||
      row.rule_profile_content_hash !== body.expected_rule_profile_hash ||
      !requestMatches(row.snapshot?.attestation, body) ||
      row.status !== "active" ||
      row.revision !== 1
    )
      throw new Error("AKI登记回执与明确原资料或规则不一致");
    form.value = blank();
    page.value = 1;
    await loadSources();
    if (current(ticket))
      notice.value = "成人AKI来源已登记；请明确选择并核对，尚未调用规则服务或自动计算。";
  } catch (failure) {
    if (current(ticket))
      error.value = failure?.response?.data?.detail || failure?.message || "成人AKI来源登记失败";
  } finally {
    if (current(ticket)) creating.value = false;
  }
}
async function revoke() {
  if (
    !allowed.value ||
    inactive ||
    selected.value?.can_revoke !== true ||
    !revokeReason.value.trim() ||
    revoking.value
  )
    return;
  const ticket = capture(),
    original = selected.value,
    reason = revokeReason.value.trim();
  clearSelection();
  revoking.value = true;
  try {
    const res = await revokeAkiAssessment(original.assessment_id, {
      patient_id: ticket.patientId,
      admission_id: ticket.admissionId,
      expected_revision: original.revision,
      reason,
    });
    if (!current(ticket)) return;
    const row = res.data;
    if (
      !akiAssessmentMatches(row, ticket.patientId, ticket.admissionId, ticket.windowId) ||
      row.assessment_id !== original.assessment_id ||
      row.content_hash !== original.content_hash ||
      row.status !== "revoked" ||
      row.revision !== original.revision + 1
    )
      throw new Error("AKI撤销回执与原来源版本不一致");
    await loadSources();
    if (current(ticket)) notice.value = "成人AKI原评估已撤销；旧选择不能继续计算，请重新核实来源。";
  } catch (failure) {
    if (current(ticket)) error.value = failure?.message || "成人AKI原来源撤销失败";
  } finally {
    if (current(ticket)) revoking.value = false;
  }
}
watch(selectedId, async (id) => {
  const ticket = capture(),
    seq = ++detailSequence;
  selected.value = null;
  emit("selection", null);
  emit("availability", false);
  error.value = "";
  if (!id || !allowed.value || inactive) return;
  checking.value = true;
  try {
    const res = await getAkiAssessment(id, {
      patient_id: ticket.patientId,
      admission_id: ticket.admissionId,
    });
    if (!current(ticket) || seq !== detailSequence || selectedId.value !== id) return;
    const row = res.data;
    if (
      !akiAssessmentMatches(row, ticket.patientId, ticket.admissionId, ticket.windowId, true) ||
      row.assessment_id !== id ||
      row.status !== "active" ||
      row.revision !== 1 ||
      row.eligible !== true ||
      row.freshness?.state !== "current"
    )
      throw new Error("AKI原评估、窗口、规则或选定原资料已变化，不能作为当前计算来源");
    selected.value = row;
    emit("selection", { aki_assessment_id: id, content_hash: row.content_hash });
    emit("availability", true);
  } catch (failure) {
    if (current(ticket) && seq === detailSequence)
      error.value = failure?.message || "AKI原评估未能核对";
  } finally {
    if (current(ticket) && seq === detailSequence) checking.value = false;
  }
});
watch(
  () => [
    form.value.indexId,
    form.value.comparisonId,
    form.value.baselineId,
    form.value.evaluation_at,
  ],
  () => {
    form.value.serum_creatinine_confirmed = false;
    form.value.creatinine_review_note = "";
    form.value.baseline_rise_within_7d_confirmed = false;
    form.value.baseline_review_note = "";
  },
  { flush: "sync" }
);
watch(
  () => form.value.rrt_status,
  () => {
    form.value.rrt_started_at = "";
    form.value.rrt_acute_aki_confirmed = false;
    form.value.rrt_basis_note = "";
  },
  { flush: "sync" }
);
watch(
  () => form.value.weightId,
  () => {
    form.value.weight_applicability_confirmed = false;
    form.value.weight_basis_note = "";
  },
  { flush: "sync" }
);
watch(baselineAdmission, () => {
  baselineSequence++;
  baselines.value = [];
  baselinePage.value = 1;
  baselineTotal.value = null;
  form.value.baselineId = "";
  baselineLoading.value = false;
});
watch(
  scopeKey,
  () => {
    reset();
    loadSources();
  },
  { immediate: true, flush: "sync" }
);
onDeactivated(() => {
  inactive = true;
  reset();
});
onActivated(() => {
  if (inactive) {
    inactive = false;
    reset();
    loadSources();
  }
});
onBeforeUnmount(() => {
  inactive = true;
  reset();
});
</script>
<style scoped>
p {
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.el-select {
  width: 100%;
}
.el-checkbox {
  display: flex;
  white-space: normal;
  margin: 12px 0;
}
.el-button {
  margin-top: 10px;
}
</style>
