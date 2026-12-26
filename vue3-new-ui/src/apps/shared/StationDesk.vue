<template>
  <div class="station-desk">
    <nav
      v-if="(links.length || $slots.tools) && !(small && current)"
      class="station-tools"
      aria-label="相关业务"
    >
      <slot name="tools" />
      <router-link v-for="link in links" :key="link.name" :to="link.path">{{
        link.meta.title
      }}</router-link>
    </nav>
    <div class="station-panels">
      <section
        v-show="!current || !small"
        class="station-surface station-queue"
        :aria-label="station.queue"
      >
        <header>
          <h2
            >{{ station.queue }} <span class="count">{{ items.length }}</span></h2
          >
          <button
            class="nav-icon"
            aria-label="刷新工作列表"
            title="刷新工作列表"
            :disabled="loading"
            @click="load"
          >
            <Refresh aria-hidden="true" />
          </button>
        </header>
        <el-input
          v-model="keyword"
          clearable
          :prefix-icon="Search"
          :placeholder="station.search"
          :aria-label="station.search"
        />
        <div v-if="groups.length" class="station-filters">
          <button
            v-for="value in ['', ...groups]"
            :key="value"
            :aria-pressed="group === value"
            @click="group = value"
          >
            {{ value || "全部" }} <span>{{ value ? counts.get(value) || 0 : items.length }}</span>
          </button>
        </div>
        <div v-loading="loading" class="station-list" aria-live="polite">
          <div v-if="!loading && (!filtered.length || failed)" class="station-blank">
            <span>{{
              failed ? "工作列表加载失败" : items.length ? "未找到匹配记录" : station.empty
            }}</span>
            <el-button v-if="failed" @click="load">重新加载</el-button>
            <el-button v-else-if="items.length" @click="resetFilters">清除筛选</el-button>
          </div>
          <button
            v-for="item in filtered.slice(0, limit)"
            :key="item.key"
            class="station-item"
            :aria-pressed="current === item"
            @click="selectItem(item, $event)"
          >
            <span class="station-title">{{ item.title || "未命名记录" }}</span>
            <span
              v-if="item.status"
              class="station-status"
              :class="{ attention: item.attention }"
              >{{ item.status }}</span
            >
            <span class="station-caption">{{ item.caption }}</span>
          </button>
          <button v-if="filtered.length > limit" class="station-more" @click="limit += 40"
            >加载更多（剩余 {{ filtered.length - limit }}）</button
          >
        </div>
      </section>
      <section v-if="current || !small" class="station-surface station-detail">
        <div v-if="!current" class="station-blank">
          <station-mark :type="route.meta.station" />
          <span v-if="items.length">选择记录查看详情</span>
          <span v-else-if="!loading && !failed">{{ route.meta.title }}</span>
        </div>
        <template v-else>
          <button v-if="small" class="station-back" @click="back">‹ 返回{{ station.queue }}</button>
          <header>
            <div class="station-name">
              <station-mark :type="route.meta.station" />
              <h2 ref="heading" tabindex="-1">{{ current.title }}</h2>
              <span class="station-status" :class="{ attention: current.attention }">{{
                current.status
              }}</span>
            </div>
            <div class="station-actions">
              <el-button
                v-for="(action, index) in actions"
                :key="action.path"
                :type="index ? 'default' : 'primary'"
                @click="openCareItem(router, action.path, current.row)"
                >{{ action.label }}</el-button
              >
            </div>
          </header>
          <dl>
            <div v-for="[name, value] in current.facts" :key="name">
              <dt>{{ name }}</dt>
              <dd>{{ value ?? "—" }}</dd>
            </div>
          </dl>
          <div v-if="context" class="station-suggestions" aria-label="助手任务">
            <button
              v-for="[feature, label, question] in tasks"
              :key="feature"
              @click="ask(feature, question, $event)"
            >
              <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  d="M8 2c1.2 5.8 1.7 6.6 7 8-5.3 1.3-5.8 2.2-7 8-1-5.8-1.7-6.7-7-8 5.3-1.4 6-2.2 7-8Zm7-2c.6 3.3 1 3.7 4 4.5C16 5.3 15.6 6 15 9c-.6-3-1-3.7-4-4.5C14 3.7 14.4 3 15 0Z"
                />
              </svg>
              {{ label }}
            </button>
          </div>
          <section v-if="canReadActivity" v-loading="activityBusy" class="station-activity">
            <h3
              >{{ station.activity.label }}
              <span v-if="!activityFailed && !activityBusy" class="count">{{
                entries.length
              }}</span></h3
            >
            <el-button v-if="activityFailed" @click="loadActivity"
              >重新加载{{ station.activity.label }}</el-button
            >
            <div v-else-if="!entries.length && !activityBusy" class="activity-empty">暂无记录</div>
            <div v-for="entry in entries" :key="entry.id" class="activity-row">
              <strong>{{ entry.label }}</strong
              ><time>{{ entry.time }}</time
              ><span>{{ entry.state }}</span>
            </div>
          </section>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { useStore } from "vuex";
