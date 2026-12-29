<template>
  <main class="auth-page">
    <svg
      class="auth-glow"
      viewBox="0 0 1440 900"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="cool-light" x2="0.8" y2="0.84">
          <stop stop-color="white" stop-opacity=".88" />
          <stop offset=".45" stop-color="currentColor" stop-opacity=".1" />
          <stop offset=".86" stop-color="#5ba9fb" stop-opacity=".26" />
          <stop offset="1" stop-color="white" stop-opacity=".76" />
        </linearGradient>
        <linearGradient id="glass-edge" x2="1" y2=".35">
          <stop stop-color="#fff" stop-opacity=".08" />
          <stop offset=".48" stop-color="#fff" stop-opacity=".9" />
          <stop offset="1" stop-color="#fff" stop-opacity=".35" />
        </linearGradient>
      </defs>
      <g fill="url(#cool-light)" stroke="url(#glass-edge)" stroke-width="1.6">
        <path d="M-120 575C420 478 738 748 1120 198Q1284 -23 1580 25V1020H-120Z" />
        <path d="M-60 642C530 345 903 845 1220 410Q1340 258 1530 262V1020H-60Z" />
        <path d="M-120 347C360 258 410 926 990 685Q1330 547 1580 730V1100H-120Z" />
      </g>
    </svg>
    <section class="auth-panel ui-glass" :aria-label="heading">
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
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  box-sizing: border-box;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 28px 16px;
  background: var(--ui-canvas-bg);
}
.auth-glow {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
  pointer-events: none;
  color: var(--el-color-primary);
  opacity: var(--ui-glow-opacity, 0);
}
.auth-panel {
  --panel-gutter: clamp(20px, 6vw, 36px);

  width: min(100%, 440px);
  box-sizing: border-box;
  padding: 0 var(--panel-gutter) 24px;
  border-radius: 28px;
  box-shadow:
    var(--ui-glass-shadow),
    0 22px 66px -15px rgb(31 62 117 / 14%);
}
.auth-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 86px;
  --brand-mark-size: 40px;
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
  margin: 22px 0 20px;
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
  background: var(--ui-surface);
  border-radius: 12px;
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
  border-radius: 14px;
  box-shadow: 0 3px 7px var(--el-color-primary-light-8);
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
