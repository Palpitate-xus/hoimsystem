<template>
  <div class="app-container">
    <el-card>
      <template #header>
        <div class="page-toolbar">
          <el-button v-if="canApplySurgery" type="primary" @click="openApplyDialog()"
            >手术申请</el-button
          >
          <el-button type="success" @click="openScheduleDialog()">手术排台</el-button>
          <ai-action
            v-if="canOptimizeSurgery"
            label="AI 排台分析"
            title="AI 手术排台资料与资源分析"
            :feature-keys="['surgery_scheduling']"
            initial-feature="surgery_scheduling"
          />
          <ai-action
            v-if="canOptimizeSurgery && surgeryCohort.length"
            label="核对所选病例的完整排程场景"
            title="明确原病例队列的受审排程场景"
            :disabled="surgeryCohort.length > 256"
            :initial-input="{ surgery_application_ids: surgeryCohort }"
            :feature-keys="['surgery_scheduling']"
            initial-feature="surgery_scheduling"
          />
          <el-select
            v-model="filterStatus"
            placeholder="状态"
            clearable
            style="width: 120px"
            size="small"
          >
            <el-option label="待审批" :value="0" />
            <el-option label="已批准" :value="1" />
            <el-option label="已排台" :value="2" />
            <el-option label="已完成" :value="3" />
          </el-select>
          <el-input
            v-model="keyword"
            placeholder="搜索手术/患者"
            clearable
            size="small"
            class="page-search-input"
          />
          <el-button type="primary" size="small" @click="loadApplications">查询</el-button>
        </div>
      </template>
      <p v-if="canOptimizeSurgery"
        >已明确勾选
        {{ surgeryCohort.length }}
        件原申请；一次完整场景最多256件。勾选只声明病例队列，实际照护、科室与来源由服务器重新核对。</p
      >
      <el-table
        :data="applications"
        row-key="application_id"
        size="small"
        v-loading="loading"
        empty-text="暂无记录"
        @selection-change="chooseSurgeryCohort"
      >
        <el-table-column
          v-if="canOptimizeSurgery"
          type="selection"
          width="45"
          :selectable="(row) => [0, 1].includes(row.status) && supportId(row.application_id)"
        />
        <el-table-column prop="patient_name" label="患者" width="80" />
        <el-table-column prop="surgery_name" label="手术名称" />
        <el-table-column prop="surgery_level_text" label="级别" width="70" />
        <el-table-column prop="anesthesia_type" label="麻醉方式" width="90" />
        <el-table-column prop="scheduled_date" label="计划日期" width="100" />
        <el-table-column prop="doctor_name" label="申请医生" width="80" />
        <el-table-column label="状态" width="80">
          <template #default="{ row }">
            <el-tag v-if="row.status === 0" size="small">{{ row.status_text }}</el-tag>
            <el-tag v-else-if="row.status === 1" type="success" size="small">{{
              row.status_text
            }}</el-tag>
            <el-tag v-else-if="row.status === 2" type="warning" size="small">{{
              row.status_text
            }}</el-tag>
            <el-tag v-else type="info" size="small">{{ row.status_text }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="300">
          <template #default="{ row }">
            <el-button v-if="row.status === 0" size="small" type="primary" @click="approveApp(row)"
              >审批</el-button
            >
            <el-button v-if="row.status === 1" size="small" @click="openScheduleDialog(row)"
              >排台</el-button
            >
            <el-button
              v-if="row.status === 2"
              size="small"
              type="success"
              @click="openAnesthesiaDialog(row)"
              >麻醉</el-button
            >
            <el-button size="small" type="danger" @click="cancelApp(row)">取消</el-button>
            <el-button
              v-if="canRecordSurgeryOriginal"
              size="small"
              :disabled="!supportId(row.application_id)"
              @click="openSurgeryOriginal(row)"
              >登记手术AI原资料</el-button
            >
            <ai-action
              label="术前评估"
              title="围术期评估与用药分析"
              :patient-id="row.patient_id"
              :encounter-ref="row.admission_id || ''"
              :initial-input="{ surgery_application_id: row.application_id }"
              :feature-keys="[
                'perioperative_assessment',
                'perioperative_antibiotics',
                'patient_summary',
                'clinical_consistency',
              ]"
              initial-feature="perioperative_assessment"
            />
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-dialog
      v-model="surgeryOriginalOpen"
      title="明确原申请的手术专业资料"
      width="min(1100px,96vw)"
      destroy-on-close
      @closed="!surgeryOriginalOpen && (surgeryOriginalId = null)"
    >
      <p
        >原申请
        {{
          surgeryOriginalId
        }}。原需求、观测与阶段估计分别登记；专业签署使用当前账号实际医师别名，超级管理员的技术审核不代替专业签署。</p
      >
      <ai-surgery-sources
        v-if="surgeryOriginalOpen && surgeryOriginalId && canRecordSurgeryOriginal"
        :application-id="surgeryOriginalId"
        :active="surgeryViewActive"
      />
    </el-dialog>
    <el-dialog
      v-model="surgeryBusyOpen"
      title="按原业务排台登记受控资源占用"
      width="min(1100px,96vw)"
      destroy-on-close
      @closed="!surgeryBusyOpen && (surgeryBusyId = null)"
    >
      <p
        >原排台 {{ surgeryBusyId }}。明确选择实际资源映射并登记 UTC
        区间；旧日期与房间文字不自动转换成占用或资格。</p
      >
      <ai-surgery-sources
        v-if="surgeryBusyOpen && surgeryBusyId && canRecordSurgeryBusy"
        :legacy-schedule-id="surgeryBusyId"
        :active="surgeryViewActive"
      />
    </el-dialog>

    <el-card style="margin-top: 20px">
      <template #header><span>手术排台列表</span></template>
      <el-table :data="schedules" size="small" empty-text="暂无记录">
        <el-table-column prop="patient_name" label="患者" width="80" />
        <el-table-column prop="surgery_name" label="手术名称" />
        <el-table-column prop="operating_room" label="手术室" width="80" />
        <el-table-column prop="surgery_date" label="日期" width="100" />
        <el-table-column prop="surgeon_name" label="主刀" width="80" />
        <el-table-column prop="anesthesiologist_name" label="麻醉医生" width="80" />
        <el-table-column label="状态" width="70">
          <template #default="{ row }">
            <el-tag v-if="row.status === 0" size="small">{{ row.status_text }}</el-tag>
            <el-tag v-else-if="row.status === 1" type="warning" size="small">{{
              row.status_text
            }}</el-tag>
            <el-tag v-else type="success" size="small">{{ row.status_text }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="410">
          <template #default="{ row }">
            <el-button
              v-if="row.status === 0"
              size="small"
              type="primary"
              @click="startSurgeryFn(row)"
              >开始</el-button
            >
            <el-button
              v-if="row.status === 1"
              size="small"
              type="success"
              @click="completeSurgeryFn(row)"
              >完成</el-button
            >
            <el-button
              v-if="canRecordSurgeryBusy"
              size="small"
              :disabled="!supportId(row.schedule_id)"
              @click="openSurgeryBusy(row)"
              >登记原排台资源占用</el-button
            >
            <ai-action
              label="AI 时机分析"
              title="AI 围术期时机分析"
              :patient-id="row.patient_id"
              :encounter-ref="row.admission_id || ''"
              :initial-input="{
                surgery_application_id: row.application_id,
                surgery_schedule_id: row.schedule_id,
              }"
              :feature-keys="['perioperative_antibiotics', 'perioperative_assessment']"
              initial-feature="perioperative_antibiotics"
            />
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card style="margin-top: 20px">
      <template #header
        ><div class="page-toolbar"
          ><span>围术期预防用药</span
          ><el-button type="primary" size="small" @click="openPerioperativeDialog"
            >新增预防用药</el-button
          ></div
        ></template
      >
      <el-table :data="perioperativeAntibiotics" size="small" empty-text="暂无围术期预防用药">
        <el-table-column prop="patient_name" label="患者" width="90" /><el-table-column
          prop="surgery_name"
          label="手术"
        /><el-table-column prop="pharmaceutical_name" label="抗菌药" width="130" /><el-table-column
          prop="dose"
          label="剂量"
          width="100"
        /><el-table-column prop="timing_minutes" label="术前分钟" width="90" /><el-table-column
          prop="status_text"
          label="状态"
          width="90"
        />
        <el-table-column label="操作" width="240"
          ><template #default="{ row }"
            ><el-button
              v-if="row.status === 0"
              size="small"
              type="success"
              @click="administerPerioperative(row)"
              >执行</el-button
            ><ai-action
              label="AI 用药分析"
              title="AI 围术期用药分析"
              :patient-id="row.patient_id"
              :encounter-ref="row.admission_id || ''"
              :initial-input="{
                surgery_application_id: row.application_id,
                perioperative_id: row.perioperative_id,
              }"
              :feature-keys="['perioperative_antibiotics']"
              initial-feature="perioperative_antibiotics" /></template
        ></el-table-column>
      </el-table>
    </el-card>

    <el-dialog v-if="canApplySurgery" v-model="applyDialogVisible" title="手术申请" width="500px">
      <el-form class="dialog-form" :model="applyForm" label-width="100px">
        <el-form-item label="患者" required>
          <el-select
            v-model="applyForm.patient_id"
            placeholder="选择在院患者"
            filterable
            class="form-full-width"
            @change="onPatientChange"
          >
            <el-option
              v-for="p in inpatients"
              :key="p.patient_id"
              :label="p.patient_name + ' (' + p.bed_no + '床)'"
              :value="p.patient_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="手术名称" required>
          <el-input v-model="applyForm.surgery_name" />
        </el-form-item>
        <el-form-item label="手术级别">
          <el-radio-group v-model="applyForm.surgery_level">
            <el-radio-button :label="1">一级</el-radio-button>
            <el-radio-button :label="2">二级</el-radio-button>
            <el-radio-button :label="3">三级</el-radio-button>
            <el-radio-button :label="4">四级</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="麻醉方式">
          <el-select v-model="applyForm.anesthesia_type" class="form-full-width">
            <el-option label="全身麻醉" value="全身麻醉" />
            <el-option label="椎管内麻醉" value="椎管内麻醉" />
            <el-option label="局部麻醉" value="局部麻醉" />
            <el-option label="神经阻滞" value="神经阻滞" />
          </el-select>
        </el-form-item>
        <el-form-item label="计划日期">
          <el-date-picker
            v-model="applyForm.scheduled_date"
            type="date"
            placeholder="选择日期"
            value-format="YYYY-MM-DD"
          />
        </el-form-item>
        <el-form-item label="术前诊断">
          <el-input v-model="applyForm.preop_diagnosis" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="applyDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitApply">提交</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="scheduleDialogVisible" title="手术排台" width="500px">
      <el-form class="dialog-form" :model="scheduleForm" label-width="100px">
        <el-form-item label="手术申请" required>
          <el-select
            v-model="scheduleForm.application_id"
            placeholder="选择已批准的手术申请"
            class="form-full-width"
          >
            <el-option
              v-for="a in approvedApps"
              :key="a.application_id"
              :label="a.patient_name + ' - ' + a.surgery_name"
              :value="a.application_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="手术室">
          <el-input v-model="scheduleForm.operating_room" placeholder="如：手术室1" />
        </el-form-item>
        <el-form-item label="手术日期">
          <el-date-picker
            v-model="scheduleForm.surgery_date"
            type="date"
            placeholder="选择日期"
            value-format="YYYY-MM-DD"
          />
        </el-form-item>
        <el-form-item label="主刀医生">
          <el-select
            v-model="scheduleForm.surgeon_id"
            placeholder="选择医生"
            class="form-full-width"
          >
            <el-option
              v-for="d in doctors"
              :key="d.doctor_id"
              :label="d.name"
              :value="d.doctor_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="麻醉医生">
          <el-select
            v-model="scheduleForm.anesthesiologist_id"
            placeholder="选择医生"
            class="form-full-width"
          >
            <el-option
              v-for="d in doctors"
              :key="d.doctor_id"
              :label="d.name"
              :value="d.doctor_id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="scheduleDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitSchedule">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="anesthesiaDialogVisible" title="麻醉记录" width="600px">
      <el-form class="dialog-form" :model="anesthesiaForm" label-width="100px">
        <el-form-item label="入室时间">
          <el-date-picker
            v-model="anesthesiaForm.enter_time"
            type="datetime"
            placeholder="选择时间"
            value-format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>
        <el-form-item label="麻醉方法">
          <el-input v-model="anesthesiaForm.anesthesia_method" />
        </el-form-item>
        <el-form-item label="出血量(ml)">
          <el-input-number v-model="anesthesiaForm.blood_loss" :min="0" />
        </el-form-item>
        <el-form-item label="尿量(ml)">
          <el-input-number v-model="anesthesiaForm.urine_output" :min="0" />
        </el-form-item>
        <el-form-item label="输液量(ml)">
          <el-input-number v-model="anesthesiaForm.fluid_input" :min="0" />
        </el-form-item>
        <el-form-item label="出室时间">
          <el-date-picker
            v-model="anesthesiaForm.leave_time"
            type="datetime"
            placeholder="选择时间"
            value-format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>
        <el-form-item label="并发症">
          <el-input v-model="anesthesiaForm.complications" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="anesthesiaDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitAnesthesia">保存</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="perioperativeDialogVisible" title="新增围术期预防用药" width="520px">
      <el-form class="dialog-form" :model="perioperativeForm" label-width="100px">
        <el-form-item label="手术申请" required
          ><el-select v-model="perioperativeForm.application_id" class="form-full-width"
            ><el-option
              v-for="item in approvedApps"
              :key="item.application_id"
              :label="`${item.patient_name} - ${item.surgery_name}`"
              :value="item.application_id" /></el-select
        ></el-form-item>
        <el-form-item label="抗菌药物" required
          ><el-select v-model="perioperativeForm.pharmaceutical_id" class="form-full-width"
            ><el-option
              v-for="item in antibioticDrugs"
              :key="item.id"
              :label="item.name"
              :value="item.id" /></el-select
        ></el-form-item>
        <el-form-item label="剂量" required
          ><el-input v-model="perioperativeForm.dose" placeholder="如 1g"
        /></el-form-item>
        <el-form-item label="术前分钟"
          ><el-input-number v-model="perioperativeForm.timing_minutes" :min="0" :max="240"
        /></el-form-item>
        <el-form-item label="用药指征"
          ><el-input v-model="perioperativeForm.indication" type="textarea"
        /></el-form-item>
      </el-form>
      <template #footer
        ><el-button @click="perioperativeDialogVisible = false">取消</el-button
        ><el-button type="primary" @click="submitPerioperative">保存</el-button></template
      >
    </el-dialog>
  </div>
