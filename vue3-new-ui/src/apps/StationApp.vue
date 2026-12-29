<template>
  <div v-if="active" class="hoim-wrapper station-site" :class="{ mobile, iam }">
    <header class="site-header">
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
        <a href="/" class="portal">主系统</a>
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
  --page-chrome-height: 68px;
  --page-footer-height: 0px;
  --page-gutter: clamp(16px, 2vw, 36px);
  min-height: 100vh;
  background: var(--ui-canvas, #f4f7fb);
}
.site-header,
.site-brand,
nav,
.identity {
  display: flex;
  align-items: center;
  gap: 12px;
}
.site-header {
  position: sticky;
  top: 0;
  z-index: 90;
  height: var(--page-chrome-height);
  padding: 0 var(--page-gutter);
  background: var(--ui-surface);
  border-bottom: 1px solid var(--ui-border-soft);
  color: var(--ui-text);
}
.site-brand {
  font-size: 18px;
  font-weight: 650;
  color: inherit;
  white-space: nowrap;
}
.section-title {
  padding-left: 16px;
  border-left: 1px solid var(--ui-border);
  font-size: 15px;
}
nav {
  margin-left: auto;
  gap: 18px;
  font-size: 14px;
}
nav a {
  white-space: nowrap;
  color: var(--ui-text-secondary);
}
nav .queue-link,
nav a:hover {
  color: var(--el-color-primary);
}
.identity-tabs {
  align-self: stretch;
  margin-left: 22px;
  gap: 22px;
}
.identity-tabs a {
  display: inline-flex;
  align-items: center;
  height: 100%;
  font-weight: 600;
}
.identity-tabs .router-link-active {
  color: var(--el-color-primary);
  box-shadow: inset 0 -3px currentColor;
}
.identity {
  cursor: pointer;
  background: transparent;
  border: 0;
  padding: 0;
  gap: 8px;
  font: inherit;
  color: var(--ui-text);
}
.identity span {
  display: grid;
  place-items: center;
  color: #fff;
  border-radius: 50%;
  background: #295daa;
  font-weight: 600;
  width: 34px;
  height: 34px;
}
.identity strong {
  max-width: 140px;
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
@media (max-width: 767px) {
  .station-site {
    --page-chrome-height: 58px;
    --page-gutter: 12px;
  }
  .iam {
    --page-chrome-height: 98px;
  }
  .iam .site-header {
    flex-wrap: wrap;
    row-gap: 0;
    padding-top: 8px;
  }
  .iam .identity-tabs {
    order: 1;
    flex-basis: 100%;
    margin: 0;
    height: 42px;
    justify-content: space-around;
    font-size: 14px;
  }
  .site-header,
  nav,
  .site-brand {
    gap: 8px;
  }
  .site-brand {
    font-size: 16px;
  }
  .site-brand .station-mark {
    width: 32px;
    height: 32px;
  }
  .section-title,
  .identity strong,
  .queue-link + .portal {
    display: none;
  }
  nav {
    font-size: 13px;
  }
}
@media (max-width: 390px) {
  .site-brand .station-mark {
    display: none;
  }
}
</style>
