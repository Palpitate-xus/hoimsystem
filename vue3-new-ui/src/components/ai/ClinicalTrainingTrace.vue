<template>
  <section aria-label="教学任务当前权限溯源"
    ><ClinicalTrainingFindings
      :metadata="bundle.metadata"
      :parts="bundle.parts"
      :active="active"
      @invalidate="$emit('invalidate')"
    /><el-collapse v-if="bundle.parts"
      ><el-collapse-item title="本任务完整原始TEXT与冻结Prompt"
        ><template v-for="(raw, key) in bundle.parts.task.value.raw" :key="key"
          ><h4>{{ key }}</h4
          ><pre>{{ raw }}</pre></template
        ><pre>{{ bundle.parts.task.value.prompt_snapshot_json }}</pre
        ><pre>{{ bundle.parts.task.value.execution_snapshot_json }}</pre>
      </el-collapse-item></el-collapse
    ></section
  >
</template>
<script setup>
import ClinicalTrainingFindings from "./ClinicalTrainingFindings.vue";
defineProps({ bundle: { type: Object, required: true }, active: { type: Boolean, default: true } });
defineEmits(["invalidate"]);
</script>
<style scoped>
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 55vh;
  overflow: auto;
}
</style>
