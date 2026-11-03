<template>
  <div class="app-container page-workspace ai-workbench">
    <el-card shadow="never" class="workbench-content workspace-panel"
      ><ai-assistant
        :initial-feature="initialFeature"
        :patient-id="patientId"
        :encounter-ref="encounterRef"
    /></el-card>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";
import AiAssistant from "@/components/AIAssistant/index.vue";
const route = useRoute();
const initialFeature = computed(() =>
  typeof route.query.feature === "string" ? route.query.feature : ""
);
const patientId = computed(() => {
  const value = Number(route.query.patient_id);
  return Number.isInteger(value) && value > 0 ? value : null;
});
const encounterRef = computed(() =>
  typeof route.query.encounter_ref === "string" ? route.query.encounter_ref : ""
);
</script>

<style scoped>
.workbench-content :deep(.el-card__body) {
  flex: 1;
}
.workbench-content :deep(.ai-assistant) {
  min-height: 480px;
}
.workbench-content :deep(.ai-assistant > .el-form) {
  min-height: 440px;
}
@media (max-width: 767px) {
  .workbench-content :deep(.ai-assistant),
  .workbench-content :deep(.ai-assistant > .el-form) {
    min-height: 360px;
  }
}
</style>
