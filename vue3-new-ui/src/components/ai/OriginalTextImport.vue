<template>
  <div class="original-text-import">
    <input
      ref="picker"
      hidden
      type="file"
      aria-label="导入原文文件"
      :disabled="disabled || reading"
      @change="read"
    />
    <el-button v-if="reading" native-type="button" @click="clear">取消导入</el-button>
    <el-button v-else native-type="button" :disabled="disabled" @click="picker.click()">
      导入原文
    </el-button>
    <span v-if="error" class="text-danger" role="alert">{{ error }}</span>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onDeactivated, ref, watch } from "vue";

const props = defineProps({
  disabled: Boolean,
  currentValue: { type: String, default: "" },
  maxBytes: { type: Number, default: 4 * 1024 * 1024 },
  maxLength: { type: Number, default: null },
});
const emit = defineEmits(["import", "busy-change"]);
const picker = ref(null);
const reading = ref(false);
const error = ref("");
let generation = 0;

function clear() {
  generation++;
  error.value = "";
  if (picker.value) picker.value.value = "";
  if (reading.value) {
    reading.value = false;
    emit("busy-change", false);
  }
}

function exceedsLimit(text) {
  if (props.maxLength == null) return false;
  let count = 0;
  for (const character of text) {
    count++;
    if (count > props.maxLength) return true;
  }
  return false;
}

async function read(event) {
  const file = event.target.files?.[0];
  clear();
  if (!file || props.disabled) return;
  if (!file.size) {
    error.value = "文件为空，请选择有内容的文件。";
    return;
  }
  if (file.size > props.maxBytes) {
    error.value = `文件超过 ${props.maxBytes} 字节，请选择更小的文件。`;
    return;
  }

  const ticket = generation;
  reading.value = true;
  emit("busy-change", true);
  try {
    const bytes = await file.arrayBuffer();
    if (ticket !== generation) return;
    // The BOM and CRLF count toward source offsets. Avoid the textarea's newline normalization.
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (exceedsLimit(text)) {
      error.value = `原文超过 ${props.maxLength} 个字符，请重新选择文件。`;
      return;
    }
    emit("import", text);
  } catch (reason) {
    if (ticket !== generation) return;
    error.value =
      reason instanceof TypeError
        ? "文件编码无效，请选择 UTF-8 文本文件。"
        : "无法读取文件，请重新选择。";
  } finally {
    if (ticket === generation) {
      reading.value = false;
      emit("busy-change", false);
    }
  }
}

watch(() => [props.disabled, props.currentValue, props.maxLength, props.maxBytes], clear, {
  flush: "sync",
});
onBeforeUnmount(clear);
onDeactivated(clear);
defineExpose({ clear });
</script>
