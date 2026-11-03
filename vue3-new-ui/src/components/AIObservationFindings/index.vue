<template>
  <section
    v-if="['inpatient_window_v1', 'inpatient_window_v2'].includes(findings?.schema_version)"
    aria-label="原住院观测窗复核"
  >
    <el-alert
      v-if="!scoped"
      type="error"
      :closable="false"
      title="观测窗范围不符或冻结来源不完整，不显示观测数值。"
    />
    <template v-else>
      <h4>原住院观测窗</h4>
      <p
        >观察区间 {{ findings.start_at }} 至 {{ findings.end_at }}；系统可用截止
        {{ findings.as_of }}。点测量包含起止两端，尿量按原始半开区间记录。</p
      >
      <p>资料来自本次保存的历史观测记录。</p>
      <el-button link @click="$emit('inspect', findings.source_id)">核对原冻结观测窗依据</el-button>
      <p v-for="item in noticeList(findings.limitations || [])" :key="item">{{ item }}</p>
      <p v-if="findings.schema_version === 'inpatient_window_v1'"
        >此v1旧窗未接入检验，保留当时缺口；不会补入现在的项目映射、肌酐、感染证据或基线。</p
      >
      <template v-else>
        <h4>受控检验来源子集</h4>
        <p
          >本窗
          {{ findings.quality?.laboratory?.member_count ?? "未知" }} 项原来源，来源及映射核对可纳入
          {{ findings.quality?.laboratory?.eligible_count ?? "未知" }} 项。</p
        >
        <p>采样时间须在窗口内，登记可用时间须不晚于资料截止时间。检验结果按原单位显示。</p>
        <p v-if="findings.laboratory_projection"
          >风险输入仅保留结构化原值和来源依据；完整父报告正文及申请自由文字未外发，仍按原哈希重核。核实说明只作来源依据。</p
        >
        <p
          v-for="item in findings.quality?.laboratory?.excluded_sources || []"
          :key="item.source_id"
          >{{ item.source_id }} 未作有效输入：{{ item.reasons.join("；") }}。</p
        >
        <p
          v-for="(item, index) in findings.quality?.laboratory?.same_time_groups || []"
          :key="`lab:${index}`"
          >{{ item.collected_at_utc }} · {{ item.analyte_key }} ·
          {{ item.identity?.source_namespace }}：{{
            item.state === "duplicate_same_value"
              ? "同值重复，未合并选择"
              : "原值或参考资料冲突，未任取最后一条"
          }}，{{ item.source_ids.length }} 个原来源。</p
        >
        <p v-if="!findings.lab_observations?.length"
          >窗口内没有已登记的受控检验来源；不能解释为正常、阴性或危急值0条。</p
        >
        <article
          v-for="item in findings.lab_observations || []"
          :key="item.lab_source_id"
          class="spaced"
        >
          <ai-laboratory-findings
            :source="item"
            :expected-patient-id="findings.patient_id"
            :expected-admission-id="findings.admission_id"
          />
          <el-button link @click="$emit('inspect', item.source_id)">核对冻结检验依据</el-button>
          <el-button
            v-if="item.snapshot?.mapping?.source_id"
            link
            @click="$emit('inspect', item.snapshot.mapping.source_id)"
            >核对冻结项目映射依据</el-button
          >
        </article>
      </template>
      <el-table
        :data="pointValues"
        max-height="340"
        aria-label="原点测量数值与缺项"
        empty-text="窗口内没有记录点测量"
      >
        <el-table-column prop="observed_at" label="原观察时刻" min-width="205" />
        <el-table-column prop="recorded_at" label="系统登记时刻" min-width="205" />
        <el-table-column prop="label" label="指标" min-width="100" />
        <el-table-column prop="display" label="原值或缺失原因" min-width="150" />
        <el-table-column prop="unit" label="原单位" width="90" />
        <el-table-column prop="status_label" label="来源状态" width="100" />
        <el-table-column label="原始依据" width="90"
          ><template #default="{ row }"
            ><el-button link @click="$emit('inspect', row.source_id)">核对原行</el-button></template
          ></el-table-column
        >
      </el-table>
      <el-table
        :data="findings.points || []"
        max-height="240"
        aria-label="氧疗与意识原始记录"
        empty-text="无氧疗或意识原记录"
      >
        <el-table-column prop="observed_at" label="原观察时刻" min-width="205" />
        <el-table-column label="吸氧状态" width="110"
          ><template #default="{ row }">{{
            oxygen[row.payload.supplemental_oxygen] || "未知"
          }}</template></el-table-column
        >
        <el-table-column label="装置原文" min-width="120"
          ><template #default="{ row }">{{
            row.payload.oxygen_device ?? "未记录"
          }}</template></el-table-column
        >
        <el-table-column label="意识体系与原编码" min-width="180"
          ><template #default="{ row }">{{
            row.payload.consciousness
              ? `${row.payload.consciousness.system} · ${consciousness[row.payload.consciousness.code] || row.payload.consciousness.code}`
              : "未记录（不换算旧护理整数或GCS）"
          }}</template></el-table-column
        >
        <el-table-column label="状态" width="100"
          ><template #default="{ row }">{{
            row.status === "active" ? "活动来源" : "已撤销，仅审计"
          }}</template></el-table-column
        >
      </el-table>
      <h4>分时尿量原记录</h4>
      <p
        >不自动累加、不分摊跨窗体积、不计算mL/kg/h或AKI分期。重叠、部分收集或非患者总量不能作为完整覆盖。</p
      >
      <el-table
        :data="findings.urine_intervals || []"
        max-height="280"
        aria-label="分时尿量原区间"
        empty-text="无分时尿量记录"
      >
        <el-table-column prop="start_at" label="收集开始" min-width="205" /><el-table-column
          prop="end_at"
          label="收集结束"
          min-width="205"
        />
        <el-table-column label="原mL量" min-width="140"
          ><template #default="{ row }">{{
            row.payload.volume_ml ??
            `未知（${absent[row.payload.absent_reason] || row.payload.absent_reason || "未记录"}）`
          }}</template></el-table-column
        >
        <el-table-column label="收集完整性" width="115"
          ><template #default="{ row }">{{
            completeness[row.payload.collection_completeness] || "未知"
          }}</template></el-table-column
        >
        <el-table-column label="患者总量" width="110"
          ><template #default="{ row }">{{
            row.payload.patient_total === true
              ? "明确是"
              : row.payload.patient_total === false
                ? "明确不是"
                : "未知"
          }}</template></el-table-column
        >
        <el-table-column label="状态" width="100"
          ><template #default="{ row }">{{
            row.status === "active" ? "活动来源" : "已撤销，仅审计"
          }}</template></el-table-column
        >
        <el-table-column label="依据" width="80"
          ><template #default="{ row }"
            ><el-button link @click="$emit('inspect', row.source_id)">核对原行</el-button></template
          ></el-table-column
        >
      </el-table>
      <h4>缺项、冲突和观测间隔</h4>
      <p v-for="item in findings.quality?.missing_by_point || []" :key="item.source_id"
        >{{ item.source_id }}：未记录
        {{ (item.not_recorded || []).map(label).join("、") || "无" }}；明确未测
        {{ (item.explicitly_unmeasured || []).map(label).join("、") || "无" }}。</p
      >
      <p v-for="(item, index) in findings.quality?.same_time_groups || []" :key="index"
        >{{ item.observed_at }} · {{ label(item.measurement_code) }}：{{
          item.state === "duplicate_same_value"
            ? "同值重复，未择一合并"
            : "原值或缺失状态冲突，未任取最后一条"
        }}，共 {{ item.source_ids.length }} 个原来源。</p
      >
      <el-table
        :data="findings.quality?.measurement_gaps || []"
        max-height="270"
        aria-label="已观察时点与间隔"
      >
        <el-table-column label="指标" min-width="120"
          ><template #default="{ row }">{{
            label(row.measurement_code)
          }}</template></el-table-column
        >
        <el-table-column prop="unique_numeric_observation_times" label="不同有值时点" width="125" />
        <el-table-column label="最大已观察间隔（秒）" min-width="180"
          ><template #default="{ row }">{{
            row.max_observed_gap_seconds ?? "不足两个有值时点"
          }}</template></el-table-column
        >
        <el-table-column label="起始缺口（秒）" min-width="130"
          ><template #default="{ row }">{{
            row.leading_gap_seconds ?? "无有值时点"
          }}</template></el-table-column
        >
        <el-table-column label="末尾缺口（秒）" min-width="130"
          ><template #default="{ row }">{{
            row.trailing_gap_seconds ?? "无有值时点"
          }}</template></el-table-column
        >
      </el-table>

      <p
        v-for="(item, index) in findings.quality?.urine?.overlap_groups || []"
        :key="`overlap:${index}`"
        >尿量相连重叠组：{{ item.source_ids.join("、") }}。</p
      >
      <p v-for="item in findings.quality?.urine?.excluded_intervals || []" :key="item.source_id"
        >{{ item.source_id }} 不计覆盖：{{
          item.reasons.map((reason) => urineReasons[reason] || reason).join("；")
        }}。</p
      >
      <p
        v-for="(item, index) in findings.quality?.urine?.uncovered_intervals || []"
        :key="`gap:${index}`"
        >尿量未确认覆盖区间 {{ item.start_at }} 至 {{ item.end_at }}，不填0。</p
      >
    </template>
  </section>
