<template>
  <main class="auth-page">
    <section class="auth-panel" :aria-label="heading">
      <header class="auth-heading">
        <p>{{ title }}</p>
        <h1>{{ heading }}</h1>
      </header>
      <slot />
      <footer class="auth-footer"><slot name="footer" /></footer>
    </section>
  </main>
</template>

<script setup>
import { title } from "@/config";

defineProps({ heading: { type: String, required: true } });
</script>

<style lang="scss" scoped>
.auth-page {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 32px 20px;
  background: var(--ui-canvas);
}
.auth-panel {
  box-sizing: border-box;
  width: 100%;
  max-width: 440px;
  padding: 32px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-card-radius);
  background: var(--ui-surface);
}
.auth-heading {
  margin-bottom: 28px;
}
.auth-heading p {
  margin: 0 0 12px;
  color: var(--ui-text-secondary);
  font-size: 14px;
  line-height: 1.6;
}
.auth-heading h1 {
  margin: 0;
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
  margin-bottom: 8px;
}
.auth-panel :deep(.auth-form .el-input),
.auth-panel :deep(.auth-form .el-select),
.auth-panel :deep(.auth-form .el-date-editor) {
  width: 100%;
  height: 40px;
  min-width: 0;
}
.auth-panel :deep(.auth-form .el-input__wrapper),
.auth-panel :deep(.auth-form .el-select__wrapper) {
  min-height: 40px;
}
.auth-panel :deep(.auth-submit) {
  width: 100%;
  height: 40px;
}
.auth-panel :deep(.auth-password-toggle) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--ui-radius);
  background: transparent;
  color: var(--ui-text-secondary);
  cursor: pointer;
}
.auth-panel :deep(.auth-password-toggle svg) {
  width: 18px;
  height: 18px;
}
.auth-panel :deep(.auth-password-toggle:hover) {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.auth-panel :deep(.auth-password-toggle:focus-visible) {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 1px;
}
.auth-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 24px;
  color: var(--ui-text-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.auth-footer :deep(a) {
  color: var(--el-color-primary);
}
.auth-footer :deep(a:hover) {
  text-decoration: underline;
}
.auth-footer :deep(a:focus-visible) {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 3px;
}
@media (max-width: 575px) {
  .auth-page {
    padding: 20px 16px;
  }
  .auth-panel {
    padding: 24px;
  }
}
</style>
