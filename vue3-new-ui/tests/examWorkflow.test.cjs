const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const Vue = require("vue");
const { renderToString } = require("@vue/server-renderer");
const { parse: parseSFC } = require("@vue/compiler-sfc");
const { parse: parseTemplate, compile } = require("@vue/compiler-dom");
const { parse } = require("@babel/parser");

const componentFile = path.join(__dirname, "../src/views/exam/exam.vue");
const source = fs.readFileSync(componentFile, "utf8");
const { descriptor } = parseSFC(source);

function executableModule(source) {
  const ast = parse(source, { sourceType: "module" });
  const names = [],
    edits = [];
  for (const node of ast.program.body) {
    if (node.type === "ImportDeclaration")
      edits.push({ start: node.start, end: node.end, value: "" });
    const declaration = node.type === "ExportNamedDeclaration" ? node.declaration : node;
    if (node.type === "ExportNamedDeclaration")
      edits.push({ start: node.start, end: declaration.start, value: "" });
    if (declaration?.type === "FunctionDeclaration") names.push(declaration.id.name);
    if (declaration?.type === "VariableDeclaration")
      for (const entry of declaration.declarations) names.push(entry.id.name);
  }
  for (const edit of edits.sort((a, b) => b.start - a.start))
    source = source.slice(0, edit.start) + edit.value + source.slice(edit.end);
  return { source, names };
}

function harness(overrides = {}) {
  const calls = [],
    messages = [];
  const packages = [
    {
      package_id: 11,
      name: "合成套餐",
      category: "general",
      price: 30,
      items: "21,22",
      description: "",
      status: 0,
    },
  ];
  const items = [
    {
      item_id: 21,
      name: "项目甲",
      category: "检验",
      unit: "mmol/L",
      reference_range: "1–2",
      status: 0,
    },
    {
      item_id: 22,
      name: "项目乙",
      category: "检验",
      unit: "U/L",
      reference_range: "3–4",
      status: 0,
    },
  ];
  const appointments = [0, 1, 2, 3, 4].map((status) => ({
    appointment_id: `appointment-${status}`,
    package_id: 11,
    patient_id: 7,
    patient_name: "合成患者",
    package_name: "合成套餐",
    exam_date: "2026-11-03",
    status,
  }));
  const records = [
    {
      record_id: "record-existing",
      appointment_id: "appointment-2",
      package_id: 11,
      patient_id: 7,
      patient_name: "合成患者",
      status: 2,
      overall_result: "复查",
    },
  ];
  const stored = [
    {
      item_id: 21,
      item_name: "项目甲",
      result_value: "0.7",
      unit: "mmol/L",
      reference_range: "1–2",
      abnormal_flag: 2,
      note: "合成原备注",
    },
  ];
  const report = {
    ...records[0],
    overall_advice: "合成原建议",
    exam_time: "2026-11-03 08:00:00",
    results: stored,
  };
  const data = {
    "examPackage/getList": packages,
    "examItem/getList": items,
    "examAppointment/getList": appointments,
    "examRecord/getList": records,
    "examResult/getList": stored,
    "examReport/getDetail": report,
    "patientManagement/getList": [{ id: 7, name: "合成患者", identity: "masked-test-identity" }],
    ...overrides,
  };
  const request = async (config) => {
    calls.push(JSON.parse(JSON.stringify(config)));
    if (typeof data[config.url] === "function") return data[config.url](config);
    return { code: 200, data: data[config.url] ?? [] };
  };
  const apiSource = executableModule(
    fs.readFileSync(path.join(__dirname, "../src/api/exam.js"), "utf8")
  );
  const api = new Function(
    "request",
    apiSource.source + `\nreturn { ${apiSource.names.join(",")} };`
  )(request);
  const body = executableModule(descriptor.scriptSetup.content);
  const dependencies = {
    ref: Vue.ref,
    computed: Vue.computed,
    onMounted: () => {},
    ElMessage: Object.fromEntries(
      ["success", "error", "warning"].map((level) => [
        level,
        (message) => messages.push({ level, message }),
      ])
    ),
    ElMessageBox: { confirm: async () => true },
    ...api,
    getPatientList: () =>
      request({ url: "patientManagement/getList", method: "get", params: { keyword: "" } }),
  };
  const scope = new Function(
    ...Object.keys(dependencies),
    body.source + `\nreturn { ${body.names.join(",")} };`
  )(...Object.values(dependencies));
  return { scope, calls, messages, packages, items, appointments, records, stored, report };
}

