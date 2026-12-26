<template>
  <div class="app-container">
    <el-tabs v-if="tabs.length" v-model="activeTab">
      <el-tab-pane v-for="tab in tabs" :key="tab.key" :label="tab.label" :name="tab.key">
        <div class="page-toolbar">
          <div class="page-filter-row">
            <el-input
              v-model="queries[tab.key]"
              class="page-search-input"
              :prefix-icon="Search"
              :placeholder="tab.placeholder"
              :aria-label="'搜索' + tab.label"
              clearable
              maxlength="128"
            />
          </div>
          <div v-if="tab.key === 'equipment' && canCreate" class="page-actions">
            <el-button class="create-action" type="primary" @click="openEquipment"
              >新增设备</el-button
            >
          </div>
        </div>
        <record-table
          v-loading="loading[tab.key]"
          :data="filteredRows[tab.key]"
          :empty-text="emptyText(tab)"
          border
        >
          <el-table-column v-for="column in tab.columns" :key="column.prop" v-bind="column" />
        </record-table>
        <el-button v-if="errors[tab.key]" @click="load(tab)">重新加载</el-button>
      </el-tab-pane>
    </el-tabs>
    <el-empty v-else description="暂无可查看的设备记录" />
    <el-dialog
      v-model="equipmentDialog"
      title="新增设备"
      width="min(580px, 94vw)"
      :close-on-click-modal="false"
      :close-on-press-escape="!saving"
      :show-close="!saving"
      @opened="assetInput?.focus()"
    >
      <el-form
        ref="formRef"
        class="dialog-form form-grid"
        :model="form"
        :rules="rules"
        label-position="top"
        :disabled="saving"
        @submit.prevent="saveEquipment"
      >
        <el-form-item label="资产编号" prop="asset_no">
          <el-input ref="assetInput" v-model="form.asset_no" maxlength="40" />
        </el-form-item>
        <el-form-item label="设备名称" prop="name">
          <el-input v-model="form.name" maxlength="100" />
        </el-form-item>
        <el-form-item label="类别">
          <el-input v-model="form.category" maxlength="50" />
        </el-form-item>
        <el-form-item label="型号">
          <el-input v-model="form.model" maxlength="100" />
        </el-form-item>
        <el-form-item label="位置" class="form-grid-wide">
          <el-input v-model="form.location" maxlength="100" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="equipmentDialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEquipment">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { useStore } from "vuex";
import { Search } from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import { matchesSearch } from "@/utils/search.cjs";
import {
  createEquipment,
  getEquipmentList,
  getInspectionList,
  getMaintenanceList,
  getTraceList,
} from "@/api/equipment";

const ledger = {
  key: "equipment",
  label: "设备台账",
  placeholder: "搜索资产编号、设备或位置",
  permission: "GET /api/equipment/list",
  request: getEquipmentList,
  columns: [
    { prop: "asset_no", label: "资产编号", minWidth: 120 },
    { prop: "name", label: "设备名称", minWidth: 140 },
    { prop: "category", label: "类别", minWidth: 100 },
    { prop: "model", label: "型号", minWidth: 100 },
    { prop: "location", label: "位置", minWidth: 120 },
    { prop: "status_text", label: "状态", minWidth: 80 },
    { prop: "inventory_status_text", label: "盘点状态", minWidth: 96 },
  ],
};
const sections = [
  ledger,
  {
    key: "maintenance",
    label: "维修记录",
    placeholder: "搜索设备、维修类型或描述",
    permission: "GET /api/equipment/maintenance/list",
    request: getMaintenanceList,
    columns: [
      { prop: "equipment_name", label: "设备", minWidth: 140 },
      { prop: "maintenance_type", label: "类型", minWidth: 100 },
      { prop: "description", label: "描述", minWidth: 180 },
      { prop: "status_text", label: "状态", minWidth: 88 },
      { prop: "report_time", label: "报修时间", minWidth: 178 },
    ],
  },
  {
    key: "inspection",
    label: "保养记录",
    placeholder: "搜索设备、保养结果或时间",
    permission: "GET /api/equipment/inspection/list",
    request: getInspectionList,
    columns: [
      { prop: "equipment_name", label: "设备", minWidth: 140 },
      { prop: "result", label: "结果", minWidth: 180 },
      { prop: "pass_text", label: "是否合格", minWidth: 100 },
      { prop: "inspection_time", label: "保养时间", minWidth: 178 },
    ],
  },
  {
    key: "trace",
    label: "耗材追溯",
    placeholder: "搜索耗材、批次或序列号",
    permission: "GET /api/equipment/trace/list",
    request: getTraceList,
    columns: [
      { prop: "consumable_name", label: "耗材", minWidth: 140 },
      { prop: "batch_no", label: "批次", minWidth: 120 },
      { prop: "serial_no", label: "序列号", minWidth: 120 },
      { prop: "action", label: "动作", minWidth: 100 },
      { prop: "quantity", label: "数量", minWidth: 80 },
      { prop: "action_time", label: "时间", minWidth: 178 },
    ],
  },
];