</template>

<script setup>
import {
  ref,
  computed,
  defineAsyncComponent,
  onActivated,
  onDeactivated,
  onBeforeUnmount,
  onMounted,
  watch,
} from "vue";
import { useStore } from "vuex";
import { ElMessage, ElMessageBox } from "element-plus";
import AiAction from "@/components/AIAction/index.vue";
import {
  getSurgeryApplicationList,
  createSurgeryApplication,
  approveSurgeryApplication,
  cancelSurgeryApplication,
  getSurgeryScheduleList,
  createSurgerySchedule,
  startSurgery,
  completeSurgery,
  createAnesthesiaRecord,
  getPerioperativeAntibiotics,
  createPerioperativeAntibiotic,
  updatePerioperativeAntibioticStatus,
} from "@/api/surgery";
import { getInpatientList } from "@/api/admission";
import { getDoctorList } from "@/api/admin";
import { getPharmaceuticalList } from "@/api/pharmacy";
import { supportId } from "@/api/inpatientSupport";
const AiSurgerySources = defineAsyncComponent(() => import("@/components/AISurgerySources.vue"));

const store = useStore();
const authorization = computed(() => store.getters["user/authorization"]);
const canReadInpatients = computed(
  () =>
    authorization.value?.permission_codes?.includes("GET /api/admission/getInpatientList") === true
);
const canApplySurgery = computed(
  () =>
    canReadInpatients.value &&
    authorization.value?.permission_codes?.includes("POST /api/surgeryApplication/create") === true
);
const inpatientSessionKey = () =>
  JSON.stringify([store.getters["user/accessToken"], authorization.value?.version]);
