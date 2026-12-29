<template>
  <div ref="cockpit" class="index-container dashboard-cockpit">
    <header class="cockpit-heading">
      <div class="heading-copy">
        <h1>{{ patientView ? "就诊驾驶舱" : "运营驾驶舱" }}</h1>
        <span v-if="overview" class="scope-chip">{{ overview.scope.label }}</span>
      </div>
      <p v-if="overview" class="heading-time">
        <span>{{ calendarLabel }}</span>
        <span
          :title="error ? '保留上次更新' : '每 60 秒更新'"
          class="refresh-info"
          :class="{ stale: error }"
          >{{ refreshedLabel }}</span
        >
      </p>
      <div class="heading-actions">
        <el-button :icon="Refresh" :loading="loading" @click="loadOverview">刷新数据</el-button>
        <el-button
          :icon="fullscreen ? ScaleToOriginal : FullScreen"
          :title="fullscreen ? '退出驾驶舱全屏' : '驾驶舱全屏'"
          :aria-label="fullscreen ? '退出驾驶舱全屏' : '驾驶舱全屏'"
          @click="toggleFullscreen"
        />
      </div>
    </header>
    <section class="quick-section ui-glass" aria-label="快捷入口">
      <div
        v-if="quickActions.length"
        class="quick-grid"
        :style="{
          '--actions': quickActions.length,
          '--medium-actions': quickActions.length === 4 ? 2 : Math.min(quickActions.length, 3),
        }"
      >
        <button
          v-for="entry in quickActions"
          :key="entry.name"
          type="button"
          class="quick-action shortcut-item"
          @click="navigate(entry)"
        >
          <el-icon><component :is="entry.icon" /></el-icon>
          <span>{{ entry.title }}</span>
        </button>
      </div>
      <div v-else class="quick-empty">暂无可用的业务入口</div>
    </section>

    <div v-if="error" class="dashboard-error" role="alert" aria-label="数据更新失败">
      <el-icon><Warning /></el-icon>
      <span>{{
        overview ? "更新失败，当前保留上次成功取得的数据。" : "驾驶舱数据暂时无法加载。"
      }}</span>
      <el-button link type="primary" :disabled="loading" @click="loadOverview">重新加载</el-button>
    </div>

    <section
      v-if="loading && !overview"
      class="metric-grid metric-skeleton"
      aria-label="正在加载关键指标"
      aria-busy="true"
    >
      <div v-for="i in 6" :key="i" class="skeleton-card"><el-skeleton :rows="2" animated /></div>
    </section>
    <template v-if="overview">
      <section
        v-if="metrics.length"
        class="metric-grid"
        :style="{
          '--metric-columns': Math.min(metrics.length, 6),
          '--metric-columns-medium': metrics.length === 4 ? 2 : Math.min(metrics.length, 3),
        }"
        aria-label="关键指标"
      >
        <component
          :is="item.destination ? 'button' : 'article'"
          v-for="item in metrics"
          :key="item.key"
          :type="item.destination ? 'button' : undefined"
          class="stat-card"
          :title="item.destination?.title"
          :class="['tone-' + item.tone, { 'is-link': item.destination }]"
          :data-metric-key="item.key"
          @click="item.destination && navigate(item.destination)"
        >
          <div class="metric-top"
            ><span class="stat-label"
              >{{ item.label
              }}<el-icon v-if="item.destination" class="metric-arrow"><ArrowRight /></el-icon></span
            ><span class="stat-icon"
              ><el-icon :size="28"><component :is="item.icon" /></el-icon></span
          ></div>
          <div class="metric-number"
            ><strong class="stat-value">{{ metricValue(item) }}</strong
            ><span v-if="item.unit && item.unit !== '元'" class="stat-unit">{{
              item.unit
            }}</span></div
          >
          <div v-if="item.change" class="metric-bottom">
            <span v-if="item.change.direction !== 'flat'"
              >昨日 {{ metricValue(item, item.previous) }}</span
            >
            <span class="metric-change" :class="item.change.direction">{{
              item.change.label
            }}</span>
          </div>
        </component>
      </section>

      <div class="main-grid" :class="{ 'without-trend': !hasTrend }">
        <section v-if="hasTrend" class="cockpit-panel trend-panel" aria-labelledby="trend-heading">
          <div class="panel-heading"
            ><h2 id="trend-heading">门诊业务趋势</h2>
            <el-radio-group v-model="days" class="trend-period" size="small" aria-label="统计周期"
              ><el-radio-button :value="7">近7天</el-radio-button
              ><el-radio-button :value="30">近30天</el-radio-button></el-radio-group
            >
          </div>
          <div class="trend-summary"
            ><div v-for="series in overview.trend.series" :key="series.key"
              ><span class="legend-dot" :style="{ background: seriesColor(series.key) }" /><span>{{
                series.name
              }}</span
              ><strong>{{
                series.data.reduce((sum, n) => sum + Number(n || 0), 0).toLocaleString()
              }}</strong
              ><small>单</small></div
            ></div
          >
          <DashboardChart :option="trendOption" label="门诊业务趋势" />
          <details class="chart-data"
            ><summary>查看趋势数据</summary
            ><div class="table-scroll"
              ><table
                ><thead
                  ><tr
                    ><th>日期</th
                    ><th v-for="series in overview.trend.series" :key="series.key">{{
                      series.name
                    }}</th></tr
                  ></thead
                ><tbody
                  ><tr v-for="(date, index) in overview.trend.dates" :key="date"
                    ><td>{{ date }}</td
                    ><td v-for="series in overview.trend.series" :key="series.key">{{
                      series.data[index]
                    }}</td></tr
                  ></tbody
                ></table
              ></div
            ></details
          >
        </section>

        <section class="cockpit-panel todo-panel" aria-label="待办事项">
          <div class="panel-heading"><h2>待办事项</h2></div>
          <div v-if="todos.length" class="todo-list">
            <component
              :is="item.destination ? 'button' : 'div'"
              v-for="item in todos"
              :key="item.key"
              class="todo-row"
              :title="item.destination?.title"
              :type="item.destination ? 'button' : undefined"
              @click="item.destination && navigate(item.destination)"
            >
              <span class="todo-mark" :class="'tone-' + item.tone"
                ><el-icon><component :is="item.icon" /></el-icon
              ></span>
              <span class="todo-name">{{ item.label }}</span
              ><strong :class="{ 'has-backlog': Number(item.value) > 0 }">{{ item.value }}</strong
              ><span class="todo-unit">{{ item.unit || "项" }}</span
              ><el-icon v-if="item.destination" class="row-arrow"><ArrowRight /></el-icon>
            </component>
          </div>
          <div v-else class="panel-empty"
            ><el-icon><CircleCheck /></el-icon><span>暂无待办事项</span></div
          >
        </section>
      </div>

      <div
        class="detail-grid"
        :style="{ '--detail-columns': detailCount }"
        :class="{ 'single-detail': !overview.beds && !overview.payments }"
      >
        <section
          v-if="overview.departments?.length"
          class="cockpit-panel department-panel"
          aria-labelledby="department-heading"
        >
          <div class="panel-heading"
            ><h2 id="department-heading">科室业务量</h2
            ><span class="muted-label">近 {{ overview.days }} 天 · 单</span></div
          >
          <div class="department-columns"><span>科室</span><span>挂号 / 预约</span></div>
          <ol class="department-list"
            ><li v-for="(department, index) in overview.departments" :key="department.id"
              ><span class="department-rank" :class="{ leading: index < 3 }">{{
                String(index + 1).padStart(2, "0")
              }}</span
              ><div class="department-info" :title="department.name"
                ><div
                  ><span>{{ department.name }}</span
                  ><strong>{{ department.total.toLocaleString() }}</strong></div
                ><div class="department-bar"
                  ><span :style="{ width: departmentPercent(department) + '%' }" /></div></div
              ><span class="department-breakdown"
                >{{ department.registrations }}<i>/</i>{{ department.appointments }}</span
              ></li
            ></ol
          >
        </section>

        <section v-if="overview.beds" class="cockpit-panel bed-panel" aria-labelledby="bed-heading">
          <div class="panel-heading"
            ><h2 id="bed-heading">床位运行</h2
            ><span class="muted-label">总床位 {{ overview.beds.total }}</span></div
          >
          <div v-if="overview.beds.total > 0" class="bed-chart-wrap"
            ><DashboardChart :option="bedOption" label="床位使用情况" /><div class="bed-center"
              ><strong>{{
                overview.beds.occupancy_rate == null
                  ? "—"
                  : Number(overview.beds.occupancy_rate).toLocaleString("zh-CN", {
                      maximumFractionDigits: 1,
                    }) + "%"
              }}</strong
              ><span>使用率</span></div
            ></div
          >
          <div v-else class="panel-empty"
            ><el-icon><HoimHospital /></el-icon><span>尚未登记床位</span></div
          >
          <dl class="bed-legend"
            ><div
              ><dt><i :style="{ background: chartColors.blue }" />占用</dt
              ><dd>{{ overview.beds.occupied }}<small>张</small></dd></div
            ><div
              ><dt><i :style="{ background: chartColors.teal }" />可用</dt
              ><dd>{{ overview.beds.available }}<small>张</small></dd></div
            ><div
              ><dt><i :style="{ background: chartColors.gray }" />预订 / 禁用</dt
              ><dd>{{ overview.beds.unavailable }}<small>张</small></dd></div
            ></dl
          >
        </section>

        <section
          v-if="overview.payments"
          class="cockpit-panel finance-panel"
          aria-labelledby="finance-heading"
        >
          <div class="panel-heading"
            ><h2 id="finance-heading">今日收支</h2
            ><el-icon class="panel-heading-icon"><HoimWallet /></el-icon
          ></div>
          <div class="net-receipts"
            ><span>实收净额</span><strong>¥{{ money(overview.payments.net) }}</strong></div
          >
          <dl class="finance-detail"
            ><div
              ><dt><i :style="{ background: chartColors.teal }" />今日实收</dt
              ><dd>¥{{ money(overview.payments.paid) }}</dd></div
            ><div
              ><dt><i class="refund" />今日退款</dt
              ><dd>¥{{ money(overview.payments.refunded) }}</dd></div
            ><div class="pending-payment"
              ><dt>当前待缴</dt><dd>¥{{ money(overview.payments.pending) }}</dd></div
            ></dl
          >
        </section>
      </div>

      <section
        v-if="overview.notices"
        class="cockpit-panel notice-panel"
        aria-labelledby="notices-heading"
      >
        <div class="panel-heading"
          ><div class="notice-title"
            ><span class="notice-symbol"
              ><el-icon><HoimMessage /></el-icon></span
            ><h2 id="notices-heading">通知公告</h2
            ><span class="notice-count">{{ overview.notices?.total ?? 0 }}</span></div
          ><el-button
            v-if="destinations.has('NoticeManagement')"
            link
            type="primary"
            @click="navigate(destinations.get('NoticeManagement'))"
            >管理公告<el-icon><ArrowRight /></el-icon></el-button
        ></div>
        <div v-if="overview.notices?.items?.length" class="notice-list"
          ><button
            v-for="notice in overview.notices.items"
            :key="notice.id"
            type="button"
            class="notice-row"
            @click="showNotice(notice)"
            ><span v-if="notice.isemergency" class="urgent-label">紧急</span
            ><span v-else class="notice-bullet" /><span class="notice-text">{{ notice.title }}</span
            ><time>{{ formatNoticeDate(notice.sendtime) }}</time
            ><el-icon><ArrowRight /></el-icon></button
        ></div>
        <div v-else class="notice-empty">暂无通知公告</div>
      </section>
    </template>

    <el-dialog v-model="noticeDialog" title="公告详情" width="min(560px, calc(100vw - 32px))">
      <h3 class="notice-detail-title">{{ selectedNotice?.title }}</h3
      ><time class="notice-detail-date">{{ formatNoticeDate(selectedNotice?.sendtime) }}</time
      ><p class="notice-detail-content">{{ selectedNotice?.content }}</p>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, onActivated, onDeactivated } from "vue";
