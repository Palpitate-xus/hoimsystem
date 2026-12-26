<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <page-search
            v-model="searchQuery"
            placeholder="搜索检查申请"
            v-model:page="currentPage"
            @search="fetchList"
          />
        </div>
        <div class="page-actions">
          <el-button class="create-action" type="primary" @click="handleAdd">新增申请</el-button>
        </div>
      </div>
      <record-table
        :current-page="currentPage"
        :data="paginatedList"
        v-loading="loading"
        empty-text="暂无记录"
      >
        <el-table-column prop="patient_name" label="患者" sortable />
        <el-table-column prop="check_type" label="检查类型" sortable />
        <el-table-column prop="status" label="状态">
          <template #default="{ row }">
            <el-tag v-if="row.status === 0" type="warning">待处理</el-tag>
            <el-tag v-else-if="row.status === 1" type="primary">已录入，待审核</el-tag>
            <el-tag v-else-if="row.status === 2" type="success">已审核</el-tag>
            <el-tag v-else type="info">状态未核实</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="create_time" label="申请时间" sortable />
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

    <el-dialog v-model="dialogVisible" title="新增检查申请" width="600px">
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
        <el-form-item label="检查类型">
          <el-input v-model="form.check_type" />
        </el-form-item>
        <el-form-item label="检查项目">
          <el-input v-model="checkItemsStr" placeholder="用逗号分隔" />
        </el-form-item>
        <el-form-item label="是否紧急">
          <el-switch v-model="form.urgent" :active-value="1" :inactive-value="0" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submit">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { ElMessage } from "element-plus";
import { getLabOrderList, createLabOrder } from "@/api/doctor";
import { getPatientList } from "@/api/admin";

const list = ref([]);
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
const form = ref({ patient_id: null, check_type: "", check_items: [], urgent: 0 });
const patientOptions = ref([]);

const checkItemsStr = computed({
  get: () => form.value.check_items.join(","),
  set: (val) => {
    form.value.check_items = val.split(",").filter(Boolean);
  },
});

const fetchList = async () => {
  loading.value = true;
  const res = await getLabOrderList(searchQuery.value);
  list.value = res.data || [];
  total.value = list.value.length;
  loading.value = false;
};

const handleAdd = () => {
  form.value = { patient_id: null, check_type: "", check_items: [], urgent: 0 };
  dialogVisible.value = true;
};

const submit = async () => {
  try {
    await createLabOrder(form.value);
    ElMessage.success("申请成功");
    dialogVisible.value = false;
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "申请失败");
  }
};

const loadPatients = async () => {
  const res = await getPatientList(searchQuery.value);
  patientOptions.value = res.data || [];
};

onMounted(() => {
  fetchList();
  loadPatients();
});
</script>
