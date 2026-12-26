<template>
  <station-desk :station="station">
    <template #tools>
      <el-button type="primary" @click="visible = true">本机阅片</el-button>
      <el-dialog
        v-model="visible"
        title="本机阅片"
        width="min(1120px,96vw)"
        top="4vh"
        destroy-on-close
      >
        <imaging-viewer v-if="visible" />
      </el-dialog>
    </template>
  </station-desk>
</template>
<script setup>
import { defineAsyncComponent, onDeactivated, ref, watch } from "vue";
import { useStore } from "vuex";
import StationDesk from "../shared/StationDesk.vue";
import station from "./index.js";

const ImagingViewer = defineAsyncComponent(() => import("./ImagingViewer.vue"));
const store = useStore();
const visible = ref(false);
const close = () => {
  visible.value = false;
};
onDeactivated(close);
watch([() => store.getters["user/authorization"], () => store.getters["user/accessToken"]], close, {
  flush: "sync",
});
</script>
