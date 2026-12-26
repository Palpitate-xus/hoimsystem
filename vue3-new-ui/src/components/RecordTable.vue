<template>
  <div ref="list" class="record-list" :class="{ 'is-empty': !data?.length }">
    <div v-if="data?.length" class="record-view" role="group" aria-label="显示方式">
      <button type="button" :aria-pressed="cards" @click="cards = true">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="3" y="3" width="14" height="5" rx="1.5" />
          <rect x="3" y="12" width="14" height="5" rx="1.5" />
        </svg>
        卡片
      </button>
      <button type="button" :aria-pressed="!cards" @click="cards = false">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="2.5" y="3" width="15" height="14" rx="2" />
          <path d="M3 8h14M8 8v9" />
        </svg>
        表格
      </button>
    </div>
    <el-table
      v-bind="$attrs"
      :data="data"
      :class="{ 'record-cards': cards }"
      :cell-style="fieldStyle"
      :cell-class-name="fieldClass"
    >
      <slot />
    </el-table>
  </div>
</template>

<script setup>
import { ref, watch } from "vue";

defineOptions({ inheritAttrs: false });
const props = defineProps({
  data: { type: Array, default: () => [] },
  currentPage: Number,
});

const cards = ref(true);
const list = ref(null);

watch(
  () => props.currentPage,
  () => {
    const container = list.value;
    if (
      container?.getBoundingClientRect().top < 0 &&
      window.matchMedia("(max-width: 767px)").matches
    ) {
      container.scrollIntoView({ block: "start" });
    }
  },
  { flush: "post" }
);

// Render each field once: both layouts retain column formatters, permissions and actions.
// Only flat tables with named columns use this component.
function fieldStyle({ column }) {
  return { "--record-label": JSON.stringify(column.label || "") };
}

function fieldClass({ column }) {
  return column.label === "操作" ? "record-actions" : "";
}
</script>

<style scoped lang="scss">
.record-list {
  min-width: 0;
  scroll-margin-top: calc(var(--page-chrome-height, 104px) + 12px);
}
.record-view {
  display: none;
}

@media (max-width: 767px) {
  .record-list.is-empty {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
  }

  .record-view {
    display: flex;
    margin: 0 0 12px auto;
    padding: 3px;
    width: fit-content;
    border-radius: 10px;
    background: var(--ui-heading-bg);
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 0 12px;
      min-height: 34px;
      font: inherit;
      font-size: 13px;
      border: 0;
      border-radius: 8px;
      color: var(--ui-text-secondary);
      background: transparent;
      cursor: pointer;
      &[aria-pressed="true"] {
        font-weight: 600;
        color: var(--el-color-primary);
        background: var(--ui-surface);
        box-shadow: 0 1px 4px rgb(37 56 87 / 12%);
      }
    }
    svg {
      width: 16px;
      height: 16px;
      stroke: currentColor;
      stroke-width: 1.6;
      fill: none;
    }
  }

  .record-cards {
    :deep(.el-table__header-wrapper),
    :deep(.el-table__body > colgroup),
    :deep(.el-table__inner-wrapper::before),
    :deep(.el-table__border-left-patch),
    :deep(.el-scrollbar__bar.is-horizontal),
    &::before,
    &::after {
      display: none;
    }
    :deep(.el-table__body-wrapper > .el-scrollbar > .el-scrollbar__wrap > .el-scrollbar__view),
    :deep(.el-table__body),
    :deep(.el-table__body > tbody) {
      display: block;
      width: 100% !important;
    }
    :deep(.el-table__empty-block) {
      width: 100% !important;
    }
    :deep(.el-table__row) {
      display: block;
      padding: 8px 14px;
      border: 1px solid var(--ui-border);
      border-radius: var(--ui-card-radius);
      background: var(--ui-surface);
      & + .el-table__row {
        margin-top: 12px;
      }
    }
    :deep(.el-table__row td.el-table__cell) {
      display: grid;
      grid-template-columns: minmax(68px, 28%) minmax(0, 1fr);
      align-items: baseline;
      gap: 10px;
      padding: 5px 0 !important;
      border: 0;
      background: transparent !important;
      &::before {
        content: var(--record-label);
        color: var(--ui-text-secondary);
        font-size: 13px;
        line-height: 22px;
      }
      > .cell {
        padding: 0;
        width: auto !important;
        text-align: left;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      &:first-child > .cell {
        font-weight: 600;
      }
      &.record-actions {
        display: block;
        margin-top: 6px;
        padding: 10px 0 2px !important;
        border-top: 1px solid var(--ui-border-soft);
        &::before {
          display: none;
        }
        > .cell {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .el-button {
          min-height: 34px;
          margin: 0;
        }
      }
    }
  }
}
</style>
