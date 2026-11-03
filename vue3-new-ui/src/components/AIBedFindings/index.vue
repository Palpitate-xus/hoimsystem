<template>
  <section v-if="view" aria-label="床位固定预测与原量证明核对">
    <p
      >单一原病区的物理占床日界数与四类实际流转事件，五个目标分别核对。未来容量为明确审核场景；即时可收治名额、未满足需求和超载概率不由这些结果推定。</p
    >
    <p class="hash"
      >原序列 {{ source.source_id }}<br />原业务日 {{ source.date_from }} 至 {{ source.date_to }} ·
      {{ source.timezone }}<br />资料可用截止UTC {{ source.as_of }} · 冻结登记UTC
      {{ source.captured_at }}<br />明确预测期
      {{ binding.horizon_days }}
      日，第一完整业务日可能在捕获时已部分经过，模型未用部分日资料拟合。</p
    >
    <el-button @click="emit('inspect', source.source_id)">核对完整受审床位序列原件</el-button>
    <p v-if="!analysis">已核对完整原件和公开投影；尚未生成固定预测结果。</p>
    <template v-else>
      <p
        >原连续历史 {{ analysis.history_days }} 天；原物理占床目标
        {{ statusLabel(analysis.primary_census_status) }}；五目标整体
        {{ summaryLabels[analysis.summary_status] }}。</p
      >
      <el-table :data="analysis.targets" aria-label="床位五目标独立完整性"
        ><el-table-column label="独立目标" min-width="200"
          ><template #default="{ row }">{{ bedTargets[row.target] }}</template></el-table-column
        ><el-table-column label="原资料与末日" min-width="240"
          ><template #default="{ row }"
            >{{ statusLabel(row.status) }} · 合格 {{ row.eligible_day_count }}/{{
              row.history_days
            }}
            日<br />原末日值 {{ count(row.last_day_value) }}<br />最近合格原观察
            {{
              row.last_eligible_observation
                ? row.last_eligible_observation.date +
                  "：" +
                  count(row.last_eligible_observation.value)
                : "无（null）"
            }}</template
          ></el-table-column
        ><el-table-column label="原和与缺项" min-width="250"
          ><template #default="{ row }"
            >完整原量和 {{ count(row.observed_sum) }}<br />{{
              row.target_gate_reasons.join("；")
            }}
            · 缺项日 {{ row.missing_days.length }}</template
          ></el-table-column
        ></el-table
      >
      <el-select v-model="targetKey" aria-label="床位结果独立目标"
        ><el-option v-for="(label, key) in bedTargets" :key="key" :value="key" :label="label"
      /></el-select>
      <template v-if="target">
        <h4>{{ bedTargets[target.target] }} · {{ statusLabel(target.status) }}</h4>
        <p v-if="target.status === 'input_unknown'"
          >此目标原资料或声明存在未知项，不补零、不借其他目标生成预测。原末日值与最近合格观察分别保留。</p
        >
        <el-table
          v-if="target.missing_days.length"
          :data="missingRows"
          aria-label="本目标缺项原日期"
          ><el-table-column prop="date" label="原业务日" /><el-table-column label="未满足的原条件"
            ><template #default="{ row }"
              >{{ row.reasons.join("；") }}<br />{{ row.source_id ?? "无明确原件" }}</template
            ></el-table-column
          ></el-table
        ><el-pagination
          v-if="target.missing_days.length > 20"
          v-model:current-page="missingPage"
          :total="target.missing_days.length"
          :page-size="20"
          layout="prev,pager,next"
        />
        <template v-if="target.forecast">
          <p
            >固定主方法：最近四周同星期均值。精确分数按原分子/分母展示，未转为近似小数；事件目标单位为原事件数，占床目标单位为物理床数。</p
          >
          <el-table :data="target.forecast" aria-label="床位固定点预测及校准区间"
            ><el-table-column label="目标业务日/原日界UTC" min-width="220"
              ><template #default="{ row }"
                >{{ row.date }} · 第 {{ row.lead_days }} 日<br />{{
                  row.census_at_or_day_end_at
                }}</template
              ></el-table-column
            ><el-table-column label="精确点与区间" min-width="240"
              ><template #default="{ row }"
                >{{ exact(row.point) }}<br />[{{ exact(row.lower) }},
                {{ exact(row.upper) }}]</template
              ></el-table-column
            ><el-table-column label="此前已观察的校准目标" min-width="280"
              ><template #default="{ row }"
                >n={{ row.calibration_n }} · 次序 {{ row.calibration_order }} · 半径
                {{ exact(row.calibration_radius) }}<br />首校准origin
                {{ row.calibration_first_origin_date }}<br />末校准target
                {{ row.calibration_last_target_date }}</template
              ></el-table-column
            ></el-table
          >
          <p
            >回测数据：本次保存的历史资料。28 个连续预测起点、{{
              target.backtest.horizon_days
            }}
            日预测期，共 {{ target.backtest.forecast_pair_count }} 个 origin-lead 对、{{
              target.backtest.unique_target_dates
            }}
            个唯一目标日期；重叠目标不当作独立样本。</p
          >
          <p
            >校准目标须在各自拟合 origin 时已经观察；名义覆盖 9 /
            10，经验覆盖与覆盖保证分别保留。</p
          >
          <el-table :data="recipes" aria-label="床位主方法及三基线指标"
            ><el-table-column label="固定方法" min-width="210"
              ><template #default="{ row }">{{
                recipeLabels[row.recipe]
              }}</template></el-table-column
            ><el-table-column label="分母" min-width="150"
              ><template #default="{ row }"
                >{{ row.metrics.pair_count }} 对 /
                {{ row.metrics.unique_target_dates }} 个日期<br />原实际和
                {{ row.metrics.actual_sum }}</template
              ></el-table-column
            ><el-table-column label="MAE / MSE" min-width="210"
              ><template #default="{ row }"
                >{{ exact(row.metrics.mae) }}<br />{{ exact(row.metrics.mse) }}</template
              ></el-table-column
            ><el-table-column label="WAPE / MASE" min-width="260"
              ><template #default="{ row }"
                >{{ exact(row.metrics.wape) }} {{ row.metrics.wape_undefined_reason ?? "" }}<br />{{
                  exact(row.metrics.mase)
                }}
                {{ row.metrics.mase_undefined_reason ?? "" }}<br />零原前缀尺度对
                {{ row.metrics.zero_scale_pairs }}</template
              ></el-table-column
            ></el-table
          >
          <p
            >主方法经验覆盖 {{ exact(target.backtest.interval_metrics.empirical_coverage) }}；已覆盖
            {{ target.backtest.interval_metrics.covered_count }} /
            {{ target.backtest.interval_metrics.evaluated_count }} 对；平均宽度
            {{ exact(target.backtest.interval_metrics.mean_width) }}；覆盖保证
            {{ target.backtest.interval_metrics.coverage_guarantee }}。</p
          >
          <details
            ><summary>核对逐origin原前缀、校准时序及逐lead指标</summary
            ><el-select v-model="recipeKey" aria-label="床位回测方法"
              ><el-option
                v-for="(label, key) in recipeLabels"
                :key="key"
                :value="key"
                :label="label" /></el-select
            ><el-table :data="pairRows" aria-label="床位逐origin lead原量证明"
              ><el-table-column label="原拟合与目标日" min-width="240"
                ><template #default="{ row }"
                  >{{ row.origin_date }} · 原前缀 {{ row.training_days }} 天<br />第
                  {{ row.lead_days }} 日 → {{ row.target_date }}</template
                ></el-table-column
              ><el-table-column label="原实际/精确点/原尺度" min-width="230"
                ><template #default="{ row }"
                  >{{ row.actual }} / {{ exact(row.point) }} /
                  {{ exact(row.origin_scale) }}</template
                ></el-table-column
              ><el-table-column label="校准与区间" min-width="250"
                ><template #default="{ row }"
                  >{{ row.calibration_last_target_date ?? "基线无校准区间" }}<br />[{{
                    exact(row.lower)
                  }}, {{ exact(row.upper) }}] · n={{ row.calibration_n ?? "null" }}</template
                ></el-table-column
              ></el-table
            ><el-pagination
              v-model:current-page="pairPage"
              :total="recipe.pairs.length"
              :page-size="20"
              layout="prev,pager,next"
            /><p v-for="lead in recipe.by_lead" :key="lead.lead_days"
              >第 {{ lead.lead_days }} 日：{{ lead.metrics.pair_count }} 对 /
              {{ lead.metrics.unique_target_dates }} 个日期；MAE {{ exact(lead.metrics.mae) }}；WAPE
              {{ exact(lead.metrics.wape) }} {{ lead.metrics.wape_undefined_reason ?? "" }}；MASE
              {{ exact(lead.metrics.mase) }} {{ lead.metrics.mase_undefined_reason ?? "" }}。</p
            ></details
          >
        </template>
      </template>
      <h4>已观察历史容量的实际日长积分</h4>
      <p>历史容量按实际业务日长度计算，含23或25小时的日期。请确认人员、设备和准备状态。</p>
      <el-table :data="capacityRows" aria-label="床位历史容量积分证明"
        ><el-table-column label="原业务日与日长微秒" min-width="210"
          ><template #default="{ row }"
            >{{ row.date }} · {{ row.status }}<br />{{ row.day_duration_us }}</template
          ></el-table-column
        ><el-table-column label="已知/未知/冲突微秒" min-width="210"
          ><template #default="{ row }"
            >{{ row.known_duration_us }} / {{ row.unknown_duration_us }} /
            {{ row.conflict_duration_us }}</template
          ></el-table-column
        ><el-table-column label="床微秒与日均原容量" min-width="260"
          ><template #default="{ row }"
            >完整积分 {{ count(row.total_bed_microseconds) }}<br />已知部分积分
            {{ count(row.known_bed_microseconds) }}<br />日均
            {{ exact(row.mean_operational_beds) }}</template
          ></el-table-column
        ><el-table-column label="本地出院事件/日均床数" min-width="220"
          ><template #default="{ row }"
            >{{ exact(row.local_discharge_events_per_mean_operational_bed) }}<br />{{
              row.ratio_undefined_reason ?? ""
            }}<br /><el-button
              @click="
                segmentDay = row;
                segmentPage = 1;
              "
              >核对原容量分段</el-button
            ></template
          ></el-table-column
        ></el-table
      ><el-pagination
        v-if="analysis.capacity_days.length > 20"
        v-model:current-page="capacityPage"
        :total="analysis.capacity_days.length"
        :page-size="20"
        layout="prev,pager,next"
      />
      <template v-if="segmentDay"
        ><p
          >{{ segmentDay.date }} 原窗口 [{{ segmentDay.day_start_at }},
          {{ segmentDay.day_end_at }})；全部 {{ segmentDay.segments.length }} 个分段。</p
        ><el-table :data="segmentRows" aria-label="原容量半开区间分段"
          ><el-table-column label="原UTC半开区间" min-width="260"
            ><template #default="{ row }"
              >[{{ row.start_at }}, {{ row.end_at }})<br />原时长微秒
              {{ row.duration_us }}</template
            ></el-table-column
          ><el-table-column label="原量与准备依据" min-width="280"
            ><template #default="{ row }"
              >{{ row.status }} · 原总床数 {{ count(row.operational_total_beds) }}<br />原床微秒
              {{ count(row.bed_microseconds) }}<br />{{ row.reasons.join("；") }}<br />{{
                row.source_ids.join("；")
              }}</template
            ></el-table-column
          ></el-table
        ><el-pagination
          v-if="segmentDay.segments.length > 20"
          v-model:current-page="segmentPage"
          :total="segmentDay.segments.length"
          :page-size="20"
          layout="prev,pager,next"
        /><el-button @click="emit('inspect', source.source_id)"
          >核对完整序列中的容量原件</el-button
        ></template
      >
      <h4>已审核未来场景的日界压力</h4>
      <p
        >按 start ≤ 原日界 &lt; end
        查原未来场景，总床数含已占用床位；区间结束瞬时不继续提供容量。点预测和区间不按容量截断，零容量比例保持
        null。</p
      >
      <el-table :data="analysis.future_pressure" aria-label="床位未来场景日界压力"
        ><el-table-column label="未来原业务日界UTC" min-width="230"
          ><template #default="{ row }"
            >{{ row.date }}<br />{{ row.census_at }}</template
          ></el-table-column
        ><el-table-column label="预测与容量资格分开" min-width="210"
          ><template #default="{ row }"
            >{{ row.status }}<br />容量 {{ row.capacity_status }} · 总床
            {{ count(row.operational_total_beds) }}<br />{{
              row.capacity_reasons.join("；")
            }}</template
          ></el-table-column
        ><el-table-column label="精确差值及比例" min-width="260"
          ><template #default="{ row }"
            >点差 {{ exact(row.point_minus_capacity) }}<br />区间差 [{{
              exact(row.lower_minus_capacity)
            }}, {{ exact(row.upper_minus_capacity) }}]<br />点/容量
            {{ exact(row.point_to_capacity_ratio) }}
            {{ row.ratio_undefined_reason ?? "" }}</template
          ></el-table-column
        ><el-table-column label="日界关系"
          ><template #default="{ row }"
            >{{ row.point_relation ?? "未知" }} / {{ row.interval_relation ?? "未知" }}</template
          ></el-table-column
        ></el-table
      >
      <p class="hash"
        >固定运行 {{ analysis.local_runtime.model_version }}；时区库
        {{ analysis.local_runtime.timezone_database_digest }}。运营验证
        {{ analysis.local_runtime.operational_validation }}，临床验证
        {{ analysis.local_runtime.clinical_validation }}；Prompt仅作溯源，不改变原量或固定计算。</p
      >
    </template> </section
  ><p v-else-if="checking" role="status">正在核对完整原量与固定结果。</p
  ><p v-else-if="error" role="alert">{{ error }}</p>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from "vue";
