<template>
  <div class="task-composer">
    <button
      v-if="suggestion"
      type="button"
      class="switch-task"
      @click="$emit('choose', suggestion)"
    >
      <Switch aria-hidden="true" />切换到{{ suggestion.name }}<ArrowRight aria-hidden="true" />
    </button>
    <div class="compose-box">
      <div v-if="quote" class="quoted">
        <details>
          <summary>引用 · {{ quote.title }}</summary>
          <p>{{ quote.text }}</p>
        </details>
        <button type="button" aria-label="取消引用" @click="$emit('detach')"><Close /></button>
      </div>
      <p v-if="quoteTooLong" class="length-error" role="alert">{{ disabledReason }}</p>
      <el-input
        ref="editor"
        :model-value="modelValue"
        aria-label="补充资料或问题"
        :placeholder="placeholder"
        type="textarea"
        :autosize="{ minRows: 2, maxRows: 5 }"
        resize="none"
        maxlength="12000"
        @update:model-value="$emit('update:modelValue', $event)"
        @keydown="onKeydown"
      />
      <div class="compose-actions">
        <slot />
        <small v-if="modelValue.length > 11000">{{ modelValue.length }} / 12000</small>
        <el-button v-if="busy" class="send" :icon="VideoPause" @click="$emit('cancel')"
          >取消接收结果</el-button
        >
        <el-button
          v-else
          class="send"
          type="primary"
          aria-label="生成辅助建议"
          :title="disabledReason || '发送（Enter），换行（Shift + Enter）'"
          :disabled="!!disabledReason || submitting"
          :loading="submitting"
          @click="$emit('send')"
        >
          <span>{{ submitLabel }}</span
          ><Top v-if="!submitting" aria-hidden="true" />
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from "vue";
import { ArrowRight, Close, Switch, Top, VideoPause } from "@element-plus/icons-vue";

const props = defineProps({
  modelValue: { type: String, default: "" },
  placeholder: { type: String, required: true },
  disabledReason: { type: String, default: "" },
  submitLabel: { type: String, required: true },
  busy: Boolean,
  submitting: Boolean,
  quote: Object,
  quoteTooLong: Boolean,
  suggestion: Object,
});
const emit = defineEmits(["update:modelValue", "send", "cancel", "choose", "detach"]);
const editor = ref(null);
defineExpose({ focus: () => editor.value?.focus() });

function onKeydown(event) {
  if (
    event.key !== "Enter" ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.shiftKey ||
    event.altKey ||
    event.repeat
  )
    return;
  if (window.matchMedia("(pointer: coarse)").matches && !event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  if (!props.disabledReason && !props.busy && !props.submitting && props.modelValue.trim())
    emit("send");
}
</script>

<style scoped>
.length-error {
  margin: 4px;
  color: var(--el-color-danger);
  font-size: 13px;
}
.task-composer {
  flex: none;
  padding: 10px 16px 16px;
  background: var(--el-bg-color);
}
.compose-box {
  padding: 10px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 17px;
  background: var(--el-bg-color);
  box-shadow: 0 3px 14px rgb(38 68 111 / 6%);
}
.compose-box:focus-within {
  border-color: var(--el-color-primary-light-3);
  box-shadow: 0 0 0 3px var(--el-color-primary-light-9);
}
.compose-box :deep(.el-textarea__inner) {
  padding: 4px;
  border: 0;
  background: transparent;
  box-shadow: none;
  line-height: 1.6;
}
.compose-actions,
.quoted,
.switch-task {
  display: flex;
  align-items: center;
  gap: 6px;
}
.compose-actions {
  margin-top: 8px;
  flex-wrap: wrap;
}
.compose-actions :deep(.el-button) {
  margin: 0;
  border-radius: 10px;
}
.compose-actions .send {
  margin-left: auto;
  padding: 0 14px;
  height: 35px;
}
svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.send svg {
  margin-left: 6px;
  stroke: currentColor;
  stroke-width: 30;
}
.quoted {
  justify-content: space-between;
  margin-bottom: 5px;
  padding: 6px 10px;
  border-left: 3px solid var(--el-color-primary);
  border-radius: 4px;
  color: var(--el-text-color-regular);
  background: var(--el-fill-color-light);
  font-size: 13px;
}
.quoted details {
  min-width: 0;
}
.quoted summary {
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.quoted p {
  max-height: 80px;
  overflow: auto;
  white-space: pre-wrap;
}
.quoted button,
.switch-task {
  border: none;
  cursor: pointer;
  color: var(--el-color-primary);
  background: transparent;
}
.switch-task {
  margin-bottom: 8px;
  padding: 7px 12px;
  border-radius: 16px;
  background: var(--el-color-primary-light-9);
  font-size: 13px;
}
.switch-task:hover {
  background: var(--el-color-primary-light-8);
}
@media (max-width: 560px) {
  .task-composer {
    padding: 8px 10px 10px;
  }
  .compose-box {
    padding: 8px;
  }
  .compose-box :deep(.el-textarea__inner) {
    font-size: 16px;
  }
}
</style>
