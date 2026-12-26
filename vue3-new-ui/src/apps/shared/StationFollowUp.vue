<template>
  <section class="follow" aria-label="跟进事项">
    <div v-if="data?.history?.rows.length" class="recent">
      <h3>{{ data.history.label }}</h3>
      <div v-for="(entry, index) in data.history.rows" :key="index">
        <time>{{ entry.time }}</time
        ><p>{{ entry.value }}</p>
      </div>
    </div>
    <div class="bar">
      <h3
        >跟进事项 <span v-if="data">{{ data.tasks.length }}</span></h3
      >
      <button v-if="failed" type="button" @click="refresh">重试</button>
      <template v-if="data">
        <button
          v-if="data.events.length"
          type="button"
          :aria-expanded="history"
          @click="history = !history"
          >{{ history ? "收起记录" : "操作记录" }}</button
        >
        <el-button
          v-if="canCreate && Object.keys(data.kinds).length"
          size="small"
          :disabled="busy"
          @click="start('create')"
          >新增跟进</el-button
        >
      </template>
    </div>
    <template v-if="data">
      <article v-for="task in data.tasks" :key="task.id">
        <div class="bar">
          <strong>{{ task.title }}</strong>
          <b v-if="task.priority">优先</b>
          <time :class="{ late: task.late }"
            >{{ task.late ? "已超时" : "截止" }} {{ task.due }}</time
          >
          <span>{{ task.owner || "待认领" }}</span>
        </div>
        <p v-if="task.note">{{ task.note }}</p>
        <div v-if="canChange && task.actions.length" class="buttons">
          <el-button
            v-for="action in task.actions"
            :key="action"
            :disabled="busy"
            size="small"
            :type="['claim', 'finish'].includes(action) ? 'primary' : 'default'"
            @click="start(action, task)"
            >{{ actions[action] }}</el-button
          >
        </div>
      </article>
      <ol v-if="history">
        <li v-for="event in data.events" :key="event.id"
          ><time>{{ event.time }}</time> {{ event.actor }} · {{ verbs[event.action] }}
          {{ event.title }}<p v-if="event.note">{{ event.note }}</p></li
        >
      </ol>
    </template>
    <el-dialog
      v-model="visible"
      :title="actions[mode]"
      width="min(440px,94vw)"
      append-to-body
      :show-close="!busy"
      :close-on-click-modal="false"
      :close-on-press-escape="!busy"
      destroy-on-close
    >
      <form class="task-editor" @submit.prevent="save">
        <strong>{{ item.title }} · {{ item.caption || item.key }}</strong>
        <template v-if="mode === 'create'">
          <label
            >跟进内容<select v-model="kind" required
              ><option v-for="(label, key) in data.kinds" :key="key" :value="key">{{
                label
              }}</option></select
            ></label
          >
          <div class="pair">
            <label
              >优先级<select v-model="priority"
                ><option :value="0">常规</option
                ><option :value="1">优先</option></select
              ></label
            >
            <label
              >跟进时限<select v-model="minutes"
                ><option v-for="[value, label] in deadlines" :key="value" :value="value">{{
                  label
                }}</option></select
              ></label
            >
          </div>
        </template>
        <p v-else>{{ selected?.title }}</p>
        <label
          >{{ noteLabel
          }}<textarea v-model="note" :required="required" rows="3" maxlength="300"></textarea>
        </label>
        <div class="buttons">
          <el-button :disabled="busy" @click="visible = false">返回</el-button>
          <el-button
            type="primary"
            native-type="submit"
            :loading="busy"
            :disabled="required && !note.trim()"
            >{{ actions[mode] }}</el-button
          >
        </div>
      </form>
    </el-dialog>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { getFollowUp, createTask, transitionTask } from "@/api/station";
