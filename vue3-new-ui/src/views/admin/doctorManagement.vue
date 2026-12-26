<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <page-search
            v-model="searchQuery"
            placeholder="搜索医生"
            aria-label="搜索医生"
            maxlength="128"
            @search="searchDoctors"
          />
        </div>
        <div class="page-actions">
          <el-button class="create-action" type="primary" @click="handleAdd">新增医生</el-button>
        </div>
      </div>
      <record-table
        :current-page="currentPage"
        :data="list"
        v-loading="loading"
        :empty-text="listError || (appliedSearch ? '未找到匹配医生' : '暂无记录')"
      >
        <el-table-column prop="name" label="姓名" sortable />
        <el-table-column
          prop="sex"
          label="性别"
          width="90"
          :formatter="(row) => (row.sex === 0 ? '女' : '男')"
          sortable
        />
        <el-table-column prop="department_name" label="科室" min-width="110" sortable />
        <el-table-column prop="title" label="职称" min-width="108" sortable />
        <el-table-column prop="education" label="学历" sortable />
        <el-table-column prop="phone" label="手机号" min-width="138" sortable />
        <el-table-column prop="permission" label="岗位" min-width="90">
          <template #default="{ row }">{{ roleLabel([row.permission]) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="180">
          <template #default="{ row }">
            <el-button size="small" @click="handleEdit(row)">编辑</el-button>
            <el-button size="small" type="danger" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </record-table>
      <el-pagination
        v-if="total > 0"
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
          <el-input
            v-model="form.password"
            type="password"
            show-password
            autocomplete="new-password"
          />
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
import { roleLabel } from "@/utils/userPresentation";
import { ref, onMounted } from "vue";
import { useDirectory, useDirectoryPicker } from "@/composables/useDirectory";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  getDoctorList,
  registerDoctor,
  updateDoctor,
  deleteDoctor,
  getDepartmentList,
} from "@/api/admin";

const {
  list,
  total,
  loading,
  listError,
  searchQuery,
  appliedSearch,
  currentPage,
  pageSize,
  fetchList,
  changePage,
  changePageSize,
  search: searchDoctors,
} = useDirectory(getDoctorList);
const {
  selected: selectedDepartment,
  options: selectableDepartments,
  loading: departmentLoading,
  error: departmentError,
  remember: rememberDepartment,
  search: searchDepartments,
} = useDirectoryPicker((keyword, pagination) => getDepartmentList(keyword, undefined, pagination));
const dialogVisible = ref(false);
const isEdit = ref(false);
const form = ref({});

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
  ElMessageBox.confirm(`确认删除医生「${row.name}」？`, "删除医生", {
    type: "warning",
    confirmButtonText: "删除",
    cancelButtonText: "取消",
  })
    .then(async () => {
      await deleteDoctor({ doctor_id: row.id });
      ElMessage.success("删除成功");
      fetchList();
    })
    .catch(() => {});
};

onMounted(fetchList);
</script>
