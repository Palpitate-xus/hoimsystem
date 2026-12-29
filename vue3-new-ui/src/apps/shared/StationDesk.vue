<template>
  <div v-if="canEnter" class="station-desk">
    <nav
      v-if="(links.length || $slots.tools) && !(small && current)"
      class="station-tools"
      aria-label="相关业务"
    >
      <slot name="tools" />
      <router-link v-for="link in links" :key="link.name" :to="link.path">
        <vab-icon v-if="link.meta.icon" :icon="link.meta.icon" />
        {{ link.meta.title }}
      </router-link>
    </nav>
    <div
      v-if="small && canBoard && !current"
      class="mobile-tabs"
      role="group"
      aria-label="工作单视图"
    >
      <button type="button" :aria-pressed="!showBoard" @click="showBoard = false">{{
        station.queue
      }}</button>
      <button type="button" :aria-pressed="showBoard" @click="showBoard = true">岗位待办</button>
    </div>
    <div class="station-panels">
      <section
        v-show="!small || (!current && !(showBoard && canBoard))"
        class="station-surface station-queue"
        :aria-label="station.queue"
      >
        <header>
          <h2
            >{{ station.queue }}
            <span class="count">{{ station.paged ? total : filtered.length }}</span></h2
          >
          <button
            class="nav-icon"
            aria-label="刷新工作列表"
            title="刷新工作列表"
            :disabled="loading"
            @click="load(page)"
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
        <div
          v-if="groups.length"
          class="station-filters"
          role="group"
          :aria-label="station.queue + '筛选'"
        >
          <button
            v-for="value in ['', ...groups]"
            :key="value"
            :aria-pressed="group === value"
            @click="group = value"
          >
            {{ value || "全部" }}
            <span v-if="!station.paged">{{ value ? counts.get(value) || 0 : items.length }}</span>
          </button>
        </div>
        <div v-loading="loading" class="station-list" aria-live="polite">
          <div v-if="!loading && (!filtered.length || failed)" class="station-blank">
            <span>{{
              failed ? "工作列表加载失败" : keyword || group ? "未找到匹配记录" : station.empty
            }}</span>
            <el-button v-if="failed" @click="load(page)">重新加载</el-button>
            <el-button v-else-if="keyword || group" @click="resetFilters">清除筛选</el-button>
          </div>
          <button
            v-for="item in filtered.slice(0, limit)"
            :key="item.key"
            class="station-item"
            :aria-pressed="current?.key === item.key"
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
        <div v-if="station.paged && pages > 1" class="station-pager">
          <el-button :disabled="page <= 1" @click="load(page - 1)">上一页</el-button>
          <span>{{ page }} / {{ pages }}</span>
          <el-button :disabled="page >= pages" @click="load(page + 1)">下一页</el-button>
        </div>
      </section>
      <station-board
        v-if="canBoard && !current && (!small || showBoard)"
        :key="access.version"
        :site="route.meta.station"
        :opening="opening"
        @select="fromBoard"
      />
      <section v-else-if="current || !small" class="station-surface station-detail">
        <div v-if="!current" class="station-blank">
          <station-mark :type="route.meta.station" />
          <span v-if="items.length">选择记录查看详情</span>
          <span v-else-if="!loading && !failed">{{ route.meta.title }}</span>
        </div>
        <template v-else>
          <button v-if="small" class="station-back" @click="back"
            >‹ 返回{{ showBoard && canBoard ? "岗位待办" : station.queue }}</button
          >
          <button v-if="canBoard && !small" class="station-back" @click="back">‹ 岗位待办</button>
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
          <station-lines :item="current" :site="route.meta.station" />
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
          <station-follow-up
            v-if="can('POST /api/station/context') && current.row.patient_id && current.key"
            :key="current.key"
            :site="route.meta.station"
            :item="current"
            :can-create="can('POST /api/station/task/create')"
            :can-change="can('POST /api/station/task/transition')"
          />
          <section v-if="canReadActivity" v-loading="activityBusy" class="station-activity">
            <h3
              >{{ station.activity.label }}
              <span v-if="!activityFailed && !activityBusy" class="count">{{
                activityTotal
              }}</span></h3
            >
            <el-button v-if="activityFailed" @click="loadActivity()"
              >重新加载{{ station.activity.label }}</el-button
            >
            <div v-else-if="!entries.length && !activityBusy" class="activity-empty">暂无记录</div>
            <div v-for="entry in entries" :key="entry.id" class="activity-row">
              <strong>{{ entry.label }}</strong
              ><time>{{ entry.time }}</time
              ><span>{{ entry.state }}</span>
            </div>
            <el-button
              v-if="!activityBusy && entries.length < activityTotal && !activityFailed"
              @click="loadActivity(activityPage + 1)"
              >加载更多{{ station.activity.label }}</el-button
            >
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
import { useStationQueue } from "./useStationQueue";
import { openCareItem } from "./careItem.js";
import { sites } from "../sites.cjs";
import { ElMessage } from "element-plus";
import StationBoard from "./StationBoard.vue";
import StationLines from "./StationLines.vue";
import StationFollowUp from "./StationFollowUp.vue";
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
  sites[route.meta.station].map((name) => destinations.value.get(name)).filter(Boolean)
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