import { useStore } from "vuex";
import { verifyBedAnalysis, verifyBedContext } from "@/api/bedForecast";
import { bedExactText as exact } from "@/api/bedMath";
import { bedTargets } from "@/api/bedSeries";
import { supportCanonical } from "@/api/inpatientSupport";
const props = defineProps({
    findings: { type: Object, default: null },
    analysis: { type: Object, default: null },
    expectedDepartmentId: { type: Number, default: null },
    expectedWardId: { type: Number, default: null },
    references: { type: Object, default: null },
    active: { type: Boolean, default: true },
  }),
  emit = defineEmits(["inspect"]),
  store = useStore();
const view = shallowRef(null),
  checking = ref(false),
  error = ref(""),
  targetKey = ref("occupied_physical_bed_census"),
  recipeKey = ref("weekday_mean_4w"),
  missingPage = ref(1),
  pairPage = ref(1),
  capacityPage = ref(1),
  segmentPage = ref(1),
  segmentDay = shallowRef(null);
let epoch = 0,
  alive = true,
  paused = false,
  blocked = null;
const source = computed(() => view.value?.findings.bed_source),
  binding = computed(() => view.value?.findings.bed_binding),
  analysis = computed(() => view.value?.analysis),
  target = computed(() => analysis.value?.targets.find((t) => t.target === targetKey.value)),
  recipes = computed(() =>
    target.value?.backtest
      ? [target.value.backtest.primary, ...target.value.backtest.baselines]
      : []
  ),
  recipe = computed(
    () => recipes.value.find((r) => r.recipe === recipeKey.value) || recipes.value[0]
  ),
  pageRows = (rows, page) => (rows || []).slice((page - 1) * 20, page * 20),
  missingRows = computed(() => pageRows(target.value?.missing_days, missingPage.value)),
  pairRows = computed(() => pageRows(recipe.value?.pairs, pairPage.value)),
  capacityRows = computed(() => pageRows(analysis.value?.capacity_days, capacityPage.value)),
  segmentRows = computed(() => pageRows(segmentDay.value?.segments, segmentPage.value));
