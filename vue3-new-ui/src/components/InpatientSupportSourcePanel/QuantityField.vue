<template>
  <fieldset
    ><legend>{{ label }}</legend
    ><el-input
      v-model="model.value"
      :aria-label="`${label}原十进制字符串`"
      placeholder="原十进制字符串，0保留；缺测留空并选原因" /><el-select
      v-if="units.length > 1"
      v-model="model.unit"
      :aria-label="`${label}原单位`"
      placeholder="明确原单位"
      ><el-option v-for="unit in units" :key="unit" :value="unit" :label="unit" /></el-select
    ><span v-else>{{ units[0] }}</span
    ><el-select
      v-model="model.absent_reason"
      :aria-label="`${label}未测原因`"
      clearable
      placeholder="实测值与未测原因只填一项"
      ><el-option label="未知" value="unknown" /><el-option
        label="未测量"
        value="not_performed" /><el-option label="测量失败" value="measurement_error" /></el-select
  ></fieldset>
</template>
<script setup>
defineProps({ label: { type: String, required: true }, units: { type: Array, required: true } });
const model = defineModel({ type: Object, required: true });
</script>
<style scoped>
fieldset {
  border: 1px solid #ddd;
  padding: 12px;
  margin: 10px 0;
}
.el-select {
  margin-top: 8px;
  width: 100%;
}
</style>