const canOptimizeSurgery = computed(
  () =>
    surgeryViewActive.value &&
    !!store.state.user.accessToken &&
    (store.getters["user/permissions"] || []).some((role) =>
      ["super_admin", "admin", "director"].includes(role)
    )
);
const canRecordSurgeryOriginal = computed(
  () =>
    surgeryViewActive.value &&
    !!store.state.user.accessToken &&
    (store.getters["user/permissions"] || []).some((role) =>
      ["super_admin", "admin", "director", "doctor"].includes(role)
    )
);
const canRecordSurgeryBusy = computed(
  () =>
    surgeryViewActive.value &&
    !!store.state.user.accessToken &&
    (store.getters["user/permissions"] || []).includes("super_admin")
);
const surgeryCohort = ref([]),
  surgeryOriginalOpen = ref(false),
  surgeryOriginalId = ref(null),
  surgeryViewActive = ref(true);
const surgeryBusyOpen = ref(false),
  surgeryBusyId = ref(null);
function clearSurgeryAI() {
  surgeryCohort.value = [];
  surgeryOriginalOpen.value = false;
  surgeryOriginalId.value = null;
  surgeryBusyOpen.value = false;
  surgeryBusyId.value = null;
}
function chooseSurgeryCohort(rows) {
  surgeryCohort.value =
    canOptimizeSurgery.value && !loading.value
      ? [
          ...new Set(
            rows
              .filter(
                (row) =>
                  applications.value.some((item) => item.application_id === row.application_id) &&
                  [0, 1].includes(row.status) &&
                  supportId(row.application_id)
              )
              .map((row) => row.application_id)
          ),
        ].sort()
      : [];
}
function openSurgeryOriginal(row) {
  if (
    canRecordSurgeryOriginal.value &&
    supportId(row.application_id) &&
    applications.value.some((item) => item.application_id === row.application_id)
  ) {
    surgeryOriginalId.value = row.application_id;
    surgeryOriginalOpen.value = true;
  }
}
function openSurgeryBusy(row) {
  if (
    canRecordSurgeryBusy.value &&
    supportId(row.schedule_id) &&
    schedules.value.some((item) => item.schedule_id === row.schedule_id)
  ) {
    surgeryBusyId.value = row.schedule_id;
    surgeryBusyOpen.value = true;
  }
}
watch(
  () => [
    store.state.user.accessToken,
    store.state.user.username,
    JSON.stringify(store.getters["user/permissions"]),
  ],
  clearSurgeryAI,
  { flush: "sync" }
);
onDeactivated(() => {
  surgeryViewActive.value = false;
  clearSurgeryAI();
});
onActivated(() => {
  surgeryViewActive.value = true;
});
onBeforeUnmount(() => {
  surgeryViewActive.value = false;
  clearSurgeryAI();
});
const applications = ref([]);
const schedules = ref([]);
const loading = ref(false);
const keyword = ref("");
const filterStatus = ref("");
const inpatients = ref([]);
const doctors = ref([]);
const currentScheduleId = ref("");

