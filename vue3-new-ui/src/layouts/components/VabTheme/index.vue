<template>
  <span v-if="themeBar">
    <button
      type="button"
      class="nav-icon"
      aria-label="主题配置"
      title="主题配置"
      @click="handleOpenTheme"
    >
      <Brush aria-hidden="true" />
    </button>
    <el-drawer v-model="drawerVisible" append-to-body direction="rtl" size="300px" title="主题配置">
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
          <h3>布局设置</h3>
          <el-radio-group
            v-model="theme.layout"
            class="layout-options"
            aria-label="布局设置"
            @change="handleSaveTheme(false)"
          >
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
              @change="handleSaveTheme(false)"
            />
          </div>
          <div class="feature-item">
            <span>多标签页</span>
            <el-switch
              v-model="theme.tabsBar"
              aria-label="多标签页"
              @change="handleSaveTheme(false)"
            />
          </div>
        </section>
      </div>
      <template #footer>
        <el-button @click="drawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveTheme(true)">保存设置</el-button>
      </template>
    </el-drawer>
  </span>
</template>

<script>
import { mapActions, mapGetters } from "vuex";
import { Brush } from "@element-plus/icons-vue";
import { parseThemeSettings } from "@/utils/themeSettings";

export default {
  name: "VabTheme",
  components: { Brush },
  data() {
    return {
      drawerVisible: false,
      colors: [
        { name: "default", label: "蓝色" },
        { name: "green", label: "绿色" },
        { name: "glory", label: "紫色" },
      ],
      theme: { name: "default", layout: "vertical", header: "fixed", tabsBar: true },
    };
  },
  computed: {
    ...mapGetters({
      layout: "settings/layout",
      header: "settings/header",
      tabsBar: "settings/tabsBar",
      themeBar: "settings/themeBar",
    }),
  },
  created() {
    let saved = {};
    try {
      saved = parseThemeSettings(localStorage.getItem("hoim-theme"));
    } catch {
      /* Keep the current appearance when browser storage is unavailable. */
    }
    this.theme = {
      name: "default",
      layout: this.layout,
      header: this.header,
      tabsBar: this.tabsBar === true || this.tabsBar === "true",
      ...saved,
    };
    this.applyTheme();
  },
  methods: {
    ...mapActions({
      changeLayout: "settings/changeLayout",
      changeHeader: "settings/changeHeader",
      changeTabsBar: "settings/changeTabsBar",
    }),
    handleIsMobile() {
      return window.innerWidth < 992;
    },
    handleOpenTheme() {
      this.drawerVisible = true;
    },
    selectColor(name) {
      this.theme.name = name;
      this.handleSaveTheme(false);
    },
    applyTheme() {
      this.changeLayout(this.handleIsMobile() ? "vertical" : this.theme.layout);
      this.changeHeader(this.theme.header);
      this.changeTabsBar(this.theme.tabsBar);
      for (const name of Array.from(document.body.classList)) {
        if (name.startsWith("hoim-theme-")) document.body.classList.remove(name);
      }
      document.body.classList.add(`hoim-theme-${this.theme.name}`);
    },
    handleSaveTheme(closeDrawer = false) {
      const settings = parseThemeSettings(JSON.stringify(this.theme));
      this.theme = { ...this.theme, ...settings };
      try {
        localStorage.setItem("hoim-theme", JSON.stringify(settings));
      } catch {
        /* Appearance still applies for this session. */
      }
      this.applyTheme();
      if (closeDrawer) this.drawerVisible = false;
    },
  },
};
</script>

<style lang="scss" scoped>
.theme-config-container {
  display: grid;
  gap: 28px;
}
.config-section h3 {
  margin: 0 0 14px;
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
  background: #3974d8;
}
.swatch-green {
  background: #16856c;
}
.swatch-glory {
  background: #7561bb;
}
.layout-options {
  display: flex;
}
.layout-options :deep(.el-radio-button) {
  flex: 1;
}
.layout-options :deep(.el-radio-button__inner) {
  width: 100%;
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
