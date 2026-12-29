<template>
  <span class="station-mark" :class="type" aria-hidden="true">
    <svg
      ref="icon"
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      stroke-width="2.1"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <g v-if="type === 'outpatient'">
        <path d="M9 5H5v7a7 7 0 0 0 14 0V5h-4M12 19v2a6 6 0 0 0 12 0v-4" />
        <circle cx="24" cy="14" r="3" />
        <path d="M9 4v3m6-3v3" />
      </g>
      <g v-else-if="type === 'inpatient'">
        <path d="M4 11v15m24-5v5M4 21h24v-3a4 4 0 0 0-4-4H14v7m5-13h7m-3.5-3.5v7" />
        <circle cx="9" cy="16" r="2.5" />
      </g>
      <g v-else-if="type === 'nursing'">
        <path d="M16 27 5 16C-2 8 9 0 16 9c7-9 18-1 11 7z" />
        <path d="M8.5 15.5h4l2.5-4 3 8 2-4h3" />
      </g>
      <g v-else-if="type === 'imaging'">
        <path
          d="M4 11V7a3 3 0 0 1 3-3h4m10 0h4a3 3 0 0 1 3 3v4M4 21v4a3 3 0 0 0 3 3h4m10 0h4a3 3 0 0 0 3-3v-4M3 16h26"
        />
        <circle cx="16" cy="16" r="8" />
        <path d="M16 12v8" />
      </g>
      <g v-else-if="type === 'laboratory'">
        <path d="M10 4h12m-9 0v8L5 24q-2 4 3 4h16q5 0 3-4l-8-12V4M10 18h12" />
        <path stroke-width="3" d="M14 23h.1m5-2h.1" />
      </g>
      <g v-else>
        <rect width="27" height="13" x="2.5" y="9.5" rx="6.5" transform="rotate(-45 16 16)" />
        <path d="m11.4 11.4 9.2 9.2m-12 1.6 1.8 1" />
      </g>
    </svg>
  </span>
</template>
<script setup>
import { onMounted, ref } from "vue";

const props = defineProps({ type: { type: String, required: true }, favicon: Boolean });
const icon = ref(null);
onMounted(() => {
  if (!props.favicon) return;
  const link = document.querySelector('link[rel="icon"]');
  if (!link) return;
  const svg = icon.value.cloneNode(true);
  svg.setAttribute("stroke", getComputedStyle(icon.value).color);
  const data = new XMLSerializer().serializeToString(svg);
  link.href = "data:image/svg+xml," + encodeURIComponent(data);
});
</script>
<style scoped>
.station-mark {
  display: inline-grid;
  flex: none;
  width: 40px;
  height: 40px;
  place-items: center;
  border-radius: 30%;
  box-shadow:
    inset 0 0 0 1px rgb(30 79 124 / 5%),
    inset 0 2px 2px rgb(255 255 255 / 55%);
  color: #225bc6;
  background: #e9f1ff;
}
.station-mark svg {
  width: 68%;
  height: 68%;
}
.inpatient {
  background: #e5f7f8;
  color: #087b8a;
}
.nursing {
  background: #ffecee;
  color: #be4460;
}
.imaging {
  background: #efecff;
  color: #6351ca;
}
.laboratory {
  background: #fff2dc;
  color: #a66208;
}
.pharmacy {
  background: #e2f6ec;
  color: #0d8057;
}
</style>
