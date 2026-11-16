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
            @change="searchDepartments"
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
            aria-label="搜索科室"
            maxlength="128"
            clearable
            class="page-search-input"
            @keyup.enter="searchDepartments"
            @clear="searchDepartments"
          ></el-input>
          <el-button type="primary" @click="searchDepartments">搜索</el-button>
        </div>
        <div class="page-actions">
          <el-button type="primary" @click="handleAdd">新增科室</el-button>
        </div>
      </div>
      <el-table
        :data="list"
        v-loading="loading"
        :empty-text="listError || (appliedSearch ? '未找到匹配科室' : '暂无记录')"
      >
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
        :current-page="currentPage"
        :page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        :total="total"
        class="pagination-wrapper"
        @current-change="changePage"
        @size-change="changePageSize"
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
            remote
            :remote-method="searchDoctors"
            :loading="doctorLoading"
            aria-label="搜索主任医生"
            :no-data-text="doctorError || '未找到匹配医生'"
            @change="rememberDoctor"
            @visible-change="(visible) => visible && searchDoctors()"
          >
            <el-option
              v-for="d in selectableDoctors"
              :key="d.id"
              :label="d.name + ' · #' + d.id"
              :value="d.id"
            />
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
const appliedSearch = ref("");
const currentPage = ref(1);
const pageSize = ref(10);
const total = ref(0);
const selectedCampus = ref(null);
const campusOptions = ref([]);

const loading = ref(false);
const listError = ref("");
const dialogVisible = ref(false);
const isEdit = ref(false);
const form = ref({});
const doctorOptions = ref([]);
const selectedDoctor = ref(null);
const doctorLoading = ref(false);
const doctorError = ref("");
const selectableDoctors = computed(() =>
  doctorError.value
    ? []
    : selectedDoctor.value &&
        !doctorOptions.value.some((item) => item.id === selectedDoctor.value.id)
      ? [selectedDoctor.value, ...doctorOptions.value]
      : doctorOptions.value
);
let listRequest = 0,
  doctorRequest = 0;

const searchDoctors = async (keyword = "") => {
  const request = ++doctorRequest;
  doctorLoading.value = true;
  doctorError.value = "";
  try {
    const res = await getDoctorList(keyword, { page: 1, page_size: 20 });
    if (request === doctorRequest) doctorOptions.value = res.data || [];
  } catch {
    if (request === doctorRequest) {
      doctorOptions.value = [];
      doctorError.value = "查询失败，请重新输入搜索";
    }
  } finally {
    if (request === doctorRequest) doctorLoading.value = false;
  }
};
function rememberDoctor(id) {
  selectedDoctor.value = selectableDoctors.value.find((item) => item.id === id) || null;
}

const fetchList = async () => {
  const request = ++listRequest;
  loading.value = true;
  listError.value = "";
  try {
    const res = await getDepartmentList(appliedSearch.value, selectedCampus.value, {
      page: currentPage.value,
      page_size: pageSize.value,
    });
    if (request !== listRequest) return;
    list.value = res.data || [];
    total.value = res.total ?? list.value.length;
  } catch {
    if (request === listRequest) {
      list.value = [];
      total.value = 0;
      listError.value = "查询失败，请重新搜索";
    }
  } finally {
    if (request === listRequest) loading.value = false;
  }
};
function searchDepartments() {
  appliedSearch.value = searchQuery.value;
  currentPage.value = 1;
  return fetchList();
}
function changePage(value) {
  if (value === currentPage.value) return;
  currentPage.value = value;
  return fetchList();
}
function changePageSize(value) {
  if (value === pageSize.value) return;
  pageSize.value = value;
  currentPage.value = 1;
  return fetchList();
}

const loadCampuses = async () => {
  const res = await getCampusList();
  campusOptions.value = res.data || [];
};

const handleAdd = () => {
  isEdit.value = false;
  form.value = {};
  selectedDoctor.value = null;
  searchDoctors();
  dialogVisible.value = true;
};

const handleEdit = (row) => {
  isEdit.value = true;
  form.value = { ...row, director: row.director_id ?? null, department_id: row.id };
  selectedDoctor.value = form.value.director
    ? { id: form.value.director, name: row.director || `#${form.value.director}` }
    : null;
  searchDoctors();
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
