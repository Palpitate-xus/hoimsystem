<template>
  <div :class="classObj" class="hoim-wrapper">
    <div
      v-if="'horizontal' === layout"
      :class="{
        fixed: header === 'fixed',
        'no-tabs-bar': tabsBar === 'false' || tabsBar === false,
      }"
      class="layout-container-horizontal"
    >
      <div :class="header === 'fixed' ? 'fixed-header' : ''">
        <vab-top />
        <div v-if="tabsBar === 'true' || tabsBar === true" :class="{ 'tag-view-show': tabsBar }">
          <el-scrollbar>
            <vab-tabs />
          </el-scrollbar>
        </div>
      </div>
      <div class="vab-main main-padding">
        <vab-app-main />
      </div>
    </div>
    <div
      v-else
      :class="{
        fixed: header === 'fixed',
        'no-tabs-bar': tabsBar === 'false' || tabsBar === false,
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
        <div :class="header === 'fixed' ? 'fixed-header' : ''">
          <vab-nav />
          <vab-tabs v-if="tabsBar === 'true' || tabsBar === true" />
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
import { tokenName } from "@/config";
import AiFloatingAssistant from "@/components/AIFloatingAssistant/index.vue";
import { provideAiAssistant } from "@/composables/useAiAssistant";

const store = useStore();
const aiAssistant = provideAiAssistant();

const oldLayout = ref("");
const controller = ref(new window.AbortController());
let wasMobile;
let desktopCollapse;

const layout = computed(() => store.getters["settings/layout"]);
const tabsBar = computed(() => store.getters["settings/tabsBar"]);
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
    oldLayout.value = layout.value;
    desktopCollapse = collapse.value;
    store.dispatch("settings/changeLayout", "vertical");
    store.dispatch("settings/foldSideBar");
  } else if (!isMobile && wasMobile === true) {
    store.dispatch("settings/changeLayout", oldLayout.value);
    store.dispatch(desktopCollapse ? "settings/foldSideBar" : "settings/openSideBar");
  }

  store.dispatch("settings/toggleDevice", isMobile ? "mobile" : "desktop");
  wasMobile = isMobile;
};

onBeforeMount(() => {
  window.addEventListener("resize", handleResize, { signal: controller.value.signal });
  window.addEventListener(
    "storage",
    (event) => {
      if (event.key === tokenName || event.key === null) window.location.reload();
    },
    { signal: controller.value.signal }
  );
});

onBeforeUnmount(() => controller.value.abort());
handleResize();
</script>

<style lang="scss" scoped>
@mixin fix-header {
  position: fixed;
  top: 0;
  right: 0;
  left: 0;
  z-index: $base-z-index - 2;
  width: 100%;
  overflow: hidden;
}

.hoim-wrapper {
  --nav-tabs-height: 44px;
  --page-chrome-height: calc(#{$base-nav-bar-height} + var(--nav-tabs-height));
  --page-gutter: 20px;
  position: relative;
  width: 100%;
  height: 100%;

  .layout-container-horizontal {
    --page-chrome-height: calc(#{$base-top-bar-height} + var(--nav-tabs-height));
    position: relative;

    &.no-tabs-bar {
      --page-chrome-height: #{$base-top-bar-height};
    }

    &.fixed {
      padding-top: var(--page-chrome-height);
    }

    :deep() {
      .vab-main {
        width: calc(100% - 2 * var(--page-gutter));
        margin: auto;
      }

      .fixed-header {
        @include fix-header;
      }

      .tag-view-show {
        background: $base-color-white;
        box-shadow: none;
      }

      .nav-container {
        .fold-unfold {
          display: none;
        }
      }

      .main-padding {
        .app-main-container {
          margin-top: var(--page-gutter);
          margin-bottom: var(--page-gutter);
          background: transparent;
        }
      }
    }
  }

  .layout-container-vertical {
    position: relative;

    &.no-tabs-bar {
      --page-chrome-height: #{$base-nav-bar-height};
    }

    .mask {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: $base-z-index - 1;
      width: 100%;
      height: 100vh;
      overflow: hidden;
      background: rgb(12 28 50 / 42%);
    }

    &.fixed {
      padding-top: var(--page-chrome-height);
    }

    .vab-main {
      position: relative;
      min-height: 100%;
      margin-left: $base-left-menu-width;
      background: var(--ui-canvas);
      transition: margin-left $base-transition-time;

      :deep() {
        .fixed-header {
          @include fix-header;

          left: $base-left-menu-width;
          width: $base-right-content-width;
          box-shadow: none;
          transition:
            left $base-transition-time,
            width $base-transition-time;
        }

        .nav-container {
          position: relative;
          box-sizing: border-box;
        }

        .tabs-container {
          box-sizing: border-box;
        }

        .app-main-container {
          width: calc(100% - var(--page-gutter) * 2);
          margin: var(--page-gutter) auto;
          background: transparent;
        }
      }

      &.is-collapse-main {
        margin-left: $base-left-menu-width-min;

        :deep() {
          .fixed-header {
            left: $base-left-menu-width-min;
            width: calc(100% - 65px);
          }
        }
      }
    }
  }

  /* 手机端开始 */
  &.mobile {
    :deep() {
      .el-pager,
      .el-pagination__jump {
        display: none;
      }

      .layout-container-vertical {
        .side-container.is-collapse {
          width: 0;
        }

        .vab-main {
          width: 100%;
          margin-left: 0;
        }
      }

      .vab-main {
        .fixed-header {
          left: 0 !important;
          width: 100% !important;
        }
      }
    }
  }

  /* 手机端结束 */
  @media (max-width: 767px) {
    --page-gutter: 12px;
  }
}
</style>
