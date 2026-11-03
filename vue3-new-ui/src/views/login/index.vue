<template>
  <auth-panel heading="登录">
    <el-form
      ref="loginForm"
      :model="form"
      :rules="rules"
      label-position="top"
      class="auth-form"
      @submit.prevent="handleLogin"
    >
      <el-form-item prop="username" label="用户名">
        <el-input
          v-model="form.username"
          placeholder="请输入用户名"
          type="text"
          autocomplete="username"
          aria-label="用户名"
        />
      </el-form-item>
      <el-form-item prop="password" label="密码">
        <el-input
          ref="password"
          v-model="form.password"
          :type="passwordType"
          placeholder="请输入密码"
          autocomplete="current-password"
          aria-label="密码"
        >
          <template #suffix>
            <button
              type="button"
              class="auth-password-toggle"
              :aria-label="passwordType === 'password' ? '显示密码' : '隐藏密码'"
              :aria-pressed="passwordType !== 'password'"
              @click="showPwd"
            >
              <Hide v-if="passwordType === 'password'" aria-hidden="true" />
              <View v-else aria-hidden="true" />
            </button>
          </template>
        </el-input>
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
import { reactive, ref, toRefs, computed, nextTick } from "vue";
import { useRouter } from "vue-router";
import { useStore } from "vuex";
import { isPassword } from "@/utils/validate";
import { ElMessage } from "element-plus";
import { Hide, View } from "@element-plus/icons-vue";
import AuthPanel from "@/components/AuthPanel/index.vue";

const router = useRouter();
const store = useStore();

// 本地演示预填账号；普通构建保持空白。
const state = reactive({
  form: {
    username: process.env.VUE_APP_LOCAL_PREVIEW ? "super01" : "",
    password: process.env.VUE_APP_LOCAL_PREVIEW ? "123456" : "",
  },
  rules: {
    username: [{ required: true, trigger: "blur", message: "请输入用户名" }],
    password: [
      { required: true, trigger: "blur", message: "请输入密码" },
      {
        validator: (rule, value, callback) => {
          if (!isPassword(value)) {
            callback(new Error("密码长度必须大于等于6位"));
          } else {
            callback();
          }
        },
        trigger: "blur",
      },
    ],
  },
  loading: false,
  passwordType: "password",
});

const loginForm = ref(null);
const password = ref(null);

const otherQuery = computed(() => {
  return Object.keys(router.currentRoute.value.query).reduce((acc, cur) => {
    if (cur !== "redirect") {
      acc[cur] = router.currentRoute.value.query[cur];
    }
    return acc;
  }, {});
});

const showPwd = () => {
  state.passwordType = state.passwordType === "password" ? "text" : "password";

  nextTick(() => {
    password.value?.focus();
  });
};

const handleLogin = () => {
  loginForm.value?.validate(async (valid) => {
    if (valid) {
      if (!isPassword(state.form.password)) {
        ElMessage.error("密码长度必须大于等于6位");
        return;
      }

      state.loading = true;
      try {
        await store.dispatch("user/login", state.form);

        const { query } = router.currentRoute.value;
        const targetPath = query.redirect || "/";

        router.replace({
          path: targetPath,
          query: otherQuery.value,
        });
      } catch (error) {
        const message =
          error?.message ||
          (typeof error === "string"
            ? "登录失败，请检查用户名和密码"
            : "登录失败，请检查用户名和密码");
        ElMessage.error(message);
      } finally {
        state.loading = false;
      }
    }
  });
};

const { form, rules, loading, passwordType } = toRefs(state);
</script>
