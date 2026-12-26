<template>
  <el-dropdown v-if="stations.length" placement="bottom-end" trigger="click" @command="navigate">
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
          <div class="app-option" :aria-current="item.name === route.name ? 'page' : undefined">
            <station-mark :type="item.meta.station" />
            <span>{{ item.meta.title }}</span>
          </div>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>
<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useStore } from "vuex";
import StationMark from "./StationMark.vue";

const store = useStore();
const route = useRoute();
const router = useRouter();
const stations = computed(() => {
  const access = store.getters["user/authorization"];
  if (!access) return [];
  const root = store.getters["routes/routes"].find((record) => record.path === "/");
  return (root?.children || []).filter(
    (item) => item.meta?.station && !access.denied_route_names.includes(item.name)
  );
});
function navigate(name) {
  if (stations.value.some((item) => item.name === name)) router.push({ name });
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
  color: var(--el-color-primary);
  height: 36px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--ui-radius);
  cursor: pointer;
  font-size: 14px;
}
.stations:is(:hover, :focus-visible) {
  box-shadow: inset 0 0 0 1px var(--el-color-primary);
}
.stations svg {
  width: 19px;
  height: 19px;
}
.app-option {
  min-width: 175px;
  gap: 12px;
  line-height: 1.4;
  padding: 5px 0;
}
.app-option[aria-current] {
  color: var(--el-color-primary);
}
@media (max-width: 767px) {
  .stations {
    padding: 0 8px;
  }
  .stations span {
    display: none;
  }
}
</style>