const writes = (h) => h.calls.filter((call) => call.method === "post");
const settle = () => new Promise((resolve) => setImmediate(resolve));

function findNode(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children || []) {
    const found = findNode(child, predicate);
    if (found) return found;
  }
}
const attribute = (node, name) =>
  node.props?.find((prop) => prop.type === 6 && prop.name === name)?.value?.content;
async function actionButtons(tabName, row, scope) {
  const ast = parseTemplate(descriptor.template.content);
  const tab = findNode(
    ast,
    (node) => node.tag === "el-tab-pane" && attribute(node, "name") === tabName
  );
  const column = findNode(
    tab,
    (node) => node.tag === "el-table-column" && attribute(node, "label") === "操作"
  );
  const slot = column.children.find((node) => node.tag === "template");
  const template = `<div>${slot.children.map((node) => node.loc.source).join("")}</div>`;
  const render = new Function(
    "Vue",
    compile(template, { mode: "function", prefixIdentifiers: true }).code
  )(Vue);
  const app = Vue.createSSRApp({ render, setup: () => ({ ...scope, row }) });
  app.component("ElButton", {
    props: ["disabled"],
    setup:
      (props, { slots }) =>
      () =>
        Vue.h("button", { disabled: props.disabled }, slots.default?.()),
  });
  return renderToString(app);
}

test("persisted package and item identifiers select update/delete and serialize package item IDs", async () => {
  const h = harness();
  h.scope.openPackageDialog(h.packages[0]);
  assert.deepEqual(h.scope.packageForm.value.item_ids, [21, 22]);
  h.scope.packageForm.value.name = "套餐修改";
  await h.scope.submitPackage();
  await h.scope.deletePackage(h.packages[0]);
  h.scope.openItemDialog(h.items[0]);
  h.scope.itemForm.value.name = "项目修改";
  await h.scope.submitItem();
  await h.scope.deleteItem(h.items[0]);
  assert.deepEqual(
    writes(h).map((call) => [call.url, call.data.package_id ?? call.data.item_id]),
    [
      ["examPackage/update", 11],
      ["examPackage/delete", 11],
      ["examItem/update", 21],
      ["examItem/delete", 21],
    ]
  );
  assert.equal(writes(h)[0].data.items, "21,22");
  assert.equal("item_ids" in writes(h)[0].data, false);
  assert.equal("id" in writes(h)[0].data, false);
});

test("appointment creation uses the chosen patient, package, date and note DTO", async () => {
  const h = harness();
  await h.scope.openAppointmentDialog();
  h.scope.appointmentForm.value = {
    patient_id: 7,
    package_id: 11,
    exam_date: "2026-11-03",
    note: "合成预约",
  };
  await h.scope.submitAppointment();
  assert.deepEqual(writes(h)[0], {
    url: "examAppointment/create",
    method: "post",
    data: { patient_id: 7, package_id: 11, exam_date: "2026-11-03", note: "合成预约" },
  });
});

test("appointment actions render actual check-in, registration and cancel transitions", async () => {
  const h = harness();
  assert.match(await actionButtons("appointment", { status: 0 }, h.scope), /报到/);
  assert.match(await actionButtons("appointment", { status: 0 }, h.scope), /取消/);
  const checkedIn = await actionButtons("appointment", { status: 1 }, h.scope);
  assert.match(checkedIn, /登记体检/);
  assert.doesNotMatch(checkedIn, />完成</);
  for (const status of [2, 3, 4])
    assert.doesNotMatch(await actionButtons("appointment", { status }, h.scope), /<button/);
  await h.scope.updateStatus(h.appointments[0], 1);
  await h.scope.updateStatus(h.appointments[0], 4);
  assert.deepEqual(
    writes(h).map((call) => call.data),
    [
      { appointment_id: "appointment-0", status: 1 },
      { appointment_id: "appointment-0", status: 4 },
    ]
  );
});

