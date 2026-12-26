<template>
  <div class="app-container page-workspace patient-workspace">
    <el-row :gutter="20" class="page-split-workspace">
      <el-col :xs="24" :md="8" :lg="6" class="workspace-sidebar">
        <el-card shadow="never" class="workspace-panel">
          <template #header><span>在院患者</span></template>
          <div class="page-filter-row">
            <el-input
              v-if="canReadInpatients"
              v-model="patientKeyword"
              placeholder="姓名、床号或住院号"
              aria-label="搜索在院患者"
              clearable
              size="small"
            />
          </div>
          <el-table
            v-if="canReadInpatients"
            :data="filteredInpatients"
            size="small"
            highlight-current-row
            @current-change="onPatientSelect"
            :empty-text="patientKeyword.trim() ? '没有匹配的在院患者' : '暂无在院患者'"
          >
            <el-table-column prop="bed_no" label="床号" width="60" />
            <el-table-column prop="patient_name" label="姓名" width="80" />
            <el-table-column prop="admission_diagnosis" label="诊断" show-overflow-tooltip />
          </el-table>
          <el-empty v-else description="未授权在院患者列表" :image-size="72" />
        </el-card>
      </el-col>
      <el-col :xs="24" :md="16" :lg="18" class="workspace-main">
        <el-card v-if="canReadInpatients && currentPatient" shadow="never" class="workspace-panel">
          <template #header>
            <div class="workspace-panel-header">
              <span>{{ currentPatient.patient_name }} - {{ currentPatient.bed_no }}床</span>
              <div class="page-actions">
                <el-button type="primary" size="small" @click="openRecordDialog()"
                  >书写病历</el-button
                >
                <el-button type="success" size="small" @click="openProgressDialog()"
                  >病程记录</el-button
                >
                <el-button type="warning" size="small" @click="openRoundDialog()"
                  >查房记录</el-button
                >
              </div>
            </div>
          </template>
          <el-tabs v-model="activeTab">
            <el-tab-pane label="病历列表" name="records">
              <record-table
                :data="recordList"
                size="small"
                v-loading="recordLoading"
                empty-text="暂无病历"
              >
                <el-table-column prop="record_type_text" label="类型" width="80" />
                <el-table-column prop="chief_complaint" label="主诉" show-overflow-tooltip />
                <el-table-column prop="diagnosis" label="诊断" show-overflow-tooltip />
                <el-table-column label="状态" width="70">
                  <template #default="{ row }">
                    <el-tag v-if="row.status === 0" size="small">{{ row.status_text }}</el-tag>
                    <el-tag v-else-if="row.status === 1" type="success" size="small">{{
                      row.status_text
                    }}</el-tag>
                    <el-tag v-else type="info" size="small">{{ row.status_text }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column prop="doctor_name" label="医生" width="80" />
                <el-table-column prop="create_time" label="时间" width="140" />
                <el-table-column label="操作" width="440">
                  <template #default="{ row }">
                    <el-button size="small" @click="showRecordDetail(row)">查看</el-button>
                    <el-button
                      v-if="row.status === 0"
                      size="small"
                      type="primary"
                      @click="signRecord(row)"
                      >签名</el-button
                    >
                    <diagnosis-review
                      v-if="row.status"
                      source-kind="structured"
                      :source-id="row.record_id"
                    />
                    <ai-action
                      label="检查病历"
                      title="住院病历核查与草稿"
                      :patient-id="row.patient_id"
                      :encounter-ref="row.admission_id || ''"
                      :initial-input="{ structured_record_id: row.record_id }"
                      :feature-keys="[
                        'patient_summary',
                        'admission_note',
                        'progress_note',
                        'discharge_summary',
                        'record_quality',
                        'treatment_pathway',
                        'clinical_consistency',
                      ]"
                      initial-feature="record_quality"
                    />
                    <ai-action
                      v-if="canUseSpeech"
                      label="AI 录音转写"
                      title="AI 原住院录音与转写复核"
                      :patient-id="row.patient_id"
                      :encounter-ref="row.admission_id || ''"
                      :feature-keys="['medical_transcription']"
                      initial-feature="medical_transcription"
                    />
                    <ai-action
                      v-if="canUseSpeech"
                      label="AI 心电复核"
                      title="AI 住院原始心电与候选复核"
                      :patient-id="row.patient_id"
                      :encounter-ref="row.admission_id || ''"
                      :feature-keys="['ecg_analysis']"
                      initial-feature="ecg_analysis"
                    />
                  </template>
                </el-table-column>
              </record-table>
            </el-tab-pane>
            <el-tab-pane label="病程记录" name="progress">
              <record-table :data="progressNotes" size="small" empty-text="暂无病程记录">
                <el-table-column prop="note_date" label="日期" width="100" />
                <el-table-column prop="content" label="内容" show-overflow-tooltip />
                <el-table-column prop="doctor_name" label="医生" width="80" />
                <el-table-column prop="record_time" label="记录时间" width="140" />
                <el-table-column label="操作" width="80">
                  <template #default="{ row }">
                    <el-button size="small" type="danger" @click="deleteProgress(row)"
                      >删除</el-button
                    >
                  </template>
                </el-table-column>
              </record-table>
            </el-tab-pane>
            <el-tab-pane label="查房记录" name="round">
              <record-table :data="wardRounds" size="small" empty-text="暂无查房记录">
                <el-table-column prop="round_type_text" label="类型" width="100" />
                <el-table-column prop="content" label="查房意见" show-overflow-tooltip />
                <el-table-column prop="doctor_name" label="查房医生" width="80" />
                <el-table-column prop="round_time" label="时间" width="140" />
                <el-table-column label="操作" width="80">
                  <template #default="{ row }">
                    <el-button size="small" type="danger" @click="deleteRound(row)">删除</el-button>
                  </template>
                </el-table-column>
              </record-table>
            </el-tab-pane>
          </el-tabs>
        </el-card>
        <el-card v-else shadow="never" class="workspace-panel workspace-empty">
          <el-empty
            :description="canReadInpatients ? '选择患者后查看病历' : '未授权在院患者列表'"
            :image-size="96"
          />
        </el-card>
      </el-col>
    </el-row>

    <!-- 书写病历对话框 -->
    <el-dialog v-model="recordDialogVisible" title="书写病历" width="700px">
      <el-form class="dialog-form" :model="recordForm" label-width="100px">
        <el-form-item label="病历类型">
          <el-radio-group v-model="recordForm.record_type">
            <el-radio-button :value="0">入院记录</el-radio-button>
            <el-radio-button :value="1">首次病程</el-radio-button>
            <el-radio-button :value="2">日常病程</el-radio-button>
            <el-radio-button :value="3">出院记录</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="主诉">
          <el-input
            v-model="recordForm.chief_complaint"
            placeholder="患者最主要的症状/体征及其持续时间"
          />
        </el-form-item>
        <el-form-item label="现病史">
          <el-input
            v-model="recordForm.present_illness"
            type="textarea"
            :rows="3"
            placeholder="疾病的发生、发展、诊疗经过"
          />
        </el-form-item>
        <el-form-item label="既往史">
          <el-input v-model="recordForm.past_history" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="个人史">
          <el-input v-model="recordForm.personal_history" />
        </el-form-item>
        <el-form-item label="家族史">
          <el-input v-model="recordForm.family_history" />
        </el-form-item>
        <el-form-item label="体格检查">
          <el-input v-model="recordForm.physical_exam" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="辅助检查">
          <el-input v-model="recordForm.auxiliary_exam" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="初步诊断">
          <el-input v-model="recordForm.diagnosis" />
        </el-form-item>
        <el-form-item label="诊疗计划">
          <el-input v-model="recordForm.treatment_plan" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="recordDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitRecord">保存</el-button>
      </template>
    </el-dialog>

    <!-- 病历详情对话框 -->
    <el-dialog v-model="detailDialogVisible" title="病历详情" width="700px">
      <el-descriptions :column="1" border size="small" v-if="currentRecordDetail">
        <el-descriptions-item label="病历类型">{{
          currentRecordDetail.record_type_text
        }}</el-descriptions-item>
        <el-descriptions-item label="患者">{{
          currentRecordDetail.patient_name
        }}</el-descriptions-item>
        <el-descriptions-item label="主管医生">{{
          currentRecordDetail.doctor_name
        }}</el-descriptions-item>
        <el-descriptions-item label="状态">
          <el-tag v-if="currentRecordDetail.status === 0" size="small">{{
            currentRecordDetail.status_text
          }}</el-tag>
          <el-tag v-else-if="currentRecordDetail.status === 1" type="success" size="small">{{
            currentRecordDetail.status_text
          }}</el-tag>
          <el-tag v-else type="info" size="small">{{ currentRecordDetail.status_text }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="主诉">{{
          currentRecordDetail.chief_complaint || "-"
        }}</el-descriptions-item>
        <el-descriptions-item label="现病史">{{
          currentRecordDetail.present_illness || "-"
        }}</el-descriptions-item>
        <el-descriptions-item label="既往史">{{
          currentRecordDetail.past_history || "-"
        }}</el-descriptions-item>
        <el-descriptions-item label="个人史">{{
          currentRecordDetail.personal_history || "-"
        }}</el-descriptions-item>
        <el-descriptions-item label="家族史">{{
          currentRecordDetail.family_history || "-"
        }}</el-descriptions-item>
        <el-descriptions-item label="体格检查">{{
          currentRecordDetail.physical_exam || "-"
        }}</el-descriptions-item>
        <el-descriptions-item label="辅助检查">{{
          currentRecordDetail.auxiliary_exam || "-"
        }}</el-descriptions-item>
        <el-descriptions-item label="初步诊断">{{
          currentRecordDetail.diagnosis || "-"
        }}</el-descriptions-item>
        <el-descriptions-item label="诊疗计划">{{
          currentRecordDetail.treatment_plan || "-"
        }}</el-descriptions-item>
      </el-descriptions>
    </el-dialog>

    <!-- 病程记录对话框 -->
    <el-dialog v-model="progressDialogVisible" title="新增病程记录" width="500px">
      <el-form class="dialog-form" :model="progressForm" label-width="80px">
        <el-form-item label="日期" required>
          <el-date-picker
            v-model="progressForm.note_date"
            type="date"
            placeholder="选择日期"
            value-format="YYYY-MM-DD"
          />
        </el-form-item>
        <el-form-item label="内容" required>
          <el-input
            v-model="progressForm.content"
            type="textarea"
            :rows="4"
            placeholder="记录患者病情变化、诊疗措施及效果"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="progressDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitProgress">保存</el-button>
      </template>
    </el-dialog>

    <!-- 查房记录对话框 -->
    <el-dialog v-model="roundDialogVisible" title="新增查房记录" width="500px">
      <el-form class="dialog-form" :model="roundForm" label-width="100px">
        <el-form-item label="查房类型">
          <el-radio-group v-model="roundForm.round_type">
            <el-radio-button :value="0">主任医师</el-radio-button>
            <el-radio-button :value="1">副主任医师</el-radio-button>
            <el-radio-button :value="2">主治医师</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="查房意见" required>
          <el-input
            v-model="roundForm.content"
            type="textarea"
            :rows="4"
            placeholder="查房医生意见、指示"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="roundDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitRound">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { useStore } from "vuex";
import { ElMessage, ElMessageBox } from "element-plus";
import DiagnosisReview from "@/components/DiagnosisReview/index.vue";
import AiAction from "@/components/AIAction/index.vue";
import { getInpatientList } from "@/api/admission";
import { filterInpatients } from "@/utils/inpatientSearch.cjs";
import { useAiWorkflowContext } from "@/composables/useAiAssistant";
import {
  getStructuredRecordList,
  createStructuredRecord,
  getStructuredRecordDetail,
  signMedicalRecord,
  getProgressNoteList,
  createProgressNote,
  deleteProgressNote,
  getWardRoundList,
  createWardRound,
  deleteWardRound,
} from "@/api/emr";

const inpatients = ref([]);
const store = useStore();
const authorization = computed(() => store.getters["user/authorization"]);
const canReadInpatients = computed(
  () =>
    authorization.value?.permission_codes?.includes("GET /api/admission/getInpatientList") === true
);
const inpatientSessionKey = () =>
  JSON.stringify([store.getters["user/accessToken"], authorization.value?.version]);
const canUseSpeech = computed(() =>
  store.getters["user/permissions"].some((role) =>
    ["super_admin", "doctor", "director"].includes(role)
  )
);
const patientKeyword = ref("");
const currentPatient = ref(null);

useAiWorkflowContext(
  computed(() => {
    const patient = currentPatient.value;
    if (!canReadInpatients.value || !patient?.patient_id || !patient.admission_id) return null;
    return {
      title: "住院病历",
      patientId: patient.patient_id,
      encounterRef: patient.admission_id,
      initialInput: { admission_id: patient.admission_id },
      initialFeature: "record_quality",
      featureKeys: [
        "patient_summary",
        "admission_note",
        "progress_note",
        "discharge_summary",
        "record_quality",
        "treatment_pathway",
        "clinical_consistency",
      ],
    };
  })
);

const activeTab = ref("records");

const recordList = ref([]);
const recordLoading = ref(false);
const progressNotes = ref([]);
const wardRounds = ref([]);

const recordDialogVisible = ref(false);
const recordForm = ref({ record_type: 0 });
const detailDialogVisible = ref(false);
const currentRecordDetail = ref(null);
const progressDialogVisible = ref(false);
const progressForm = ref({ note_date: "" });
const roundDialogVisible = ref(false);
const roundForm = ref({ round_type: 2 });

const filteredInpatients = computed(() => filterInpatients(inpatients.value, patientKeyword.value));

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

const onPatientSelect = async (row) => {
  if (!row || !canReadInpatients.value) return;
  currentPatient.value = row;
  await loadAllData();
};

const loadAllData = async () => {
  if (!currentPatient.value) return;
  await loadRecords();
  await loadProgressNotes();
  await loadWardRounds();
};

const loadRecords = async () => {
  recordLoading.value = true;
  const res = await getStructuredRecordList({ admission_id: currentPatient.value.admission_id });
  recordList.value = res.data || [];
  recordLoading.value = false;
};

const loadProgressNotes = async () => {
  const res = await getProgressNoteList({ admission_id: currentPatient.value.admission_id });
  progressNotes.value = res.data || [];
};

const loadWardRounds = async () => {
  const res = await getWardRoundList({ admission_id: currentPatient.value.admission_id });
  wardRounds.value = res.data || [];
};

const openRecordDialog = () => {
  recordForm.value = { record_type: 0 };
  recordDialogVisible.value = true;
};

const submitRecord = async () => {
  if (!currentPatient.value) return;
  try {
    await createStructuredRecord({
      ...recordForm.value,
      admission_id: currentPatient.value.admission_id,
      patient_id: currentPatient.value.patient_id,
      doctor_id: currentPatient.value.doctor_id,
    });
    ElMessage.success("保存成功");
    recordDialogVisible.value = false;
    loadRecords();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const showRecordDetail = async (row) => {
  const res = await getStructuredRecordDetail({ record_id: row.record_id });
  currentRecordDetail.value = res.data;
  detailDialogVisible.value = true;
};

const signRecord = async (row) => {
  try {
    await ElMessageBox.confirm("确定签名？签名后病历不可修改。", "提示", { type: "warning" });
    await signMedicalRecord({ record_id: row.record_id });
    ElMessage.success("签名成功");
    loadRecords();
  } catch (e) {
    if (e !== "cancel") ElMessage.error(e.msg || "操作失败");
  }
};

const openProgressDialog = () => {
  progressForm.value = { note_date: new Date().toISOString().slice(0, 10) };
  progressDialogVisible.value = true;
};

const submitProgress = async () => {
  if (!currentPatient.value) return;
  try {
    await createProgressNote({
      ...progressForm.value,
      admission_id: currentPatient.value.admission_id,
      patient_id: currentPatient.value.patient_id,
      doctor_id: currentPatient.value.doctor_id,
    });
    ElMessage.success("保存成功");
    progressDialogVisible.value = false;
    loadProgressNotes();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const deleteProgress = async (row) => {
  try {
    await ElMessageBox.confirm("确定删除该病程记录？", "提示", { type: "warning" });
    await deleteProgressNote({ note_id: row.note_id });
    ElMessage.success("删除成功");
    loadProgressNotes();
  } catch (e) {
    if (e !== "cancel") ElMessage.error(e.msg || "操作失败");
  }
};

const openRoundDialog = () => {
  roundForm.value = { round_type: 2 };
  roundDialogVisible.value = true;
};

const submitRound = async () => {
  if (!currentPatient.value) return;
  try {
    await createWardRound({
      ...roundForm.value,
      admission_id: currentPatient.value.admission_id,
      patient_id: currentPatient.value.patient_id,
      doctor_id: currentPatient.value.doctor_id,
    });
    ElMessage.success("保存成功");
    roundDialogVisible.value = false;
    loadWardRounds();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const deleteRound = async (row) => {
  try {
    await ElMessageBox.confirm("确定删除该查房记录？", "提示", { type: "warning" });
    await deleteWardRound({ round_id: row.round_id });
    ElMessage.success("删除成功");
    loadWardRounds();
  } catch (e) {
    if (e !== "cancel") ElMessage.error(e.msg || "操作失败");
  }
};

watch(
  inpatientSessionKey,
  () => {
    inpatients.value = [];
    currentPatient.value = null;
    recordList.value = [];
    progressNotes.value = [];
    wardRounds.value = [];
    if (canReadInpatients.value) loadInpatients();
  },
  { immediate: true }
);
</script>
