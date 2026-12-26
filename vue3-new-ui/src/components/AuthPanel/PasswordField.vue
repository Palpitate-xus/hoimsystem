<template>
  <el-input
    ref="field"
    v-model="value"
    :type="visible ? 'text' : 'password'"
    :prefix-icon="Lock"
    aria-label="密码"
  >
    <template #suffix>
      <button
        type="button"
        class="auth-password-toggle"
        :aria-label="visible ? '隐藏密码' : '显示密码'"
        :aria-pressed="visible"
        @mousedown.prevent
        @click="toggle"
      >
        <View v-if="visible" aria-hidden="true" />
        <Hide v-else aria-hidden="true" />
      </button>
    </template>
  </el-input>
</template>

<script setup>
import { nextTick, ref } from "vue";
import { Hide, Lock, View } from "@element-plus/icons-vue";

const value = defineModel({ type: String, required: true });
const visible = ref(false);
const field = ref(null);

async function toggle(event) {
  const input = field.value.input;
  const { selectionStart, selectionEnd } = input;
  visible.value = !visible.value;
  // Keep keyboard focus on the toggle. Pointer users can continue typing at the caret.
  if (event.detail && document.activeElement === input) {
    await nextTick();
    input.setSelectionRange(selectionStart, selectionEnd);
  }
}
</script>

<style scoped>
.auth-password-toggle {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  margin-right: -7px;
  border: 0;
  border-radius: var(--ui-radius);
  background: transparent;
  color: var(--ui-text-secondary);
  cursor: pointer;
}
.auth-password-toggle svg {
  width: 18px;
  height: 18px;
}
.auth-password-toggle:hover {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.auth-password-toggle:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 1px;
}
</style>
