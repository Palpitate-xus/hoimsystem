<template>
  <el-scrollbar
    :class="{ 'is-collapse': collapse }"
    :inert="mobile && collapse ? true : undefined"
    :aria-hidden="mobile && collapse ? 'true' : undefined"
    class="side-container"
  >
    <vab-logo />
    <div v-if="!collapse" class="menu-search">
      <el-input
        v-model="query"
        aria-label="搜索菜单"
        placeholder="搜索菜单"
        clearable
        @keydown.esc="query = ''"
      />
    </div>
    <el-menu
      ref="menu"
      active-text-color=" hsla(0, 0%, 100%, 0.95)"
      background-color="#202b3c"
      :collapse="collapse && !mobile"
      :collapse-transition="false"
      :default-active="activeMenu"
      :default-openeds="defaultOpens"
      :unique-opened="uniqueOpened && !query.trim()"
      text-color=" hsla(0, 0%, 100%, 0.95)"
      mode="vertical"
    >
      <template v-for="route in routes" :key="route.path">
        <vab-side-item :full-path="route.path" :item="route" />
      </template>
    </el-menu>
    <p v-if="query.trim() && !routes.length" class="menu-empty" role="status">未找到菜单</p>
  </el-scrollbar>
</template>

<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { useStore } from "vuex";
import { useRoute } from "vue-router";
import { uniqueOpened } from "@/config";
import { activeNavigationPath, filterNavigation, findNavigationTrail } from "@/navigation";

defineOptions({
  name: "VabSide",
});

const store = useStore();
const route = useRoute();
const menu = ref(null);
const query = ref("");

const collapse = computed(() => store.getters["settings/collapse"]);
// Mobile uses a drawer. Keep inline submenus when it closes so Element Plus
// cannot turn a hovered group into a popup outside the hidden drawer.
const mobile = computed(() => store.getters["settings/device"] === "mobile");
const navigation = computed(() => store.getters["routes/navigation"]);
const routes = computed(() => filterNavigation(navigation.value, query.value));

const defaultOpens = computed(() => {
  if (query.value.trim())
    return routes.value.filter((item) => item.children?.length).map((item) => item.path);
  const current = findNavigationTrail(navigation.value, route).find(
    (item) => item.children?.length
  );
  const first = routes.value.find((item) => item.children?.length);
  return current ? [current.path] : first ? [first.path] : [];
});

const activeMenu = computed(() => activeNavigationPath(navigation.value, route));

watch(
  [defaultOpens, collapse],
  async ([open, collapsed], previous) => {
    await nextTick();
    if (collapsed) return;
    for (const path of previous?.[0] || []) {
      if (!open.includes(path)) menu.value?.close(path);
    }
    for (const path of open) menu.value?.open(path);
  },
  { immediate: true }
);

watch(
  () => route.fullPath,
  () => {
    query.value = "";
  }
);
</script>

<style lang="scss" scoped>
@mixin active {
  &:hover {
    color: $base-color-white;
    background-color: $base-menu-background-active !important;
  }

  &.is-active {
    color: $base-color-white;
    background-color: $base-menu-background-active !important;
  }
}

.side-container {
  position: fixed;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: $base-z-index;
  width: $base-left-menu-width;
  height: 100vh;
  overflow: hidden;
  background: $base-menu-background;
  box-shadow: 2px 0 6px rgba(0, 21, 41, 0.35);
  transition: width $base-transition-time;

  .menu-search {
    padding: 0 16px 12px;

    :deep(.el-input__wrapper) {
      background: rgba(255, 255, 255, 0.08);
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.15) inset;
    }

    :deep(.el-input__inner) {
      color: #f1f5f9;
    }
    :deep(.el-input__inner::placeholder) {
      color: #aab4c4;
    }
  }

  .menu-empty {
    padding: 12px 20px;
    color: #b9c3d2;
    font-size: 13px;
  }

  &.is-collapse {
    width: $base-left-menu-width-min;
    border-right: 0;

    :deep() {
      .el-menu {
        transition: width $base-transition-time;
      }

      .el-menu--collapse {
        border-right: 0;

        .el-sub-menu__icon-arrow {
          right: 10px;
          margin-top: -3px;
        }

        .el-menu-item,
        .el-sub-menu {
          text-align: center;
        }
      }
    }
  }

  :deep() {
    .el-scrollbar__wrap {
      overflow-x: hidden;
    }

    .el-menu {
      border: 0;
    }

    .el-menu-item,
    .el-sub-menu__title {
      height: 44px;
      line-height: 44px;
    }

    .menu-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .el-sub-menu__title .menu-label {
      padding-right: 20px;
    }

    .el-menu-item {
      @include active;
    }
  }
}
</style>
