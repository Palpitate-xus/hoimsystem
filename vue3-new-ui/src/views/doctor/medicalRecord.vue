<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <page-search
            v-model="searchQuery"
            placeholder="搜索患者姓名"
            v-model:page="currentPage"
            @search="fetchList"
          />
        </div>
        <div class="page-actions">
          <el-button class="create-action" type="primary" @click="handleAdd">新增病历</el-button>
        </div>
      </div>
      <record-table
        :current-page="currentPage"
        :data="paginatedList"
        v-loading="loading"
        border
        empty-text="暂无数据"
      >
        <el-table-column prop="consultation_time" label="就诊时间" min-width="168" sortable />
        <el-table-column prop="patient_name" label="患者" min-width="110" sortable />
        <el-table-column
          prop="symptom"
          label="症状"
          min-width="104"
          show-overflow-tooltip
          sortable
        />
        <el-table-column
          prop="result"
          label="诊断结果"
          min-width="116"
          show-overflow-tooltip
          sortable
        />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status ? 'success' : 'warning'">{{
              row.status_text || (row.status ? "已签名" : "草稿")
            }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="500">
          <template #default="{ row }">
            <el-button v-if="!row.status" size="small" @click="handleEdit(row)">编辑</el-button>
            <el-button v-if="!row.status" size="small" type="success" @click="signRecord(row)"
              >签名</el-button
            >
            <el-button size="small" @click="viewDetail(row)">详情</el-button>
            <diagnosis-review v-if="row.status" :source-id="row.uuid" @reviewed="fetchList" />
            <ai-action
              label="检查病历"
              title="病历核查与诊疗参考"
              :patient-id="row.patient_id"
              :encounter-ref="row.registration_uuid || ''"
              :initial-input="{ record_id: row.uuid }"
              :feature-keys="recordFeatures"
              initial-feature="record_quality"
            />
            <ai-action
              v-if="canUseSpeech"
              label="AI 录音转写"
              title="AI 原录音与转写复核"
              :patient-id="row.patient_id"
              :encounter-ref="row.registration_uuid || ''"
              :feature-keys="['medical_transcription']"
              initial-feature="medical_transcription"
            />
            <ai-action
              v-if="canUseSpeech"
              label="AI 心电复核"
              title="AI 原始心电与候选复核"
              :patient-id="row.patient_id"
              :encounter-ref="row.registration_uuid || ''"
              :feature-keys="['ecg_analysis']"
              initial-feature="ecg_analysis"
            />
          </template>
        </el-table-column>
      </record-table>
      <el-pagination
        v-if="total > 0"
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        :total="total"
        class="pagination-wrapper"
      />
    </el-card>

    <el-dialog v-model="dialogVisible" :title="isEdit ? '编辑病历' : '新增病历'" width="600px">
      <el-form :model="form" label-width="100px" class="dialog-form">
        <el-form-item label="患者">
          <el-select
            v-model="form.patient_id"
            placeholder="请选择患者"
            class="form-full-width"
            filterable
          >
            <el-option v-for="p in patientOptions" :key="p.id" :label="p.name" :value="p.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="症状">
          <el-input v-model="form.symptom" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="诊断结果">
          <el-input v-model="form.result" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submit">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="detailVisible" title="病历详情" width="min(600px, 94vw)">
      <el-descriptions :column="1" border>
        <el-descriptions-item label="就诊时间">{{ detail.consultation_time }}</el-descriptions-item>
        <el-descriptions-item label="医生">{{ detail.doctor_name }}</el-descriptions-item>
        <el-descriptions-item label="患者">{{ detail.patient_name }}</el-descriptions-item>
        <el-descriptions-item label="症状"
          ><span ref="symptomText">{{ detail.symptom }}</span></el-descriptions-item
        >
        <el-descriptions-item label="诊断结果"
          ><span ref="diagnosisText">{{ detail.result }}</span></el-descriptions-item
        >
        <el-descriptions-item label="状态">
          <el-tag :type="detail.status ? 'success' : 'warning'">{{
            detail.status_text || (detail.status ? "已签名" : "草稿")
          }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="签名时间">{{
          detail.sign_time || "未签名"
        }}</el-descriptions-item>
      </el-descriptions>
      <template v-if="assistant?.available.value && detail.patient_id" #footer>
        <div class="record-assistance">
          <el-button
            v-if="excerpt"
            type="primary"
            plain
            :icon="ChatDotRound"
            @mousedown.prevent
            @click="openReview('selection')"
            >核对选中内容</el-button
          >
          <template v-else>
            <el-button :icon="DocumentChecked" @click="openReview('review')">核对缺项</el-button>
            <el-button :icon="Calendar" @click="openReview('timeline')">梳理病程</el-button>
          </template>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, onMounted, computed, watch, onActivated, onDeactivated, onBeforeUnmount } from "vue";
