<template>
  <svg
    class="brand-mark"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    aria-hidden="true"
    focusable="false"
  >
    <rect width="48" height="48" rx="14" fill="currentColor" />
    <use :href="glyph" />
  </svg>
</template>

<script setup>
const glyph = "/medical-cross.svg?v=hoim-20261103#hoim-glyph";
</script>

<style scoped>
.brand-mark {
  display: block;
  flex: none;
  width: var(--brand-mark-size, 34px);
  height: var(--brand-mark-size, 34px);
  color: var(--el-color-primary, #3974d8);
  border-radius: 29%;
  box-shadow: 0 4px 10px var(--el-color-primary-light-8);
}
</style>