</template>

<script setup>
import { noticeText, noticeList } from "@/utils/noticeText.cjs";
import { computed, defineAsyncComponent } from "vue";
import { observationWindowMatches } from "@/api/inpatientObservations";
const AiLaboratoryFindings = defineAsyncComponent(
  () => import("@/components/AILaboratoryFindings/index.vue")
);
const props = defineProps({
  findings: { type: Object, default: null },
  expectedPatientId: { type: Number, default: null },
  expectedAdmissionId: { type: String, default: "" },
});
defineEmits(["inspect"]);
const labels = {
  heart_rate: "心率",
  pulse_rate: "脉率",
  respiratory_rate: "呼吸率",
  systolic_bp: "收缩压",
  diastolic_bp: "舒张压",
  temperature: "体温",
  spo2: "SpO₂",
  body_weight: "体重",
  oxygen_flow: "氧流量",
  fio2: "FiO₂百分比",
  supplemental_oxygen: "吸氧状态",
  consciousness: "意识",
};
const label = (code) => labels[code] || code;
const absent = { unknown: "未知", not_performed: "未测", measurement_error: "测量失败" };
const completeness = { complete: "声明完整", partial: "部分收集", unknown: "未知" },
  oxygen = { yes: "明确吸氧", no: "明确未吸氧", unknown: "未知" };
