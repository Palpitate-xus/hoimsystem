<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <el-input
            v-model="searchQuery"
            placeholder="搜索患者"
            aria-label="搜索患者"
            maxlength="128"
            @keyup.enter="searchPatients"
            @clear="searchPatients"
            clearable
            class="page-search-input"
          ></el-input>
          <el-button type="primary" @click="searchPatients">搜索</el-button>
        </div>
      </div>
      <el-table
        :data="list"
        v-loading="loading"
        :empty-text="listError || (appliedSearch ? '未找到匹配患者' : '暂无记录')"
      >
        <el-table-column prop="name" label="姓名" sortable />
        <el-table-column prop="sex" label="性别" sortable />
        <el-table-column prop="birthday" label="生日" sortable />
        <el-table-column prop="phone" label="手机号" sortable />
        <el-table-column prop="address" label="地址" sortable />
        <el-table-column prop="identity" label="身份证号" sortable>
          <template #default="{ row }">{{ maskIdentity(row.identity) }}</template>
        </el-table-column>
        <el-table-column v-if="canEdit" label="操作" width="120">
          <template #default="{ row }">
            <el-button size="small" @click="handleEdit(row)">编辑</el-button>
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

    <el-dialog v-model="dialogVisible" title="编辑病人" width="500px">
      <el-form :model="form" label-width="100px" class="dialog-form">
        <el-form-item label="姓名">
          <el-input v-model="form.name" maxlength="24" />
        </el-form-item>
        <el-form-item label="性别">
          <el-select v-model="form.sex" filterable>
            <el-option label="男" :value="1" />
            <el-option label="女" :value="0" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="canEditPhone" label="手机号">
          <el-input v-model="form.phone" maxlength="11" />
        </el-form-item>
        <el-form-item v-if="canEditAddress" label="地址">
          <el-input v-model="form.address" maxlength="100" />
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
import { useDirectory } from "@/composables/useDirectory";
import { useStore } from "vuex";
import { ElMessage } from "element-plus";
import { getPatientList, updatePatient } from "@/api/admin";

const maskIdentity = (id) => {
  if (!id || id.length < 10) return id;
  return id.slice(0, 6) + "********" + id.slice(-4);
};

const store = useStore();
const can = (code) =>
  store.getters["user/authorization"]?.permission_codes?.includes(code) === true;
const canEdit = computed(() => can("POST /api/patientManagement/update"));
const canEditPhone = computed(() => can("FIELD patient_list.identity"));
const canEditAddress = computed(() => can("FIELD patient_list.address"));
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
  search: searchPatients,
} = useDirectory(getPatientList);
const dialogVisible = ref(false);
const form = ref({});

const handleEdit = (row) => {
  form.value = {
    patient_id: row.id,
    name: row.name,
    sex: row.sex === "女" ? 0 : 1,
    phone: canEditPhone.value ? row.phone : undefined,
    address: canEditAddress.value ? row.address : undefined,
  };
  dialogVisible.value = true;
};

const submit = async () => {
  try {
    const { patient_id, name, sex, phone, address } = form.value;
    await updatePatient({
      patient_id,
      name,
      sex,
      ...(canEditPhone.value && phone !== undefined ? { phone } : {}),
      ...(canEditAddress.value && address !== undefined ? { address } : {}),
    });
    ElMessage.success("更新成功");
    dialogVisible.value = false;
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

onMounted(fetchList);
</script>