test("registration excludes unarrived, completed, canceled and previously recorded appointments", async () => {
  const h = harness();
  await h.scope.openRecordDialog(h.appointments[1]);
  assert.deepEqual(
    h.scope.recordAppointmentOptions.value.map((row) => row.appointment_id),
    ["appointment-1"]
  );
  assert.equal(h.scope.recordForm.value.appointment_id, "appointment-1");
  await h.scope.submitRecord();
  assert.deepEqual(writes(h)[0], {
    url: "examRecord/create",
    method: "post",
    data: { appointment_id: "appointment-1" },
  });
});

test("result editing loads original values, preserves flags and submits one server DTO per item", async () => {
  const h = harness();
  await h.scope.openResultDialog(h.records[0]);
  assert.equal(
    h.calls.find((call) => call.url === "examResult/getList").params.record_id,
    "record-existing"
  );
  assert.equal(h.scope.resultItems.value[0].result_value, "0.7");
  assert.equal(h.scope.resultItems.value[0].abnormal_flag, 2);
  h.scope.resultItems.value[1].result_value = "3.5";
  await h.scope.submitResults();
  assert.deepEqual(
    writes(h).map((call) => call.url),
    ["examResult/create", "examResult/create", "examRecord/update"]
  );
  assert.deepEqual(writes(h)[0].data, {
    record_id: "record-existing",
    item_id: 21,
    result_value: "0.7",
    abnormal_flag: 2,
    note: "合成原备注",
  });
  assert.deepEqual(writes(h)[1].data, {
    record_id: "record-existing",
    item_id: 22,
    result_value: "3.5",
    abnormal_flag: 0,
    note: "",
  });
  assert.deepEqual(writes(h)[2].data, { record_id: "record-existing", status: 2 });
});

test("a failed result write retains edits, stops later writes and never advances the record", async () => {
  const h = harness({
    "examResult/create": () => {
      throw { msg: "合成写入失败" };
    },
  });
  await h.scope.openResultDialog(h.records[0]);
  await h.scope.submitResults();
  assert.equal(writes(h).length, 1);
  assert.equal(h.scope.resultDialogVisible.value, true);
  assert.equal(h.scope.resultSaving.value, false);
  assert.equal(h.scope.resultItems.value[0].result_value, "0.7");
  assert.equal(h.messages.at(-1).message, "合成写入失败");
});

test("report reads send a scalar record ID and saves use the actual conclusion and advice fields", async () => {
  const h = harness();
  await h.scope.viewReport(h.records[0]);
  const read = h.calls.find((call) => call.url === "examReport/getDetail");
  assert.deepEqual(read.params, { record_id: "record-existing" });
  assert.equal(h.scope.reportDetail.value.results[0].item_id, 21);
  h.scope.reportDetail.value.overall_result = "异常";
  h.scope.reportDetail.value.overall_advice = "合成复核建议";
  await h.scope.saveReportAdvice();
  assert.deepEqual(writes(h)[0].data, {
    record_id: "record-existing",
    overall_result: "异常",
    overall_advice: "合成复核建议",
  });
});

test("completion uses record_id, requires a conclusion in rendered controls and hides edits after completion", async () => {
  const h = harness();
  const emptyConclusion = await actionButtons(
    "record",
    { status: 2, overall_result: null },
    h.scope
  );
  assert.match(emptyConclusion, /<button\b[^>]*\bdisabled[^>]*>完成<\/button>/);
  const reviewed = await actionButtons("record", { status: 2, overall_result: "复查" }, h.scope);
  assert.match(reviewed, /<button(?![^>]*\bdisabled)[^>]*>完成<\/button>/);
  const completed = await actionButtons("record", { status: 3, overall_result: "复查" }, h.scope);
  assert.match(completed, /查看报告/);
  assert.doesNotMatch(completed, /录入结果|>完成</);
  await h.scope.completeRecord(h.records[0]);
  assert.deepEqual(writes(h)[0], {
    url: "examRecord/complete",
    method: "post",
    data: { record_id: "record-existing" },
  });
  await settle();
});
