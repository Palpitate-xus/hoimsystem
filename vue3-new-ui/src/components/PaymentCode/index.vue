<template>
  <div class="payment-code">
    <p class="payment-instruction">
      {{ channel === "wechat" ? "请使用微信扫一扫" : "请使用支付宝扫一扫" }}
    </p>
    <div class="payment-code-frame">
      <qrcode-vue :value="value" :size="180" level="M" />
    </div>
    <p class="payment-reference">支付单号: {{ paymentNo }}</p>
    <p class="payment-amount">¥ {{ amount }}</p>
    <div class="payment-actions">
      <el-button type="success" @click="$emit('simulate')">模拟支付成功</el-button>
    </div>
  </div>
</template>

<script setup>
import QrcodeVue from "qrcode.vue";

defineProps({
  value: { type: String, default: "" },
  channel: { type: String, default: "wechat" },
  paymentNo: { type: [String, Number], default: "" },
  amount: { type: [String, Number], default: 0 },
});
defineEmits(["simulate"]);
</script>

<style scoped>
.payment-code {
  display: grid;
  justify-items: center;
  gap: 12px;
  text-align: center;
}
.payment-code p {
  margin: 0;
}
.payment-instruction {
  color: var(--el-text-color-regular);
}
.payment-code-frame {
  display: grid;
  place-items: center;
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  background: #fff;
}
.payment-reference {
  max-width: 100%;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.payment-amount {
  color: var(--el-color-danger);
  font-size: 24px;
  font-weight: 600;
}
.payment-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
</style>
