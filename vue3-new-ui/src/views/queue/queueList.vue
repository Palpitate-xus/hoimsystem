<template>
  <div class="app-container queue-list">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <el-input
          v-model="searchQuery"
          placeholder="搜索患者姓名或医生姓名"
          clearable
          class="page-search-input"
        ></el-input>
          <el-button type="primary" @click="fetchList">搜索</el-button>
        </div>
      </div>
      <el-table :data="paginatedList" v-loading="loading" border empty-text="暂无候诊患者">
        <el-table-column prop="queue_number" label="排队序号" width="100" align="center" />
        <el-table-column prop="patient_name" label="患者"  sortable />
        <el-table-column prop="doctor_name" label="医生"  sortable />
        <el-table-column prop="type" label="类型">
          <template #default="{row}">
            <el-tag v-if="row.type===0">现场挂号</el-tag>
            <el-tag v-else type="success">预约</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态">
          <template #default="{row}">
            <el-tag v-if="row.status===0" type="warning">候诊</el-tag>
            <el-tag v-else-if="row.status===1" type="primary">叫号中</el-tag>
            <el-tag v-else-if="row.status===2" type="danger">已过号</el-tag>
            <el-tag v-else type="success">已就诊</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="280">
          <template #default="{row}">
            <div class="queue-actions">
              <el-button size="small" type="primary" @click="callN(row)">叫号</el-button>
              <el-button size="small" @click="pass(row)">过号</el-button>
              <el-button size="small" @click="skip(row)">跳过</el-button>
              <el-button size="small" type="danger" @click="emergency(row)">急诊优先</el-button>
            </div>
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
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from "vue";
import { ElMessage } from "element-plus";
import { getQueueList, callNext, passQueue, skipQueue, markEmergency } from "@/api/queue";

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

const fetchList = async () => {
  loading.value = true;
  const res = await getQueueList(searchQuery.value);
  list.value = res.data || [];
  total.value = list.value.length;
  loading.value = false;
};

const callN = async (row) => {
  try {
    await callNext({ doctor_id: row.doctor_id || 1 });
    ElMessage.success("叫号成功");
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "叫号失败");
  }
};

const pass = async (row) => {
  try {
    await passQueue({ queue_id: row.queue_id });
    ElMessage.success("操作成功");
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const skip = async (row) => {
  try {
    await skipQueue({ queue_id: row.queue_id });
    ElMessage.success("操作成功");
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const emergency = async (row) => {
  try {
    await markEmergency({ queue_id: row.queue_id });
    ElMessage.success("已标记为急诊优先");
    fetchList();
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

onMounted(fetchList);
</script>

<style scoped>
.queue-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.queue-actions .el-button { margin-left: 0; }
</style>
