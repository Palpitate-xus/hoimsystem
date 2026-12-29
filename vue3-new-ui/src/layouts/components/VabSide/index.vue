<template>
  <nav
    id="workspace-navigation"
    aria-label="业务菜单"
    @keydown="onNavigationKey"
    :class="{ 'is-collapse': collapse }"
    :inert="mobile && collapse ? true : undefined"
    :aria-hidden="mobile && collapse ? 'true' : undefined"
    class="side-container ui-glass"
  >
    <div class="side-brand">
      <vab-logo />
      <button
        v-if="mobile"
        ref="drawerClose"
        class="nav-icon"
        type="button"
        aria-label="关闭菜单"
        @click="closeMobile"
      >
        <Close aria-hidden="true" />
      </button>
    </div>
    <div v-if="!collapse" class="menu-search">
      <el-input
        ref="search"
        v-model="query"
        :prefix-icon="Search"
        aria-keyshortcuts="Control+k Meta+k"
        aria-label="搜索菜单"
        placeholder="搜索菜单"
        clearable
      >
        <template v-if="!mobile && !query" #suffix
          ><kbd aria-hidden="true">{{ shortcut }}</kbd></template
        >
      </el-input>
    </div>
    <el-scrollbar ref="scroll" class="side-scroll">
      <el-menu
        ref="menu"
        :collapse="collapse && !mobile"
        :collapse-transition="false"
        :default-active="activeMenu"
        :default-openeds="defaultOpens"
        :unique-opened="uniqueOpened && !query.trim()"
        mode="vertical"
      >
        <template v-for="route in routes" :key="route.path">
          <vab-side-item :full-path="route.path" :item="route" />
        </template>
      </el-menu>
      <p v-if="query.trim() && !routes.length" class="menu-empty" role="status">未找到菜单</p>
    </el-scrollbar>
  </nav>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import { useRoute } from "vue-router";
import { Close, Search } from "@element-plus/icons-vue";
import { uniqueOpened } from "@/config";
import { activeNavigationPath, filterNavigation, findNavigationTrail } from "@/navigation";

defineOptions({
  name: "VabSide",
});

const store = useStore();
const route = useRoute();
const menu = ref(null);
const query = ref("");
const search = ref(null);
const scroll = ref(null);
const drawerClose = ref(null);
const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";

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

function closeMobile() {
  if (!mobile.value || collapse.value) return;
  store.dispatch("settings/foldSideBar");
  nextTick(() => document.querySelector('[aria-controls="workspace-navigation"]')?.focus());
}

async function focusSearch(event) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.shiftKey ||
    !(event.ctrlKey || event.metaKey) ||
    event.key.toLowerCase() !== "k" ||
    event.target?.closest?.("input, textarea, [contenteditable=true]") ||
    document.querySelector("[aria-modal=true]:not([aria-hidden=true])")?.getClientRects().length
  )
    return;
  event.preventDefault();
  if (collapse.value) await store.dispatch("settings/openSideBar");
  await nextTick();
  search.value?.focus();
  search.value?.select();
}

onMounted(() => window.addEventListener("keydown", focusSearch));
onBeforeUnmount(() => window.removeEventListener("keydown", focusSearch));

