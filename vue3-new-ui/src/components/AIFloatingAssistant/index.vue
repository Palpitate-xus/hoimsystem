<template>
  <teleport to="body">
    <section
      v-if="host.available.value && session.context"
      v-show="!session.minimized"
      id="workflow-ai-panel"
      ref="panel"
      class="ai-floating-panel"
      :class="{ 'is-expanded': session.expanded }"
      :style="{ zIndex: panelZIndex }"
      role="dialog"
      aria-modal="false"
      :aria-label="title"
      tabindex="-1"
      @keydown.esc.stop="closeFromKeyboard"
    >
      <header class="ai-floating-header">
        <HoimAssistant class="ai-floating-mark" aria-hidden="true" />
        <h2>{{ title }}</h2>
        <button type="button" class="ai-window-button" aria-label="最小化AI助手" @click="minimize">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 13h12" /></svg>
        </button>
        <button
          type="button"
          class="ai-window-button ai-expand-button"
          :aria-label="session.expanded ? '收起AI助手' : '展开AI助手'"
          @click="host.toggleExpanded()"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              :d="
                session.expanded
                  ? 'M3 7h4V3m6 0v4h4M3 13h4v4m6 0v-4h4'
                  : 'M7 3H3v4m10-4h4v4M3 13v4h4m6 0h4v-4'
              "
            />
          </svg>
        </button>
        <button
          type="button"
          class="ai-window-button"
          aria-label="关闭AI助手"
          @click="host.close({ restoreFocus: true })"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
        </button>
      </header>
      <div class="ai-floating-body">
        <ai-assistant :key="session.generation" v-bind="assistantProps" />
      </div>
    </section>
    <button
      v-if="host.available.value && !legacyWorkbench"
      ref="launcher"
      type="button"
      class="ai-floating-launcher"
      :aria-label="session.context && session.minimized ? '恢复AI助手' : '打开AI助手'"
      aria-controls="workflow-ai-panel"
      :aria-expanded="!!session.context && !session.minimized"
      @click="launch"
    >
      <HoimAssistant aria-hidden="true" />
      <span>AI助手</span>
      <span v-if="session.context && session.minimized" class="ai-session-dot" aria-hidden="true" />
    </button>
  </teleport>
</template>

<script setup>
import { computed, defineAsyncComponent, nextTick, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useZIndex } from "element-plus";
import { HoimAssistant } from "@/components/medicalIcons";

const props = defineProps({ host: { type: Object, required: true } });
const AiAssistant = defineAsyncComponent(() => import("@/components/AIAssistant/index.vue"));
const route = useRoute();
const panel = ref(null);
const launcher = ref(null);
const { nextZIndex } = useZIndex();
const panelZIndex = ref(2000);
const session = computed(() => props.host.state.value);
const title = computed(() => session.value.context?.title || "AI助手");
const legacyWorkbench = computed(() => route.name === "AIWorkbench");
const assistantProps = computed(() => {
  const { title: ignoredTitle, ...context } = session.value.context || {};
  return context;
});
async function focusPanel() {
  await nextTick();
  panel.value?.focus({ preventScroll: true });
}
function launch(event) {
  if (session.value.context) {
    if (session.value.minimized) props.host.restore();
    focusPanel();
  } else {
    props.host.open(undefined, { trigger: event.currentTarget });
  }
}
function minimize() {
  props.host.minimize();
  nextTick(() => launcher.value?.focus({ preventScroll: true }));
}
function closeFromKeyboard(event) {
  // Nested selects and dialogs consume Escape themselves.
  if (event.defaultPrevented) return;
  props.host.close({ restoreFocus: true });
}
watch(
  () => [session.value.generation, session.value.minimized],
  () => {
    if (session.value.context && !session.value.minimized) {
      panelZIndex.value = nextZIndex();
      focusPanel();
    }
  }
);
</script>

<style scoped>
.ai-floating-panel {
  position: fixed;
  right: 24px;
  bottom: 96px;
  z-index: 1900;
  display: flex;
  flex-direction: column;
  width: min(640px, calc(100vw - 48px));
  height: min(760px, calc(100dvh - 120px));
  overflow: hidden;
  color: var(--el-text-color-primary);
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 16px;
  box-shadow: 0 12px 48px rgb(24 43 72 / 18%);
}
.ai-floating-panel.is-expanded {
  width: min(1080px, calc(100vw - 48px));
  height: calc(100dvh - 120px);
}
.ai-floating-panel:focus {
  outline: none;
}
.ai-floating-header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  min-height: 60px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.ai-floating-header h2 {
  flex: 1;
  min-width: 0;
  margin: 0 4px;
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-floating-mark {
  width: 24px;
  height: 24px;
  flex: none;
  color: var(--el-color-primary);
}
.ai-window-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 6px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 8px;
}
.ai-window-button:hover {
  color: var(--el-color-primary);
  background: var(--el-fill-color-light);
}
.ai-window-button svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.ai-floating-body {
  flex: 1;
  min-height: 0;
  padding: 20px;
  overflow: auto;
  overscroll-behavior: contain;
}
.ai-floating-body :deep(.ai-assistant) {
  min-width: 0;
  overflow-wrap: anywhere;
}
.ai-floating-launcher {
  position: fixed;
  right: 24px;
  bottom: max(24px, env(safe-area-inset-bottom));
  z-index: 1900;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 48px;
  padding: 12px 18px;
  color: var(--el-color-white);
  cursor: pointer;
  background: var(--el-color-primary);
  border: 1px solid var(--el-color-primary);
  border-radius: 24px;
  box-shadow: 0 4px 16px rgb(24 43 72 / 18%);
}
.ai-floating-launcher:hover {
  background: var(--el-color-primary-dark-2);
}
.ai-floating-launcher > svg {
  width: 22px;
  height: 22px;
}
.ai-floating-launcher > span {
  font-size: 14px;
  font-weight: 600;
}
.ai-floating-launcher:focus-visible,
.ai-window-button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 4px;
}
.ai-session-dot {
  width: 6px;
  height: 6px;
  background: currentColor;
  border-radius: 50%;
}
@media (max-width: 767px) {
  .ai-floating-panel,
  .ai-floating-panel.is-expanded {
    right: 8px;
    bottom: calc(80px + env(safe-area-inset-bottom));
    width: calc(100vw - 16px);
    height: calc(100dvh - 96px - env(safe-area-inset-bottom));
    border-radius: 12px;
  }
  .ai-floating-header {
    gap: 4px;
    min-height: 52px;
    padding: 8px 12px;
  }
  .ai-floating-body {
    padding: 14px;
  }
  .ai-expand-button {
    display: none;
  }
  .ai-floating-launcher {
    right: 16px;
    bottom: max(16px, env(safe-area-inset-bottom));
  }
}
</style>
