<template>
  <div class="app-container">
    <el-tabs v-model="activeTab">
      <!-- 体检套餐 -->
      <el-tab-pane label="体检套餐" name="package">
        <div class="page-toolbar">
          <div class="page-filter-row">
            <page-search
              v-model="packageSearch"
              placeholder="搜索套餐..."
              v-model:page="packagePage"
              @search="fetchPackages"
            />
          </div>
          <div class="page-actions">
            <el-button class="create-action" type="primary" @click="openPackageDialog()"
              >新增套餐</el-button
            >
          </div>
        </div>
        <record-table
          :current-page="packagePage"
          :data="paginatedPackages"
          v-loading="packageLoading"
          empty-text="暂无记录"
        >
          <el-table-column prop="name" label="套餐名称" sortable />
          <el-table-column prop="description" label="描述" show-overflow-tooltip />
          <el-table-column prop="price" label="价格" sortable>
            <template #default="{ row }">
              <span style="color: #f56c6c; font-weight: bold">¥ {{ row.price }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="status" label="状态">
            <template #default="{ row }">
              <el-tag v-if="row.status === 0" type="success">启用</el-tag>
              <el-tag v-else type="info">停用</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="200">
            <template #default="{ row }">
              <el-button size="small" type="primary" @click="openPackageDialog(row)"
                >编辑</el-button
              >
              <el-button size="small" type="danger" @click="deletePackage(row)">删除</el-button>
            </template>
          </el-table-column>
        </record-table>
        <el-pagination
          v-if="packageList.length > 0"
          v-model:current-page="packagePage"
          v-model:page-size="packagePageSize"
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next, jumper"
          :total="packageList.length"
          class="pagination-wrapper"
        />
      </el-tab-pane>

      <!-- 体检项目 -->
      <el-tab-pane label="体检项目" name="item">
        <div class="page-toolbar">
          <div class="page-filter-row">
            <page-search
              v-model="itemSearch"
              placeholder="搜索项目..."
              v-model:page="itemPage"
              @search="fetchItems"
            />
          </div>
          <div class="page-actions">
            <el-button class="create-action" type="primary" @click="openItemDialog()"
              >新增项目</el-button
            >
          </div>
        </div>
        <record-table
          :current-page="itemPage"
          :data="paginatedItems"
          v-loading="itemLoading"
          empty-text="暂无记录"
        >
          <el-table-column prop="name" label="项目名称" sortable />
          <el-table-column prop="category" label="分类" sortable />
          <el-table-column prop="unit" label="单位" />
          <el-table-column prop="reference_range" label="参考范围" />
          <el-table-column prop="price" label="单价" sortable>
            <template #default="{ row }">
              <span style="color: #f56c6c">¥ {{ row.price }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="status" label="状态">
            <template #default="{ row }">
              <el-tag v-if="row.status === 0" type="success">启用</el-tag>
              <el-tag v-else type="info">停用</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="200">
            <template #default="{ row }">
              <el-button size="small" type="primary" @click="openItemDialog(row)">编辑</el-button>
              <el-button size="small" type="danger" @click="deleteItem(row)">删除</el-button>
            </template>
          </el-table-column>
        </record-table>
        <el-pagination
          v-if="itemList.length > 0"
          v-model:current-page="itemPage"
          v-model:page-size="itemPageSize"
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next, jumper"
          :total="itemList.length"
          class="pagination-wrapper"
        />
      </el-tab-pane>

      <!-- 体检预约 -->
      <el-tab-pane label="体检预约" name="appointment">
        <div class="page-toolbar">
          <div class="page-filter-row">
            <el-select
              v-model="appointmentStatusFilter"
              placeholder="状态筛选"
              clearable
              class="page-search-input"
            >
              <el-option label="待体检" :value="0" />
              <el-option label="已报到" :value="1" />
              <el-option label="进行中" :value="2" />
              <el-option label="已完成" :value="3" />
              <el-option label="已取消" :value="4" />
            </el-select>
            <page-search
              v-model="appointmentSearch"
              placeholder="搜索预约..."
              v-model:page="appointmentPage"
              @search="fetchAppointments"
            />
          </div>
          <div class="page-actions">
            <el-button class="create-action" type="primary" @click="openAppointmentDialog()"
              >新增预约</el-button
            >
          </div>
        </div>
        <record-table
          :current-page="appointmentPage"
          :data="paginatedAppointments"
          v-loading="appointmentLoading"
          empty-text="暂无记录"
        >
          <el-table-column prop="patient_name" label="患者姓名" sortable />
          <el-table-column prop="package_name" label="体检套餐" sortable />
          <el-table-column prop="exam_date" label="预约日期" sortable />
          <el-table-column prop="status" label="状态">
            <template #default="{ row }">
              <el-tag :type="appointmentStatusType(row.status)">{{ row.status_text }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="280">
            <template #default="{ row }">
              <el-button
                v-if="row.status === 0"
                size="small"
                type="success"
                @click="updateStatus(row, 1)"
                >报到</el-button
              >
              <el-button
                v-if="row.status === 1"
                size="small"
                type="primary"
                @click="openRecordDialog(row)"
                >登记体检</el-button
              >
              <el-button
                v-if="row.status === 0 || row.status === 1"
                size="small"
                type="danger"
                @click="updateStatus(row, 4)"
                >取消</el-button
              >
            </template>
          </el-table-column>
        </record-table>
        <el-pagination
          v-if="appointmentList.length > 0"
          v-model:current-page="appointmentPage"
          v-model:page-size="appointmentPageSize"
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next, jumper"
          :total="appointmentList.length"
          class="pagination-wrapper"
        />
      </el-tab-pane>

      <!-- 体检记录 -->
      <el-tab-pane label="体检记录" name="record">
        <div class="page-toolbar">
          <div class="page-filter-row">
            <page-search
              v-model="recordSearch"
              placeholder="搜索记录..."
              v-model:page="recordPage"
              @search="fetchRecords"
            />
          </div>
          <div class="page-actions">
            <el-button type="primary" @click="openRecordDialog()">登记体检</el-button>
          </div>
        </div>
        <record-table
          :current-page="recordPage"
          :data="paginatedRecords"
          v-loading="recordLoading"
          empty-text="暂无记录"
        >
          <el-table-column prop="patient_name" label="患者姓名" sortable />
          <el-table-column prop="package_name" label="体检套餐" sortable />
          <el-table-column prop="exam_time" label="体检日期" sortable />
          <el-table-column prop="doctor_name" label="体检医生" />
          <el-table-column prop="status" label="状态">
            <template #default="{ row }">
              <el-tag :type="recordStatusType(row.status)">{{ row.status_text }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="280">
            <template #default="{ row }">
              <el-button size="small" type="primary" @click="viewReport(row)">查看报告</el-button>
              <el-button
                v-if="row.status !== 3"
                size="small"
                type="success"
                @click="openResultDialog(row)"
                >录入结果</el-button
              >
              <el-button
                v-if="row.status !== 3"
                :disabled="!row.overall_result?.trim()"
                size="small"
                @click="completeRecord(row)"
                >完成</el-button
              >
            </template>
          </el-table-column>
        </record-table>
        <el-pagination
          v-if="recordList.length > 0"
          v-model:current-page="recordPage"
          v-model:page-size="recordPageSize"
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next, jumper"
          :total="recordList.length"
          class="pagination-wrapper"
        />
      </el-tab-pane>
    </el-tabs>

    <!-- 套餐对话框 -->
    <el-dialog
      v-model="packageDialogVisible"
      :title="packageForm.package_id ? '编辑套餐' : '新增套餐'"
      width="600px"
    >
      <el-form :model="packageForm" label-width="100px" class="dialog-form">
        <el-form-item label="套餐名称" required>
          <el-input v-model="packageForm.name" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="packageForm.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="价格" required>
          <el-input-number v-model="packageForm.price" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="包含项目">
          <el-select
            class="form-full-width"
            v-model="packageForm.item_ids"
            multiple
            placeholder="选择体检项目"
          >
            <el-option
              v-for="item in itemList"
              :key="item.item_id"
              :label="item.name"
              :value="item.item_id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="packageDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitPackage">确定</el-button>
      </template>
    </el-dialog>

    <!-- 项目对话框 -->
    <el-dialog
      v-model="itemDialogVisible"
      :title="itemForm.item_id ? '编辑项目' : '新增项目'"
      width="600px"
    >
      <el-form :model="itemForm" label-width="100px" class="dialog-form">
        <el-form-item label="项目名称" required>
          <el-input v-model="itemForm.name" />
        </el-form-item>
        <el-form-item label="分类" required>
          <el-select class="form-full-width" v-model="itemForm.category" placeholder="选择分类">
            <el-option label="一般检查" value="一般检查" />
            <el-option label="内科" value="内科" />
            <el-option label="外科" value="外科" />
            <el-option label="眼科" value="眼科" />
            <el-option label="耳鼻喉科" value="耳鼻喉科" />
            <el-option label="口腔科" value="口腔科" />
            <el-option label="妇科" value="妇科" />
            <el-option label="检验科" value="检验科" />
            <el-option label="影像科" value="影像科" />
            <el-option label="功能科" value="功能科" />
          </el-select>
        </el-form-item>
        <el-form-item label="单位">
          <el-input v-model="itemForm.unit" placeholder="如：mmHg, U/L, mg/dL" />
        </el-form-item>
        <el-form-item label="参考范围">
          <el-input v-model="itemForm.reference_range" placeholder="如：120-140 / 3.9-6.1" />
        </el-form-item>
        <el-form-item label="单价" required>
          <el-input-number v-model="itemForm.price" :min="0" :precision="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="itemDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitItem">确定</el-button>
      </template>
    </el-dialog>

    <!-- 预约对话框 -->
    <el-dialog v-model="appointmentDialogVisible" title="新增体检预约" width="600px">
      <el-form :model="appointmentForm" label-width="100px" class="dialog-form">
        <el-form-item label="患者" required>
          <el-select
            v-model="appointmentForm.patient_id"
            filterable
            placeholder="选择患者"
            :loading="patientLoading"
          >
            <el-option
              v-for="patient in patientOptions"
              :key="patient.id"
              :label="`${patient.name} ${patient.identity || ''}`"
              :value="patient.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="体检套餐" required>
          <el-select
            class="form-full-width"
            v-model="appointmentForm.package_id"
            placeholder="选择体检套餐"
          >
            <el-option
              v-for="pkg in packageList"
              :key="pkg.package_id"
              :label="pkg.name"
              :value="pkg.package_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="预约日期" required>
          <el-date-picker
            class="form-full-width"
            v-model="appointmentForm.exam_date"
            type="date"
            placeholder="选择日期"
            value-format="YYYY-MM-DD"
          />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="appointmentForm.note" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="appointmentDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitAppointment">确定</el-button>
      </template>
    </el-dialog>

    <!-- 登记体检对话框 -->
    <el-dialog v-model="recordDialogVisible" title="登记体检" width="600px">
      <el-form :model="recordForm" label-width="100px" class="dialog-form">
        <el-form-item label="体检预约" required>
          <el-select
            v-model="recordForm.appointment_id"
            filterable
            placeholder="选择已报到的体检预约"
          >
            <el-option
              v-for="appointment in recordAppointmentOptions"
              :key="appointment.appointment_id"
              :label="`${appointment.patient_name} · ${appointment.package_name} · ${appointment.exam_date}`"
              :value="appointment.appointment_id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="recordDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitRecord">确定</el-button>
      </template>
    </el-dialog>

    <!-- 录入结果对话框 -->
    <el-dialog v-model="resultDialogVisible" title="录入体检结果" width="700px">
      <el-form label-width="120px" class="dialog-form">
        <el-form-item label="患者">
          <span>{{ currentRecord.patient_name }}</span>
        </el-form-item>
        <el-form-item label="体检套餐">
          <span>{{ currentRecord.package_name }}</span>
        </el-form-item>
        <el-divider />
        <el-empty
          v-if="!resultItems.length"
          description="该套餐尚未配置检查项目"
          :image-size="56"
        />
        <el-form-item v-for="(item, index) in resultItems" :key="index" :label="item.name">
          <div class="exam-result-fields">
            <el-input
              v-model="item.result_value"
              placeholder="结果值"
              :aria-label="`${item.name}结果值`"
            />
            <el-input
              v-model="item.unit"
              placeholder="单位"
              disabled
              :aria-label="`${item.name}单位`"
            />
            <el-input
              v-model="item.reference_range"
              placeholder="参考范围"
              disabled
              :aria-label="`${item.name}参考范围`"
            />
            <el-select v-model="item.abnormal_flag" :aria-label="`${item.name}异常标记`">
              <el-option
                v-for="(label, flag) in abnormalLabels"
                :key="flag"
                :label="label"
                :value="Number(flag)"
              />
            </el-select>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="resultDialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="resultSaving"
          :disabled="!resultItems.length"
          @click="submitResults"
          >保存结果</el-button
        >
      </template>
    </el-dialog>

    <!-- 查看报告对话框 -->
    <el-dialog v-model="reportDialogVisible" title="体检报告详情" width="800px">
      <div v-if="reportDetail" class="report-detail">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="患者姓名">{{
            reportDetail.patient_name
          }}</el-descriptions-item>
          <el-descriptions-item label="体检日期">{{
            reportDetail.exam_time || "未记录"
          }}</el-descriptions-item>
          <el-descriptions-item label="体检套餐">{{
            reportDetail.package_name
          }}</el-descriptions-item>
          <el-descriptions-item label="体检医生">{{
            reportDetail.doctor_name
          }}</el-descriptions-item>
        </el-descriptions>
        <el-divider />
        <h4>检查结果</h4>
        <el-table :data="reportDetail.results" size="small" border empty-text="暂无记录">
          <el-table-column prop="item_name" label="检查项目" />
          <el-table-column prop="result_value" label="结果值" />
          <el-table-column prop="unit" label="单位" />
          <el-table-column prop="reference_range" label="参考范围" />
          <el-table-column prop="abnormal_flag" label="异常标记">
            <template #default="{ row }">
              <el-tag :type="row.abnormal_flag === 0 ? 'success' : 'danger'">{{
                abnormalLabels[row.abnormal_flag] || "未知"
              }}</el-tag>
            </template>
          </el-table-column>
        </el-table>
        <el-divider />
        <h4>总检结论</h4>
        <el-select
          v-model="reportDetail.overall_result"
          placeholder="选择总检结论"
          class="form-full-width"
        >
          <el-option
            v-for="result in ['正常', '异常', '复查']"
            :key="result"
            :label="result"
            :value="result"
          />
        </el-select>
        <h4>医生建议</h4>
        <el-input
          v-model="reportDetail.overall_advice"
          type="textarea"
          :rows="4"
          placeholder="请输入医生建议"
        />
      </div>
      <template #footer>
        <el-button @click="reportDialogVisible = false">关闭</el-button>
        <el-button type="primary" @click="saveReportAdvice">保存建议</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  getExamPackageList,
  createExamPackage,
  updateExamPackage,
  deleteExamPackage,
  getExamItemList,
  createExamItem,
  updateExamItem,
  deleteExamItem,
  getExamAppointmentList,
  createExamAppointment,
  updateAppointmentStatus,
  getExamRecordList,
  createExamRecord,
  updateExamRecord,
  completeExamRecord,
  getExamResultList,
  createExamResult,
  getExamReportDetail,
} from "@/api/exam";
import { getPatientList } from "@/api/admin";

const activeTab = ref("package");
const appointmentStatusType = (status) =>
  ({ 0: "warning", 1: "primary", 2: "warning", 3: "success", 4: "info" })[status] || "info";
const recordStatusType = (status) =>
  ({ 0: "info", 1: "warning", 2: "primary", 3: "success" })[status] || "info";
const abnormalLabels = { 0: "正常", 1: "偏高", 2: "偏低", 3: "异常" };
const packageItemIds = (pkg) => [
  ...new Set(
    String(pkg.items || "")
      .split(",")
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isSafeInteger(value) && value > 0)
  ),
];

// ==================== 体检套餐 ====================
const packageList = ref([]);
const packageSearch = ref("");
const packageLoading = ref(false);
const packagePage = ref(1);
const packagePageSize = ref(10);
const packageDialogVisible = ref(false);
const packageForm = ref({
  package_id: null,
  name: "",
  category: "general",
  description: "",
  price: 0,
  item_ids: [],
});

const paginatedPackages = computed(() => {
  const start = (packagePage.value - 1) * packagePageSize.value;
  return packageList.value.slice(start, start + packagePageSize.value);
});

const fetchPackages = async () => {
  packageLoading.value = true;
  try {
    const res = await getExamPackageList(packageSearch.value);
    packageList.value = res.data || [];
  } catch (e) {
    ElMessage.error(e.msg || "获取套餐列表失败");
  }
  packageLoading.value = false;
};

const openPackageDialog = (row = null) => {
  if (row) {
    packageForm.value = { ...row, item_ids: packageItemIds(row) };
  } else {
    packageForm.value = {
      package_id: null,
      name: "",
      category: "general",
      description: "",
      price: 0,
      item_ids: [],
    };
  }
  packageDialogVisible.value = true;
};

const submitPackage = async () => {
  if (!packageForm.value.name) {
    ElMessage.warning("请输入套餐名称");
    return;
  }
  try {
    const { package_id, name, category, description, price, item_ids } = packageForm.value;
    const payload = { name, category, description, price, items: item_ids.join(",") };
    if (package_id) {
      await updateExamPackage({ ...payload, package_id });
      ElMessage.success("更新成功");
    } else {
      await createExamPackage(payload);
      ElMessage.success("创建成功");
    }
    packageDialogVisible.value = false;
    fetchPackages();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const deletePackage = async (row) => {
  try {
    await ElMessageBox.confirm("确定删除该体检套餐吗？", "提示", { type: "warning" });
    await deleteExamPackage({ package_id: row.package_id });
    ElMessage.success("删除成功");
    fetchPackages();
  } catch (e) {
    if (e !== "cancel") {
      ElMessage.error(e.msg || "删除失败");
    }
  }
};

// ==================== 体检项目 ====================
const itemList = ref([]);
const itemSearch = ref("");
const itemLoading = ref(false);
const itemPage = ref(1);
const itemPageSize = ref(10);
const itemDialogVisible = ref(false);
const itemForm = ref({
  item_id: null,
  name: "",
  category: "",
  unit: "",
  reference_range: "",
  price: 0,
});

const paginatedItems = computed(() => {
  const start = (itemPage.value - 1) * itemPageSize.value;
  return itemList.value.slice(start, start + itemPageSize.value);
});

const fetchItems = async () => {
  itemLoading.value = true;
  try {
    const res = await getExamItemList(itemSearch.value);
    itemList.value = res.data || [];
  } catch (e) {
    ElMessage.error(e.msg || "获取项目列表失败");
  }
  itemLoading.value = false;
};

const openItemDialog = (row = null) => {
  if (row) {
    itemForm.value = { ...row };
  } else {
    itemForm.value = {
      item_id: null,
      name: "",
      category: "",
      unit: "",
      reference_range: "",
      price: 0,
    };
  }
  itemDialogVisible.value = true;
};

const submitItem = async () => {
  if (!itemForm.value.name) {
    ElMessage.warning("请输入项目名称");
    return;
  }
  if (!itemForm.value.category) {
    ElMessage.warning("请选择分类");
    return;
  }
  try {
    if (itemForm.value.item_id) {
      await updateExamItem(itemForm.value);
      ElMessage.success("更新成功");
    } else {
      await createExamItem(itemForm.value);
      ElMessage.success("创建成功");
    }
    itemDialogVisible.value = false;
    fetchItems();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const deleteItem = async (row) => {
  try {
    await ElMessageBox.confirm("确定删除该体检项目吗？", "提示", { type: "warning" });
    await deleteExamItem({ item_id: row.item_id });
    ElMessage.success("删除成功");
    fetchItems();
  } catch (e) {
    if (e !== "cancel") {
      ElMessage.error(e.msg || "删除失败");
    }
  }
};

// ==================== 体检预约 ====================
const appointmentList = ref([]);
const appointmentSearch = ref("");
const appointmentStatusFilter = ref("");
const appointmentLoading = ref(false);
const appointmentPage = ref(1);
const appointmentPageSize = ref(10);
const appointmentDialogVisible = ref(false);
const appointmentForm = ref({ patient_id: null, package_id: null, exam_date: "", note: "" });
const patientOptions = ref([]);
const patientLoading = ref(false);

const paginatedAppointments = computed(() => {
  const start = (appointmentPage.value - 1) * appointmentPageSize.value;
  return appointmentList.value.slice(start, start + appointmentPageSize.value);
});

const fetchAppointments = async () => {
  appointmentLoading.value = true;
  try {
    const res = await getExamAppointmentList(
      appointmentSearch.value,
      appointmentStatusFilter.value
    );
    appointmentList.value = res.data || [];
  } catch (e) {
    ElMessage.error(e.msg || "获取预约列表失败");
  }
  appointmentLoading.value = false;
};

const openAppointmentDialog = async () => {
  appointmentForm.value = { patient_id: null, package_id: null, exam_date: "", note: "" };
  patientLoading.value = true;
  try {
    const res = await getPatientList();
    patientOptions.value = res.data || [];
    appointmentDialogVisible.value = true;
  } catch (e) {
    ElMessage.error(e.msg || "获取患者列表失败");
  } finally {
    patientLoading.value = false;
  }
};

const submitAppointment = async () => {
  if (
    !appointmentForm.value.patient_id ||
    !appointmentForm.value.package_id ||
    !appointmentForm.value.exam_date
  ) {
    ElMessage.warning("请填写完整信息");
    return;
  }
  try {
    await createExamAppointment(appointmentForm.value);
    ElMessage.success("预约成功");
    appointmentDialogVisible.value = false;
    fetchAppointments();
  } catch (e) {
    ElMessage.error(e.msg || "预约失败");
  }
};

const updateStatus = async (row, status) => {
  const statusMap = { 1: "报到", 2: "开始体检", 3: "完成", 4: "取消" };
  try {
    if (status === 4) {
      await ElMessageBox.confirm("确定取消该预约吗？", "提示", { type: "warning" });
    }
    await updateAppointmentStatus({ appointment_id: row.appointment_id, status });
    ElMessage.success(`预约已${statusMap[status]}`);
    fetchAppointments();
  } catch (e) {
    if (e !== "cancel") {
      ElMessage.error(e.msg || "操作失败");
    }
  }
};

// ==================== 体检记录 ====================
const recordList = ref([]);
const recordSearch = ref("");
const recordLoading = ref(false);
const recordPage = ref(1);
const recordPageSize = ref(10);
const recordDialogVisible = ref(false);
const recordForm = ref({ appointment_id: "" });
const recordAppointmentOptions = ref([]);

const paginatedRecords = computed(() => {
  const start = (recordPage.value - 1) * recordPageSize.value;
  return recordList.value.slice(start, start + recordPageSize.value);
});

const fetchRecords = async () => {
  recordLoading.value = true;
  try {
    const res = await getExamRecordList(recordSearch.value);
    recordList.value = res.data || [];
  } catch (e) {
    ElMessage.error(e.msg || "获取记录列表失败");
  }
  recordLoading.value = false;
};

const openRecordDialog = async (row = null) => {
  try {
    const [appointments, records] = await Promise.all([
      getExamAppointmentList(),
      getExamRecordList(),
    ]);
    const recorded = new Set((records.data || []).map((record) => record.appointment_id));
    recordAppointmentOptions.value = (appointments.data || []).filter(
      (appointment) =>
        [1, 2].includes(appointment.status) && !recorded.has(appointment.appointment_id)
    );
    recordForm.value = {
      appointment_id:
        row &&
        recordAppointmentOptions.value.some(
          (appointment) => appointment.appointment_id === row.appointment_id
        )
          ? row.appointment_id
          : "",
    };
    recordDialogVisible.value = true;
  } catch (e) {
    ElMessage.error(e.msg || "获取待登记预约失败");
  }
};

const submitRecord = async () => {
  if (!recordForm.value.appointment_id) {
    ElMessage.warning("请选择已报到的体检预约");
    return;
  }
  try {
    await createExamRecord({ appointment_id: recordForm.value.appointment_id });
    ElMessage.success("登记成功");
    recordDialogVisible.value = false;
    await Promise.all([fetchRecords(), fetchAppointments()]);
  } catch (e) {
    ElMessage.error(e.msg || "登记失败");
  }
};

const completeRecord = async (row) => {
  try {
    await ElMessageBox.confirm("确定完成该体检记录吗？", "提示", { type: "warning" });
    await completeExamRecord({ record_id: row.record_id });
    ElMessage.success("体检已完成");
    await Promise.all([fetchRecords(), fetchAppointments()]);
  } catch (e) {
    if (e !== "cancel") {
      ElMessage.error(e.msg || "操作失败");
    }
  }
};

// ==================== 结果录入 ====================
const resultDialogVisible = ref(false);
const currentRecord = ref({});
const resultItems = ref([]);

const resultSaving = ref(false);

const openResultDialog = async (row) => {
  try {
    const [packages, items, results] = await Promise.all([
      getExamPackageList(),
      getExamItemList(),
      getExamResultList(row.record_id),
    ]);
    const pkg = (packages.data || []).find((entry) => entry.package_id === row.package_id);
    const existing = new Map((results.data || []).map((result) => [result.item_id, result]));
    const itemIds = [...new Set([...(pkg ? packageItemIds(pkg) : []), ...existing.keys()])];
    currentRecord.value = { ...row };
    resultItems.value = itemIds.map((itemId) => {
      const saved = existing.get(itemId);
      const item = (items.data || []).find((entry) => entry.item_id === itemId);
      return {
        item_id: itemId,
        name: saved?.item_name || item?.name || `项目 ${itemId}`,
        unit: saved?.unit ?? item?.unit ?? "",
        reference_range: saved?.reference_range ?? item?.reference_range ?? "",
        result_value: saved?.result_value ?? "",
        abnormal_flag: saved?.abnormal_flag ?? 0,
        note: saved?.note ?? "",
      };
    });
    resultDialogVisible.value = true;
  } catch (e) {
    ElMessage.error(e.msg || "获取体检项目和已有结果失败");
  }
};

const submitResults = async () => {
  if (resultSaving.value) return;
  if (!resultItems.value.length) {
    ElMessage.warning("该套餐尚未配置检查项目");
    return;
  }
  resultSaving.value = true;
  try {
    for (const item of resultItems.value) {
      await createExamResult({
        record_id: currentRecord.value.record_id,
        item_id: item.item_id,
        result_value: item.result_value,
        abnormal_flag: item.abnormal_flag,
        note: item.note,
      });
    }
    await updateExamRecord({ record_id: currentRecord.value.record_id, status: 2 });
    ElMessage.success("结果录入成功");
    resultDialogVisible.value = false;
    await fetchRecords();
  } catch (e) {
    ElMessage.error(e.msg || "录入失败");
  } finally {
    resultSaving.value = false;
  }
};

// ==================== 报告查看 ====================
const reportDialogVisible = ref(false);
const reportDetail = ref(null);

const viewReport = async (row) => {
  try {
    const res = await getExamReportDetail(row.record_id);
    reportDetail.value = res.data || null;
    reportDialogVisible.value = true;
  } catch (e) {
    ElMessage.error(e.msg || "获取报告失败");
  }
};

const saveReportAdvice = async () => {
  try {
    await updateExamRecord({
      record_id: reportDetail.value.record_id,
      overall_result: reportDetail.value.overall_result,
      overall_advice: reportDetail.value.overall_advice,
    });
    ElMessage.success("建议保存成功");
    reportDialogVisible.value = false;
    fetchRecords();
  } catch (e) {
    ElMessage.error(e.msg || "保存失败");
  }
};

onMounted(() => {
  fetchPackages();
  fetchItems();
  fetchAppointments();
  fetchRecords();
});
</script>

<style scoped>
.report-detail h4 {
  margin: 15px 0 10px;
  color: var(--el-text-color-primary);
}
.exam-result-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 80px minmax(0, 1.2fr) 96px;
  gap: 8px;
  width: 100%;
}
@media (max-width: 767px) {
  .exam-result-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .exam-result-fields > .el-input:first-child {
    grid-column: 1 / -1;
  }
}
</style>
