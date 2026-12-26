<template>
  <auth-panel heading="患者注册">
    <el-form
      ref="formRef"
      hide-required-asterisk
      class="auth-form"
      :model="form"
      :rules="registerRules"
      label-position="top"
      @submit.prevent="submit"
    >
      <el-form-item prop="username" label="患者姓名">
        <el-input
          v-model.trim="form.username"
          placeholder="请输入患者姓名"
          :prefix-icon="User"
          maxlength="24"
          type="text"
          autocomplete="name"
          aria-label="患者姓名"
        />
      </el-form-item>
      <el-form-item prop="identity" label="身份证号（登录账号）">
        <el-input
          v-model.trim="form.identity"
          placeholder="请输入身份证号"
          :prefix-icon="Postcard"
          type="text"
          aria-label="身份证号（登录账号）"
        />
      </el-form-item>
      <el-form-item prop="password" label="密码">
        <PasswordField
          v-model.trim="form.password"
          placeholder="设置密码"
          autocomplete="new-password"
        />
      </el-form-item>
      <el-form-item prop="phone" label="手机号">
        <el-input
          v-model.trim="form.phone"
          placeholder="请输入手机号"
          :prefix-icon="Phone"
          maxlength="11"
          type="tel"
          autocomplete="tel"
          aria-label="手机号"
        />
      </el-form-item>
      <el-form-item prop="address" label="地址">
        <el-input
          v-model.trim="form.address"
          placeholder="请输入地址"
          :prefix-icon="Location"
          maxlength="100"
          type="text"
          autocomplete="street-address"
          aria-label="地址"
        />
      </el-form-item>
      <el-form-item prop="sex" label="性别">
        <el-select v-model="form.sex" placeholder="请选择性别" aria-label="性别">
          <el-option label="男" value="1" /><el-option label="女" value="0" />
        </el-select>
      </el-form-item>
      <el-form-item prop="birthday" label="生日">
        <el-date-picker
          v-model="form.birthday"
          type="date"
          placeholder="请选择生日"
          :disabled-date="isFutureDate"
          value-format="YYYY-MM-DD"
          aria-label="生日"
        />
      </el-form-item>
      <el-button :loading="loading" class="auth-submit" type="primary" native-type="submit"
        >立即注册</el-button
      >
    </el-form>
    <template #footer>
      <span>已有账号？</span><router-link to="/login">返回登录</router-link>
    </template>
  </auth-panel>
</template>

<script setup>
import { reactive } from "vue";
import { register } from "@/api/user";
import { ElMessage } from "element-plus";
import { User, Postcard, Phone, Location } from "@element-plus/icons-vue";
import AuthPanel from "@/components/AuthPanel/index.vue";
import PasswordField from "@/components/AuthPanel/PasswordField.vue";
import { useAuthSubmit } from "@/components/AuthPanel/useAuthSubmit";
import { useRouter } from "vue-router";

const router = useRouter();
const form = reactive({
  username: "",
  password: "",
  identity: "",
  phone: "",
  address: "",
  sex: "1",
  birthday: "",
});
const registerRules = {
  username: [{ required: true, trigger: "blur", message: "请输入患者姓名" }],
  password: [
    { required: true, trigger: "blur", message: "请输入密码" },
    { min: 6, max: 20, trigger: "blur", message: "密码长度应为 6 到 20 位" },
  ],
  identity: [
    { required: true, trigger: "blur", message: "请输入身份证号" },
    { pattern: /^(?:\d{15}|\d{17}[\dX])$/i, trigger: "blur", message: "请核对身份证号" },
  ],
  phone: [
    { required: true, trigger: "blur", message: "请输入手机号" },
    { pattern: /^1[3-9]\d{9}$/, trigger: "blur", message: "请核对手机号" },
  ],
  address: [{ required: true, trigger: "blur", message: "请输入地址" }],
  sex: [{ required: true, trigger: "change", message: "请选择性别" }],
  birthday: [{ required: true, trigger: "change", message: "请选择生日" }],
};
const isFutureDate = (date) => date.getTime() > Date.now();

const { formRef, loading, submit } = useAuthSubmit(async () => {
  await register({ ...form });
  ElMessage.success("注册成功，请用身份证号登录");
  await router.replace("/login");
});
</script>