import { useRouter } from "vue-router";
import { useStore } from "vuex";
import {
  Refresh,
  FullScreen,
  ScaleToOriginal,
  ArrowRight,
  Warning,
  CircleCheck,
} from "@element-plus/icons-vue";
import {
  HoimRegistration,
  HoimCalendar,
  HoimWallet,
  HoimHospital,
  HoimChart,
  HoimPrescription,
  HoimPharmacy,
  HoimEmergency,
  HoimLab,
  HoimReception,
  HoimMessage,
  HoimQueue,
} from "@/components/medicalIcons";
import { faToElIcon } from "@/utils/vab";
import { findNavigationTrail, primaryRole } from "@/navigation";
import { getDashboardOverview } from "@/api/dashboard";
import DashboardChart from "./components/DashboardChart.vue";
import {
  money,
  metricValue,
  comparison,
  allowedDestinations,
  metricRoutes,
  todoRoutes,
  shortcutsByRole,
} from "./dashboardPresentation";

defineOptions({ name: "Index" });

const store = useStore(),
  router = useRouter();
const cockpit = ref(null),
  overview = ref(null),
  days = ref(7),
  loading = ref(false),
  error = ref(false),
  fullscreen = ref(false);
const noticeDialog = ref(false),
  selectedNotice = ref(null);