const store = useStore();
const can = (code) =>
  store.getters["user/authorization"]?.permission_codes?.includes(code) === true;
const tabs = computed(() => sections.filter((tab) => can(tab.permission)));
const canCreate = computed(() => can(ledger.permission) && can("POST /api/equipment/create"));
const activeTab = ref("");
const queries = reactive({});
const loading = reactive({});
const errors = reactive({});
const rows = reactive({});
const filteredRows = computed(() =>
  Object.fromEntries(
    tabs.value.map(({ key, columns }) => {
      const items = rows[key] || [];
      const query = queries[key]?.trim();
      // Restrict search to the displayed columns, especially for trace records.
      return [
        key,
        query
          ? items.filter((row) =>
              matchesSearch(
                query,
                columns.map(({ prop }) => row[prop])
              )
            )
          : items,
      ];
    })
  )
);
function emptyText({ key, label }) {
  if (errors[key]) return label + "加载失败";
  return queries[key]?.trim() ? "未找到匹配记录" : "暂无" + label;
}

const requests = new Map();
async function load(tab) {
  const { key } = tab;
  const request = Symbol();
  requests.set(key, request);
  loading[key] = true;
  errors[key] = false;
  try {
    const { data } = await tab.request();
    if (requests.get(key) !== request) return;
    const items = data || [];
    rows[key] =
      key === "inspection"
        ? items.map((row) => ({ ...row, pass_text: row.pass_flag ? "合格" : "不合格" }))
        : items;
  } catch {
    if (requests.get(key) !== request) return;
    rows[key] = [];
    errors[key] = true;
  } finally {
    if (requests.get(key) === request) loading[key] = false;
  }
}

const equipmentDialog = ref(false);
const saving = ref(false);
const formRef = ref(null);
const assetInput = ref(null);
const emptyForm = () => ({ asset_no: "", name: "", category: "", model: "", location: "" });
const form = ref(emptyForm());
const rules = {
  asset_no: [{ required: true, whitespace: true, message: "请输入资产编号", trigger: "blur" }],
  name: [{ required: true, whitespace: true, message: "请输入设备名称", trigger: "blur" }],
};
function openEquipment() {
  form.value = emptyForm();
  formRef.value?.clearValidate();
  equipmentDialog.value = true;
}

async function saveEquipment() {
  if (saving.value || !canCreate.value) return;
  const draft = form.value;
  saving.value = true;
  try {
    if (!(await formRef.value.validate().catch(() => false))) return;
    if (draft !== form.value || !canCreate.value) return;
    const values = Object.fromEntries(
      Object.entries(draft).map(([key, value]) => [key, value.trim()])
    );
    await createEquipment(values);
    if (draft !== form.value) return;
    equipmentDialog.value = false;
    queries.equipment = "";
    ElMessage.success("设备已保存");
    await load(ledger);
  } catch {
    // The request layer shows the API error. Keep the draft for correction.
  } finally {
    saving.value = false;
  }
}

watch(
  [tabs, () => store.getters["user/accessToken"]],
  ([visible]) => {
    requests.clear();
    equipmentDialog.value = false;
    form.value = emptyForm();
    for (const { key } of sections) {
      queries[key] = "";
      rows[key] = [];
    }
    activeTab.value = visible[0]?.key || "";
    visible.forEach(load);
  },
  { immediate: true }
);
</script>