function onNavigationKey(event) {
  if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
  if (event.key === "Escape") {
    if (query.value) {
      query.value = "";
      search.value?.focus();
    } else closeMobile();
    return;
  }
  if (!query.value.trim() || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
  const fromInput = event.target === search.value?.input;
  const results = [...menu.value.$el.querySelectorAll("[data-route-name]")].filter(
    (item) => item.getClientRects().length
  );
  const index = results.indexOf(event.target);
  if (!results.length || (!fromInput && index < 0)) return;
  event.preventDefault();
  if (event.key === "Enter") {
    if (!event.repeat) {
      if (index >= 0 || results.length === 1) results[Math.max(0, index)].click();
      else results[0].focus();
    }
    return;
  }
  const next =
    fromInput && event.key === "ArrowUp"
      ? results.length - 1
      : index + (event.key === "ArrowDown" ? 1 : -1);
  if (results[next]) results[next].focus();
  else search.value?.focus();
}

watch(
  collapse,
  (closed) => {
    if (mobile.value && !closed) drawerClose.value?.focus();
  },
  { flush: "post" }
);
watch(query, () => scroll.value?.setScrollTop(0), { flush: "post" });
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
.side-container {
  position: fixed;
  inset: var(--ui-dock-inset) auto var(--ui-dock-inset) var(--ui-dock-inset);
  z-index: $base-z-index;
  display: flex;
  flex-direction: column;
  width: calc(#{$base-left-menu-width} - var(--ui-dock-inset));
  border-radius: 23px;
  overflow: hidden;
  transition: width $base-transition-time;
}

.side-brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  padding-right: 12px;
}

.menu-search {
  margin: 0 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--ui-border);

  :deep(.el-input) {
    --el-input-placeholder-color: var(--ui-text-secondary);
    --el-input-text-color: var(--ui-text);
    --el-input-icon-color: var(--ui-text-secondary);
  }
  :deep(.el-input__wrapper) {
    border-radius: 13px;
    background: var(--ui-heading-bg);
    box-shadow:
      inset 0 1px 3px rgb(27 49 88 / 8%),
      inset 0 0 0 1px rgb(30 60 102 / 5%);
  }
  :deep(.el-input__wrapper.is-focus) {
    background: var(--ui-surface);
    box-shadow: inset 0 0 0 2px var(--el-color-primary);
  }
  kbd {
    padding: 0 5px;
    border: 1px solid var(--ui-border);
    border-radius: 5px;
    background: var(--ui-surface);
    color: var(--ui-text-secondary);
    font: 11px/18px var(--el-font-family);
    white-space: nowrap;
  }
}

.menu-empty {
  margin: 20px 0;
  color: var(--ui-text-secondary);
  font-size: 13px;
  text-align: center;
}

.side-scroll {
  flex: 1;
  min-height: 0;
  overscroll-behavior: contain;
  :deep(.el-scrollbar__wrap) {
    overflow-x: hidden;
    overscroll-behavior: contain;
  }
  :deep(.el-scrollbar__view) {
    padding: 10px 0 16px;
  }
}

.side-container :deep() {
  .el-menu {
    border: none;
    --el-menu-bg-color: transparent;
    --el-menu-text-color: var(--el-text-color-regular);
    --el-menu-hover-bg-color: var(--el-color-primary-light-9);
    --el-menu-active-color: var(--el-color-primary-dark-2);
  }
  .el-menu-item,
  .el-sub-menu__title {
    box-sizing: border-box;
    height: 42px;
    line-height: 42px;
    margin: 3px 10px;
    border-radius: 13px;
    padding-left: 14px;
    &:hover,
    &:focus-visible {
      color: var(--el-color-primary-dark-2);
      background: var(--el-menu-hover-bg-color);
    }
    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: -2px;
    }
  }
  .el-sub-menu.is-opened > .el-sub-menu__title {
    color: var(--ui-text);
    font-weight: 600;
  }
  .el-sub-menu .el-menu--inline {
    background: transparent;
    padding: 1px 0;
    .el-menu-item {
      min-width: 0;
      height: 38px;
      line-height: 38px;
      margin-left: 24px;
      padding-left: 15px;
      padding-right: 12px;
      font-size: 13px;
    }
  }
  .el-menu-item.is-active,
  .el-menu--collapse .is-active > .el-sub-menu__title {
    background: var(--ui-control-sheen), var(--el-color-primary);
    color: #fff;
    &:focus-visible {
      outline-color: #fff;
      outline-offset: -4px;
    }
    box-shadow:
      inset 0 1px 1px rgb(255 255 255 / 28%),
      0 3px 8px var(--el-color-primary-light-8);
    font-weight: 600;
  }
  .vab-fas-icon {
    flex: none;
    width: 20px;
    margin-right: 12px;
    font-size: 19px;
  }
  .el-menu--inline .vab-fas-icon {
    font-size: 17px;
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
}

.side-container.is-collapse {
  width: calc(#{$base-left-menu-width-min} - var(--ui-dock-inset));
  border-radius: 19px;
  .side-brand {
    justify-content: center;
    padding: 0;
  }
  :deep(.el-menu--collapse) {
    width: 100%;
    .el-menu-item,
    .el-sub-menu__title {
      justify-content: center;
      margin-inline: 5px;
      padding: 0;
    }
    .vab-fas-icon {
      margin-right: 0;
    }
    .el-menu-tooltip__trigger {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 !important;
    }
  }
}
@media (max-width: 991px) {
  .side-container:not(.is-collapse) {
    width: min(86vw, 310px);
  }
  .side-container :deep(.el-sub-menu .el-menu--inline .el-menu-item) {
    height: 44px;
    font-size: 14px;
  }
}
</style>
