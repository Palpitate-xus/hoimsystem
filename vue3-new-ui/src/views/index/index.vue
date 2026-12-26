<template>
  <div ref="cockpit" class="index-container dashboard-cockpit">
    <header class="cockpit-heading">
      <div class="heading-copy">
        <span class="scope-chip"><span />{{ overview?.scope?.label || "工作台" }}</span>
        <h1>{{ patientView ? "就诊驾驶舱" : "运营驾驶舱" }}</h1>
        <p
          ><span>{{ calendarLabel }}</span
          ><span class="heading-divider" /><span>{{ refreshedLabel }}</span></p
        >
      </div>
      <div class="heading-actions">
        <span class="live-indicator"><i />每 60 秒更新</span>
        <el-button :icon="Refresh" :loading="loading" @click="loadOverview">刷新数据</el-button>
        <el-button
          :icon="fullscreen ? ScaleToOriginal : FullScreen"
          :aria-label="fullscreen ? '退出驾驶舱全屏' : '驾驶舱全屏'"
          @click="toggleFullscreen"
        />
      </div>
    </header>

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
          :class="['tone-' + item.tone, { 'is-link': item.destination }]"
          :data-metric-key="item.key"
          @click="item.destination && navigate(item.destination)"
        >
          <div class="metric-top"
            ><span class="stat-label">{{ item.label }}</span
            ><span class="stat-icon"
              ><el-icon :size="28"><component :is="item.icon" /></el-icon></span
          ></div>
          <div class="metric-number"
            ><strong class="stat-value">{{ metricValue(item) }}</strong
            ><span v-if="item.unit && item.unit !== '元'" class="stat-unit">{{
              item.unit
            }}</span></div
          >
          <div class="metric-bottom">
            <template v-if="item.change"
              ><span class="metric-change" :class="item.change.direction">{{
                item.change.label
              }}</span
              ><span class="previous-value"
                >昨日 {{ metricValue(item, item.previous) }}</span
              ></template
            >
            <template v-else
              ><span class="metric-period">{{
                item.period === "today" ? "今日累计" : "当前状态"
              }}</span
              ><el-icon v-if="item.destination" class="metric-arrow"><ArrowRight /></el-icon
            ></template>
          </div>
        </component>
      </section>

      <div class="main-grid" :class="{ 'without-trend': !hasTrend }">
        <section v-if="hasTrend" class="cockpit-panel trend-panel" aria-labelledby="trend-heading">
          <div class="panel-heading"
            ><div
              ><span class="panel-eyebrow">门诊业务</span><h2 id="trend-heading">业务趋势</h2></div
            >
            <el-radio-group v-model="days" size="small" aria-label="统计周期"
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
          <div class="panel-heading"
            ><div><span class="panel-eyebrow">工作队列</span><h2>待办事项</h2></div
            ><span class="panel-status"><i />当前</span></div
          >
          <div v-if="todos.length" class="todo-list">
            <component
              :is="item.destination ? 'button' : 'div'"
              v-for="item in todos"
              :key="item.key"
              class="todo-row"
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
          <section class="quick-section" aria-label="快捷入口"
            ><h3>常用业务</h3
            ><div v-if="quickActions.length" class="quick-grid"
              ><button
                v-for="entry in quickActions"
                :key="entry.name"
                type="button"
                class="quick-action"
                @click="navigate(entry)"
                ><el-icon><component :is="entry.icon" /></el-icon
                ><span>{{ entry.title }}</span></button
              ></div
            ><p v-else class="notice-empty">暂无可用的业务入口</p></section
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
            ><div
              ><span class="panel-eyebrow">科室分布</span
              ><h2 id="department-heading">科室业务量</h2></div
            ><span class="muted-label">近 {{ overview.days }} 天 · 单</span></div
          >
          <div class="department-columns"><span>科室</span><span>挂号 / 预约</span></div>
          <ol class="department-list"
            ><li v-for="(department, index) in overview.departments" :key="department.id"
              ><span class="department-rank" :class="{ leading: index < 3 }">{{
                String(index + 1).padStart(2, "0")
              }}</span
              ><div class="department-info"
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
            ><div><span class="panel-eyebrow">住院资源</span><h2 id="bed-heading">床位运行</h2></div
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
              ><dt><i class="occupied" />占用</dt
              ><dd>{{ overview.beds.occupied }}<small>张</small></dd></div
            ><div
              ><dt><i class="available" />可用</dt
              ><dd>{{ overview.beds.available }}<small>张</small></dd></div
            ><div
              ><dt><i class="unavailable" />预订 / 禁用</dt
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
            ><div
              ><span class="panel-eyebrow">收支概览</span
              ><h2 id="finance-heading">今日收支</h2></div
            ><el-icon class="panel-heading-icon"><HoimWallet /></el-icon
          ></div>
          <div class="net-receipts"
            ><span>实收净额</span><strong>¥{{ money(overview.payments.net) }}</strong></div
          >
          <dl class="finance-detail"
            ><div
              ><dt><i class="available" />今日实收</dt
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
      <div class="dashboard-footnote"
        ><span><i />{{ overview.scope.label }}</span
        ><span>统计日 {{ overview.today }} · {{ refreshedLabel }}</span></div
      >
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
const patientView = computed(() => overview.value?.scope?.kind === "patient");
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
const calendarLabel = computed(() =>
  overview.value?.today ? `统计日 ${overview.value.today}` : "医院业务总览"
);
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
const seriesColor = (key) => (key === "registrations" ? "#3f7ded" : "#22b4a4");
const trendOption = computed(() => ({
  animationDuration: 350,
  color: (overview.value?.trend?.series || []).map((item) => seriesColor(item.key)),
  grid: { left: 10, right: 16, top: 26, bottom: 12, containLabel: true },
  tooltip: {
    trigger: "axis",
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
      color: "#8b98aa",
      margin: 14,
      formatter: (value) => String(value).slice(5).replace("-", "/"),
    },
  },
  yAxis: {
    type: "value",
    minInterval: 1,
    axisLabel: { color: "#8b98aa" },
    splitLine: { lineStyle: { color: "#eef2f7", type: "dashed" } },
  },
  series: (overview.value?.trend?.series || []).map((item) => ({
    name: item.name,
    type: "line",
    smooth: 0.3,
    symbol: "circle",
    symbolSize: 6,
    showSymbol: false,
    lineStyle: { width: 3 },
    areaStyle: { opacity: 0.07 },
    emphasis: { focus: "series" },
    data: item.data,
  })),
}));
const bedOption = computed(() => ({
  color: ["#467ef2", "#30c1b0", "#e6edf5"],
  tooltip: { trigger: "item", renderMode: "richText" },
  series: [
    {
      type: "pie",
      radius: ["66%", "82%"],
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
.dashboard-cockpit {
  --dash-ink: var(--el-text-color-primary);
  --dash-muted: var(--el-text-color-secondary);
  --dash-line: var(--el-border-color-lighter);
  color: var(--dash-ink);
  padding: 0 !important;
  min-width: 0;
}
.dashboard-cockpit:fullscreen {
  padding: 24px !important;
  overflow: auto;
  background: #f2f5fa;
}
.cockpit-heading {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 27px 30px;
  margin-bottom: 20px;
  overflow: hidden;
  border-radius: 14px;
  color: #fff;
  background: radial-gradient(ellipse at 82% 0%, #294974 0%, transparent 65%), #162a47;
}
.cockpit-heading::after {
  content: "";
  position: absolute;
  width: 260px;
  height: 260px;
  right: 12%;
  top: -175px;
  border: 1px solid #ffffff0b;
  border-radius: 50%;
  box-shadow:
    0 0 0 45px #ffffff03,
    0 0 0 90px #ffffff03;
  pointer-events: none;
}
.heading-copy,
.heading-actions {
  position: relative;
  z-index: 1;
}
.scope-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: #c4d7ee;
  font-size: 12px;
  letter-spacing: 0.4px;
}
.scope-chip > span,
.live-indicator i,
.panel-status i,
.dashboard-footnote i {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: #49cfbb;
}
.heading-copy h1 {
  font-size: 27px;
  font-weight: 650;
  line-height: 1.35;
  margin: 9px 0 12px;
  color: #fff;
}
.heading-copy p {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0;
  color: #9fb3cd;
  font-size: 12px;
}
.heading-divider {
  width: 1px;
  height: 10px;
  background: #ffffff28;
}
.heading-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.heading-actions .el-button {
  margin-left: 0;
  height: 34px;
  border-color: #ffffff26;
  background: #ffffff0d;
  color: #e2edff;
}
.heading-actions .el-button:hover {
  background: #ffffff20;
}
.live-indicator {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: #adbed5;
  font-size: 12px;
  margin-right: 8px;
}
.dashboard-error {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 18px;
  margin-bottom: 16px;
  border: 1px solid #f4dab5;
  border-radius: 9px;
  background: #fff9ee;
  color: #976522;
}
.metric-grid {
  display: grid;
  grid-template-columns: repeat(var(--metric-columns, 6), minmax(0, 1fr));
  gap: 15px;
  margin-bottom: 20px;
}
.stat-card,
.skeleton-card {
  position: relative;
  min-width: 0;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  padding: 18px 20px;
  text-align: left;
  font: inherit;
  color: inherit;
}
.stat-card {
  --tone: #467ef2;
  --tone-bg: #eef4ff;
  transition:
    border-color 0.18s,
    transform 0.18s,
    box-shadow 0.18s;
}
.stat-card.is-link {
  cursor: pointer;
}
.stat-card.is-link:hover {
  border-color: #c0d3f9;
  transform: translateY(-2px);
  box-shadow: 0 7px 22px #1d46880a;
}
.stat-card:focus-visible,
.quick-action:focus-visible,
.todo-row:focus-visible,
.notice-row:focus-visible {
  outline: 2px solid #467ef2;
  outline-offset: 3px;
}
.tone-red {
  --tone: #d16a60;
  --tone-bg: #fff0ed;
}
.tone-teal {
  --tone: #18a696;
  --tone-bg: #eaf9f5;
}
.tone-violet {
  --tone: #8a6ce0;
  --tone-bg: #f3efff;
}
.tone-cyan {
  --tone: #299fcb;
  --tone-bg: #ebf7fc;
}
.tone-amber {
  --tone: #df9a34;
  --tone-bg: #fff6e8;
}
.tone-blue {
  --tone: #467ef2;
  --tone-bg: #eef4ff;
}
.metric-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.stat-label {
  color: #718198;
  font-size: 13px;
  font-weight: 500;
}
.stat-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 39px;
  height: 39px;
  border-radius: 11px;
  color: var(--tone);
  background: var(--tone-bg);
  flex: none;
}
.metric-number {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 13px 0 16px;
  min-height: 37px;
}
.stat-value {
  font-size: clamp(22px, 2.1vw, 31px);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  letter-spacing: -0.8px;
  overflow-wrap: anywhere;
}
[data-metric-key="net_receipts"] .stat-value {
  font-size: clamp(19px, 1.6vw, 27px);
}
.stat-unit {
  color: #96a2b2;
  font-size: 12px;
}
.metric-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 5px;
  min-height: 17px;
  font-size: 11px;
}
.metric-change {
  font-weight: 650;
  color: #8c99aa;
}
.metric-change.up {
  color: #259c88;
}
.metric-change.down {
  color: #c98536;
}
.previous-value,
.metric-period {
  color: #9ba6b6;
}
.metric-arrow {
  color: #a2b4ca;
}
.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(280px, 1fr);
  gap: 20px;
  margin-bottom: 20px;
}
.main-grid.without-trend {
  grid-template-columns: minmax(0, 1fr);
}
.trend-panel {
  display: flex;
  flex-direction: column;
}
.trend-panel :deep(.dashboard-chart) {
  flex: 1;
  min-height: 280px;
}
.cockpit-panel {
  min-width: 0;
  border: 1px solid #e8edf5;
  border-radius: 12px;
  background: #fff;
  padding: 22px 24px;
}
.panel-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
}
.panel-heading h2 {
  margin: 4px 0 0;
  color: #2a3b53;
  font-size: 16px;
  font-weight: 650;
  line-height: 1.4;
}
.panel-eyebrow {
  color: #a2aebe;
  font-size: 11px;
  letter-spacing: 0.8px;
}
.muted-label {
  color: #9ba7b7;
  font-size: 11px;
  white-space: nowrap;
}
.panel-status {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 4px 8px;
  border-radius: 5px;
  color: #7a8b9e;
  background: #f5f8fc;
  font-size: 11px;
}
.panel-status i {
  width: 5px;
  height: 5px;
}
.trend-summary {
  display: flex;
  gap: 28px;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 3px;
}
.trend-summary > div {
  display: flex;
  gap: 7px;
  align-items: baseline;
  font-size: 12px;
  color: #7f8da1;
}
.trend-summary strong {
  color: #32435c;
  font-size: 20px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  margin-left: 5px;
}
.trend-summary small {
  font-size: 10px;
  color: #a6b0be;
}
.legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
  align-self: center;
}
.chart-data {
  color: #9ba6b6;
  font-size: 11px;
  margin-top: 8px;
}
.chart-data summary {
  cursor: pointer;
  width: fit-content;
}
.table-scroll {
  overflow: auto;
  max-height: 190px;
  margin-top: 12px;
}
.table-scroll table {
  border-collapse: collapse;
  width: 100%;
  color: #697b92;
  text-align: right;
  font-size: 12px;
}
.table-scroll th,
.table-scroll td {
  padding: 8px;
  border-bottom: 1px solid #eef2f7;
}
.table-scroll th:first-child,
.table-scroll td:first-child {
  text-align: left;
}
.todo-list {
  display: grid;
  gap: 4px;
  max-height: 270px;
  overflow-y: auto;
  scrollbar-width: thin;
  padding-right: 3px;
}
.todo-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 0;
  border: 0;
  border-bottom: 1px solid #f1f4f8;
  background: none;
  font: inherit;
  text-align: left;
  color: #62748c;
}
button.todo-row {
  cursor: pointer;
}
button.todo-row:hover .todo-name {
  color: #467ef2;
}
.todo-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 29px;
  height: 29px;
  border-radius: 7px;
  flex: none;
  color: var(--tone);
  background: var(--tone-bg);
}
.todo-name {
  flex: 1;
  min-width: 0;
  font-size: 12px;
}
.todo-row strong {
  color: #99a7b8;
  font-size: 18px;
  font-variant-numeric: tabular-nums;
  font-weight: 650;
}
.todo-row strong.has-backlog {
  color: #2c3e57;
}
.todo-unit {
  font-size: 10px;
  color: #a5afbc;
}
.row-arrow {
  font-size: 11px;
  color: #a4b0c1;
}
.quick-section {
  margin-top: 21px;
}
.quick-section h3 {
  font-size: 12px;
  color: #72839a;
  font-weight: 500;
  margin: 0 0 12px;
}
.quick-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px;
}
.quick-action {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex-direction: column;
  border: 1px solid #edf1f7;
  border-radius: 7px;
  background: #fafcfe;
  padding: 11px 3px;
  color: #7e8fa7;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.quick-action .el-icon {
  font-size: 17px;
  color: #668bbd;
}
.quick-action span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.quick-action:hover {
  color: #3f7ded;
  border-color: #c9d9f6;
  background: #f4f8ff;
}
.detail-grid {
  display: grid;
  grid-template-columns: repeat(var(--detail-columns, 3), minmax(0, 1fr));
  gap: 20px;
  margin-bottom: 20px;
}
.detail-grid.single-detail {
  grid-template-columns: minmax(0, 1fr);
}
.detail-grid:empty {
  display: none;
}
.department-columns {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: #a4afbe;
  padding-bottom: 11px;
  border-bottom: 1px solid #f0f3f8;
}
.department-list {
  padding: 0;
  margin: 0;
  list-style: none;
}
.department-list li {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 15px 0 10px;
}
.department-rank {
  color: #b1bccb;
  font-size: 11px;
  font-weight: 650;
}
.department-rank.leading {
  color: #4c83d5;
}
.department-info {
  flex: 1;
  min-width: 0;
}
.department-info > div:first-child {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.department-info strong {
  font-variant-numeric: tabular-nums;
  color: #465b77;
  font-size: 12px;
}
.department-info span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.department-bar {
  height: 5px;
  border-radius: 4px;
  background: #f0f4fa;
  margin-top: 9px;
  overflow: hidden;
}
.department-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #5992ee, #90b8f7);
}
.department-breakdown {
  color: #7d8da4;
  min-width: 55px;
  text-align: right;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.department-breakdown i {
  font-style: normal;
  color: #cad2de;
  margin: 0 5px;
}
.bed-chart-wrap {
  height: 190px;
  position: relative;
  margin: -6px 0 8px;
}
.bed-chart-wrap :deep(.dashboard-chart) {
  height: 190px;
}
.bed-center {
  pointer-events: none;
  position: absolute;
  inset: 0;
  display: flex;
  justify-content: center;
  align-items: center;
  flex-direction: column;
  gap: 5px;
}
.bed-center strong {
  font-size: 27px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: #2c4261;
  letter-spacing: -0.7px;
}
.bed-center span {
  color: #95a3b6;
  font-size: 11px;
}
.bed-legend {
  display: flex;
  justify-content: space-around;
  gap: 8px;
  margin: 15px 0 0;
}
.bed-legend > div {
  text-align: center;
}
.bed-legend dt {
  color: #8a9aaf;
  font-size: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}
.bed-legend dd {
  margin: 8px 0 0;
  font-size: 20px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: #465b76;
}
.bed-legend small {
  color: #a6b1bf;
  font-size: 10px;
  font-weight: 400;
  margin-left: 4px;
}
.bed-legend i,
.finance-detail i {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 2px;
  flex: none;
}
.occupied {
  background: #467ef2;
}
.available {
  background: #30c1b0;
}
.unavailable {
  background: #e0e8f2;
}
.refund {
  background: #efba73;
}
.panel-heading-icon {
  font-size: 23px;
  color: #9dadd2;
}
.net-receipts {
  border-radius: 9px;
  padding: 19px 17px;
  background: #f5f7fd;
  margin: 7px 0 20px;
}
.net-receipts > span {
  display: block;
  font-size: 11px;
  color: #8797b0;
}
.net-receipts strong {
  display: block;
  margin-top: 10px;
  color: #4d62a1;
  font-size: clamp(21px, 2vw, 28px);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.5px;
  overflow-wrap: anywhere;
}
.finance-detail {
  margin: 0;
}
.finance-detail > div {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 10px;
  padding: 8px 0;
}
.finance-detail dt {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11px;
  color: #8e9db2;
}
.finance-detail dd {
  font-size: 12px;
  font-weight: 550;
  color: #5d708d;
  margin: 0;
  font-variant-numeric: tabular-nums;
}
.finance-detail .pending-payment {
  margin-top: 10px;
  padding-top: 16px;
  border-top: 1px dashed #e8edf5;
}
.notice-panel .panel-heading {
  margin-bottom: 6px;
}
.notice-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.notice-title h2 {
  margin: 0;
}
.notice-symbol {
  display: flex;
  color: #8299bc;
  font-size: 17px;
}
.notice-count {
  font-size: 10px;
  font-weight: 600;
  color: #8e9db4;
  background: #f2f5fa;
  border-radius: 4px;
  padding: 3px 6px;
}
.notice-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  text-align: left;
  border: 0;
  background: none;
  color: #5d708b;
  font: inherit;
  font-size: 12px;
  padding: 14px 0;
  border-bottom: 1px solid #f0f3f8;
  cursor: pointer;
}
.notice-row:last-child {
  border-bottom: 0;
}
.notice-row:hover {
  color: #3f7ded;
}
.notice-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.notice-row time {
  color: #a1adbd;
  font-size: 11px;
  flex: none;
}
.notice-row > .el-icon {
  font-size: 11px;
  color: #b4bfce;
}
.notice-bullet {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #86a9da;
}
.urgent-label {
  font-size: 10px;
  color: #cb6e5e;
  background: #fff0eb;
  border-radius: 3px;
  padding: 2px 5px;
  flex: none;
}
.notice-empty {
  color: #a4afbd;
  font-size: 12px;
  padding: 26px 0 12px;
}
.panel-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 120px;
  color: #a8b4c5;
  font-size: 12px;
}
.panel-empty .el-icon {
  font-size: 25px;
  color: #c1cfe1;
}
.dashboard-footnote {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  color: #a5b1c2;
  font-size: 10px;
  padding: 0 3px 3px;
}
.dashboard-footnote > span:first-child {
  display: flex;
  align-items: center;
  gap: 6px;
}
.dashboard-footnote i {
  width: 5px;
  height: 5px;
  background: #a8bbd4;
}
.notice-detail-title {
  font-size: 18px;
  color: #34465e;
  margin: 0 0 12px;
}
.notice-detail-date {
  color: #98a4b5;
  font-size: 12px;
}
.notice-detail-content {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.9;
  color: #5e6e83;
  margin-top: 24px;
}
@media (max-width: 1400px) {
  .metric-grid {
    grid-template-columns: repeat(var(--metric-columns-medium, 3), minmax(0, 1fr));
  }
}
@media (max-width: 1200px) {
  .metric-grid {
    grid-template-columns: repeat(var(--metric-columns-medium, 3), minmax(0, 1fr));
  }
  .detail-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .finance-panel {
    grid-column: auto;
  }
  .main-grid {
    grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr);
  }
  .cockpit-panel {
    padding: 20px;
  }
  .cockpit-heading {
    padding: 24px;
  }
  .heading-actions .live-indicator {
    display: none;
  }
}
@media (max-width: 880px) {
  .main-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .todo-panel {
    order: -1;
  }
  .todo-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px 20px;
    max-height: none;
    padding-right: 0;
  }
  .quick-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .detail-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .department-panel {
    grid-column: 1 / -1;
  }
  .heading-copy h1 {
    font-size: 24px;
  }
}
@media (max-width: 560px) {
  .cockpit-heading {
    padding: 21px 18px;
    gap: 20px;
    align-items: flex-start;
    flex-direction: column;
    border-radius: 10px;
    margin-bottom: 14px;
  }
  .heading-copy h1 {
    font-size: 25px;
  }
  .heading-actions {
    justify-content: flex-start;
    width: 100%;
  }
  .heading-actions .el-button {
    height: 31px;
  }
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 14px;
  }
  .stat-card {
    padding: 14px;
    border-radius: 10px;
  }
  .stat-label {
    font-size: 12px;
  }
  .stat-icon {
    width: 33px;
    height: 33px;
    border-radius: 9px;
  }
  .stat-icon .el-icon {
    font-size: 23px !important;
  }
  .stat-value {
    font-size: 26px;
  }
  .metric-number {
    margin: 14px 0 13px;
  }
  .metric-bottom {
    font-size: 10px;
  }
  .previous-value {
    font-size: 9px;
  }
  .main-grid,
  .detail-grid {
    gap: 14px;
    margin-bottom: 14px;
  }
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .department-panel {
    grid-column: auto;
  }
  .cockpit-panel {
    padding: 18px 16px;
    border-radius: 10px;
  }
  .panel-heading {
    gap: 8px;
  }
  .panel-heading h2 {
    font-size: 15px;
  }
  .panel-heading :deep(.el-radio-button__inner) {
    padding: 7px 9px;
    font-size: 11px;
  }
  .todo-list {
    grid-template-columns: minmax(0, 1fr);
  }
  .quick-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .trend-summary {
    gap: 20px;
  }
  .notice-row time {
    font-size: 10px;
  }
  .notice-text {
    max-width: 68%;
  }
  .dashboard-footnote {
    font-size: 9px;
  }
  .dashboard-cockpit:fullscreen {
    padding: 14px !important;
  }
}
@media (prefers-reduced-motion: reduce) {
  .stat-card {
    transition: none;
  }
}
</style>