const applyDialogVisible = ref(false);
const applyForm = ref({ surgery_level: 1, anesthesia_type: "局部麻醉" });
const scheduleDialogVisible = ref(false);
const scheduleForm = ref({});
const anesthesiaDialogVisible = ref(false);
const anesthesiaForm = ref({});
const perioperativeAntibiotics = ref([]);
const antibioticDrugs = ref([]);
const perioperativeDialogVisible = ref(false);
const perioperativeForm = ref({
  application_id: "",
  pharmaceutical_id: null,
  dose: "",
  timing_minutes: 30,
  indication: "",
});

const approvedApps = computed(() => applications.value.filter((a) => a.status === 1));

const loadApplications = async () => {
  clearSurgeryAI();
  loading.value = true;
  const params = {};
  if (filterStatus.value !== "") params.status = filterStatus.value;
  if (keyword.value) params.keyword = keyword.value;
  const res = await getSurgeryApplicationList(params);
  applications.value = res.data || [];
  loading.value = false;
};

const loadSchedules = async () => {
  const res = await getSurgeryScheduleList({});
  schedules.value = res.data || [];
};

const loadPerioperative = async () => {
  const res = await getPerioperativeAntibiotics();
  perioperativeAntibiotics.value = res.data || [];
};
const loadAntibioticDrugs = async () => {
  const res = await getPharmaceuticalList();
  antibioticDrugs.value = (res.data || []).filter((item) => item.antibiotic_level > 0);
};