const count = (v) => (v === null || v === undefined ? "未知（null）" : String(v)),
  statusLabel = (v) => (v === "complete" ? "原资料完整" : "原资料未知"),
  summaryLabels = {
    all_targets_complete: "五目标均完整",
    partial_targets: "部分目标完整",
    no_complete_targets: "无完整目标",
  },
  recipeLabels = {
    weekday_mean_4w: "主方法：四周同星期均值",
    seasonal_naive_7d: "基线：七日季节朴素",
    rolling_mean_7d: "基线：七日滚动均值",
    rolling_mean_28d: "基线：二十八日滚动均值",
  };
const identity = () =>
    supportCanonical([store.state.user.accessToken, store.getters["user/permissions"] || []]),
  scope = () =>
    supportCanonical([props.expectedDepartmentId, props.expectedWardId, props.references]);
function clear() {
  epoch++;
  view.value = null;
  checking.value = false;
  error.value = "";
  segmentDay.value = null;
  missingPage.value = pairPage.value = capacityPage.value = segmentPage.value = 1;
}
function block() {
  blocked = props.findings;
  clear();
}
async function validate() {
  clear();
  const ticket = epoch,
    session = identity(),
    domain = scope(),
    findings = props.findings,
    result = props.analysis;
  if (!alive || paused || !props.active || !findings) return;
  if (blocked === findings) {
    error.value = "会话或范围已变化，请重新读取受审床位序列和任务结果。";
    return;
  }
  checking.value = true;
  try {
    if (
      !(await verifyBedContext(
        findings,
        props.expectedDepartmentId,
        props.expectedWardId,
        props.references
      ))
    )
      throw new Error("原病区、完整来源、预测期或固定数值证明无法核对，已拒绝展示。");
    if (
      !alive ||
      paused ||
      !props.active ||
      ticket !== epoch ||
      session !== identity() ||
      domain !== scope()
    )
      return;
    if (
      result &&
      !(await verifyBedAnalysis(
        findings.bed_source,
        result,
        findings.bed_series.projection_hash,
        findings.bed_binding.horizon_days
      ))
    )
      throw new Error("原病区、完整来源、预测期或固定数值证明无法核对，已拒绝展示。");
    if (
      !alive ||
      paused ||
      !props.active ||
      ticket !== epoch ||
      session !== identity() ||
      domain !== scope()
    )
      return;
    view.value = { findings, analysis: result };
    blocked = null;
  } catch (f) {
    if (
      alive &&
      !paused &&
      props.active &&
      ticket === epoch &&
      session === identity() &&
      domain === scope()
    )
      error.value = f.message || "床位原件与结果无法核对";
  } finally {
    if (ticket === epoch) checking.value = false;
  }
}
watch(
  [
    () => props.findings,
    () => props.analysis,
    () => props.expectedDepartmentId,
    () => props.expectedWardId,
    () => props.references,
    () => props.active,
  ],
  (next, previous) => {
    if (
      previous &&
      (next[2] !== previous[2] ||
        next[3] !== previous[3] ||
        supportCanonical(next[4]) !== supportCanonical(previous[4]))
    )
      blocked = previous[0];
    if (!props.active) {
      block();
      return;
    }
    validate();
  },
  { immediate: true, deep: true, flush: "sync" }
);
watch(identity, block, { flush: "sync" });
watch([targetKey, recipeKey], () => {
  pairPage.value = missingPage.value = 1;
});
onDeactivated(() => {
  paused = true;
  block();
});
onActivated(() => {
  if (paused) {
    paused = false;
    validate();
  }
});
onBeforeUnmount(() => {
  alive = false;
  block();
});
</script>

<style scoped>
p {
  line-height: 1.7;
}
.hash {
  overflow-wrap: anywhere;
}
.el-select {
  min-width: 270px;
  margin: 10px 0;
}
.el-table {
  margin: 10px 0;
}
.el-button {
  margin: 8px 8px 8px 0;
}
details {
  margin: 12px 0;
  padding: 10px;
  border: 1px solid var(--el-border-color);
}
</style>
