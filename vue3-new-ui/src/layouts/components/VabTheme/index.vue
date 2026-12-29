<template>
  <span v-if="themeBar">
    <button
      type="button"
      class="nav-icon"
      aria-label="主题配置"
      title="主题配置"
      :aria-expanded="drawerVisible"
      aria-haspopup="dialog"
      @click="open"
    >
      <Brush aria-hidden="true" />
    </button>
    <el-drawer
      v-model="drawerVisible"
      append-to-body
      direction="rtl"
      size="min(328px, 100vw)"
      title="主题配置"
      @close="discard"
    >
      <div class="theme-config-container">
        <section class="config-section">
          <h3>主题颜色</h3>
          <div class="theme-options" role="group" aria-label="主题颜色">
            <button
              v-for="option in colors"
              :key="option.name"
              type="button"
              class="theme-option"
              :class="{ active: theme.name === option.name }"
              :aria-pressed="theme.name === option.name"
              @click="selectColor(option.name)"
            >
              <span class="theme-swatch" :class="'swatch-' + option.name" aria-hidden="true" />
              <span>{{ option.label }}</span>
            </button>
          </div>
        </section>
        <section class="config-section">
          <h3>界面材质</h3>
          <el-radio-group
            v-model="theme.material"
            class="segmented"
            aria-label="界面材质"
            @change="preview"
          >
            <el-radio-button value="glass">轻透</el-radio-button>
            <el-radio-button value="solid">实色</el-radio-button>
          </el-radio-group>
        </section>
        <section class="config-section">
          <h3>布局设置</h3>
          <el-radio-group v-model="theme.layout" class="segmented" aria-label="布局设置">
            <el-radio-button value="vertical">纵向布局</el-radio-button>
            <el-radio-button value="horizontal">横向布局</el-radio-button>
          </el-radio-group>
        </section>
        <section class="config-section">
          <h3>功能设置</h3>
          <div class="feature-item">
            <span>固定头部</span>
            <el-switch
              v-model="theme.header"
              active-value="fixed"
              inactive-value="noFixed"
              aria-label="固定头部"
              @change="preview"
            />
          </div>
          <div class="feature-item">
            <span>多标签页</span>
            <el-switch v-model="theme.tabsBar" aria-label="多标签页" @change="preview" />
          </div>
        </section>
      </div>
      <template #footer>
        <el-button @click="drawerVisible = false">取消</el-button>
        <el-button type="primary" @click="save">保存设置</el-button>
      </template>
    </el-drawer>
  </span>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useStore } from "vuex";
import { Brush } from "@element-plus/icons-vue";

defineOptions({ name: "VabTheme" });

const colors = [
  { name: "default", label: "蓝色" },
  { name: "green", label: "绿色" },
  { name: "glory", label: "紫色" },
];
const store = useStore();
const themeBar = computed(() => store.getters["settings/themeBar"]);
const savedTheme = computed(() => store.getters["settings/savedTheme"]);
const theme = ref({ ...savedTheme.value });
const drawerVisible = ref(false);

function open() {
  theme.value = { ...savedTheme.value };
  drawerVisible.value = true;
}

function selectColor(name) {
  theme.value.name = name;
  preview();
}

function preview() {
  store.commit("settings/previewTheme", theme.value);
}

function discard() {
  store.commit("settings/previewTheme", null);
}

function save() {
  store.dispatch("settings/saveTheme", theme.value);
  drawerVisible.value = false;
}

// If another tab saves a preference while this drawer is open, refresh its controls.
watch(savedTheme, (saved) => {
  if (drawerVisible.value) theme.value = { ...saved };
});
onBeforeUnmount(discard);
</script>

<style lang="scss" scoped>
.theme-config-container {
  display: grid;
  gap: 24px;
}
.config-section h3 {
  margin: 0 0 10px;
  color: var(--ui-text);
  font-size: 14px;
  font-weight: 600;
}
.theme-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.theme-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 4px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  background: var(--ui-surface);
  color: var(--ui-text-secondary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.theme-option:hover,
.theme-option.active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.theme-option:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 3px;
}
.theme-swatch {
  width: 24px;
  height: 24px;
  border-radius: 50%;
}
.swatch-default {
  background: #1261d5;
}
.swatch-green {
  background: #087760;
}
.swatch-glory {
  background: #6652ad;
}
.segmented {
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  background: var(--ui-heading-bg);
}
.segmented :deep(.el-radio-button) {
  flex: 1;
  border-radius: 10px;
}
.segmented :deep(.el-radio-button .el-radio-button__inner) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 36px;
  padding: 6px;
  border: 0;
  border-radius: inherit;
  color: var(--ui-text-secondary);
  background: transparent;
  box-shadow: none;
}
.segmented :deep(.el-radio-button.is-active .el-radio-button__inner) {
  color: var(--el-color-primary-dark-2);
  font-weight: 600;
  background: var(--ui-surface);
  box-shadow: 0 1px 4px rgb(28 51 90 / 14%);
}
.segmented :deep(.el-radio-button:has(:focus-visible)) {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 1px;
}
@media (forced-colors: active) {
  .theme-option.active,
  .segmented :deep(.el-radio-button.is-active .el-radio-button__inner) {
    border: 2px solid Highlight;
  }
}
.feature-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 48px;
  color: var(--ui-text);
}
.feature-item + .feature-item {
  border-top: 1px solid var(--ui-border);
}
</style>
