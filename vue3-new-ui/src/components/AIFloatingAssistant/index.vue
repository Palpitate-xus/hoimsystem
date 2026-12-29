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
        <span class="ai-floating-mark"><HoimAssistant aria-hidden="true" /></span>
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
        <ai-assistant
          :key="session.generation"
          v-bind="assistantProps"
          floating
          @progress="progress = $event"
        />
      </div>
    </section>
    <button
      v-if="host.available.value && !legacyWorkbench"
      ref="launcher"
      type="button"
      class="ai-floating-launcher ui-glass"
      :class="{ 'is-idle': !session.context }"
      :aria-label="session.context && session.minimized ? '恢复AI助手' : '打开AI助手'"
      aria-controls="workflow-ai-panel"
      :aria-expanded="!!session.context && !session.minimized"
      @click="launch"
    >
      <HoimAssistant aria-hidden="true" />
      <span aria-live="polite">{{ launcherText }}</span>
      <span
        v-if="session.context && session.minimized"
        class="ai-session-dot"
        :class="{ pulse: progress === 'running' }"
        aria-hidden="true"
      />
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
const progress = ref("");
const launcherText = computed(() => {
  if (!session.value.minimized) return "AI助手";
  return (
    {
      running: "生成中",
      succeeded: "查看结果",
      failed: "生成失败",
      attention: "查看提示",
      cancelled: "已取消",
    }[progress.value] || "继续对话"
  );
});
watch(
  () => session.value.generation,
  () => {
    progress.value = "";
  },
  { flush: "sync" }
);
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
  width: min(532px, calc(100vw - 48px));
  height: min(718px, calc(100dvh - 120px));
  overflow: hidden;
  color: var(--el-text-color-primary);
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 24px;
  box-shadow:
    0 22px 64px rgb(26 51 89 / 17%),
    0 3px 12px rgb(26 51 89 / 7%);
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
  min-height: 48px;
  padding: 10px 14px 8px 18px;
  background: var(--ui-canvas-bg);
  border-bottom: 1px solid var(--ui-border-soft);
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
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 11px;
  background: var(--ui-control-sheen), var(--el-color-primary);
  color: white;
}
.ai-floating-mark svg {
  width: 23px;
  height: 23px;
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
  padding: 0;
  overflow: hidden;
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
  border: none;
  border-radius: 28px;
  box-shadow:
    var(--ui-glass-shadow),
    0 6px 18px -5px rgb(27 66 120 / 21%);
  isolation: isolate;
}
.ai-floating-launcher::before {
  content: "";
  position: absolute;
  inset: 3px;
  z-index: -1;
  background: var(--ui-control-sheen), var(--el-color-primary);
  border-radius: inherit;
  box-shadow: inset 0 1px 2px rgb(255 255 255 / 28%);
}
.ai-floating-launcher:hover::before,
.ai-floating-launcher[aria-expanded="true"]::before {
  background-color: var(--el-color-primary-dark-2);
}
@media (prefers-reduced-motion: no-preference) {
  .ai-floating-launcher {
    transition: transform 180ms ease;
  }
  .ai-floating-launcher:active {
    transform: scale(0.97);
  }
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
@media (prefers-reduced-motion: no-preference) {
  .ai-session-dot.pulse {
    animation: pulse 1.4s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }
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

  .ai-expand-button {
    display: none;
  }
  .ai-floating-launcher {
    right: 16px;
    bottom: max(16px, env(safe-area-inset-bottom));
    &.is-idle {
      width: 48px;
      padding: 0;
      > span {
        display: none;
      }
    }
  }
}
</style>