const props = defineProps({
  site: { type: String, required: true },
  item: { type: Object, required: true },
  canCreate: Boolean,
  canChange: Boolean,
});
const actions = {
  create: "新增跟进",
  claim: "认领",
  finish: "完成跟进",
  release: "交回待认领",
  cancel: "取消跟进",
};
const verbs = { ...actions, create: "创建", finish: "完成", release: "交回", cancel: "取消" };
const deadlines = [
  [15, "15 分钟"],
  [30, "30 分钟"],
  [60, "1 小时"],
  [120, "2 小时"],
  [240, "4 小时"],
  [480, "8 小时"],
  [1440, "1 天"],
  [4320, "3 天"],
  [10080, "7 天"],
];
const refData = {
  station: props.site,
  record_id: props.item.key,
  patient_id: props.item.row.patient_id,
};
const data = shallowRef(null),
  selected = shallowRef(null);
const visible = ref(false),
  failed = ref(false),
  history = ref(false),
  busy = ref(false);
const mode = ref(""),
  kind = ref(""),
  priority = ref(0),
  minutes = ref(60),
  note = ref("");
const required = computed(() => ["finish", "cancel"].includes(mode.value));
const noteLabel = computed(
  () => ({ finish: "跟进结果", cancel: "取消原因", release: "交班备注" })[mode.value] || "备注"
);
let active = true;
async function refresh() {
  busy.value = true;
  failed.value = false;
  try {
    const result = await getFollowUp(refData);
    if (active) data.value = result.data;
  } catch {
    data.value = null;
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
function start(action, task = null) {
  mode.value = action;
  selected.value = task;
  note.value = "";
  priority.value = 0;
  minutes.value = 60;
  kind.value = Object.keys(data.value.kinds)[0];
  if (action === "claim") save();
  else visible.value = true;
}
async function save() {
  if (!active || busy.value || (required.value && !note.value.trim())) return;
  busy.value = true;
  const payload = { ...refData, note: note.value.trim() };
  try {
    if (mode.value === "create") {
      await createTask({
        ...payload,
        kind: kind.value,
        priority: priority.value,
        minutes: minutes.value,
      });
    } else {
      const { id, version } = selected.value;
      await transitionTask({ ...payload, action: mode.value, task_id: id, version });
    }
  } catch (error) {
    if (error.response?.status !== 409) return;
  } finally {
    busy.value = false;
  }
  if (!active) return;
  visible.value = false;
  await refresh();
}
onMounted(refresh);
onBeforeUnmount(() => {
  active = false;
});
</script>
<style lang="scss" scoped>
.recent {
  margin-bottom: 18px;
  div {
    display: flex;
    gap: 14px;
    align-items: baseline;
    border-bottom: var(--station-line);
    padding: 10px 0;
  }
  p {
    margin: 0;
    max-height: 140px;
    overflow: auto;
  }
  time {
    flex: none;
  }
  @media (max-width: 767px) {
    div {
      display: block;
    }
  }
}
.follow {
  border-top: var(--station-line);
  padding-top: 14px;
  color: var(--ui-text);
}
.bar,
.buttons,
.pair {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
h3 {
  font-size: 16px;
  margin: 0 auto 0 0;
  span {
    color: var(--ui-text-secondary);
    font-size: 13px;
  }
}
button:not(.el-button) {
  color: var(--el-color-primary);
  background: none;
  border: 0;
}
article {
  background: var(--ui-heading-bg);
  padding: 14px 16px;
  margin-top: 10px;
  border-radius: 10px;
  overflow-wrap: anywhere;
  span {
    margin-left: auto;
  }
}
.buttons {
  justify-content: flex-end;
  margin-top: 8px;
  :deep(.el-button) {
    margin: 0;
  }
}
time,
ol {
  font-size: 13px;
  color: var(--ui-text-secondary);
}
ol {
  list-style: none;
  padding: 0;
  margin: 0;
}
li {
  padding: 10px 0;
  border-bottom: var(--station-line);
}
p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.6;
  margin: 6px 0 0;
  color: var(--ui-text);
}
b,
.late {
  color: var(--el-color-danger);
}
.task-editor {
  display: grid;
  gap: 16px;
  strong {
    overflow-wrap: anywhere;
  }
  label {
    display: grid;
    gap: 6px;
    flex: 1;
  }
  select,
  textarea {
    border-radius: 7px;
    background: var(--ui-surface);
    color: var(--ui-text);
    border: 1px solid var(--ui-border);
    padding: 9px;
    font: inherit;
    max-width: 100%;
    resize: vertical;
  }
}
</style>
