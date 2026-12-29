<template>
  <div v-if="active" class="hoim-wrapper station-site" :class="{ mobile, iam }">
    <header class="site-header ui-glass">
      <router-link to="/" class="site-brand">
        <brand-mark v-if="iam" />
        <station-mark v-else :type="currentSite" favicon />
        <span>{{ station.title }}</span>
      </router-link>
      <nav v-if="iam" aria-label="用户与权限" class="identity-tabs">
        <router-link v-for="page in pages" :key="page.name" :to="page.path">
          {{ page.meta.title }}
        </router-link>
      </nav>
      <span v-else-if="!route.meta.station" class="section-title">{{ route.meta.title }}</span>
      <nav aria-label="站点导航">
        <router-link v-if="!iam && !route.meta.station" to="/" class="queue-link"
          >返回工作单</router-link
        >
        <a href="/" class="portal"><vab-icon icon="HoimHome" />主系统</a>
        <station-switcher />
        <el-dropdown trigger="click" @command="accountAction">
          <button class="identity" type="button" :aria-label="username + '，账号菜单'">
            <span>{{ username.slice(0, 1).toUpperCase() }}</span>
            <strong>{{ username }}</strong>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-if="!iam && pages.length" command="identity"
                >用户与权限</el-dropdown-item
              >
              <el-dropdown-item command="logout">退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </nav>
    </header>
    <main class="app-main-container">
      <router-view class="app-main-height" />
    </main>
    <ai-floating-assistant v-if="!iam" :host="assistant" />
  </div>
  <router-view v-else />
</template>
<script setup>
import { computed, onBeforeUnmount, provide, ref } from "vue";
import { useStore } from "vuex";
import { useRoute } from "vue-router";
import { asyncRoutes } from "@/router";
import { provideAiAssistant } from "@/composables/useAiAssistant";
import AiFloatingAssistant from "@/components/AIFloatingAssistant/index.vue";
import BrandMark from "@/components/BrandMark/index.vue";
import { identityPages, identityTitle } from "./identity";
import StationMark from "./shared/StationMark.vue";
import StationSwitcher from "./shared/StationSwitcher.vue";
import { currentSite } from "./siteRoutes";

const iam = currentSite === "iam";
const station = iam
  ? { title: identityTitle }
  : asyncRoutes
      .find((item) => item.path === "/")
      .children.find((item) => item.meta?.station === currentSite).meta;
provide("stationMeta", station);
const route = useRoute();
const store = useStore();
const pages = computed(() => identityPages(store));
const assistant = iam ? null : provideAiAssistant();
const active = computed(
  () => route.meta.identity || route.meta.station || route.meta.stationParent
);
const username = computed(() => store.getters["user/username"] || "");
const screen = window.matchMedia("(max-width: 767px)");
const mobile = ref(screen.matches);
function resize() {
  mobile.value = screen.matches;
  store.dispatch("settings/toggleDevice", mobile.value ? "mobile" : "desktop");
}
resize();
screen.addEventListener("change", resize);
onBeforeUnmount(() => screen.removeEventListener("change", resize));
function accountAction(command) {
  if (command === "identity") {
    window.open("/iam/", "_blank", "noopener,noreferrer");
    return;
  }
  store.dispatch("user/logout");
}
</script>

<style scoped>
.station-site {
  --header-height: 60px;
  --page-chrome-height: calc(var(--header-height) + var(--ui-dock-inset));
  --page-footer-height: 0px;
  --page-gutter: clamp(16px, 1.5vw, 24px);
  box-sizing: border-box;
  min-height: 100dvh;
  padding-top: var(--ui-dock-inset);
  background: var(--ui-canvas-bg, var(--ui-canvas));
}
.site-header,
.site-brand,
nav,
nav a,
.identity {
  display: flex;
  align-items: center;
  gap: 10px;
}
.site-header {
  position: sticky;
  top: var(--ui-dock-inset);
  z-index: 90;
  box-sizing: border-box;
  height: var(--header-height);
  margin-inline: var(--page-gutter);
  padding: 0 16px;
  border-radius: calc(var(--ui-card-radius) + 4px);
  color: var(--ui-text);
}
.site-header :is(a, button):focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.site-brand {
  flex: none;
  font-size: 18px;
  font-weight: 650;
  color: inherit;
  border-radius: var(--ui-radius);
}
.section-title {
  margin-left: 6px;
  padding-left: 16px;
  border-left: 1px solid var(--ui-border);
  color: var(--ui-text-secondary);
  font-size: 15px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
nav {
  flex: none;
  margin-left: auto;
  gap: 14px;
  font-size: 14px;
}
nav a {
  gap: 6px;
  min-height: 36px;
  padding-inline: 6px;
  color: var(--ui-text-secondary);
  border-radius: var(--ui-radius);
  white-space: nowrap;
}
.portal .el-icon {
  font-size: 17px;
}
nav .queue-link,
nav a:hover {
  color: var(--el-color-primary);
}
.identity-tabs {
  margin-left: 16px;
  padding: 3px;
  gap: 2px;
  background: var(--ui-heading-bg);
  border-radius: calc(var(--ui-radius) + 3px);
  box-shadow: inset 0 1px 2px rgb(18 47 84 / 7%);
}
.identity-tabs a {
  min-height: 32px;
  padding-inline: 16px;
  justify-content: center;
  font-weight: 550;
}
.identity-tabs .router-link-active {
  color: var(--el-color-primary-dark-2);
  background: var(--ui-surface);
  box-shadow: 0 1px 4px rgb(18 47 84 / 14%);
  font-weight: 650;
}
.identity {
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius);
  min-height: 36px;
  padding: 0;
  gap: 8px;
  font: inherit;
  color: var(--ui-text);
}
.identity:hover {
  color: var(--el-color-primary);
}
.identity span {
  display: grid;
  place-items: center;
  color: #fff;
  border-radius: 50%;
  background: linear-gradient(150deg, var(--el-color-primary), var(--el-color-primary-dark-2));
  font-weight: 600;
  width: 34px;
  height: 34px;
}
.identity strong {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.app-main-container {
  padding: var(--page-gutter);
  --page-min-height: calc(100dvh - var(--page-chrome-height) - 2 * var(--page-gutter));
}
.app-main-height {
  min-height: var(--page-min-height);
}
@media (max-width: 899px) {
  .identity strong {
    display: none;
  }
}
@media (max-width: 767px) {
  .station-site {
    --header-height: 54px;
    --page-gutter: 12px;
    --brand-mark-size: 30px;
  }
  .site-header,
  nav,
  .site-brand {
    gap: 6px;
  }
  .site-header {
    padding-inline: 10px;
  }
  .site-brand {
    font-size: 16px;
  }
  .site-brand .station-mark {
    width: 30px;
    height: 30px;
  }
  .section-title,
  .portal .el-icon,
  .queue-link + .portal {
    display: none;
  }
  nav {
    font-size: 13px;
  }
  nav a {
    padding-inline: 4px;
  }
  .identity {
    min-width: 38px;
    min-height: 38px;
    justify-content: center;
  }
  .iam {
    --header-height: 102px;
  }
  .iam .site-header {
    flex-wrap: wrap;
    row-gap: 4px;
    padding-block: 6px;
  }
  .iam .identity-tabs {
    order: 1;
    flex: 1 0 100%;
    box-sizing: border-box;
    margin: 0;
    font-size: 14px;
  }
  .identity-tabs a {
    flex: 1;
    min-height: 36px;
  }
}
@media (max-width: 359px) {
  .site-brand .station-mark {
    display: none;
  }
  .site-brand {
    font-size: 15px;
  }
}
</style>
