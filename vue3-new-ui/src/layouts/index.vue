<template>
  <div :class="classObj" class="hoim-wrapper">
    <div
      v-if="'horizontal' === layout"
      :class="{
        fixed: header === 'fixed',
        'no-tabs-bar': !showTabs,
      }"
      class="layout-container-horizontal"
    >
      <div class="workspace-header ui-glass" :class="{ 'fixed-header': header === 'fixed' }">
        <vab-top />
        <vab-tabs v-if="tabsEnabled" v-show="showTabs" />
      </div>
      <div class="vab-main main-padding">
        <vab-app-main />
      </div>
    </div>
    <div
      v-else
      :class="{
        fixed: header === 'fixed',
        'no-tabs-bar': !showTabs,
      }"
      class="layout-container-vertical"
    >
      <div
        v-if="device === 'mobile' && collapse === false"
        class="mask"
        @click="handleFoldSideBar"
      />
      <vab-side />
      <div :class="collapse ? 'is-collapse-main' : ''" class="vab-main">
        <div class="workspace-header ui-glass" :class="{ 'fixed-header': header === 'fixed' }">
          <vab-nav />
          <vab-tabs v-if="tabsEnabled" v-show="showTabs" />
        </div>
        <vab-app-main />
      </div>
    </div>
    <ai-floating-assistant :host="aiAssistant" />
    <el-backtop :bottom="96" />
  </div>
</template>

<script setup>
import { ref, computed, onBeforeMount, onBeforeUnmount } from "vue";
import { useStore } from "vuex";
import AiFloatingAssistant from "@/components/AIFloatingAssistant/index.vue";
import { provideAiAssistant } from "@/composables/useAiAssistant";

const store = useStore();
const aiAssistant = provideAiAssistant();

const controller = ref(new window.AbortController());
let wasMobile;
let desktopCollapse;

const layout = computed(() => store.getters["settings/layout"]);
const tabsEnabled = computed(() => [true, "true"].includes(store.getters["settings/tabsBar"]));
// Keep tracking open routes, but give the space back when Home is the only tab.
const showTabs = computed(
  () => tabsEnabled.value && store.getters["tabsBar/visitedRoutes"].length > 1
);
const collapse = computed(() => store.getters["settings/collapse"]);
const header = computed(() => store.getters["settings/header"]);
const device = computed(() => store.getters["settings/device"]);

const classObj = computed(() => {
  return {
    mobile: device.value === "mobile",
  };
});

const handleFoldSideBar = () => {
  store.dispatch("settings/foldSideBar");
};

const handleIsMobile = () => {
  return window.innerWidth < 992;
};

const handleResize = () => {
  const isMobile = handleIsMobile();
  if (isMobile && wasMobile !== true) {
    desktopCollapse = collapse.value;
    store.dispatch("settings/changeLayout", "vertical");
    store.dispatch("settings/foldSideBar");
  } else if (!isMobile && wasMobile === true) {
    store.dispatch("settings/changeLayout", store.getters["settings/preferredLayout"]);
    store.dispatch(desktopCollapse ? "settings/foldSideBar" : "settings/openSideBar");
  }

  store.dispatch("settings/toggleDevice", isMobile ? "mobile" : "desktop");
  wasMobile = isMobile;
};

onBeforeMount(() => {
  window.addEventListener("resize", handleResize, { signal: controller.value.signal });
});

onBeforeUnmount(() => controller.value.abort());
handleResize();
</script>

<style lang="scss" scoped>
.hoim-wrapper {
  --page-gutter: 20px;
  --nav-tabs-height: 44px;
  --rail-width: 0px;
  --bar-height: #{$base-nav-bar-height};
  position: relative;
  min-height: 100%;

  .layout-container-horizontal {
    --bar-height: #{$base-top-bar-height};
    > .vab-main {
      width: calc(100% - 2 * var(--page-gutter));
      margin: auto;
    }
  }

  .layout-container-vertical {
    --rail-width: #{$base-left-menu-width};
    .is-collapse-main {
      --rail-width: #{$base-left-menu-width-min};
    }
    .vab-main {
      margin-left: var(--rail-width);
      transition: margin-left $base-transition-time;
    }
    :deep(.app-main-container) {
      width: calc(100% - var(--page-gutter) * 2);
    }
  }

  .layout-container-horizontal,
  .layout-container-vertical {
    --tabs-height: var(--nav-tabs-height);
    --page-chrome-height: calc(var(--bar-height) + var(--tabs-height) + var(--ui-dock-inset));
    position: relative;
    display: flow-root;
    padding-top: var(--ui-dock-inset);
    &.no-tabs-bar {
      --tabs-height: 0px;
    }
    &.fixed {
      padding-top: var(--page-chrome-height);
    }
    :deep(.app-main-container) {
      margin: var(--page-gutter) auto;
      background: transparent;
    }
  }

  .workspace-header {
    position: relative;
    z-index: $base-z-index - 2;
    margin: 0 var(--page-gutter);
    border-radius: 21px;

    &.fixed-header {
      position: fixed;
      inset: var(--ui-dock-inset) 0 auto var(--rail-width);
      transition: left $base-transition-time;
    }
  }

  .mask {
    position: fixed;
    inset: 0;
    z-index: $base-z-index - 1;
    background: rgb(12 28 50 / 38%);
  }

  &.mobile {
    .layout-container-vertical .vab-main {
      --rail-width: 0px;
    }
    :deep(.side-container.is-collapse) {
      width: 0;
      visibility: hidden;
    }
    :deep(.el-pager),
    :deep(.el-pagination__jump) {
      display: none;
    }
  }

  @media (max-width: 767px) {
    --page-gutter: 12px;
    .workspace-header {
      border-radius: 18px;
    }
  }
}
</style>
