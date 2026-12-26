<template>
  <div class="app-container page-workspace report-workspace">
    <el-card shadow="never" class="workspace-panel">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="门诊量统计" name="outpatient">
          <el-form :inline="true" :model="outpatientForm" class="page-toolbar page-filter-row">
            <el-form-item label="开始日期">
              <el-date-picker
                v-model="outpatientForm.start_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item label="结束日期">
              <el-date-picker
                v-model="outpatientForm.end_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item label="分组">
              <el-select class="page-search-input" v-model="outpatientForm.group_by" filterable>
                <el-option label="按日" value="day" />
                <el-option label="按周" value="week" />
                <el-option label="按月" value="month" />
                <el-option label="按科室" value="department" />
                <el-option label="按医生" value="doctor" />
              </el-select>
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="queryOutpatient">查询</el-button>
            </el-form-item>
          </el-form>
          <el-descriptions
            title="统计结果"
            :column="1"
            border
            v-if="outpatientResult.total_visits !== undefined"
          >
            <el-descriptions-item label="总就诊人次">{{
              outpatientResult.total_visits
            }}</el-descriptions-item>
          </el-descriptions>
          <el-table :data="paginatedOutpatientDetails" v-loading="loading" empty-text="暂无数据">
            <el-table-column prop="label" label="分组" sortable />
            <el-table-column prop="value" label="人次" />
          </el-table>
          <el-pagination
            v-if="(outpatientResult.details || []).length > 0"
            v-model:current-page="currentPage"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
            :total="(outpatientResult.details || []).length"
            class="pagination-wrapper"
          />
        </el-tab-pane>

        <el-tab-pane label="财务统计" name="finance">
          <el-form :inline="true" :model="financeForm" class="page-toolbar page-filter-row">
            <el-form-item label="开始日期">
              <el-date-picker
                v-model="financeForm.start_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item label="结束日期">
              <el-date-picker
                v-model="financeForm.end_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="queryFinance">查询</el-button>
            </el-form-item>
          </el-form>
          <section v-loading="loading" class="finance-result" aria-label="财务统计结果">
            <dl v-if="financeResult.total_income !== undefined" class="finance-summary-grid">
              <div
                ><dt>总收入</dt><dd>¥{{ financeResult.total_income }}</dd></div
              >
              <div
                ><dt>总退费</dt><dd>¥{{ financeResult.total_refund ?? "—" }}</dd></div
              >
              <div
                ><dt>处方收入</dt><dd>¥{{ financeResult.prescription_income ?? "—" }}</dd></div
              >
              <div
                ><dt>检查收入</dt><dd>¥{{ financeResult.lab_income ?? "—" }}</dd></div
              >
            </dl>
            <el-empty
              v-else
              class="workspace-empty"
              description="查询后查看财务统计"
              :image-size="96"
            />
          </section>
        </el-tab-pane>

        <el-tab-pane label="药品消耗统计" name="pharma">
          <el-form :inline="true" :model="pharmaForm" class="page-toolbar page-filter-row">
            <el-form-item label="开始日期">
              <el-date-picker
                v-model="pharmaForm.start_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item label="结束日期">
              <el-date-picker v-model="pharmaForm.end_date" type="date" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="queryPharma">查询</el-button>
            </el-form-item>
          </el-form>
          <el-table :data="paginatedPharmaResult" v-loading="loading" empty-text="暂无数据">
            <el-table-column prop="name" label="药品名称" sortable />
            <el-table-column prop="total_number" label="消耗数量" sortable />
          </el-table>
          <el-pagination
            v-if="(pharmaResult || []).length > 0"
            v-model:current-page="currentPage"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
            :total="(pharmaResult || []).length"
            class="pagination-wrapper"
          />
        </el-tab-pane>

        <el-tab-pane label="医生工作量" name="workload">
          <el-form :inline="true" :model="workloadForm" class="page-toolbar page-filter-row">
            <el-form-item label="开始日期">
              <el-date-picker
                v-model="workloadForm.start_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item label="结束日期">
              <el-date-picker
                v-model="workloadForm.end_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item label="医生">
              <el-select
                class="page-search-input"
                v-model="workloadForm.doctor_id"
                placeholder="请选择医生"
                clearable
                filterable
              >
                <el-option v-for="d in doctorOptions" :key="d.id" :label="d.name" :value="d.id" />
              </el-select>
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="queryWorkload">查询</el-button>
            </el-form-item>
          </el-form>
          <record-table
            :current-page="currentPage"
            :data="paginatedWorkloadResult"
            v-loading="loading"
            empty-text="暂无数据"
          >
            <el-table-column prop="doctor_name" label="医生" sortable />
            <el-table-column prop="visit_count" label="接诊人数" />
            <el-table-column prop="prescription_count" label="处方数" />
            <el-table-column prop="lab_order_count" label="检查申请数" />
          </record-table>
          <el-pagination
            v-if="(workloadResult || []).length > 0"
            v-model:current-page="currentPage"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
            :total="(workloadResult || []).length"
            class="pagination-wrapper"
          />
        </el-tab-pane>

        <el-tab-pane label="科室统计" name="department">
          <el-form :inline="true" :model="departmentForm" class="page-toolbar page-filter-row">
            <el-form-item label="开始日期">
              <el-date-picker
                v-model="departmentForm.start_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item label="结束日期">
              <el-date-picker
                v-model="departmentForm.end_date"
                type="date"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="queryDepartmentStats">查询</el-button>
            </el-form-item>
          </el-form>
          <el-descriptions :column="3" border v-if="departmentResult.totals">
            <el-descriptions-item label="接诊人数">{{
              departmentResult.totals.visit_count
            }}</el-descriptions-item>
            <el-descriptions-item label="处方数">{{
              departmentResult.totals.prescription_count
            }}</el-descriptions-item>
            <el-descriptions-item label="检查申请数">{{
              departmentResult.totals.lab_order_count
            }}</el-descriptions-item>
            <el-descriptions-item label="已收收入">{{
              departmentResult.totals.income
            }}</el-descriptions-item>
            <el-descriptions-item label="评价数">{{
              departmentResult.totals.review_count
            }}</el-descriptions-item>
            <el-descriptions-item label="平均满意度">{{
              departmentResult.totals.satisfaction_score ?? "暂无评价"
            }}</el-descriptions-item>
          </el-descriptions>
          <record-table :data="departmentResult.items" v-loading="loading" empty-text="暂无数据">
            <el-table-column prop="department_name" label="科室" sortable />
            <el-table-column prop="visit_count" label="接诊人数" sortable />
            <el-table-column prop="prescription_count" label="处方数" sortable />
            <el-table-column prop="lab_order_count" label="检查申请数" sortable />
            <el-table-column prop="income" label="已收收入" sortable />
            <el-table-column prop="satisfaction_score" label="满意度" sortable>
              <template #default="{ row }">{{ row.satisfaction_score ?? "暂无评价" }}</template>
            </el-table-column>
          </record-table>
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from "vue";
import { ElMessage } from "element-plus";
import {
  reportOutpatientVolume,
  reportFinance,
  reportPharmaceutical,
  reportDoctorWorkload,
  reportDepartmentStats,
} from "@/api/report";
import { getDoctorList } from "@/api/admin";

