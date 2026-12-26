<template>
  <el-input
    v-model="keyword"
    v-bind="$attrs"
    :aria-label="$attrs['aria-label'] || $attrs.placeholder"
    class="page-search-input"
    :prefix-icon="Search"
    clearable
    enterkeyhint="search"
    @keydown.enter="onEnter"
    @clear="submit"
  />
  <el-button type="primary" :loading="loading" @click="submit">{{ label }}</el-button>
</template>

<script setup>
import { Search } from "@element-plus/icons-vue";

defineOptions({ inheritAttrs: false });
defineProps({
  label: { type: String, default: "搜索" },
  loading: Boolean,
});
const keyword = defineModel({ type: String, default: "" });
const page = defineModel("page", { type: Number });
const emit = defineEmits(["search"]);

function submit() {
  if (page.value !== undefined) page.value = 1;
  emit("search");
}

function onEnter(event) {
  if (event.isComposing || event.keyCode === 229 || event.repeat) return;
  event.preventDefault();
  submit();
}
</script>
