<template>
  <main class="auth-page">
    <section class="auth-panel" :aria-label="heading">
      <header class="auth-heading">
        <div class="auth-brand">
          <StationMark v-if="site?.station" :type="site.station" favicon />
          <BrandMark v-else />
          <span>{{ site?.title || title }}</span>
          <svg class="pulse" viewBox="0 0 92 40" fill="none" aria-hidden="true">
            <path d="M1 23h21l5-6 7 12 7-25 8 32 6-19 5 6h30" />
          </svg>
        </div>
        <h1>{{ heading }}</h1>
      </header>
      <slot />
      <footer class="auth-footer"><slot name="footer" /></footer>
    </section>
  </main>
</template>

<script setup>
import { inject } from "vue";
import StationMark from "@/apps/shared/StationMark.vue";
import BrandMark from "@/components/BrandMark/index.vue";
import { title } from "@/config";

const site = inject("stationMeta", null);
defineProps({ heading: { type: String, required: true } });
</script>

<style lang="scss" scoped>
.auth-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  box-sizing: border-box;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 28px 16px;
  background:
    radial-gradient(ellipse at 12% 0%, var(--el-color-primary-light-8), transparent 54%),
    radial-gradient(ellipse at 98% 100%, var(--el-color-primary-light-9), transparent 58%),
    var(--ui-canvas);
}
.auth-panel {
  --panel-gutter: clamp(20px, 6vw, 36px);

  width: min(100%, 440px);
  box-sizing: border-box;
  padding: 0 var(--panel-gutter) 24px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-card-radius);
  background: var(--ui-surface);
  box-shadow:
    0 18px 52px rgb(27 58 98 / 8%),
    0 4px 10px rgb(27 58 98 / 3%);
}
.auth-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 74px;
  border-bottom: 1px solid var(--ui-border-soft);
  color: var(--ui-text);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.5;
}
.pulse {
  width: 22%;
  margin-left: auto;
  stroke: var(--el-color-primary-light-5);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.auth-heading h1 {
  margin: 24px 0 20px;
  color: var(--ui-text);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.4;
}
.auth-panel :deep(.auth-form .el-form-item) {
  margin-bottom: 20px;
}
.auth-panel :deep(.auth-form .el-form-item__label) {
  padding: 0;
  margin-bottom: 6px;
  font-weight: 500;
  color: var(--ui-text);
}
.auth-panel :deep(.auth-form :is(.el-input, .el-select, .el-date-editor)) {
  width: 100%;
  height: 40px;
  min-width: 0;
}
.auth-panel :deep(.auth-form :is(.el-input__wrapper, .el-select__wrapper)) {
  min-height: 40px;
}
.auth-panel :deep(.auth-form .el-input__prefix) {
  color: var(--ui-text-secondary);
}
.auth-panel :deep(.auth-form .el-input__wrapper:focus-within .el-input__prefix) {
  color: var(--el-color-primary);
}
.auth-panel :deep(.auth-submit) {
  width: 100%;
  height: 40px;
  margin-top: 4px;
  font-size: 15px;
  font-weight: 600;
}
.auth-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 6px;
  margin-top: 16px;
  color: var(--ui-text-secondary);
  font-size: 14px;
  line-height: 1.5;
}
.auth-footer :deep(a) {
  padding: 6px 0;
  color: var(--el-color-primary-dark-2);
  font-weight: 500;
}
.auth-footer :deep(a:hover) {
  text-decoration: underline;
}
.auth-footer :deep(a:focus-visible),
.auth-panel :deep(.auth-submit:focus-visible) {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 3px;
}
@media (max-width: 575px) {
  .auth-page {
    padding-block: 16px;
  }
  .auth-panel {
    padding-bottom: 16px;
  }
  .auth-brand {
    min-height: 64px;
    font-size: 15px;
  }
  .auth-heading h1 {
    margin: 18px 0 16px;
    font-size: 22px;
  }
}
@media (max-width: 359px) {
  .pulse {
    display: none;
  }
}
</style>