import { useRoute, useRouter } from "vue-router";
import { Refresh, Search } from "@element-plus/icons-vue";
import { useAiAssistant, useAiWorkflowContext } from "@/composables/useAiAssistant";
import { matchesSearch } from "@/utils/search.cjs";
import { openCareItem } from "./careItem.js";
import StationMark from "./StationMark.vue";

const { station } = defineProps({ station: { type: Object, required: true } });
const store = useStore();
const route = useRoute();
const router = useRouter();
const host = useAiAssistant();
const access = computed(() => store.getters["user/authorization"]);
const can = (code) => access.value?.permission_codes?.includes(code);
const destinations = computed(() => {
  const routes = store.getters["routes/navigation"] || [];
  return new Map(
    routes.flatMap((group) => group.children || [group]).map((item) => [item.name, item])
  );
});
const links = computed(() =>
  station.links.map((name) => destinations.value.get(name)).filter(Boolean)
);
const actions = computed(() =>
  station.actions.flatMap(([name, label, code]) => {
    const target = destinations.value.get(name);
    return target && (!code || can(code)) ? [{ path: target.path, label }] : [];
  })
);
const screen = window.matchMedia("(max-width: 767px)");
const small = ref(screen.matches);
const resize = () => {
  small.value = screen.matches;
};
screen.addEventListener("change", resize);

const items = shallowRef([]);
const current = shallowRef(null);
const keyword = ref("");
const group = ref("");
const limit = ref(40);
const loading = ref(false);
const failed = ref(false);
const heading = ref(null);

let opener;
let request = 0;
let detailRequest = 0;

const counts = computed(() => {
  const totals = new Map();
  for (const item of items.value) {
    const name = item.group || item.status;
    if (name) totals.set(name, 1 + (totals.get(name) || 0));
  }
  return totals;
});
const groups = computed(() =>
  counts.value.size > 1 ? station.groups || [...counts.value.keys()] : []
);
const filtered = computed(() =>
  items.value.filter(
    (item) =>
      (!group.value || (item.group || item.status) === group.value) &&
      matchesSearch(keyword.value, [
        item.title,
        item.caption,
        item.status,
        ...item.facts.map(([, value]) => value),
      ])
  )
);
function resetFilters() {
  keyword.value = "";
  group.value = "";
  limit.value = 40;
}
watch([keyword, group], () => {
  limit.value = 40;
  if (current.value && !filtered.value.includes(current.value)) current.value = null;
});

function selectItem(item, event) {
  opener = event.currentTarget;
  current.value = item;
  if (small.value) nextTick(() => heading.value?.focus());
}
function back() {
  current.value = null;
  nextTick(() => opener?.focus());
}
async function load() {
  const id = ++request;
  current.value = null;
  items.value = [];
  resetFilters();
  failed.value = false;
  loading.value = false;
  if (!store.getters["user/accessToken"] || !access.value) return;
  if (!can(station.source)) {
    await router.replace("/401");
    return;
  }
  loading.value = true;
  try {
    const { data } = await station.load();
    if (id !== request) return;
    if (!Array.isArray(data)) throw new Error("工作列表格式异常");
    items.value = data.map((row) => ({ ...station.describe(row), row }));
  } catch {
    if (id === request) failed.value = true;
  } finally {
    if (id === request) loading.value = false;
  }
}

const entries = shallowRef([]);
const activityBusy = ref(false);
const activityFailed = ref(false);
const canReadActivity = computed(() => station.activity && can(station.activity.permission));
async function loadActivity() {
  const id = ++detailRequest;
  const row = current.value?.row;
  entries.value = [];
  activityFailed.value = false;
  activityBusy.value = false;
  if (!row || !canReadActivity.value) return;
  activityBusy.value = true;
  try {
    const { data } = await station.activity.load(row);
    if (id !== detailRequest) return;
    const verified = data.filter(
      (entry) => entry.patient_id === row.patient_id && entry.admission_id === row.admission_id
    );
    entries.value = station.activity.entries(verified);
  } catch {
    if (id === detailRequest) activityFailed.value = true;
  } finally {
    if (id === detailRequest) activityBusy.value = false;
  }
}
watch(current, loadActivity, { flush: "sync" });
watch([access, () => store.getters["user/accessToken"]], load, { immediate: true, flush: "sync" });
onBeforeUnmount(() => {
  request++;
  detailRequest++;
  screen.removeEventListener("change", resize);
});

const tasks = computed(() =>
  (current.value?.tasks || station.tasks || []).filter(([key]) => can("AI " + key))
);
const context = computed(() => {
  const item = current.value;
  if (!item?.row.patient_id || !tasks.value.length || !host?.available.value) return null;
  return {
    title: station.queue,
    patientId: item.row.patient_id,
    encounterRef: item.encounterRef || "",
    initialInput: item.input,
    initialFeature: tasks.value[0][0],
    featureKeys: tasks.value.map(([key]) => key),
  };
});
useAiWorkflowContext(context);
function ask(feature, question, event) {
  if (!context.value || !tasks.value.some(([key]) => key === feature)) return;
  const initialInput = { ...context.value.initialInput };
  if (question) initialInput.question = question;
  host.open(
    { ...context.value, initialInput, featureKeys: [feature], initialFeature: feature },
    { trigger: event.currentTarget }
  );
}
</script>
<style scoped lang="scss">
@use "./station";
</style>
