<template>
  <div class="app-container">
    <el-card v-if="canCreateRecord">
      <el-form label-position="top" class="form-grid" :model="form" @submit.prevent>
        <el-form-item label="手术日期">
          <el-date-picker
            v-model="surgeryDate"
            type="date"
            value-format="YYYY-MM-DD"
            :clearable="false"
          />
        </el-form-item>
        <el-form-item label="手术排台"
          ><el-select
            v-model="form.schedule_id"
            filterable
            placeholder="选择手术排台"
            @change="selectSchedule"
            ><el-option
              v-for="item in schedules"
              :key="item.schedule_id"
              :label="scheduleLabel(item)"
              :value="item.schedule_id" /></el-select
        ></el-form-item>
        <el-form-item label="阶段"
          ><el-select v-model="form.phase"
            ><el-option label="术前" :value="0" /><el-option label="术中" :value="1" /><el-option
              label="术后"
              :value="2" /></el-select
        ></el-form-item>
        <el-form-item label="核查内容"
          ><el-input
            v-model="form.checklist"
            maxlength="1000"
            placeholder="身份、手术部位、器械和用物核查"
        /></el-form-item>
        <el-form-item label="器械清点"
          ><el-input v-model="form.instrument_count" maxlength="300"
        /></el-form-item>
        <el-form-item label="标本"
          ><el-input v-model="form.specimen" maxlength="500"
        /></el-form-item>
        <el-form-item label="伤口"
          ><el-input v-model="form.wound_condition" maxlength="500"
        /></el-form-item>
        <el-form-item class="form-grid-actions"
          ><el-button type="primary" :loading="submitting" @click="submit"
            >保存手术护理记录</el-button
          ></el-form-item
        >
      </el-form>
    </el-card>
    <el-card
      ><div class="page-toolbar"><el-button :loading="loading" @click="load">刷新</el-button></div
      ><record-table :data="records" v-loading="loading" border empty-text="暂无手术护理记录"
        ><el-table-column prop="patient_name" label="患者" width="110" /><el-table-column
          prop="surgery_name"
          label="手术"
          width="160" /><el-table-column
          prop="phase_text"
          label="阶段"
          width="80" /><el-table-column
          prop="checklist"
          label="核查内容"
          min-width="260" /><el-table-column
          prop="instrument_count"
          label="器械清点"
          width="160" /><el-table-column prop="specimen" label="标本" width="150" /><el-table-column
          prop="wound_condition"
          label="伤口"
          width="150" /><el-table-column
          prop="record_time"
          label="记录时间"
          width="175" /><el-table-column
          prop="nurse_name"
          label="记录护士"
          width="110" /></record-table
    ></el-card>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import { ElMessage } from "element-plus";
import dayjs from "dayjs";
import {
  getNursingSchedules,
  createSurgeryNursingRecord,
  getSurgeryNursingRecordList,
} from "@/api/nursing";

const store = useStore();
const authorization = computed(() => store.getters["user/authorization"]);
const canCall = (code) => authorization.value?.permission_codes?.includes(code) === true;
const canCreateRecord = computed(
  () =>
    canCall("POST /api/surgeryNursingRecord/create") &&
    canCall("GET /api/surgeryNursingRecord/schedules")
);
const surgeryDate = ref(dayjs().format("YYYY-MM-DD"));
const schedules = ref([]);
function scheduleLabel(item) {
  return [
    item.start_time && dayjs(item.start_time).format("HH:mm"),
    item.operating_room,
    item.patient_name,
    item.surgery_name,
  ]
    .filter(Boolean)
    .join(" · ");
}
const records = ref([]);
const loading = ref(false);
const submitting = ref(false);
const newRecord = () => ({
  schedule_id: "",
  patient_id: null,
  phase: 0,
  checklist: "",
  instrument_count: "",
  specimen: "",
  wound_condition: "",
});
const form = ref(newRecord());
const load = async () => {
  loading.value = true;
  try {
    const res = await getSurgeryNursingRecordList();
    records.value = res.data || [];
  } catch (error) {
    ElMessage.error(error?.msg || "手术护理记录加载失败");
  } finally {
    loading.value = false;
  }
};
const selectSchedule = (id) => {
  const item = schedules.value.find((entry) => entry.schedule_id === id);
  form.value = { ...newRecord(), schedule_id: id, patient_id: item?.patient_id || null };
};
const submit = async () => {
  if (!canCreateRecord.value) return;
  if (!form.value.schedule_id || !form.value.patient_id || !form.value.checklist.trim()) {
    ElMessage.warning("请选择手术排台并填写核查内容");
    return;
  }
  submitting.value = true;
  try {
    await createSurgeryNursingRecord(form.value);
    ElMessage.success("手术护理记录已保存");
    form.value.checklist = "";
    form.value.instrument_count = "";
    form.value.specimen = "";
    form.value.wound_condition = "";
    await load();
  } catch (error) {
    ElMessage.error(error?.msg || "保存失败");
  } finally {
    submitting.value = false;
  }
};
watch(
  [
    surgeryDate,
    () => store.getters["user/accessToken"],
    () => authorization.value?.version,
    canCreateRecord,
  ],
  async ([date, , , allowed], _, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    schedules.value = [];
    form.value = newRecord();
    if (!allowed || !date) return;
    try {
      const res = await getNursingSchedules(date);
      if (current) schedules.value = res.data || [];
    } catch (error) {
      if (current) ElMessage.error(error?.msg || "手术排台加载失败");
    }
  },
  { immediate: true }
);
onMounted(load);
</script>