const loadInpatients = async () => {
  if (!canReadInpatients.value) return;
  const session = inpatientSessionKey();
  try {
    const res = await getInpatientList({});
    if (session === inpatientSessionKey() && canReadInpatients.value)
      inpatients.value = res.data || [];
  } catch (error) {
    if (session === inpatientSessionKey() && canReadInpatients.value)
      ElMessage.error(error?.msg || "在院患者加载失败");
  }
};

const loadDoctors = async () => {
  const res = await getDoctorList();
  doctors.value = res.data || [];
};

const onPatientChange = (pid) => {
  const p = inpatients.value.find((x) => x.patient_id === pid);
  if (p) {
    applyForm.value.admission_id = p.admission_id;
    applyForm.value.doctor_id = p.doctor_id;
    applyForm.value.preop_diagnosis = p.admission_diagnosis || "";
  }
};

const openApplyDialog = () => {
  if (!canApplySurgery.value) return;
  applyForm.value = { surgery_level: 1, anesthesia_type: "局部麻醉" };
  applyDialogVisible.value = true;
};

const openPerioperativeDialog = async () => {
  await loadAntibioticDrugs();
  perioperativeForm.value = {
    application_id: approvedApps.value[0]?.application_id || "",
    pharmaceutical_id: antibioticDrugs.value[0]?.id || null,
    dose: "",
    timing_minutes: 30,
    indication: "",
  };
  perioperativeDialogVisible.value = true;
};
const submitPerioperative = async () => {
  if (
    !perioperativeForm.value.application_id ||
    !perioperativeForm.value.pharmaceutical_id ||
    !perioperativeForm.value.dose.trim()
  )
    return ElMessage.warning("请填写手术、药品和剂量");
  try {
    await createPerioperativeAntibiotic(perioperativeForm.value);
    ElMessage.success("预防用药已保存");
    perioperativeDialogVisible.value = false;
    await loadPerioperative();
  } catch (e) {
    ElMessage.error(e.msg || "保存失败");
  }
};
const administerPerioperative = async (row) => {
  try {
    await updatePerioperativeAntibioticStatus({
      perioperative_id: row.perioperative_id,
      status: 1,
    });
    ElMessage.success("已记录执行");
    await loadPerioperative();
  } catch (e) {
    ElMessage.error(e.msg || "执行失败");
  }
};

