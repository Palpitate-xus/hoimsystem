<template>
  <div class="app-container">
    <el-card>
      <div class="page-section">
        <el-form :inline="true" label-width="100px" class="page-toolbar page-filter-row">
          <el-form-item label="患者身份证号">
            <el-input v-model="identity" placeholder="请输入身份证号" class="page-search-input" />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleQuery">查询余额</el-button>
          </el-form-item>
        </el-form>
        <div v-if="balance !== null" class="prepaid-balance">
          <span class="text-muted">当前余额</span>
          <strong>{{ balance.toFixed(2) }} 元</strong>
        </div>
        <el-row :gutter="24" class="prepaid-entry-grid">
          <el-col :xs="24" :lg="12">
            <section class="prepaid-entry">
              <h3>预交金充值</h3>
              <el-form label-position="top" class="form-grid">
                <el-form-item label="充值金额">
                  <el-input-number v-model="rechargeAmount" :min="0.01" :precision="2" />
                </el-form-item>
                <el-form-item class="form-grid-actions">
                  <el-button type="primary" @click="handleRecharge">充值</el-button>
                </el-form-item>
              </el-form>
            </section>
          </el-col>
          <el-col :xs="24" :lg="12">
            <section class="prepaid-entry">
              <h3>预交金扣费</h3>
              <el-form label-position="top" class="form-grid">
                <el-form-item label="扣费金额">
                  <el-input-number v-model="deductAmount" :min="0.01" :precision="2" />
                </el-form-item>
                <el-form-item class="form-grid-actions">
                  <el-button type="danger" @click="handleDeduct">扣费</el-button>
                </el-form-item>
              </el-form>
            </section>
          </el-col>
        </el-row>
        <section v-if="transactions.length" class="prepaid-entry">
          <h3>账户流水</h3>
          <record-table :data="transactions" stripe>
            <el-table-column label="类型" width="100">
              <template #default="{ row }">{{
                row.type === "recharge" ? "充值" : "扣费"
              }}</template>
            </el-table-column>
            <el-table-column label="金额" width="120">
              <template #default="{ row }">{{ Number(row.amount).toFixed(2) }} 元</template>
            </el-table-column>
            <el-table-column label="余额" width="120">
              <template #default="{ row }">{{ Number(row.balance_after).toFixed(2) }} 元</template>
            </el-table-column>
            <el-table-column prop="create_time" label="时间" />
          </record-table>
        </section>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref } from "vue";
import { ElMessage } from "element-plus";
import {
  getPrepaidBalance,
  getPrepaidTransactions,
  prepaidRecharge,
  prepaidDeduct,
} from "@/api/prepaid";

const identity = ref("");
const balance = ref(null);
const transactions = ref([]);
const rechargeAmount = ref(100);
const deductAmount = ref(0);

const handleQuery = async () => {
  if (!identity.value.trim()) {
    ElMessage.warning("请输入身份证号");
    return;
  }
  try {
    const [balanceRes, transactionRes] = await Promise.all([
      getPrepaidBalance(identity.value),
      getPrepaidTransactions(identity.value),
    ]);
    balance.value = balanceRes.data?.balance ?? balanceRes.balance ?? null;
    transactions.value = transactionRes.data || [];
  } catch (error) {
    ElMessage.error("查询余额失败");
  }
};

const handleRecharge = async () => {
  if (!identity.value.trim()) {
    ElMessage.warning("请先输入身份证号并查询余额");
    return;
  }
  try {
    await prepaidRecharge({ identity: identity.value, amount: rechargeAmount.value });
    ElMessage.success("充值成功");
    handleQuery();
  } catch (error) {
    ElMessage.error("充值失败");
  }
};

const handleDeduct = async () => {
  if (!identity.value.trim()) {
    ElMessage.warning("请先输入身份证号并查询余额");
    return;
  }
  try {
    await prepaidDeduct({ identity: identity.value, amount: deductAmount.value });
    ElMessage.success("扣费成功");
    handleQuery();
  } catch (error) {
    ElMessage.error("扣费失败");
  }
};
</script>

<style scoped>
.prepaid-balance {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 12px;
  padding: 16px;
  border-radius: 8px;
  background: var(--el-color-primary-light-9);
}
.prepaid-balance strong {
  color: var(--el-color-primary);
  font-size: 28px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.prepaid-entry-grid {
  row-gap: 24px;
}
.prepaid-entry h3 {
  margin: 0 0 16px;
  font-size: 14px;
  font-weight: 600;
}
</style>
