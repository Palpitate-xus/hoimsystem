<template>
  <auth-panel heading="患者注册">
    <el-form
      ref="registerForm"
      class="auth-form"
      :model="form"
      :rules="registerRules"
      label-position="top"
      @submit.prevent="handleRegister"
    >
      <el-form-item prop="username" label="用户名">
        <el-input
          v-model.trim="form.username"
          placeholder="请输入用户名"
          type="text"
          autocomplete="username"
          aria-label="用户名"
        />
      </el-form-item>
      <el-form-item prop="password" label="密码">
        <el-input
          v-model.trim="form.password"
          placeholder="设置密码"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="new-password"
          aria-label="密码"
        >
          <template #suffix>
            <button
              type="button"
              class="auth-password-toggle"
              :aria-label="showPassword ? '隐藏密码' : '显示密码'"
              :aria-pressed="showPassword"
              @click="showPassword = !showPassword"
            >
              <View v-if="showPassword" aria-hidden="true" />
              <Hide v-else aria-hidden="true" />
            </button>
          </template>
        </el-input>
      </el-form-item>
      <el-form-item prop="identity" label="身份证号">
        <el-input
          v-model.trim="form.identity"
          placeholder="身份证号"
          type="text"
          aria-label="身份证号"
        />
      </el-form-item>
      <el-form-item prop="phone" label="手机号">
        <el-input
          v-model.trim="form.phone"
          placeholder="请输入手机号"
          maxlength="11"
          type="tel"
          autocomplete="tel"
          aria-label="手机号"
        />
      </el-form-item>
      <el-form-item prop="address" label="地址">
        <el-input
          v-model.trim="form.address"
          placeholder="地址"
          type="text"
          autocomplete="street-address"
          aria-label="地址"
        />
      </el-form-item>
      <el-form-item prop="sex" label="性别">
        <el-select v-model="form.sex" placeholder="性别" aria-label="性别" filterable>
          <el-option label="男" value="1" /><el-option label="女" value="0" />
        </el-select>
      </el-form-item>
      <el-form-item prop="birthday" label="生日">
        <el-date-picker
          v-model="form.birthday"
          type="date"
          placeholder="生日"
          value-format="YYYY-MM-DD"
          aria-label="生日"
        />
      </el-form-item>
      <el-button class="auth-submit" type="primary" native-type="submit">立即注册</el-button>
    </el-form>
    <template #footer>
      <span>已有账号？</span><router-link to="/login">返回登录</router-link>
    </template>
  </auth-panel>
</template>

<script setup>
import { reactive, ref, toRefs } from "vue";
import { isPassword, isPhone } from "@/utils/validate";
import { register } from "@/api/user";
import { ElMessage } from "element-plus";
import { Hide, View } from "@element-plus/icons-vue";
import AuthPanel from "@/components/AuthPanel/index.vue";
import { useRouter } from "vue-router";

const state = reactive({
  form: {
    username: "",
    password: "",
    identity: "",
    phone: "",
    address: "",
    sex: "1",
    birthday: "",
  },
  registerRules: {
    username: [{ required: true, trigger: "blur", message: "请输入用户名" }],
    password: [
      { required: true, trigger: "blur", message: "请输入密码" },
      {
        validator: (rule, value, callback) => {
          if (!isPassword(value)) {
            callback(new Error("密码不能少于6位"));
          } else {
            callback();
          }
        },
        trigger: "blur",
      },
    ],
    identity: [{ required: true, trigger: "blur", message: "请输入身份证号" }],
    phone: [
      { required: true, trigger: "blur", message: "请输入手机号码" },
      {
        validator: (rule, value, callback) => {
          if (!isPhone(value)) {
            callback(new Error("请输入正确的手机号"));
          } else {
            callback();
          }
        },
        trigger: "blur",
      },
    ],
    address: [{ required: true, trigger: "blur", message: "请输入地址" }],
    sex: [{ required: true, trigger: "blur", message: "请选择性别" }],
    birthday: [{ required: true, trigger: "blur", message: "请选择生日" }],
  },
});

const registerForm = ref(null);
const showPassword = ref(false);
const router = useRouter();

const handleRegister = () => {
  registerForm.value?.validate(async (valid) => {
    if (valid) {
      try {
        const { msg } = await register(state.form);
        ElMessage.success(msg || "注册成功");
        setTimeout(() => {
          router.push("/login");
        }, 1500);
      } catch (error) {
        ElMessage.error(error.message || "注册失败");
      }
    }
  });
};

const { form, registerRules } = toRefs(state);
</script>