const submitApply = async () => {
  if (!canApplySurgery.value) return;
  if (!applyForm.value.patient_id || !applyForm.value.surgery_name) {
    ElMessage.warning("请填写完整信息");
    return;
  }
  try {
    await createSurgeryApplication(applyForm.value);
    ElMessage.success("申请成功");
    applyDialogVisible.value = false;
    loadApplications();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const approveApp = async (row) => {
  try {
    await approveSurgeryApplication({ application_id: row.application_id });
    ElMessage.success("审批成功");
    loadApplications();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const cancelApp = async (row) => {
  try {
    await ElMessageBox.confirm("确定取消该手术申请？", "提示", { type: "warning" });
    await cancelSurgeryApplication({ application_id: row.application_id });
    ElMessage.success("取消成功");
    loadApplications();
    loadSchedules();
  } catch (e) {
    if (e !== "cancel") ElMessage.error(e.msg || "操作失败");
  }
};

const openScheduleDialog = () => {
  scheduleForm.value = {};
  scheduleDialogVisible.value = true;
};

const submitSchedule = async () => {
  if (!scheduleForm.value.application_id) {
    ElMessage.warning("请选择手术申请");
    return;
  }
  try {
    await createSurgerySchedule(scheduleForm.value);
    ElMessage.success("排台成功");
    scheduleDialogVisible.value = false;
    loadApplications();
    loadSchedules();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const startSurgeryFn = async (row) => {
  try {
    await startSurgery({ schedule_id: row.schedule_id });
    ElMessage.success("手术已开始");
    loadSchedules();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const completeSurgeryFn = async (row) => {
  try {
    await completeSurgery({ schedule_id: row.schedule_id });
    ElMessage.success("手术已完成");
    loadSchedules();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const openAnesthesiaDialog = (row) => {
  currentScheduleId.value = row.schedule_id || "";
  anesthesiaForm.value = {};
  anesthesiaDialogVisible.value = true;
};

const submitAnesthesia = async () => {
  if (!currentScheduleId.value) return;
  try {
    await createAnesthesiaRecord({ schedule_id: currentScheduleId.value, ...anesthesiaForm.value });
    ElMessage.success("记录成功");
    anesthesiaDialogVisible.value = false;
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

watch(
  inpatientSessionKey,
  () => {
    inpatients.value = [];
    applyDialogVisible.value = false;
    applyForm.value = { surgery_level: 1, anesthesia_type: "局部麻醉" };
    if (canReadInpatients.value) loadInpatients();
  },
  { immediate: true }
);
onMounted(() => {
  loadApplications();
  loadSchedules();
  loadDoctors();
  loadPerioperative();
});
</script>