let active = false,
  timer,
  controller,
  requestVersion = 0;
const roles = computed(() => store.getters["user/permissions"] || []);
const authorization = computed(() => store.getters["user/authorization"]);
const navigation = computed(() => store.getters["routes/navigation"] || []);
const identity = computed(() =>
  JSON.stringify([
    store.getters["user/accessToken"],
    store.getters["user/username"],
    roles.value,
    authorization.value?.version,
  ])
);
const patientView = computed(() =>
  overview.value ? overview.value.scope.kind === "patient" : primaryRole(roles.value) === "patient"
);
const destinations = computed(() =>
  allowedDestinations(
    store.getters["routes/routes"] || [],
    roles.value,
    authorization.value?.denied_route_names || []
  )
);
function destination(names = []) {
  return names.map((name) => destinations.value.get(name)).find(Boolean);
}
const iconMap = {
  registrations: HoimRegistration,
  appointments: HoimCalendar,
  net_receipts: HoimWallet,
  inpatients: HoimHospital,
  bed_occupancy: HoimHospital,
  pending_prescriptions: HoimPrescription,
  pending_dispensing: HoimPharmacy,
  critical_values: HoimEmergency,
  pending_laboratory: HoimLab,
  pending_triage: HoimReception,
  notices: HoimMessage,
};
const tones = {
  registrations: "blue",
  appointments: "teal",
  net_receipts: "violet",
  inpatients: "cyan",
  bed_occupancy: "blue",
  pending_prescriptions: "amber",
  pending_dispensing: "teal",
  critical_values: "red",
  pending_laboratory: "blue",
  pending_triage: "cyan",
  notices: "violet",
};
const metricOrder = [
  "registrations",
  "appointments",
  "net_receipts",
  "inpatients",
  "bed_occupancy",
  "pending_prescriptions",
  "pending_dispensing",
  "critical_values",
  "pending_laboratory",
  "pending_triage",
];
const metrics = computed(() =>
  [...(overview.value?.metrics || [])]
    .sort((a, b) => metricOrder.indexOf(a.key) - metricOrder.indexOf(b.key))
    .slice(0, 6)
    .map((item) => ({
      ...item,
      icon: iconMap[item.key] || HoimChart,
      tone: tones[item.key] || "blue",
      change: comparison(item),
      destination: destination(metricRoutes[item.key]),
    }))
);
const todos = computed(() =>
  (overview.value?.todos || []).map((item) => ({
    ...item,
    icon:
      item.key === "laboratory"
        ? HoimLab
        : item.key === "triage"
          ? HoimReception
          : item.key === "critical_values"
            ? HoimEmergency
            : item.key.includes("prescription")
              ? HoimPrescription
              : item.key.includes("dispens")
                ? HoimPharmacy
                : item.key.includes("payment")
                  ? HoimWallet
                  : item.key.includes("appointment")
                    ? HoimCalendar
                    : HoimQueue,
    tone: { warning: "amber", danger: "red", success: "teal", info: "blue" }[item.tone] || "blue",
    destination: destination(todoRoutes[item.key]),
  }))
);
const quickActions = computed(() => {
  const role = patientView.value ? "patient" : primaryRole(roles.value);
  const actions = [];
  for (const name of shortcutsByRole[role] || []) {
    const route = destinations.value.get(name);
    if (!route) continue;
    const visible = findNavigationTrail(navigation.value, { name }).at(-1);
    if (!visible || visible.name !== name) continue;
    actions.push({
      name,
      title: visible.meta.title,
      icon: faToElIcon(visible.meta.icon || "HoimDocument"),
    });
    if (actions.length === 6) break;
  }
  return actions;
});
function navigate(target) {
  if (target && destinations.value.has(target.name)) router.push({ name: target.name });
}
const calendarLabel = computed(() => `统计日 ${overview.value?.today}`);
const refreshedLabel = computed(() => {
  if (!overview.value?.generated_at) return "正在取得数据";
  const date = new Date(overview.value.generated_at);
  return Number.isNaN(date.getTime())
    ? "数据已更新"
    : `更新于 ${date.toLocaleTimeString("zh-CN", { hour12: false })}`;
});
const detailCount = computed(() =>
  Math.max(
    1,
    Number(Boolean(overview.value?.departments?.length)) +
      Number(Boolean(overview.value?.beds)) +
      Number(Boolean(overview.value?.payments))
  )
);
const hasTrend = computed(() => overview.value?.trend?.series?.length > 0);
const chartColors = { blue: "#2467dc", teal: "#008572", gray: "#afc1d5" };
const seriesColor = (key) => (key === "registrations" ? chartColors.blue : chartColors.teal);
const trendOption = computed(() => ({
  color: (overview.value?.trend?.series || []).map((item) => seriesColor(item.key)),
  grid: { left: 4, right: 22, top: 18, bottom: 8, containLabel: true },
  tooltip: {
    trigger: "axis",
    confine: true,
    renderMode: "richText",
    backgroundColor: "#fff",
    borderColor: "#e6ebf2",
    textStyle: { color: "#334155" },
    axisPointer: { type: "line", lineStyle: { color: "#ccd7e8", type: "dashed" } },
  },
  xAxis: {
    type: "category",
    data: overview.value?.trend?.dates || [],
    boundaryGap: false,
    axisTick: { show: false },
    axisLine: { lineStyle: { color: "#e7edf5" } },
    axisLabel: {
      color: "#586c86",
      margin: 12,
      hideOverlap: true,
      formatter: (value) => String(value).slice(5).replace("-", "/"),
    },
  },
  yAxis: {
    type: "value",
    minInterval: 1,
    axisLabel: { color: "#586c86" },
    splitLine: { lineStyle: { color: "#e1e8f2", type: "dashed" } },
  },
  series: (overview.value?.trend?.series || []).map((item) => ({
    name: item.name,
    type: "line",
    smooth: false,
    symbol: "circle",
    symbolSize: 8,
    itemStyle: { borderColor: "#fff", borderWidth: 1.5 },
    showSymbol: overview.value?.trend?.dates?.length <= 7,
    lineStyle: { width: 2.5, join: "round", cap: "round" },
    areaStyle: { opacity: 0.07 },
    emphasis: { focus: "series" },
    data: item.data,
  })),
}));
const bedOption = computed(() => ({
  color: [chartColors.blue, chartColors.teal, chartColors.gray],
  tooltip: { trigger: "item", confine: true, renderMode: "richText" },
  series: [
    {
      type: "pie",
      radius: ["69%", "88%"],
      center: ["50%", "50%"],
      label: { show: false },
      emphasis: { scaleSize: 3 },
      itemStyle: { borderWidth: 4, borderColor: "#fff", borderRadius: 7 },
      data: overview.value?.beds
        ? [
            { name: "占用", value: overview.value.beds.occupied },
            { name: "可用", value: overview.value.beds.available },
            { name: "预订 / 禁用", value: overview.value.beds.unavailable },
          ]
        : [],
    },
  ],
}));
function departmentPercent(item) {
  const largest = Math.max(
    1,
    ...(overview.value?.departments || []).map((row) => Number(row.total))
  );
  return Math.max(0, Math.min(100, (Number(item.total) / largest) * 100));
}
function formatNoticeDate(value) {
  return value
    ? String(value)
        .replace("T", " ")
        .replace(/\.\d+(?:Z)?$/, "")
        .slice(0, 16)
    : "";
}
function showNotice(notice) {
  selectedNotice.value = notice;
  noticeDialog.value = true;
}