const showBoard = ref(false);
const opening = ref(false);
const current = shallowRef(null);
const heading = ref(null);
let opener;
let detailRequest = 0;
const {
  canEnter,
  canBoard,
  items,
  keyword,
  group,
  limit,
  page,
  pages,
  total,
  counts,
  groups,
  filtered,
  loading,
  failed,
  load,
  resetFilters,
} = useStationQueue(station, current, route.meta.station);

let selectionId = 0;
watch(
  [access, canBoard, keyword, group, loading, showBoard],
  () => {
    selectionId++;
    opening.value = false;
  },
  { flush: "sync" }
);
async function fromBoard(row, event) {
  if (!canBoard.value) return;
  const id = ++selectionId;
  const button = event.currentTarget;
  opening.value = true;
  try {
    const { data } = await station.load("", {
      station_record_id: row.record_id,
      page: 1,
      page_size: 1,
    });
    if (id !== selectionId) return;
    const matches = data.filter(
      (entry) =>
        station.describe(entry).key === row.record_id && entry.patient_id === row.patient_id
    );
    if (matches.length !== 1) {
      ElMessage.warning("工作单已变化，请刷新待办");
      return;
    }
    const record = matches[0];
    selectItem({ ...station.describe(record), row: record }, { currentTarget: button });
  } catch {
    if (id === selectionId) ElMessage.error("无法打开待办记录，请重新加载");
  } finally {
    if (id === selectionId) opening.value = false;
  }
}
function selectItem(item, event) {
  if (!canEnter.value) return;
  selectionId++;
  opening.value = false;
  opener = event.currentTarget;
  current.value = item;
  if (small.value || canBoard.value) nextTick(() => heading.value?.focus());
}
function back() {
  current.value = null;
  nextTick(() => opener?.focus());
}
const entries = shallowRef([]);
const activityBusy = ref(false);
const activityFailed = ref(false);
const canReadActivity = computed(() => station.activity && can(station.activity.permission));
const activityPage = ref(1);
const activityTotal = ref(0);
async function loadActivity(page = 1) {
  const id = ++detailRequest;
  const row = current.value?.row;
  if (page === 1) {
    entries.value = [];
    activityTotal.value = 0;
  }
  activityFailed.value = false;
  activityBusy.value = false;
  if (!row || !canReadActivity.value) return;
  activityBusy.value = true;
  try {
    const { data, total } = await station.activity.load(row, { page, page_size: 40 });
    if (id !== detailRequest) return;
    const verified = data.filter(
      (entry) => entry.patient_id === row.patient_id && entry.admission_id === row.admission_id
    );
    activityPage.value = page;
    const next = station.activity.entries(verified);
    const merged = new Map([...entries.value, ...next].map((entry) => [entry.id, entry]));
    entries.value = [...merged.values()];
    activityTotal.value =
      next.length && next.length === data.length
        ? (total ?? entries.value.length)
        : entries.value.length;
  } catch {
    if (id === detailRequest) activityFailed.value = true;
  } finally {
    if (id === detailRequest) activityBusy.value = false;
  }
}
watch(current, () => loadActivity(), { flush: "sync" });
onBeforeUnmount(() => {
  selectionId++;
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
