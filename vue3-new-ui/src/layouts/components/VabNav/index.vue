<template>
  <div class="nav-container">
    <div class="left-panel">
      <button
        type="button"
        class="nav-icon"
        :aria-label="collapse ? '展开菜单' : '收起菜单'"
        :aria-expanded="!collapse"
        aria-controls="workspace-navigation"
        :title="collapse ? '展开菜单' : '收起菜单'"
        @click="handleCollapse"
      >
        <component :is="collapse ? DArrowRight : DArrowLeft" aria-hidden="true" />
      </button>
      <vab-breadcrumb />
    </div>
    <div class="right-panel">
      <station-switcher />
      <vab-full-screen />
      <vab-theme />
      <button
        type="button"
        class="nav-icon"
        aria-label="刷新页面"
        title="刷新页面"
        @click="refreshRoute"
      >
        <Refresh aria-hidden="true" />
      </button>
      <vab-avatar />
    </div>
  </div>
</template>

<script setup>
import StationSwitcher from "@/apps/shared/StationSwitcher.vue";
import { computed } from "vue";
import { useStore } from "vuex";
import { Refresh, DArrowLeft, DArrowRight } from "@element-plus/icons-vue";

defineOptions({
  name: "VabNav",
});

const store = useStore();

const collapse = computed(() => store.getters["settings/collapse"]);

const handleCollapse = () => {
  store.dispatch("settings/changeCollapse");
};

const refreshRoute = () => {
  window.$eventBus.emit("reload-router-view");
};
</script>

<style lang="scss" scoped>
.nav-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: $base-nav-bar-height;
  padding: 0 $base-padding;
  box-sizing: border-box;
}
.left-panel,
.right-panel {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.left-panel {
  flex: 1;
  overflow: hidden;
  padding: 4px;
  margin-left: -4px;
}
.right-panel {
  flex: none;
  :deep(.avatar-container) {
    margin-left: 8px;
    padding-right: 4px;
  }
}
@media (max-width: 767px) {
  .nav-container {
    gap: 8px;
    padding: 0 8px;
  }
  .right-panel {
    gap: 2px;
    :deep(.avatar-container) {
      margin-left: 2px;
    }
  }
}
@media (max-width: 540px) {
  .right-panel :deep(.avatar-dropdown-icon) {
    display: none;
  }
}
@media (max-width: 380px) {
  .right-panel :deep(.nav-icon) {
    width: 34px;
    flex-basis: 34px;
  }
  .left-panel :deep(.breadcrumb-container) {
    display: none;
  }
}
</style>
