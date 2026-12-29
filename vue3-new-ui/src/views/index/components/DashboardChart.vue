<template>
  <div ref="host" class="dashboard-chart" role="img" :aria-label="label" />
</template>

<script setup>
import { ref, watch, nextTick, onMounted, onBeforeUnmount, onActivated, onDeactivated } from "vue";

const props = defineProps({
  option: { type: Object, required: true },
  label: { type: String, required: true },
});
const host = ref(null);
let chart,
  observer,
  active = true,
  version = 0;
async function render() {
  const current = ++version;
  await nextTick();
  if (!active || !host.value) return;
  const { init } = await import("@/utils/echarts");
  if (current !== version || !active || !host.value) return;
  if (!chart) chart = init(host.value, null, { renderer: "canvas" });
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  chart.setOption(
    {
      ...props.option,
      animation: !reduceMotion,
      animationDuration: 200,
      animationDurationUpdate: 180,
    },
    { notMerge: true }
  );
  chart.resize();
}
function dispose() {
  version++;
  observer?.disconnect();
  observer = null;
  chart?.dispose();
  chart = null;
}
function observe() {
  if (!host.value || observer) return;
  observer = new ResizeObserver(() => {
    if (active) chart?.resize();
  });
  observer.observe(host.value);
}
watch(() => props.option, render, { deep: true });
onMounted(() => {
  observe();
  render();
});
onActivated(() => {
  active = true;
  observe();
  render();
});
onDeactivated(() => {
  active = false;
  dispose();
});
onBeforeUnmount(() => {
  active = false;
  dispose();
});
</script>

<style scoped>
.dashboard-chart {
  width: 100%;
  min-width: 0;
  height: 280px;
}
@media (max-width: 640px) {
  .dashboard-chart {
    height: 250px;
  }
}
</style>
