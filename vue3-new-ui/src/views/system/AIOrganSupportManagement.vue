<template>
  <section class="app-container"
    ><p v-if="!allowed">仅超级管理员可审计全院器官支持原资料及管理药物映射。</p
    ><el-tabs v-else v-model="tab"
      ><el-tab-pane label="器官支持原来源全院审计" name="sources" lazy
        ><inpatient-support-source-panel v-if="tab === 'sources'" :governance="true" /></el-tab-pane
      ><el-tab-pane label="血管活性药物映射" name="mappings" lazy
        ><ai-vasoactive-mapping-management v-if="tab === 'mappings'" /></el-tab-pane></el-tabs
  ></section>
</template>
<script setup>
import { computed, defineAsyncComponent, ref } from "vue";
import { useStore } from "vuex";
const store = useStore(),
  allowed = computed(
    () =>
      !!store.state.user.accessToken &&
      (store.getters["user/permissions"] || []).includes("super_admin")
  ),
  tab = ref("sources"),
  InpatientSupportSourcePanel = defineAsyncComponent(
    () => import("@/components/InpatientSupportSourcePanel/index.vue")
  ),
  AiVasoactiveMappingManagement = defineAsyncComponent(
    () => import("@/components/AIVasoactiveMappingManagement/index.vue")
  );
</script>
