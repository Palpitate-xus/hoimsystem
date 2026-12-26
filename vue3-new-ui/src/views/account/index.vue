<template>
  <div class="app-container account-page">
    <el-card shadow="never">
      <section class="account-overview" aria-label="账号信息">
        <header class="account-identity">
          <span class="account-initial" aria-hidden="true">{{ userInitial(username) }}</span>
          <div>
            <h1>{{ username }}</h1>
            <p>{{ role }}</p>
          </div>
        </header>
        <div class="favorite-row">
          <div>
            <h2><Star aria-hidden="true" />常用 AI 任务</h2>
            <p aria-live="polite">{{
              favorites.length ? `本机已收藏 ${favorites.length} 项` : "本机暂无收藏"
            }}</p>
          </div>
          <el-button v-if="favorites.length" @click="clearFavorites">清空本机任务收藏</el-button>
        </div>
      </section>
    </el-card>
  </div>
</template>

<script setup>
import { computed, ref, watch, onActivated, onMounted, onBeforeUnmount } from "vue";
import { useStore } from "vuex";
import { ElMessage, ElMessageBox } from "element-plus";
import { Star } from "@element-plus/icons-vue";
import { useAiAssistant } from "@/composables/useAiAssistant";
import { roleLabel, userInitial } from "@/utils/userPresentation";
import { favoriteStorageKey, readFavorites, writeFavorites } from "@/utils/aiFavorites.cjs";

defineOptions({ name: "Account" });
const store = useStore();
const assistant = useAiAssistant();
const username = computed(() => store.getters["user/username"]);
const permissions = computed(() => store.getters["user/permissions"]);
const role = computed(() => roleLabel(permissions.value));
const key = computed(() => favoriteStorageKey(username.value, permissions.value));
const favorites = ref([]);
function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
function refreshFavorites() {
  favorites.value = readFavorites(storage(), key.value);
}
function onStorage(event) {
  if (event.key === key.value || event.key === null) refreshFavorites();
}
watch([key, () => assistant?.state.value], refreshFavorites, { immediate: true });
onActivated(refreshFavorites);
onMounted(() => window.addEventListener("storage", onStorage));
onBeforeUnmount(() => window.removeEventListener("storage", onStorage));

async function clearFavorites() {
  const current = key.value;
  const before = favorites.value;
  if (!current || !before.length) return;
  try {
    await ElMessageBox.confirm(`清空此账号在本机收藏的 ${before.length} 项 AI 任务？`, "清空收藏", {
      confirmButtonText: "清空",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  if (current !== key.value) return;
  refreshFavorites();
  if (JSON.stringify(favorites.value) !== JSON.stringify(before))
    return ElMessage.warning("收藏已变化，请重新确认。");
  if (!writeFavorites(storage(), current, []))
    return ElMessage.warning("浏览器未允许保存设置，请检查存储权限。");
  // Other tabs receive this event automatically. Refresh the assistant in this tab too.
  window.dispatchEvent(new StorageEvent("storage", { key: current, newValue: "[]" }));
  ElMessage.success("已清空本机任务收藏");
}
</script>

<style scoped>
.account-overview {
  width: min(100%, 760px);
  margin: 0 auto;
}
.account-identity,
.favorite-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 24px;
}
.account-identity {
  background: linear-gradient(110deg, var(--el-color-primary-light-9), var(--ui-canvas));
  border-radius: var(--ui-card-radius);
}
.account-initial {
  display: grid;
  flex: none;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--el-color-primary);
  color: white;
  font-weight: 600;
  font-size: 22px;
}
h1,
h2 {
  margin: 0;
  font-weight: 600;
  font-size: 20px;
  line-height: 1.45;
  color: var(--ui-text);
  overflow-wrap: anywhere;
}
p {
  margin: 4px 0 0;
  line-height: 1.6;
  color: var(--ui-text-secondary);
}
.favorite-row {
  justify-content: space-between;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--ui-border-soft);
}
h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
}
h2 svg {
  width: 18px;
  height: 18px;
  color: var(--el-color-primary);
}
@media (max-width: 575px) {
  .account-identity,
  .favorite-row {
    padding: 16px;
    gap: 12px;
  }
  .account-initial {
    width: 44px;
    height: 44px;
  }
}
</style>
