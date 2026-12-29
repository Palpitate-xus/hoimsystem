<template>
  <auth-panel heading="登录">
    <el-form
      ref="formRef"
      hide-required-asterisk
      :model="form"
      :rules="rules"
      label-position="top"
      class="auth-form"
      @submit.prevent="submit"
    >
      <el-form-item prop="username" label="用户名">
        <el-input
          v-model="form.username"
          :prefix-icon="User"
          autocapitalize="none"
          spellcheck="false"
          placeholder="请输入用户名"
          type="text"
          autocomplete="username"
          aria-label="用户名"
        />
      </el-form-item>
      <el-form-item prop="password" label="密码">
        <PasswordField
          v-model="form.password"
          placeholder="请输入密码"
          autocomplete="current-password"
        />
      </el-form-item>
      <el-button :loading="loading" type="primary" native-type="submit" class="auth-submit"
        >登录</el-button
      >
    </el-form>
    <template #footer>
      <span>还没有账号？</span><router-link to="/register">立即注册</router-link>
    </template>
  </auth-panel>
</template>

<script setup>
import { reactive } from "vue";
import { useRouter } from "vue-router";
import { useStore } from "vuex";
import { User } from "@element-plus/icons-vue";
import AuthPanel from "@/components/AuthPanel/index.vue";
import PasswordField from "@/components/AuthPanel/PasswordField.vue";
import { useAuthSubmit } from "@/components/AuthPanel/useAuthSubmit";

const router = useRouter();
const store = useStore();

// 本地演示预填账号；普通构建保持空白。
const form = reactive({
  username: process.env.VUE_APP_LOCAL_PREVIEW ? "super01" : "",
  password: process.env.VUE_APP_LOCAL_PREVIEW ? "123456" : "",
});
const rules = {
  username: [{ required: true, trigger: "blur", message: "请输入用户名" }],
  password: [
    { required: true, trigger: "blur", message: "请输入密码" },
    { min: 6, trigger: "blur", message: "密码至少 6 位" },
  ],
};

const { formRef, loading, submit } = useAuthSubmit(async () => {
  await store.dispatch("user/login", { ...form });
  if (!store.getters["user/accessToken"]) return;
  const { redirect, ...query } = router.currentRoute.value.query;
  if (typeof redirect === "string" && /^\/(?![\/\\])/.test(redirect)) {
    await router.replace(redirect);
  } else {
    await router.replace({ path: "/", query });
  }
});
</script>
