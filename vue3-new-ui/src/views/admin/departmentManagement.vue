<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <el-select
            v-model="selectedCampus"
            placeholder="全部院区"
            clearable
            class="page-search-input"
            @change="fetchList"
          >
            <el-option
              v-for="campus in campusOptions"
              :key="campus.id"
              :label="campus.name"
              :value="campus.id"
            />
          </el-select>
          <el-input
            v-model="searchQuery"
            placeholder="搜索科室"
            clearable
            class="page-search-input"
          ></el-input>
          <el-button type="primary" @click="fetchList">搜索</el-button>
        </div>
        <div class="page-actions">
          <el-button type="primary" @click="handleAdd">新增科室</el-button>
        </div>
      </div>
      <el-table :data="paginatedList" v-loading="loading" empty-text="暂无记录">
        <el-table-column prop="name" label="科室名称" sortable />
        <el-table-column prop="phone" label="电话" sortable />
        <el-table-column prop="location" label="位置" />
        <el-table-column prop="campus_name" label="所属院区" />
        <el-table-column prop="director" label="主任" />
        <el-table-column label="操作" width="180">
          <template #default="{ row }">
            <el-button size="small" @click="handleEdit(row)">编辑</el-button>
            <el-button size="small" type="danger" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        :total="total"
        class="pagination-wrapper"
      />
    </el-card>

    <el-dialog v-model="dialogVisible" :title="isEdit ? '编辑科室' : '新增科室'" width="500px">
      <el-form :model="form" label-width="100px" class="dialog-form">
        <el-form-item label="科室名称">
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="电话">
          <el-input v-model="form.phone" />
        </el-form-item>
        <el-form-item label="位置">
          <el-input v-model="form.location" />
        </el-form-item>
        <el-form-item label="所属院区">
          <el-select
            v-model="form.campus_id"
            placeholder="请选择院区"
            clearable
            class="form-full-width"
          >
            <el-option
              v-for="campus in campusOptions"
              :key="campus.id"
              :label="campus.name"
              :value="campus.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="主任医生">
          <el-select
            v-model="form.director"
            placeholder="请选择主任医生"
            clearable
            class="form-full-width"
            filterable
          >
            <el-option v-for="d in doctorOptions" :key="d.id" :label="d.name" :value="d.id" />
          </el-select>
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
import { ref, onMounted, computed } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  getCampusList,
  getDepartmentList,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  getDoctorList,
} from "@/api/admin";

const list = ref([]);
const searchQuery = ref("");
const currentPage = ref(1);
const pageSize = ref(10);
const total = ref(0);
const selectedCampus = ref(null);
const campusOptions = ref([]);
const paginatedList = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return list.value.slice(start, start + pageSize.value);
});

const loading = ref(false);
const dialogVisible = ref(false);
const isEdit = ref(false);
const form = ref({});
const doctorOptions = ref([]);

const loadDoctors = async () => {
  const res = await getDoctorList(searchQuery.value);
  doctorOptions.value = res.data || [];
};

const fetchList = async () => {
  loading.value = true;
  const res = await getDepartmentList(searchQuery.value, selectedCampus.value);
  list.value = res.data || [];
  total.value = list.value.length;
  loading.value = false;
};

const loadCampuses = async () => {
  const res = await getCampusList();
  campusOptions.value = res.data || [];
};

const handleAdd = () => {
  isEdit.value = false;
  form.value = {};
  loadDoctors();
  dialogVisible.value = true;
};

const handleEdit = (row) => {
  isEdit.value = true;
  form.value = { ...row, department_id: row.id };
  loadDoctors();
  dialogVisible.value = true;
};

const submit = async () => {
  try {
    if (isEdit.value) {
      await updateDepartment(form.value);
    } else {
      await createDepartment(form.value);
    }
    ElMessage.success("操作成功");
    dialogVisible.value = false;
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const handleDelete = (row) => {
  ElMessageBox.confirm("确认删除该科室？", "提示", { type: "warning" })
    .then(async () => {
      await deleteDepartment({ department_id: row.id });
      ElMessage.success("删除成功");
      fetchList();
    })
    .catch(() => {});
};

onMounted(async () => {
  await loadCampuses();
  await fetchList();
});
</script>