const consciousness = {
  alert: "清醒",
  voice: "对声音反应",
  pain: "对疼痛反应",
  unresponsive: "无反应",
  new_confusion: "新发意识混乱",
};
const urineReasons = {
  revoked: "原记录已撤销",
  crosses_window_boundary_no_proration: "跨窗口边界，未按时长分摊",
  collection_not_complete: "未确认完整收集",
  not_confirmed_patient_total: "未确认患者总量",
  volume_not_measured: "体积未知",
  overlapping_intervals: "原区间存在重叠",
};
const scoped = computed(() => {
  const snapshot = props.findings;
  return (
    !!snapshot &&
    observationWindowMatches(
      {
        window_id: snapshot.window_id,
        patient_id: snapshot.patient_id,
        admission_id: snapshot.admission_id,
        snapshot,
      },
      props.expectedPatientId ?? snapshot.patient_id,
      props.expectedAdmissionId || snapshot.admission_id
    )
  );
});
const pointValues = computed(() =>
  (props.findings?.points || []).flatMap((row) =>
    Object.entries(row.payload?.measurements || {}).map(([code, value]) => ({
      ...row,
      label: label(code),
      display:
        value.value ?? `未知（${absent[value.absent_reason] || value.absent_reason || "未记录"}）`,
      unit: value.unit,
      status_label: row.status === "active" ? "活动来源" : "已撤销，仅审计",
    }))
  )
);
</script>
