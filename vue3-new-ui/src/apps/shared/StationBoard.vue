<template>
  <section class="board station-surface" aria-label="岗位待办">
    <header
      ><h2>{{ title }}</h2
      ><button class="nav-icon" aria-label="刷新岗位待办" :disabled="busy" @click="reload()"
        ><Refresh /></button
    ></header>
    <el-button v-if="failed" @click="reload()">重新加载岗位待办</el-button>
    <template v-else-if="board">
      <div class="lanes">
        <button
          v-for="item in clinical"
          :key="item.id"
          :aria-pressed="lane === item.id"
          @click="reload(item.id, 1)"
        >
          <span>{{ item.label }}</span
          ><strong>{{ item.count }}</strong>
        </button>
      </div>
      <div v-if="personal.length" class="work-tabs">
        <button
          v-for="item in personal"
          :key="item.id"
          :aria-pressed="lane === item.id"
          :class="{ late: item.id === 'late' && item.count }"
          @click="reload(item.id, 1)"
          >{{ item.label }} <b>{{ item.count }}</b></button
        >
      </div>
      <div v-loading="busy" class="board-list">
        <div class="summary"
          ><strong>{{ active.label }} · {{ active.count }}</strong
          ><span>{{
            isTask ? "截止时间" : site === "nursing" && clinical.length === 2 ? "入院时间" : clock
          }}</span></div
        >
        <div v-if="!board.items.length" class="empty">当前分组暂无记录</div>
        <button
          v-for="(row, i) in board.items"
          :key="i"
          class="work-row"
          :disabled="busy || opening"
          @click="emit('select', row, $event)"
        >
          <span class="name"
            >{{ row.title || row.record_id
            }}<span class="hint" v-if="row.hint"> · {{ row.hint }}</span
            ><small v-if="row.reference">{{ row.reference }}</small></span
          >
          <span v-if="row.kind" class="kind"
            ><b v-if="row.priority">优先 · </b>{{ row.kind
            }}<small>{{ row.owner || "待认领" }}</small></span
          >
          <time :class="{ late: row.late }">{{ row.time || "—" }}</time>
          <ArrowRight aria-hidden="true" />
        </button>
      </div>
      <footer v-if="pages > 1">
        <el-button size="small" :disabled="busy || page <= 1" @click="reload(lane, page - 1)"
          >上一组</el-button
        >
        <span>{{ page }} / {{ pages }}</span>
        <el-button size="small" :disabled="busy || page >= pages" @click="reload(lane, page + 1)"
          >下一组</el-button
        >
      </footer>
    </template>
    <div v-else v-loading="busy" class="empty"></div>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { Refresh, ArrowRight } from "@element-plus/icons-vue";
import { getBoard } from "@/api/station";
const props = defineProps({ site: { type: String, required: true }, opening: Boolean });
const emit = defineEmits(["select"]);
const [title, clock] = {
  outpatient: ["接诊进度", "就诊时间"],
  inpatient: ["病区查房", "入院时间"],
  nursing: ["执行排程", "最近计划时间"],
  imaging: ["检查与报告", "申请时间"],
  laboratory: ["报告复核", "报告时间"],
  pharmacy: ["审方与调剂", "开方时间"],
}[props.site];
const board = shallowRef(null);
const busy = ref(false),
  failed = ref(false);
const lane = computed(() => board.value?.lane || "auto");
const page = computed(() => board.value?.page || 1);
const active = computed(() => board.value.lanes.find((item) => item.id === lane.value));
const pages = computed(() => Math.ceil(active.value.count / 8));
const clinical = computed(() => board.value.lanes.filter((item) => /^\d+$/.test(item.id)));
const personal = computed(() => board.value.lanes.slice(clinical.value.length));
const isTask = computed(() => personal.value.some((item) => item.id === lane.value));
let request = 0;
async function reload(group = lane.value, target = page.value) {
  const id = ++request;
  failed.value = false;
  busy.value = true;
  try {
    const { data } = await getBoard(props.site, group, target);
    if (id === request) board.value = data;
  } catch {
    if (id === request) failed.value = true;
  } finally {
    if (id === request) busy.value = false;
  }
}
function refreshVisible() {
  if (!document.hidden && !busy.value) reload();
}
let timer;
onMounted(() => {
  reload();
  timer = setInterval(refreshVisible, 60000);
  document.addEventListener("visibilitychange", refreshVisible);
});
onBeforeUnmount(() => {
  request++;
  clearInterval(timer);
  document.removeEventListener("visibilitychange", refreshVisible);
});
</script>
<style lang="scss" scoped>
.board {
  min-width: 0;
}
header,
footer,
.summary,
.work-tabs,
.work-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
header,
.summary {
  justify-content: space-between;
}
h2 {
  font-size: 18px;
  margin: 0;
}
button {
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius);
}
button:disabled {
  opacity: 0.65;
}
.lanes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
  gap: 10px;
  button {
    background: var(--ui-heading-bg);
    border: 1px solid transparent;
    text-align: left;
    padding: 13px 16px;
    color: var(--ui-text-secondary);
    font-size: 13px;
  }
  strong {
    display: block;
    font-size: 26px;
    line-height: 1.15;
    margin-top: 7px;
    font-variant-numeric: tabular-nums;
    color: var(--ui-text);
  }
  button[aria-pressed="true"] {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    strong {
      color: inherit;
    }
  }
}
.work-tabs {
  flex-wrap: wrap;
  gap: 6px;
  border-bottom: var(--station-line);
  padding-bottom: 12px;
  button {
    padding: 7px 10px;
    font-size: 13px;
    color: var(--ui-text-secondary);
  }
  button[aria-pressed="true"],
  button:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
  b {
    margin-left: 3px;
  }
}
.board-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 128px;
}
.summary {
  font-size: 13px;
  color: var(--ui-text-secondary);
  padding: 0 26px 6px 8px;
}
.work-row {
  width: 100%;
  padding: 10px 8px;
  text-align: left;
  border-bottom: var(--station-line);
  border-radius: 0;
  line-height: 1.45;
  &:hover {
    background: var(--el-color-primary-light-9);
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  small {
    display: block;
    color: var(--ui-text-secondary);
    font-weight: 400;
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .hint {
    font-weight: 400;
    color: var(--ui-text-secondary);
    font-size: 13px;
  }
  .kind {
    width: 30%;
  }
  time {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    color: var(--ui-text-secondary);
  }
  svg {
    width: 14px;
    color: var(--ui-text-secondary);
  }
}
.work-tabs button.late,
.work-row time.late,
.kind b {
  color: var(--el-color-danger);
}
footer {
  justify-content: flex-end;
}
.empty {
  display: grid;
  flex: 1;
  place-items: center;
  padding: 32px;
  text-align: center;
  color: var(--ui-text-secondary);
}
@media (max-width: 767px) {
  .board {
    width: 100%;
    box-sizing: border-box;
    order: -1;
  }
  .lanes {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    button {
      padding: 10px;
    }
    strong {
      font-size: 21px;
    }
  }
  .work-tabs button {
    padding: 6px;
    font-size: 12px;
  }
  .work-row {
    gap: 6px;
    time {
      width: 79px;
      text-align: right;
    }
    svg {
      display: none;
    }
  }
  .summary {
    padding-right: 6px;
  }
}
</style>
