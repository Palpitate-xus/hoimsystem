<template>
  <div class="app-container">
    <div class="page-toolbar"
      ><el-button type="primary" :loading="loading" @click="loadSummary">刷新监控</el-button
      ><span class="text-muted">统计窗口：{{ summary.window }}</span></div
    >
    <div class="page-metrics"
      ><el-card
        ><div class="metric-label">近24小时请求</div
        ><div class="metric-value">{{ summary.total_requests }}</div></el-card
      ><el-card
        ><div class="metric-label">在线用户(15分钟)</div
        ><div class="metric-value">{{ summary.online_users }}</div></el-card
      ><el-card
        ><div class="metric-label">错误率</div
        ><div class="metric-value text-danger">{{ summary.error_rate }}%</div></el-card
      ><el-card
        ><div class="metric-label">平均响应</div
        ><div class="metric-value">{{ summary.average_response_time_ms }} ms</div></el-card
      ></div
    >
    <el-row :gutter="16" class="page-split-workspace"
      ><el-col :xs="24" :lg="12"
        ><el-card class="workspace-panel"
          ><template #header><span>热点接口</span></template
          ><el-table :data="summary.top_endpoints" size="small" empty-text="暂无数据"
            ><el-table-column prop="path" label="接口" show-overflow-tooltip /><el-table-column
              prop="count"
              label="次数"
              width="80" /></el-table></el-card></el-col
      ><el-col :xs="24" :lg="12"
        ><el-card class="workspace-panel"
          ><template #header><span>近期错误</span></template
          ><el-table :data="summary.recent_errors" size="small" empty-text="暂无错误"
            ><el-table-column prop="path" label="接口" show-overflow-tooltip /><el-table-column
              prop="status_code"
              label="状态码"
              width="80" /><el-table-column
              prop="username"
              label="用户"
              width="90" /></el-table></el-card></el-col
    ></el-row>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { getMonitorSummary } from "@/api/monitor";

const loading = ref(false);
const summary = ref({
  window: "24h",
  total_requests: 0,
  failed_requests: 0,
  error_rate: 0,
  online_users: 0,
  average_response_time_ms: 0,
  top_endpoints: [],
  recent_errors: [],
});
const loadSummary = async () => {
  loading.value = true;
  try {
    const res = await getMonitorSummary();
    summary.value = { ...summary.value, ...(res.data || {}) };
  } finally {
    loading.value = false;
  }
};
onMounted(loadSummary);
</script>
