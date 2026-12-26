<template>
  <main class="status-page" aria-labelledby="status-title">
    <section class="status-panel">
      <div class="status-code">
        <Lock v-if="code === '401'" aria-hidden="true" />
        <Search v-else aria-hidden="true" />
        {{ code }}
      </div>
      <h1 id="status-title">{{ title }}</h1>
      <p>{{ description }}</p>
      <div class="status-actions">
        <el-button v-if="hasPrevious" @click="router.back()">返回上一页</el-button>
        <a v-if="currentSite" class="home-link" href="/">返回主系统</a>
        <router-link v-else class="home-link" to="/">返回首页</router-link>
      </div>
    </section>
  </main>
</template>

<script setup>
import { currentSite } from "@/apps/siteRoutes";
import { useRouter } from "vue-router";
import { Lock, Search } from "@element-plus/icons-vue";

defineProps({
  code: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String, required: true },
});
const router = useRouter();
const hasPrevious = Boolean(window.history.state?.back);
</script>

<style scoped>
.status-page {
  display: grid;
  place-items: center;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 16px;
  box-sizing: border-box;
  background: var(--ui-canvas);
}
.status-panel {
  box-sizing: border-box;
  width: min(100%, 460px);
  padding: clamp(24px, 6vw, 40px);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-card-radius);
  text-align: center;
  background: var(--ui-surface);
  box-shadow: 0 16px 48px rgb(27 58 98 / 7%);
}
.status-code {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: var(--ui-radius);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary-dark-2);
  font-size: 18px;
  font-weight: 600;
}
.status-code svg {
  width: 20px;
  height: 20px;
}
h1 {
  margin: 20px 0 8px;
  font-size: clamp(20px, 5vw, 24px);
  color: var(--ui-text);
}
p {
  margin: 0 0 28px;
  line-height: 1.75;
  color: var(--ui-text-secondary);
}
.status-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
.home-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--ui-control-height);
  padding: 0 18px;
  border-radius: var(--ui-radius);
  background: var(--el-color-primary);
  color: #fff;
  font-weight: 500;
}
.home-link:hover {
  background: var(--el-color-primary-dark-2);
}
.home-link:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 3px;
}
</style>