async function loadOverview() {
  if (!active || !store.getters["user/accessToken"]) return;
  controller?.abort();
  controller = new AbortController();
  const current = ++requestVersion,
    capturedIdentity = identity.value;
  loading.value = true;
  error.value = false;
  try {
    const result = await getDashboardOverview(days.value, controller.signal);
    if (current !== requestVersion || capturedIdentity !== identity.value || !active) return;
    if (
      !result.data ||
      !Array.isArray(result.data.metrics) ||
      !result.data.scope ||
      !result.data.today
    )
      throw new Error("Invalid dashboard response");
    overview.value = result.data;
  } catch (failure) {
    if (
      current === requestVersion &&
      capturedIdentity === identity.value &&
      active &&
      !controller?.signal.aborted
    )
      error.value = true;
  } finally {
    if (current === requestVersion) loading.value = false;
  }
}
function pause() {
  noticeDialog.value = false;
  active = false;
  requestVersion++;
  controller?.abort();
  clearInterval(timer);
  loading.value = false;
}
function resume() {
  if (active) return;
  active = true;
  loadOverview();
  timer = setInterval(() => {
    if (!document.hidden && !loading.value) loadOverview();
  }, 60_000);
}
function visibilityChanged() {
  if (!document.hidden && active && !loading.value) loadOverview();
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement === cockpit.value) await document.exitFullscreen();
    else await cockpit.value?.requestFullscreen();
  } catch {
    /* Browser policy may leave the current view in place. */
  }
}
function syncFullscreen() {
  fullscreen.value = document.fullscreenElement === cockpit.value;
}
watch(days, () => {
  if (active) loadOverview();
});
watch(
  identity,
  () => {
    requestVersion++;
    controller?.abort();
    overview.value = null;
    selectedNotice.value = null;
    noticeDialog.value = false;
    if (active) loadOverview();
  },
  { flush: "sync" }
);
onMounted(() => {
  resume();
  document.addEventListener("visibilitychange", visibilityChanged);
  document.addEventListener("fullscreenchange", syncFullscreen);
});
onActivated(resume);
onDeactivated(() => {
  pause();
  if (document.fullscreenElement === cockpit.value) document.exitFullscreen();
});
onBeforeUnmount(() => {
  pause();
  document.removeEventListener("visibilitychange", visibilityChanged);
  document.removeEventListener("fullscreenchange", syncFullscreen);
});
</script>

<style lang="scss" scoped>
@use "./dashboard.scss";
</style>