const activeTab = ref("outpatient");
const doctorOptions = ref([]);
const outpatientForm = ref({ start_date: "", end_date: "", group_by: "day" });
const financeForm = ref({ start_date: "", end_date: "" });
const pharmaForm = ref({ start_date: "", end_date: "" });
const workloadForm = ref({ start_date: "", end_date: "", doctor_id: null });
const departmentForm = ref({ start_date: "", end_date: "" });

const outpatientResult = ref({ total_visits: undefined, details: [] });
const financeResult = ref({});
const pharmaResult = ref([]);
const workloadResult = ref([]);
const departmentResult = ref({ items: [], totals: null });

const searchQuery1 = ref("");
const searchQuery2 = ref("");
const searchQuery3 = ref("");

const currentPage = ref(1);
const pageSize = ref(10);
const loading = ref(false);

const paginatedOutpatientDetails = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return (outpatientResult.value.details || []).slice(start, start + pageSize.value);
});

const paginatedPharmaResult = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return (pharmaResult.value || []).slice(start, start + pageSize.value);
});

const paginatedWorkloadResult = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return (workloadResult.value || []).slice(start, start + pageSize.value);
});

const queryOutpatient = async () => {
  loading.value = true;
  try {
    currentPage.value = 1;
    const res = await reportOutpatientVolume(outpatientForm.value, searchQuery1.value);
    outpatientResult.value = res.data || { total_visits: 0, details: [] };
  } catch (e) {
    ElMessage.error(e.msg || "查询失败");
  } finally {
    loading.value = false;
  }
};

const queryFinance = async () => {
  loading.value = true;
  try {
    const res = await reportFinance(financeForm.value);
    financeResult.value = res.data || {};
  } catch (e) {
    ElMessage.error(e.msg || "查询失败");
  } finally {
    loading.value = false;
  }
};

const queryPharma = async () => {
  loading.value = true;
  try {
    currentPage.value = 1;
    const res = await reportPharmaceutical(pharmaForm.value, searchQuery2.value);
    pharmaResult.value = res.data || [];
  } catch (e) {
    ElMessage.error(e.msg || "查询失败");
  } finally {
    loading.value = false;
  }
};

const queryWorkload = async () => {
  loading.value = true;
  try {
    currentPage.value = 1;
    const res = await reportDoctorWorkload(workloadForm.value, searchQuery3.value);
    workloadResult.value = res.data || [];
  } catch (e) {
    ElMessage.error(e.msg || "查询失败");
  } finally {
    loading.value = false;
  }
};

const queryDepartmentStats = async () => {
  loading.value = true;
  try {
    const res = await reportDepartmentStats(departmentForm.value);
    departmentResult.value = res.data || { items: [], totals: null };
  } catch (e) {
    ElMessage.error(e.msg || "查询失败");
  } finally {
    loading.value = false;
  }
};

const loadDoctors = async () => {
  const res = await getDoctorList();
  doctorOptions.value = res.data || [];
};

onMounted(loadDoctors);
</script>

<style scoped>
.finance-result {
  min-height: 340px;
}
.finance-summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
}
.finance-summary-grid > div {
  min-width: 0;
  padding: 24px 20px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-fill-color-extra-light);
}
.finance-summary-grid dt {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.finance-summary-grid dd {
  margin: 12px 0 0;
  color: var(--el-text-color-primary);
  font-size: clamp(20px, 2vw, 28px);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
@media (max-width: 1199px) {
  .finance-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 575px) {
  .finance-summary-grid {
    gap: 12px;
  }
  .finance-summary-grid > div {
    padding: 18px 14px;
  }
}
</style>
