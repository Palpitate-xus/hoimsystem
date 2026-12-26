<template>
  <section v-if="rows.length" class="lines">
    <table>
      <caption>{{ laboratory ? "原始指标" : "调剂清单" }}</caption>
      <thead
        ><tr
          ><th v-for="label in columns" :key="label" scope="col">{{ label }}</th></tr
        ></thead
      >
      <tbody
        ><tr v-for="(line, index) in rows" :key="index">
          <td
            v-for="(value, i) in line.values"
            :key="i"
            :data-label="columns[i]"
            :class="{ flag: line.alert && i === 3 }"
            >{{ value || "—" }}</td
          >
        </tr></tbody
      >
    </table>
  </section>
</template>
<script setup>
import { computed } from "vue";
const props = defineProps({
  site: { type: String, required: true },
  item: { type: Object, required: true },
});
const laboratory = props.site === "laboratory";
const columns = laboratory
  ? ["项目", "结果", "参考区间", "标记"]
  : ["药品", "数量", "每次剂量", "途径及频次", "天数"];
function labLine(entry) {
  const flags = { normal: "正常", low: "低", high: "高", critical: "危急", unknown: "未标记" };
  const interval =
    entry.reference_low != null && entry.reference_high != null
      ? [entry.reference_low, entry.reference_high].join(" – ")
      : "";
  return {
    values: [
      entry.display,
      [entry.value_num ?? entry.value_text, entry.unit].filter((value) => value != null).join(" "),
      entry.reference_text || interval,
      flags[entry.flag] || entry.flag,
    ],
    alert: ["critical", "high", "low"].includes(entry.flag),
  };
}
const rows = computed(() => {
  const row = props.item.row;
  if (laboratory) return (row.observations || []).map(labLine);
  if (props.site !== "pharmacy") return [];
  return (row.phas || []).map((line) => ({
    values: [
      line.name,
      String(line.number ?? "—"),
      line.dosage != null ? [line.dosage, line.dose_unit].filter(Boolean).join(" ") : "",
      [line.route, line.frequency].filter(Boolean).join(" · "),
      line.duration_days,
    ],
  }));
});
</script>
<style lang="scss" scoped>
.lines {
  min-width: 0;
}
table {
  border-collapse: collapse;
  table-layout: fixed;
  width: 100%;
  line-height: 1.6;
}
caption {
  text-align: left;
  font-size: 16px;
  font-weight: 600;
  padding-bottom: 10px;
}
th,
td {
  text-align: left;
  padding: 9px 10px;
  border-bottom: var(--station-line);
  overflow-wrap: anywhere;
}
th {
  background: var(--ui-heading-bg);
  font-weight: 500;
  color: var(--ui-text-secondary);
}
.flag {
  color: var(--el-color-danger);
  font-weight: 600;
}
@media (max-width: 767px) {
  table,
  tbody,
  tr {
    display: block;
  }
  thead {
    display: none;
  }
  td {
    display: flex;
    gap: 12px;
    padding: 6px;
  }
  td::before {
    content: attr(data-label);
    color: var(--ui-text-secondary);
    flex: 0 0 70px;
  }
  td:first-child {
    background: var(--ui-heading-bg);
  }
}
</style>
