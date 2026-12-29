<template>
  <el-dialog
    :model-value="true"
    :title="title"
    width="min(460px, 94vw)"
    :close-on-click-modal="false"
    :show-close="!saving"
    :close-on-press-escape="!saving"
    @close="$emit('close')"
  >
    <el-form
      v-if="editing"
      ref="form"
      class="dialog-form"
      label-width="90px"
      :model="data"
      :disabled="saving"
      @submit.prevent="submit"
    >
      <el-form-item
        v-if="creating"
        label="用户名"
        prop="username"
        :rules="usernameRules"
        :error="accountError"
      >
        <el-input
          v-model.trim="data.username"
          aria-label="用户名"
          autocomplete="off"
          maxlength="20"
          @input="$emit('clearError')"
        />
      </el-form-item>
      <el-form-item v-else label="用户名">{{ row.username }}</el-form-item>
      <el-form-item v-if="action !== 'password'" label="角色" prop="user_role" :rules="roleRules">
        <el-select v-model="data.user_role" aria-label="新角色" placeholder="请选择角色">
          <el-option v-for="role in roles" :key="role.key" :label="role.label" :value="role.key" />
        </el-select>
      </el-form-item>
      <el-form-item
        v-if="action !== 'role'"
        :label="creating ? '初始密码' : '新密码'"
        prop="password"
        :rules="passwordRules"
      >
        <el-input
          v-model="data.password"
          type="password"
          :aria-label="creating ? '初始密码' : '新密码'"
          autocomplete="new-password"
          show-password
        />
      </el-form-item>
    </el-form>
    <template v-else-if="action === 'revoke'"
      >让“{{ row.username }}”从所有设备和工作站退出登录？</template
    >
    <template v-else-if="action === 'status'">
      {{
        row.disabled
          ? `恢复“${row.username}”的登录权限？`
          : `停用“${row.username}”并结束全部登录会话？`
      }}
    </template>
    <template v-else>删除账号“{{ row.username }}”？</template>
    <template #footer>
      <el-button :disabled="saving" @click="$emit('close')">取消</el-button>
      <el-button
        :type="destructive ? 'danger' : 'primary'"
        :disabled="action === 'role' && data.user_role === row.user_role"
        :loading="saving"
        @click="submit"
        >{{ action === "role" ? "保存角色" : title }}</el-button
      >
    </template>
  </el-dialog>
</template>

<script setup>
import { reactive, ref } from "vue";
import { usernameError, passwordError } from "./identityAccess.cjs";

const props = defineProps({
  action: { type: String, required: true },
  row: Object,
  roles: Array,
  saving: Boolean,
  accountError: String,
});
const emit = defineEmits(["submit", "close", "clearError"]);
const title = {
  create: "新增职工账号",
  role: "修改用户角色",
  password: "重置密码",
  status: props.row?.disabled ? "启用账号" : "停用账号",
  delete: "删除账号",
  revoke: "强制退出",
}[props.action];
const creating = props.action === "create";
const editing = creating || ["password", "role"].includes(props.action);
const destructive =
  ["delete", "revoke"].includes(props.action) || (props.action === "status" && !props.row.disabled);
const form = ref(null);
const data = reactive({
  username: props.row?.username || "",
  password: "",
  user_role: props.row?.user_role || "",
});

function fieldRules(check) {
  return [
    {
      required: true,
      trigger: "blur",
      validator: (_rule, value, done) => {
        const error = check(value);
        done(error ? new Error(error) : undefined);
      },
    },
  ];
}
const usernameRules = fieldRules(usernameError);
const passwordRules = fieldRules((value) => passwordError(value, creating ? data.username : ""));
const roleRules = [{ required: true, message: "请选择角色", trigger: "change" }];

async function submit() {
  if (props.saving) return;
  if (editing && !(await form.value.validate().catch(() => false))) return;
  emit("submit", { ...data });
}
</script>
