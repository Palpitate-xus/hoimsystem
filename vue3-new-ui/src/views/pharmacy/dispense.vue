<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <page-search
            v-model="searchQuery"
            placeholder="搜索发药记录"
            v-model:page="currentPage"
            @search="fetchList"
          />
        </div>
      </div>
      <record-table
        :current-page="currentPage"
        :data="paginatedList"
        v-loading="loading"
        border
        empty-text="暂无数据"
      >
        <el-table-column prop="patient_name" label="患者" sortable />
        <el-table-column prop="doctor_name" label="医生" sortable />
        <el-table-column prop="status" label="状态">
          <template #default="{ row }">
            <el-tag v-if="row.status === 0" type="warning">待审核</el-tag>
            <el-tag v-else-if="row.status === 1" type="primary">已审核</el-tag>
            <el-tag v-else-if="row.status === 2" type="success">已发药</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="create_time" label="创建时间" sortable />
        <el-table-column label="药品明细">
          <template #default="{ row }">
            <div v-for="(p, i) in row.phas" :key="i">{{ p.name }} x{{ p.number }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="290">
          <template #default="{ row }">
            <el-button v-if="row.status === 0" size="small" type="primary" @click="audit(row)"
              >审核</el-button
            >
            <el-button v-if="row.status === 1" size="small" type="success" @click="dispense(row)"
              >发药</el-button
            >
            <el-button v-if="row.status === 2" size="small" @click="handleReturn(row)"
              >退药</el-button
            >
            <ai-action
              label="核查用药"
              title="药师用药核查"
              :patient-id="row.patient_id"
              :initial-input="{ prescription_id: row.uuid }"
              :feature-keys="[
                'interaction_review',
                'allergy_review',
                'dose_review',
                'medication_reconciliation',
                'drug_substitution',
              ]"
              initial-feature="interaction_review"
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

    <el-dialog v-model="returnVisible" title="退药" width="500px">
      <el-form :model="returnForm" label-width="100px" class="dialog-form">
        <el-form-item label="药品">
          <el-select v-model="returnForm.pha_id" filterable>
            <el-option
              v-for="p in returnPhas"
              :key="p.pharmaceutical_id"
              :label="p.name"
              :value="p.pharmaceutical_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="数量">
          <el-input-number v-model="returnForm.number" :min="1" />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="returnForm.reason" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="returnVisible = false">取消</el-button>
        <el-button type="primary" @click="submitReturn">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from "vue";
import { takeCareItem, careItemParams } from "@/apps/shared/careItem";
import AiAction from "@/components/AIAction/index.vue";
import { ElMessage } from "element-plus";
import {
  getDispenseList,
  auditPrescription,
  dispensePrescription,
  returnMedicine,
} from "@/api/pharmacy";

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
const returnVisible = ref(false);
const returnForm = ref({});
const returnPhas = ref([]);

const fetchList = async () => {
  loading.value = true;
  const res = await getDispenseList(searchQuery.value, careItemParams("/pharmacy/dispense"));
  list.value = res.data || [];
  total.value = list.value.length;
  loading.value = false;
};

const audit = async (row) => {
  try {
    await auditPrescription({ prescription_id: row.uuid });
    ElMessage.success("审核成功");
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "审核失败");
  }
};

const dispense = async (row) => {
  try {
    await dispensePrescription({ prescription_id: row.uuid });
    ElMessage.success("发药成功");
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "发药失败");
  }
};

const handleReturn = (row) => {
  returnPhas.value = row.phas || [];
  returnForm.value = { prescription_id: row.uuid, pha_id: null, number: 1, reason: "" };
  returnVisible.value = true;
};

const submitReturn = async () => {
  try {
    await returnMedicine(returnForm.value);
    ElMessage.success("退药成功");
    returnVisible.value = false;
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "退药失败");
  }
};

onMounted(async () => {
  await fetchList();
  const row = takeCareItem("/pharmacy/dispense", list.value);
  if (!row) return;
  searchQuery.value = row.uuid;
  list.value = [row];
  total.value = 1;
});
</script>