import { takeCareItem, careItemParams } from "@/apps/shared/careItem";
import { ChatDotRound, DocumentChecked, Calendar } from "@element-plus/icons-vue";
import { useAiAssistant } from "@/composables/useAiAssistant";
import { useStore } from "vuex";
import AiAction from "@/components/AIAction/index.vue";
import DiagnosisReview from "@/components/DiagnosisReview/index.vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  getMedicalRecordList,
  createMedicalRecord,
  updateMedicalRecord,
  signMedicalRecord,
  getMedicalRecordDetail,
} from "@/api/doctor";
import { getPatientList } from "@/api/admin";

const assistant = useAiAssistant();
const recordFeatures = [
  "patient_summary",
  "outpatient_note",
  "record_quality",
  "treatment_pathway",
  "clinical_questions",
  "guideline_qa",
];
const list = ref([]);
const store = useStore();
const canUseSpeech = computed(() =>
  store.getters["user/permissions"].some((role) =>
    ["super_admin", "doctor", "director"].includes(role)
  )
);
const searchQuery = ref("");
const currentPage = ref(1);
const pageSize = ref(10);
const total = ref(0);
const paginatedList = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return list.value.slice(start, start + pageSize.value);
});

const loading = ref(false);
const dialogVisible = ref(false);
const detailVisible = ref(false);
const isEdit = ref(false);
const form = ref({});
const detail = ref({});
const patientOptions = ref([]);

let listVersion = 0;
const fetchList = async () => {
  const version = ++listVersion;
  loading.value = true;
  try {
    const res = await getMedicalRecordList(
      searchQuery.value,
      careItemParams("/doctor/medicalRecord")
    );
    if (version !== listVersion) return;
    list.value = res.data || [];
    total.value = list.value.length;
    return list.value;
  } catch {
    if (version === listVersion) {
      list.value = [];
      total.value = 0;
    }
  } finally {
    if (version === listVersion) loading.value = false;
  }
};

const handleAdd = () => {
  isEdit.value = false;
  form.value = { patient_id: null, symptom: "", result: "" };
  dialogVisible.value = true;
  loadPatients();
};

const handleEdit = (row) => {
  if (row.status) {
    ElMessage.warning("已签名病历不可修改");
    return;
  }
  isEdit.value = true;
  form.value = { ...row, medical_record_id: row.uuid };
  dialogVisible.value = true;
  loadPatients();
};

