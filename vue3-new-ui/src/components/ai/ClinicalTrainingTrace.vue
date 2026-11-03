<template>
  <section aria-label="教学任务当前权限溯源"
    ><p
      >教学答案和原提交仅由当前本人来源权限提供；超级管理员技术身份不恢复其他学员或失效来源的正文。</p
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
        ><pre>{{ bundle.parts.task.value.execution_snapshot_json }}</pre
        ><p
          >来源私有绑定与终态头摘要为opaque服务器锚，浏览器仅核对实际分件及交叉一致性。</p
        ></el-collapse-item
      ></el-collapse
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
