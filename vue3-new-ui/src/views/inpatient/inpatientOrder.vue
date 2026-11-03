<template>
  <div class="app-container page-workspace patient-workspace">
    <el-row :gutter="20" class="page-split-workspace">
      <el-col :xs="24" :md="8" :lg="6" class="workspace-sidebar">
        <el-card shadow="never" class="workspace-panel">
          <template #header>
            <span>在院患者</span>
          </template>
          <div class="page-filter-row">
            <el-input
              v-if="canReadInpatients"
              v-model="patientKeyword"
              placeholder="搜索患者"
              clearable
              size="small"
            />
          </div>
          <el-table
            v-if="canReadInpatients"
            :data="filteredInpatients"
            size="small"
            highlight-current-row
            @current-change="onPatientSelect"
            empty-text="暂无在院患者"
          >
            <el-table-column prop="bed_no" label="床号" width="60" />
            <el-table-column prop="patient_name" label="姓名" width="80" />
            <el-table-column prop="admission_diagnosis" label="诊断" show-overflow-tooltip />
          </el-table>
          <el-empty v-else description="未授权在院患者列表" :image-size="72" />
        </el-card>
      </el-col>
      <el-col :xs="24" :md="16" :lg="18" class="workspace-main">
        <el-card v-if="canReadInpatients && currentPatient" shadow="never" class="workspace-panel">
          <template #header>
            <div class="workspace-panel-header">
              <span
                >{{ currentPatient.patient_name }} - {{ currentPatient.bed_no }}床 - 医嘱列表</span
              >
              <div class="page-actions">
                <el-radio-group v-model="orderFilterType" size="small">
                  <el-radio-button label="">全部</el-radio-button>
                  <el-radio-button :label="0">长期</el-radio-button>
                  <el-radio-button :label="1">临时</el-radio-button>
                </el-radio-group>
                <el-button type="primary" size="small" @click="openOrderDialog()"
                  >开立医嘱</el-button
                >
              </div>
            </div>
          </template>
          <el-table :data="filteredOrders" size="small" v-loading="orderLoading">
            <el-table-column type="expand">
              <template #default="{ row }">
                <el-table :data="row.items" size="small" class="order-detail-table compact-table">
                  <el-table-column prop="item_name" label="名称" />
                  <el-table-column prop="dose" label="剂量" width="80" />
                  <el-table-column prop="frequency" label="频次" width="80" />
                  <el-table-column prop="route" label="途径" width="80" />
                  <el-table-column prop="days" label="天数" width="60" />
                  <el-table-column prop="total_price" label="金额" width="80">
                    <template #default="{ row: item }">¥{{ item.total_price }}</template>
                  </el-table-column>
                </el-table>
              </template>
            </el-table-column>
            <el-table-column label="类型" width="70">
              <template #default="{ row }">
                <el-tag v-if="row.order_type === 0" type="success" size="small">长期</el-tag>
                <el-tag v-else type="warning" size="small">临时</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="category_text" label="分类" width="70" />
            <el-table-column prop="priority_text" label="优先级" width="70" />
            <el-table-column prop="start_time" label="开始时间" width="140" />
            <el-table-column prop="stop_time" label="停止时间" width="140" />
            <el-table-column label="状态" width="70">
              <template #default="{ row }">
                <el-tag v-if="row.status === 0" size="small">{{ row.status_text }}</el-tag>
                <el-tag v-else-if="row.status === 1" type="warning" size="small">{{
                  row.status_text
                }}</el-tag>
                <el-tag v-else-if="row.status === 2" type="success" size="small">{{
                  row.status_text
                }}</el-tag>
                <el-tag v-else type="info" size="small">{{ row.status_text }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="note" label="备注" show-overflow-tooltip />
            <el-table-column label="操作" width="180">
              <template #default="{ row }">
                <el-button
                  v-if="row.status === 0"
                  size="small"
                  type="primary"
                  @click="auditOrder(row)"
                  >审核</el-button
                >
                <el-button
                  v-if="row.status === 1 || row.status === 2"
                  size="small"
                  @click="stopOrder(row)"
                  >停止</el-button
                >
                <el-button
                  v-if="row.status === 0 || row.status === 1"
                  size="small"
                  type="danger"
                  @click="cancelOrder(row)"
                  >撤销</el-button
                >
              </template>
            </el-table-column>
          </el-table>
        </el-card>
        <el-card v-else shadow="never" class="workspace-panel workspace-empty">
          <el-empty
            :description="canReadInpatients ? '选择患者后查看医嘱' : '未授权在院患者列表'"
            :image-size="96"
          />
        </el-card>
      </el-col>
    </el-row>

    <!-- 开立医嘱对话框 -->
    <el-dialog v-model="orderDialogVisible" title="开立医嘱" width="700px">
      <el-form class="dialog-form" :model="orderForm" label-width="100px">
        <el-form-item label="医嘱类型">
          <el-radio-group v-model="orderForm.order_type">
            <el-radio-button :label="0">长期医嘱</el-radio-button>
            <el-radio-button :label="1">临时医嘱</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="医嘱分类">
          <el-radio-group v-model="orderForm.category">
            <el-radio-button label="drug">药品</el-radio-button>
            <el-radio-button label="treatment">治疗</el-radio-button>
            <el-radio-button label="exam">检查</el-radio-button>
            <el-radio-button label="diet">饮食</el-radio-button>
            <el-radio-button label="nursing">护理</el-radio-button>
            <el-radio-button label="other">其他</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="优先级">
          <el-radio-group v-model="orderForm.priority">
            <el-radio-button :label="0">常规</el-radio-button>
            <el-radio-button :label="1">紧急</el-radio-button>
            <el-radio-button :label="2">抢救</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="医嘱项目">
          <div class="order-items">
            <section v-for="(item, idx) in orderItems" :key="idx" class="order-item">
              <div class="order-item-header"
                ><span>项目 {{ idx + 1 }}</span
                ><el-button type="danger" size="small" link @click="removeItem(idx)"
                  >删除</el-button
                ></div
              >
              <div class="order-item-fields">
                <label class="order-item-field"
                  ><span>名称</span
                  ><el-input v-model="item.item_name" aria-label="名称" placeholder="名称"
                /></label>
                <label class="order-item-field"
                  ><span>剂量</span
                  ><el-input v-model="item.dose" aria-label="剂量" placeholder="剂量"
                /></label>
                <label class="order-item-field"
                  ><span>单位</span
                  ><el-select v-model="item.unit" aria-label="单位" placeholder="单位">
                    <el-option label="片" value="片" />
                    <el-option label="支" value="支" />
                    <el-option label="瓶" value="瓶" />
                    <el-option label="袋" value="袋" />
                    <el-option label="粒" value="粒" />
                    <el-option label="mg" value="mg" />
                    <el-option label="g" value="g" />
                    <el-option label="ml" value="ml" />
                    <el-option label="IU" value="IU" /> </el-select
                ></label>
                <label class="order-item-field"
                  ><span>频次</span
                  ><el-select v-model="item.frequency" aria-label="频次" placeholder="频次">
                    <el-option label="qd 每日一次" value="qd" />
                    <el-option label="bid 每日两次" value="bid" />
                    <el-option label="tid 每日三次" value="tid" />
                    <el-option label="qid 每日四次" value="qid" />
                    <el-option label="qn 每晚一次" value="qn" />
                    <el-option label="q12h 每12小时" value="q12h" />
                    <el-option label="q8h 每8小时" value="q8h" />
                    <el-option label="q6h 每6小时" value="q6h" />
                    <el-option label="prn 必要时" value="prn" /> </el-select
                ></label>
                <label class="order-item-field"
                  ><span>途径</span
                  ><el-select v-model="item.route" aria-label="途径" placeholder="途径">
                    <el-option label="口服" value="口服" />
                    <el-option label="静脉滴注" value="静脉滴注" />
                    <el-option label="肌肉注射" value="肌肉注射" />
                    <el-option label="皮下注射" value="皮下注射" />
                    <el-option label="外用" value="外用" />
                    <el-option label="吸入" value="吸入" />
                    <el-option label="含服" value="含服" />
                    <el-option label="直肠给药" value="直肠给药" /> </el-select
                ></label>
                <label class="order-item-field"
                  ><span>天数</span><el-input-number v-model="item.days" aria-label="天数" :min="1"
                /></label>
                <label class="order-item-field"
                  ><span>数量</span
                  ><el-input-number v-model="item.quantity" aria-label="数量" :min="1"
                /></label>
                <label class="order-item-field"
                  ><span>单价</span
                  ><el-input-number
                    v-model="item.unit_price"
                    aria-label="单价"
                    :min="0"
                    :precision="2"
                /></label>
              </div>
            </section>
            <el-button type="primary" size="small" @click="addItem">+ 添加项目</el-button>
          </div>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="orderForm.note" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="orderDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitOrder">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { useStore } from "vuex";
import { ElMessage, ElMessageBox } from "element-plus";
import { getInpatientList } from "@/api/admission";
import { useAiWorkflowContext } from "@/composables/useAiAssistant";
import {
  getInpatientOrderList,
  createInpatientOrder,
  auditInpatientOrder,
  stopInpatientOrder,
  cancelInpatientOrder,
} from "@/api/inpatientOrder";

const store = useStore();
const authorization = computed(() => store.getters["user/authorization"]);
const canReadInpatients = computed(
  () =>
    authorization.value?.permission_codes?.includes("GET /api/admission/getInpatientList") === true
);
const inpatientSessionKey = () =>
  JSON.stringify([store.getters["user/accessToken"], authorization.value?.version]);
const inpatients = ref([]);
const patientKeyword = ref("");
const currentPatient = ref(null);

useAiWorkflowContext(
  computed(() => {
    const patient = currentPatient.value;
    if (!canReadInpatients.value || !patient?.patient_id || !patient.admission_id) return null;
    return {
      title: "住院医嘱",
      patientId: patient.patient_id,
      encounterRef: patient.admission_id,
      initialInput: { admission_id: patient.admission_id },
      initialFeature: "clinical_consistency",
      featureKeys: ["clinical_consistency", "medication_reconciliation", "patient_summary"],
    };
  })
);

const orders = ref([]);
const orderLoading = ref(false);
const orderFilterType = ref("");

const orderDialogVisible = ref(false);
const orderForm = ref({ order_type: 0, category: "drug", priority: 0 });
const orderItems = ref([
  {
    item_name: "",
    dose: "",
    unit: "",
    frequency: "",
    route: "",
    days: 1,
    quantity: 1,
    unit_price: 0,
  },
]);

const filteredInpatients = computed(() => {
  if (!patientKeyword.value) return inpatients.value;
  const kw = patientKeyword.value.toLowerCase();
  return inpatients.value.filter(
    (p) => p.patient_name.toLowerCase().includes(kw) || p.admission_no?.toLowerCase().includes(kw)
  );
});

const filteredOrders = computed(() => {
  if (
    orderFilterType.value === "" ||
    orderFilterType.value === undefined ||
    orderFilterType.value === null
  )
    return orders.value;
  return orders.value.filter((o) => o.order_type === orderFilterType.value);
});

const loadInpatients = async () => {
  if (!canReadInpatients.value) return;
  const session = inpatientSessionKey();
  try {
    const res = await getInpatientList({});
    if (session === inpatientSessionKey() && canReadInpatients.value)
      inpatients.value = res.data || [];
  } catch (error) {
    if (session === inpatientSessionKey() && canReadInpatients.value)
      ElMessage.error(error?.msg || "在院患者加载失败");
  }
};

const onPatientSelect = async (row) => {
  if (!row || !canReadInpatients.value) return;
  currentPatient.value = row;
  await loadOrders(row.admission_id);
};

const loadOrders = async (admissionId) => {
  orderLoading.value = true;
  const res = await getInpatientOrderList({ admission_id: admissionId });
  orders.value = res.data || [];
  orderLoading.value = false;
};

const openOrderDialog = () => {
  orderForm.value = { order_type: 0, category: "drug", priority: 0 };
  orderItems.value = [
    {
      item_name: "",
      dose: "",
      unit: "",
      frequency: "qd",
      route: "口服",
      days: 1,
      quantity: 1,
      unit_price: 0,
    },
  ];
  orderDialogVisible.value = true;
};

const addItem = () => {
  orderItems.value.push({
    item_name: "",
    dose: "",
    unit: "",
    frequency: "qd",
    route: "口服",
    days: 1,
    quantity: 1,
    unit_price: 0,
  });
};

const removeItem = (idx) => {
  orderItems.value.splice(idx, 1);
};

const submitOrder = async () => {
  if (!currentPatient.value) {
    ElMessage.warning("请先选择患者");
    return;
  }
  const validItems = orderItems.value.filter((it) => it.item_name.trim());
  if (validItems.length === 0) {
    ElMessage.warning("请至少填写一个医嘱项目");
    return;
  }
  try {
    await createInpatientOrder({
      admission_id: currentPatient.value.admission_id,
      patient_id: currentPatient.value.patient_id,
      doctor_id: currentPatient.value.doctor_id,
      order_type: orderForm.value.order_type,
      category: orderForm.value.category,
      priority: orderForm.value.priority,
      note: orderForm.value.note,
      items: validItems,
    });
    ElMessage.success("医嘱开立成功");
    orderDialogVisible.value = false;
    loadOrders(currentPatient.value.admission_id);
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const auditOrder = async (row) => {
  try {
    await auditInpatientOrder({ order_id: row.order_id });
    ElMessage.success("审核成功");
    loadOrders(currentPatient.value.admission_id);
  } catch (e) {
    ElMessage.error(e.msg || "操作失败");
  }
};

const stopOrder = async (row) => {
  try {
    await ElMessageBox.confirm("确定停止该医嘱？", "提示", { type: "warning" });
    await stopInpatientOrder({ order_id: row.order_id });
    ElMessage.success("停止成功");
    loadOrders(currentPatient.value.admission_id);
  } catch (e) {
    if (e !== "cancel") ElMessage.error(e.msg || "操作失败");
  }
};

const cancelOrder = async (row) => {
  try {
    await ElMessageBox.confirm("确定撤销该医嘱？", "提示", { type: "warning" });
    await cancelInpatientOrder({ order_id: row.order_id });
    ElMessage.success("撤销成功");
    loadOrders(currentPatient.value.admission_id);
  } catch (e) {
    if (e !== "cancel") ElMessage.error(e.msg || "操作失败");
  }
};

watch(
  inpatientSessionKey,
  () => {
    inpatients.value = [];
    currentPatient.value = null;
    orders.value = [];
    if (canReadInpatients.value) loadInpatients();
  },
  { immediate: true }
);
</script>

<style scoped>
.order-items {
  display: grid;
  gap: 12px;
  width: 100%;
}
.order-item {
  padding: 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--el-border-radius-base);
  background: var(--el-fill-color-extra-light);
}
.order-item-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  font-weight: 500;
}
.order-item-fields {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.order-item-field {
  display: grid;
  gap: 6px;
  min-width: 0;
  color: var(--el-text-color-regular);
  line-height: 1.5;
}
.order-detail-table {
  margin: 8px 0;
}
@media (max-width: 767px) {
  .order-item-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