const submit = async () => {
  try {
    if (!form.value.patient_id || !form.value.symptom?.trim() || !form.value.result?.trim()) {
      ElMessage.warning("请完整填写患者、症状和诊断结果");
      return;
    }
    if (isEdit.value) {
      await updateMedicalRecord(form.value);
    } else {
      await createMedicalRecord(form.value);
    }
    ElMessage.success("操作成功");
    dialogVisible.value = false;
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const signRecord = async (row) => {
  try {
    await ElMessageBox.confirm("签名后病历不可普通修改，是否继续？", "签名确认", {
      type: "warning",
    });
    await signMedicalRecord({ medical_record_id: row.uuid });
    ElMessage.success("病历已签名");
    await fetchList();
  } catch (e) {
    if (e !== "cancel" && e !== "close") ElMessage.error(e?.msg || "病历签名失败");
  }
};

const symptomText = ref(null);
const diagnosisText = ref(null);
const excerpt = ref("");
let detailVersion = 0;
let detailTrigger = null;

const viewDetail = async (row) => {
  const current = ++detailVersion;
  const trigger = document.activeElement;
  const res = await getMedicalRecordDetail({ medical_record_id: row.uuid }).catch(() => null);
  if (!res || current !== detailVersion || dialogVisible.value) return;
  if (res.data?.uuid !== row.uuid || res.data.patient_id !== row.patient_id) {
    ElMessage.error("病历已变化，请刷新后重试");
    return;
  }
  detailTrigger = trigger;
  detail.value = { ...res.data, registration_uuid: row.registration_uuid };
  detailVisible.value = true;
};

function captureSelection() {
  const selection = window.getSelection();
  excerpt.value = "";
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return;
  // Only a selection wholly inside one clinical field may become a draft.
  const range = selection.getRangeAt(0);
  for (const field of [symptomText.value, diagnosisText.value]) {
    if (field?.contains(range.commonAncestorContainer)) {
      excerpt.value = range.toString().trim();
      break;
    }
  }
}

watch(detailVisible, (visible, _, onCleanup) => {
  if (!visible) {
    excerpt.value = "";
    detailTrigger = null;
    detail.value = {};
    return;
  }
  document.addEventListener("selectionchange", captureSelection);
  onCleanup(() => document.removeEventListener("selectionchange", captureSelection));
});
function invalidateDetail() {
  detailVersion++;
  detailVisible.value = false;
}
function resetWorkspace() {
  listVersion++;
  invalidateDetail();
  dialogVisible.value = false;
  form.value = {};
  patientOptions.value = [];
  list.value = [];
  total.value = 0;
}
let active = false;
function leaveWorkspace() {
  active = false;
  resetWorkspace();
}
onBeforeUnmount(leaveWorkspace);
onDeactivated(leaveWorkspace);
watch(
  () => [
    store.getters["user/accessToken"],
    store.getters["user/username"],
    store.getters["user/permissions"],
    store.getters["user/authorization"],
  ],
  resetWorkspace,
  { deep: true, flush: "sync" }
);

function openReview(action) {
  if (!assistant?.available.value || !detailVisible.value) return;
  if (action === "selection" && !excerpt.value) return;
  if (action === "selection" && excerpt.value.length > 2000) {
    ElMessage.warning("请选择不超过 2000 字的片段");
    return;
  }
  const feature = action === "timeline" ? "patient_summary" : "record_quality";
  const prompts = {
    selection: "请对照本次病历，核对这段原文的依据和可能的矛盾：\n" + excerpt.value,
    timeline: "按时间梳理病程，区分既往记录和本次就诊，附上资料来源。",
    review: "检查这份病历的缺项和前后矛盾，按优先级列出待核对的内容。",
  };
  const row = detail.value;
  if (
    assistant.open(
      {
        title: "病历核查与诊疗参考",
        featureKeys: [feature],
        initialFeature: feature,
        patientId: row.patient_id,
        encounterRef: row.registration_uuid || "",
        initialInput: { record_id: row.uuid, question: prompts[action] },
      },
      { trigger: detailTrigger }
    )
  )
    detailVisible.value = false;
}

const loadPatients = async () => {
  const draft = form.value;
  patientOptions.value = [];
  const res = await getPatientList().catch(() => null);
  if (dialogVisible.value && form.value === draft) patientOptions.value = res?.data || [];
};

async function enterWorkspace() {
  if (active) return;
  active = true;
  currentPage.value = 1;
  searchQuery.value = "";
  const records = await fetchList();
  if (!records || !active || dialogVisible.value) return;
  const record = takeCareItem("/doctor/medicalRecord", records);
  if (!record) return;
  searchQuery.value = record.uuid;
  currentPage.value = Math.floor(records.indexOf(record) / pageSize.value) + 1;
  await viewDetail(record);
}
onMounted(enterWorkspace);
onActivated(enterWorkspace);
</script>

<style scoped>
.record-assistance {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.record-assistance :deep(.el-button + .el-button) {
  margin: 0;
}
</style>
