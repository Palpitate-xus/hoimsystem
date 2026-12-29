<template>
  <el-dropdown
    ref="dropdown"
    v-if="stations.length"
    placement="bottom-end"
    trigger="click"
    @command="navigate"
  >
    <button type="button" class="stations" aria-label="切换工作站" title="切换工作站">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
      >
        <rect x="3" y="3" width="7" height="7" rx="2" />
        <rect x="3" y="14" width="7" height="7" rx="2" />
        <rect x="14" y="14" width="7" height="7" rx="2" />
        <path stroke-linecap="round" d="M14 6.5h7M17.5 3v7" />
      </svg>
      <span>工作站</span>
    </button>
    <template #dropdown>
      <el-dropdown-menu aria-label="工作站">
        <el-dropdown-item v-for="item in stations" :key="item.name" :command="item.name">
          <a
            class="app-option"
            :href="siteUrl(item.meta.station)"
            target="_blank"
            rel="noopener noreferrer"
            @click.stop="dropdown.handleClose()"
            :aria-label="item.meta.title + '，在新标签页打开'"
          >
            <station-mark :type="item.meta.station" />
            <span>{{ item.meta.title }}</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path
                d="M8 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4M11 3h6v6M17 3l-9 9"
              />
            </svg>
          </a>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>
<script setup>
import { computed, ref } from "vue";
import { siteUrl } from "../sites.cjs";
import { currentSite } from "../siteRoutes";
import { useStore } from "vuex";
import StationMark from "./StationMark.vue";

const dropdown = ref(null);
const store = useStore();

const stations = computed(() => {
  const access = store.getters["user/authorization"];
  if (!access) return [];
  const root = store.getters["routes/routes"].find((record) => record.path === "/");
  return (root?.children || []).filter(
    (item) =>
      item.meta?.station &&
      item.meta.station !== currentSite &&
      !access.denied_route_names.includes(item.name)
  );
});
function navigate(name) {
  const station = stations.value.find((item) => item.name === name);
  const url = siteUrl(station?.meta.station);
  if (url) window.open(url, "_blank", "noopener,noreferrer");
}
</script>
<style scoped>
.stations,
.app-option {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}
.stations {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary-dark-2);
  height: 36px;
  box-shadow: inset 0 0 0 1px var(--el-color-primary-light-8);
  padding: 0 12px;
  border: 0;
  border-radius: var(--ui-radius);
  cursor: pointer;
  font-size: 14px;
}
.stations:is(:hover, [aria-expanded="true"]) {
  background: var(--el-color-primary-light-8);
}
.stations:focus-visible,
.app-option:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.stations svg {
  width: 19px;
  height: 19px;
}
.app-option {
  color: inherit;
  min-width: 190px;
  gap: 12px;
  line-height: 1.4;
  padding: 6px 0;
  border-radius: var(--ui-radius);
}
.app-option > svg {
  width: 15px;
  height: 15px;
  margin-left: auto;
  color: var(--ui-text-secondary);
}
@media (max-width: 767px) {
  .stations {
    padding: 0;
    width: 38px;
    height: 38px;
    justify-content: center;
  }
  .stations span {
    display: none;
  }
}
</style>
