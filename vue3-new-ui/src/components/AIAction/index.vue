<template>
  <el-button size="small" :disabled="disabled || (host && !host.available.value)" @click="open">{{
    label
  }}</el-button>
  <el-drawer
    v-if="!host"
    v-model="visible"
    :title="title"
    size="min(900px, 96vw)"
    append-to-body
    destroy-on-close
  >
    <ai-assistant
      v-if="visible"
      :feature-keys="featureKeys"
      :initial-feature="initialFeature"
      :patient-id="patientId || null"
      :encounter-ref="encounterRef || ''"
      :initial-input="initialInput"
      :pharmaceutical-id="pharmaceuticalId"
    />
  </el-drawer>
</template>

<script setup>
import { defineAsyncComponent, ref, watch } from "vue";
import { useAiAssistant } from "@/composables/useAiAssistant";
import { cloneAssistantContext, sameAssistantContext } from "@/utils/aiAssistantSession.cjs";
const AiAssistant = defineAsyncComponent(() => import("@/components/AIAssistant/index.vue"));
const props = defineProps({
  label: { type: String, default: "AI 辅助" },
  title: { type: String, default: "AI 业务辅助" },
  featureKeys: { type: Array, default: () => [] },
  initialFeature: { type: String, default: "" },
  patientId: { type: Number, default: null },
  encounterRef: { type: String, default: "" },
  pharmaceuticalId: { type: Number, default: null },
  initialInput: { type: Object, default: () => ({}) },
  disabled: { type: Boolean, default: false },
});
const visible = ref(false);
const host = useAiAssistant();
let generation = null;
function open(event) {
  if (props.disabled) return;
  if (host) generation = host.open(cloneAssistantContext(props), { trigger: event.currentTarget });
  else visible.value = true;
}
watch(
  () => cloneAssistantContext(props),
  (next, previous) => {
    if (sameAssistantContext(next, previous)) return;
    if (host && generation !== null) host.invalidate(generation);
    else visible.value = false;
  },
  { deep: true, flush: "sync" }
);
watch(
  () => props.disabled,
  (disabled) => {
    if (!disabled) return;
    if (host && generation !== null) host.invalidate(generation);
    else visible.value = false;
  },
  { flush: "sync" }
);
</script>
