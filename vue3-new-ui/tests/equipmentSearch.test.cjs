const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { setImmediate } = require("node:timers/promises");
const { parse } = require("@vue/compiler-sfc");
const { computed, reactive, ref, watch } = require("vue");
const { matchesSearch } = require("../src/utils/search.cjs");

const source = fs.readFileSync(require.resolve("../src/views/equipment/index.vue"), "utf8");
const script = parse(source).descriptor.scriptSetup.content.replace(/^import[\s\S]*?;\s*/gm, "");

function setup() {
  const permissions = ref([
    "GET /api/equipment/list",
    "GET /api/equipment/maintenance/list",
    "GET /api/equipment/inspection/list",
    "GET /api/equipment/trace/list",
    "POST /api/equipment/create",
  ]);
  const writes = [];
  const ctx = {
    ref,
    reactive,
    computed,
    watch,
    matchesSearch,
    useStore: () => ({
      getters: {
        get "user/authorization"() {
          return { permission_codes: permissions.value };
        },
      },
    }),
    ElMessage: { success() {} },
    getEquipmentList: async () => ({ data: [{ asset_no: "X-812", name: "CT" }, { name: "B50" }] }),
    getInspectionList: async () => ({ data: [{ equipment_name: "CT", pass_flag: 0 }] }),
    getMaintenanceList: async () => ({ data: [{ description: "已处理" }] }),
    getTraceList: async () => ({
      data: [{ patient_name: "患者甲", serial_no: "SN-258", quantity: 0 }],
    }),
    createEquipment: async (data) => writes.push(data),
  };
  const page = vm.runInNewContext(
    script + "\n;({ queries, filteredRows, tabs, form, formRef, canCreate, saveEquipment })",
    ctx
  );
  return { ...page, writes, permissions };
}

test("each equipment tab searches only its displayed values, independently", async () => {
  const { queries, filteredRows } = setup();
  await setImmediate();
  assert.equal(filteredRows.value.equipment.length, 2);
  Object.assign(queries, {
    equipment: "Ｃｔ  X-81",
    maintenance: "已处",
    inspection: "不合格",
    trace: "患者甲",
  });
  assert.equal(filteredRows.value.equipment.length, 1);
  assert.equal(filteredRows.value.maintenance.length, 1);
  assert.equal(filteredRows.value.inspection.length, 1);
  assert.equal(filteredRows.value.trace.length, 0);
  queries.trace = "SN-258 0";
  assert.equal(filteredRows.value.trace.length, 1);
  queries.equipment = "";
  assert.equal(filteredRows.value.equipment.length, 2);
});

test("equipment creation deduplicates submissions and permission changes clear old rows", async () => {
  const page = setup();
  await setImmediate();
  page.formRef.value = { validate: async () => true };
  page.form.value.asset_no = "A-1";
  page.form.value.name = "  手术灯  ";
  await Promise.all([page.saveEquipment(), page.saveEquipment()]);
  assert.equal(page.writes.length, 1);
  assert.equal(page.writes[0].name, "手术灯");
  page.permissions.value = ["GET /api/equipment/maintenance/list"];
  await setImmediate();
  assert.equal(page.tabs.value.length, 1);
  assert.equal(page.canCreate.value, false);
  assert.equal(page.filteredRows.value.equipment, undefined);
  await page.saveEquipment();
  assert.equal(page.writes.length, 1);
});
