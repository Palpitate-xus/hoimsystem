<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <el-input
            v-model="searchQuery"
            placeholder="搜索医生"
            aria-label="搜索医生"
            maxlength="128"
            clearable
            class="page-search-input"
            @keyup.enter="searchDoctors"
            @clear="searchDoctors"
          ></el-input>
          <el-button type="primary" @click="searchDoctors">搜索</el-button>
        </div>
        <div class="page-actions">
          <el-button type="primary" @click="handleAdd">新增医生</el-button>
        </div>
      </div>
      <el-table
        :data="list"
        v-loading="loading"
        :empty-text="listError || (appliedSearch ? '未找到匹配医生' : '暂无记录')"
      >
        <el-table-column prop="name" label="姓名" sortable />
        <el-table-column
          prop="sex"
          label="性别"
          :formatter="(row) => (row.sex === 0 ? '女' : '男')"
          sortable
        />
        <el-table-column prop="title" label="职称" sortable />
        <el-table-column prop="education" label="学历" sortable />
        <el-table-column prop="phone" label="手机号" sortable />
        <el-table-column prop="permission" label="权限" />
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

    <el-dialog v-model="dialogVisible" :title="isEdit ? '编辑医生' : '新增医生'" width="600px">
      <el-form :model="form" label-width="100px" class="dialog-form">
        <el-form-item label="登录用户名" v-if="!isEdit">
          <el-input v-model="form.username" />
        </el-form-item>
        <el-form-item label="密码" v-if="!isEdit">
          <el-input v-model="form.password" type="password" />
        </el-form-item>
        <el-form-item label="姓名">
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="性别">
          <el-select v-model="form.sex" filterable>
            <el-option label="男" value="男" />
            <el-option label="女" value="女" />
          </el-select>
        </el-form-item>
        <el-form-item label="职称">
          <el-input v-model="form.title" />
        </el-form-item>
        <el-form-item label="学历">
          <el-input v-model="form.education" />
        </el-form-item>
        <el-form-item label="手机号">
          <el-input v-model="form.phone" />
        </el-form-item>
        <el-form-item label="科室">
          <el-select
            v-model="form.department"
            placeholder="请选择科室"
            class="form-full-width"
            filterable
            remote
            clearable
            :remote-method="searchDepartments"
            :loading="departmentLoading"
            aria-label="搜索医生科室"
            :no-data-text="departmentError || '未找到匹配科室'"
            @change="rememberDepartment"
            @visible-change="(visible) => visible && searchDepartments()"
          >
            <el-option
              v-for="d in selectableDepartments"
              :key="d.id"
              :label="d.name + ' · #' + d.id"
              :value="d.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="权限">
          <el-select v-model="form.permission" filterable>
            <el-option label="普通医生" value="doctor" />
            <el-option label="科室主任" value="director" />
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
  getDoctorList,
  registerDoctor,
  updateDoctor,
  deleteDoctor,
  getDepartmentList,
} from "@/api/admin";

const list = ref([]);
const searchQuery = ref("");
const appliedSearch = ref("");
const departmentOptions = ref([]);
const selectedDepartment = ref(null);
const departmentLoading = ref(false);
const departmentError = ref("");
const selectableDepartments = computed(() =>
  departmentError.value
    ? []
    : selectedDepartment.value &&
        !departmentOptions.value.some((item) => item.id === selectedDepartment.value.id)
      ? [selectedDepartment.value, ...departmentOptions.value]
      : departmentOptions.value
);
const currentPage = ref(1);
const pageSize = ref(10);
const total = ref(0);

const loading = ref(false);
const listError = ref("");
const dialogVisible = ref(false);
const isEdit = ref(false);
const form = ref({});

let listRequest = 0,
  departmentRequest = 0;
const fetchList = async () => {
  const request = ++listRequest;
  loading.value = true;
  listError.value = "";
  try {
    const res = await getDoctorList(appliedSearch.value, {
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

function searchDoctors() {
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
const searchDepartments = async (keyword = "") => {
  const request = ++departmentRequest;
  departmentLoading.value = true;
  departmentError.value = "";
  try {
    const res = await getDepartmentList(keyword, undefined, { page: 1, page_size: 20 });
    if (request === departmentRequest) departmentOptions.value = res.data || [];
  } catch {
    if (request === departmentRequest) {
      departmentOptions.value = [];
      departmentError.value = "查询失败，请重新输入搜索";
    }
  } finally {
    if (request === departmentRequest) departmentLoading.value = false;
  }
};
function rememberDepartment(id) {
  selectedDepartment.value = selectableDepartments.value.find((item) => item.id === id) || null;
}

const handleAdd = () => {
  isEdit.value = false;
  form.value = { sex: "男", permission: "doctor", department: null };
  selectedDepartment.value = null;
  searchDepartments();
  dialogVisible.value = true;
};

const handleEdit = (row) => {
  isEdit.value = true;
  form.value = {
    ...row,
    sex: row.sex === 0 ? "女" : "男",
    doctor_id: row.id,
    department: row.department ?? null,
  };
  selectedDepartment.value = form.value.department
    ? { id: form.value.department, name: row.department_name || `#${form.value.department}` }
    : null;
  searchDepartments();
  dialogVisible.value = true;
};

const submit = async () => {
  try {
    if (isEdit.value) {
      await updateDoctor(form.value);
    } else {
      await registerDoctor(form.value);
    }
    ElMessage.success("操作成功");
    dialogVisible.value = false;
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const handleDelete = (row) => {
  ElMessageBox.confirm("确认删除该医生？", "提示", { type: "warning" })
    .then(async () => {
      await deleteDoctor({ doctor_id: row.id });
      ElMessage.success("删除成功");
      fetchList();
    })
    .catch(() => {});
};

onMounted(fetchList);
</script>
