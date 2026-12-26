<template>
  <div class="top-container">
    <div class="vab-main">
      <div class="horizontal-bar">
        <vab-logo />

        <el-menu
          active-text-color=" hsla(0, 0%, 100%, 0.95)"
          background-color="#172940"
          :collapse="collapse"
          :collapse-transition="false"
          :default-active="activeMenu"
          :default-openeds="defaultOpens"
          text-color=" hsla(0, 0%, 100%, 0.95)"
          menu-trigger="hover"
          mode="horizontal"
        >
          <template v-for="route in routes">
            <vab-side-item
              v-if="!route.hidden"
              :key="route.path"
              :full-path="route.path"
              :item="route"
            />
          </template>
        </el-menu>

        <div class="right-panel">
          <div class="right-menu">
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
              <Refresh :class="{ 'is-pulsing': pulse }" aria-hidden="true" />
            </button>
          </div>
          <vab-avatar />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import StationSwitcher from "@/apps/shared/StationSwitcher.vue";
import { ref, computed, onBeforeUnmount } from "vue";
import { useStore } from "vuex";
import { useRoute } from "vue-router";

import { Refresh } from "@element-plus/icons-vue";
import { activeNavigationPath } from "@/navigation";

defineOptions({
  name: "VabTop",
});

const store = useStore();
const route = useRoute();

// 响应式数据
const pulse = ref(false);

let timeOutID = null;

// 计算属性
const routes = computed(() => store.getters["routes/navigation"]);

const collapse = computed(() => store.getters["settings/collapse"]);
const defaultOpens = computed(() => []);

const activeMenu = computed(() => activeNavigationPath(routes.value, route));

// 方法
const refreshRoute = () => {
  clearTimeout(timeOutID);
  window.$eventBus.emit("reload-router-view");
  pulse.value = true;
  timeOutID = setTimeout(() => {
    pulse.value = false;
  }, 1000);
};

// 生命周期钩子
onBeforeUnmount(() => {
  clearTimeout(timeOutID);
});
</script>

<style lang="scss" scoped>
.top-container {
  background: #172940;
}

.horizontal-bar {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  height: $base-top-bar-height;
  gap: 24px;
  :deep(.el-menu--horizontal) {
    height: 100%;
    min-width: 0;
    border: none;
    > .el-menu-item,
    > .el-sub-menu > .el-sub-menu__title {
      height: 100%;
      padding-inline: 12px;
      border: none;
    }
    > .is-active {
      box-shadow: inset 0 -3px var(--el-color-primary-light-3);
      background: rgb(255 255 255 / 9%);
      > .el-sub-menu__title {
        border: none;
      }
    }
  }
  :deep(.vab-fas-icon) {
    font-size: 18px;
    margin-right: 7px;
  }
}

.right-panel,
.right-menu {
  display: flex;
  align-items: center;
  gap: 4px;
}

.right-panel :deep() {
  .avatar-container,
  .avatar-dropdown-icon,
  .user-role,
  .nav-icon {
    color: #e5edf7;
  }
  .avatar-container:hover,
  .nav-icon:hover {
    color: #fff;
    background: rgb(255 255 255 / 10%);
  }
  .user-info {
    max-width: 120px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .is-pulsing {
    animation: refresh 600ms ease-out;
  }
  @keyframes refresh {
    to {
      transform: rotate(360deg);
    }
  }
}
</style>
